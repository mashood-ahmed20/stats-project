"""Module 4 - Retention and Churn (RFM on Online Retail II).

The behaviour side of the BRD asks how customers return, how many never come back
and which cohort is at risk.  Without a subscription flag, churn is defined by an
inactivity rule: a customer seen in a quarterly cohort who has not purchased in
the last ``RFM_INACTIVITY_DAYS`` days before the dataset ends is treated as
churned.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import numpy as np
import pandas as pd

from ... import config
from ...data_loader import load_online_retail
from ...errors import DatasetError
from ...stats_utils import clean_numbers, wilson_interval

RETENTION_MONTHS = 3


def _transactions() -> pd.DataFrame:
    """Clean sales lines: positive quantity, positive price, known customer, no cancellations."""
    frame = load_online_retail()
    if frame.empty:
        raise DatasetError("Online Retail II is empty.")
    mask = (
        frame["Customer ID"].notna()
        & (frame["Quantity"] > 0)
        & (frame["Price"] > 0)
        & ~frame["Invoice"].astype(str).str.upper().str.startswith("C")
    )
    clean = frame.loc[mask].copy()
    if clean.empty:
        raise DatasetError("Online Retail II has no usable purchase rows after cleaning.")
    clean["revenue"] = clean["Quantity"] * clean["Price"]
    clean["invoice_month"] = clean["InvoiceDate"].dt.month
    clean["cohort"] = clean["InvoiceDate"].dt.to_period("Q").astype(str)
    return clean


def _rfm(clean: pd.DataFrame) -> pd.DataFrame:
    """Recency (days), frequency (invoices) and monetary value (revenue) per customer."""
    snapshot = clean["InvoiceDate"].max().normalize()
    rfm = clean.groupby("Customer ID").agg(
        last_purchase=("InvoiceDate", "max"),
        first_purchase=("InvoiceDate", "min"),
        frequency=("Invoice", "nunique"),
        monetary=("revenue", "sum"),
        lines=("Invoice", "size"),
    )
    rfm["recency_days"] = (snapshot - rfm["last_purchase"]).dt.days
    rfm["lifetime_days"] = (rfm["last_purchase"] - rfm["first_purchase"]).dt.days
    rfm["churned"] = rfm["recency_days"] > config.RFM_INACTIVITY_DAYS
    return rfm


def _scores(rfm: pd.DataFrame) -> pd.DataFrame:
    """1-5 RFM scores; 5 is always the best behaviour."""
    scored = rfm.copy()
    scored["r_score"] = pd.qcut(rfm["recency_days"], 5, labels=[5, 4, 3, 2, 1], duplicates="drop").astype(int)
    scored["f_score"] = pd.qcut(rfm["frequency"].rank(method="first"), 5, labels=[1, 2, 3, 4, 5]).astype(int)
    scored["m_score"] = pd.qcut(rfm["monetary"].rank(method="first"), 5, labels=[1, 2, 3, 4, 5]).astype(int)
    scored["rfm_score"] = scored["r_score"] + scored["f_score"] + scored["m_score"]
    return scored



def _invoice_history(clean: pd.DataFrame) -> pd.DataFrame:
    """One row per customer invoice, ordered inside the customer."""
    invoices = clean.groupby(["Customer ID", "Invoice"]).agg(
        purchase_date=("InvoiceDate", "min"), revenue=("revenue", "sum")
    )
    invoices = invoices.sort_values(["Customer ID", "purchase_date"], kind="stable")
    invoices["first_purchase"] = invoices.groupby(level="Customer ID")["purchase_date"].transform("min")
    invoices["sequence"] = invoices.groupby(level="Customer ID").cumcount()
    invoices["days_since_first"] = (invoices["purchase_date"] - invoices["first_purchase"]).dt.days
    return invoices


def _repeat_retention(invoices: pd.DataFrame) -> list[dict[str, Any]]:
    """Share of customers who place a second invoice inside each window."""
    customers = int(invoices.index.get_level_values("Customer ID").nunique())
    repeats = invoices.loc[(invoices["sequence"] >= 1) & (invoices["days_since_first"] > 0)]
    second_gap = repeats.groupby(level="Customer ID")["days_since_first"].min()
    rows = []
    for days in (30, 60, 90, 180):
        returned = int((second_gap <= days).sum())
        interval = wilson_interval(returned, customers)
        rows.append(
            {
                "window_days": days,
                "customers": customers,
                "returned": returned,
                "retention_rate": interval["rate"],
                "ci_low": interval["low"],
                "ci_high": interval["high"],
                "never_returned": customers - returned,
            }
        )
    return rows


def _cohorts(invoices: pd.DataFrame, snapshot: pd.Timestamp) -> list[dict[str, Any]]:
    """Quarterly acquisition cohorts with their 90-day repeat rate."""
    repeats = invoices.loc[(invoices["sequence"] >= 1) & (invoices["days_since_first"] > 0)]
    second_gap = repeats.groupby(level="Customer ID")["days_since_first"].min()
    customers = invoices.groupby(level="Customer ID").agg(first_purchase=("first_purchase", "first"))
    customers["second_gap"] = second_gap.reindex(customers.index)
    customers["cohort"] = customers["first_purchase"].dt.to_period("Q")
    customers["returned_90d"] = customers["second_gap"].le(90).fillna(False)
    rows = []
    for cohort, group in customers.groupby("cohort"):
        mature = bool(cohort.end_time.normalize() + pd.Timedelta(days=90) <= snapshot)
        returned = int(group["returned_90d"].sum())
        interval = wilson_interval(returned, len(group))
        rows.append(
            {
                "cohort": str(cohort),
                "customers": int(len(group)),
                "returned_within_90d": returned,
                "retention_rate": interval["rate"],
                "ci_low": interval["low"],
                "ci_high": interval["high"],
                "mature": mature,
            }
        )
    return rows


def _monthly_activity(invoices: pd.DataFrame) -> list[dict[str, Any]]:
    """Active, new and returning customers per calendar month."""
    monthly = invoices.reset_index()
    monthly["month"] = monthly["purchase_date"].dt.to_period("M")
    active = monthly.groupby("month")["Customer ID"].nunique()
    new = monthly.loc[monthly["sequence"] == 0].groupby("month")["Customer ID"].nunique()
    rows = []
    for month, customers in active.items():
        new_customers = int(new.get(month, 0))
        rows.append(
            {
                "month": str(month),
                "label": month.strftime("%b %Y"),
                "active_customers": int(customers),
                "new_customers": new_customers,
                "returning_customers": int(customers) - new_customers,
            }
        )
    return rows


SEGMENT_ACTIONS = {
    "Champions": "Reward them and ask for reviews: they buy often, recently and at high value.",
    "Loyal customers": "Offer an upsell or a loyalty tier to protect repeat revenue.",
    "Potential loyalists": "Nurture with a second-purchase incentive before they drift away.",
    "New customers": "Onboarding matters most here; a welcome offer lifts the first repeat purchase.",
    "Can't lose them": "High past value but silent: reactivate personally with a win-back offer.",
    "At risk": "Historically engaged and now inactive: target a time-limited discount.",
    "Hibernating": "Low recency and low activity: cheap automated reactivation only.",
    "Needs attention": "Mixed signals: test a small nudge and measure the response.",
}


def _segments(scored: pd.DataFrame) -> pd.DataFrame:
    """Map RFM scores onto the classic actionable segments."""
    r, f, m = scored["r_score"], scored["f_score"], scored["m_score"]
    conditions = [
        (r >= 4) & (f >= 4) & (m >= 4),
        (r >= 3) & (f >= 4),
        (r >= 4) & f.between(2, 3),
        (r >= 4) & (f == 1),
        (r <= 2) & (f >= 4),
        (r <= 2) & (f >= 3),
        r <= 2,
    ]
    labels = [
        "Champions",
        "Loyal customers",
        "Potential loyalists",
        "New customers",
        "Can't lose them",
        "At risk",
        "Hibernating",
    ]
    scored["segment"] = np.select(conditions, labels, default="Needs attention")
    return scored


def _segment_table(scored: pd.DataFrame) -> list[dict[str, Any]]:
    total_revenue = float(scored["monetary"].sum())
    rows = []
    for segment, group in scored.groupby("segment"):
        rows.append(
            {
                "segment": segment,
                "customers": int(len(group)),
                "share_of_customers": len(group) / len(scored),
                "revenue": float(group["monetary"].sum()),
                "share_of_revenue": float(group["monetary"].sum()) / total_revenue if total_revenue else 0.0,
                "median_recency_days": float(group["recency_days"].median()),
                "median_frequency": float(group["frequency"].median()),
                "median_monetary": float(group["monetary"].median()),
                "churn_rate": float(group["churned"].mean()),
                "action": SEGMENT_ACTIONS.get(segment, ""),
            }
        )
    rows.sort(key=lambda row: row["revenue"], reverse=True)
    return rows


def _churn_by_value(scored: pd.DataFrame) -> list[dict[str, Any]]:
    """Does churn concentrate in the lowest-value customers?"""
    labels = ["Q1 lowest value", "Q2", "Q3", "Q4 highest value"]
    scored = scored.assign(quartile=pd.qcut(scored["monetary"], 4, labels=labels, duplicates="drop"))
    rows = []
    for quartile, group in scored.groupby("quartile", observed=True):
        churned = int(group["churned"].sum())
        interval = wilson_interval(churned, len(group))
        rows.append(
            {
                "quartile": str(quartile),
                "customers": int(len(group)),
                "churned": churned,
                "churn_rate": interval["rate"],
                "ci_low": interval["low"],
                "ci_high": interval["high"],
                "median_monetary": float(group["monetary"].median()),
            }
        )
    return rows


def run_analysis(inactivity_days: int = 90, top_n: int = 10) -> dict[str, Any]:
    """RFM segmentation plus retention and churn KPIs for Online Retail II."""
    inactivity_days = max(30, min(int(inactivity_days), 365))
    top_n = max(5, min(int(top_n), 25))
    config.RFM_INACTIVITY_DAYS = inactivity_days

    clean = _transactions()
    rfm = _rfm(clean)
    scored = _segments(_scores(rfm))
    invoices = _invoice_history(clean)
    snapshot = pd.Timestamp(clean["InvoiceDate"].max()).normalize()

    customers = int(len(scored))
    churned = int(scored["churned"].sum())
    churn_interval = wilson_interval(churned, customers)
    repeat_customers = int((scored["frequency"] >= 2).sum())
    retention = _repeat_retention(invoices)
    retention_90 = next((row for row in retention if row["window_days"] == 90), retention[-1])

    segments = _segment_table(scored)
    score_distribution = []
    total_revenue = float(scored["monetary"].sum())
    by_score = scored.groupby("rfm_score").agg(customers=("monetary", "size"), revenue=("monetary", "sum"))
    for score in range(3, 16):
        row = by_score.loc[score] if score in by_score.index else None
        score_distribution.append(
            {
                "rfm_score": score,
                "customers": int(row["customers"]) if row is not None else 0,
                "share_of_customers": float(row["customers"]) / customers if row is not None else 0.0,
                "revenue": float(row["revenue"]) if row is not None else 0.0,
                "share_of_revenue": float(row["revenue"]) / total_revenue if row is not None and total_revenue else 0.0,
            }
        )

    win_back = scored.loc[scored["churned"]].sort_values("monetary", ascending=False).head(top_n)
    win_back_list = [
        {
            "customer_id": int(customer_id),
            "recency_days": int(row.recency_days),
            "frequency": int(row.frequency),
            "monetary": float(row.monetary),
            "segment": str(row.segment),
        }
        for customer_id, row in win_back.iterrows()
    ]

    best_segment = segments[0] if segments else None
    one_time_share = 1 - repeat_customers / customers if customers else 0.0
    interpretation = (
        f"{customers:,} identified customers generated £{total_revenue:,.0f} of sales. "
        f"{churned:,} of them ({churn_interval['rate'] * 100:.1f}%) have not purchased in the last "
        f"{inactivity_days} days and are therefore counted as churned. Only "
        f"{retention_90['retention_rate'] * 100:.1f}% of customers place a second invoice within 90 days, and "
        f"{one_time_share * 100:.1f}% never return at all. The segment holding the most revenue is "
        f"'{best_segment['segment']}' ({best_segment['share_of_revenue'] * 100:.1f}% of revenue from "
        f"{best_segment['share_of_customers'] * 100:.1f}% of customers)."
        if best_segment
        else ""
    )

    payload = {
        "module": "retention-churn",
        "title": "Retention & Churn Analysis",
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "parameters": {"inactivity_days": inactivity_days, "top_n": top_n},
        "dataset": {
            "name": "Online Retail II",
            "kaggle": "https://www.kaggle.com/datasets/mashlyn/online-retail-ii-uci",
            "sales_lines_used": int(len(clean)),
            "customers": customers,
            "date_range": {
                "start": clean["InvoiceDate"].min().isoformat(),
                "end": clean["InvoiceDate"].max().isoformat(),
            },
            "notes": (
                "Cleaned to positive quantity and price, known Customer ID and no cancellations. "
                "A customer is one distinct Customer ID."
            ),
        },
        "summary": {
            "customers": customers,
            "active_customers": customers - churned,
            "churned_customers": churned,
            "churn_rate": churn_interval["rate"],
            "churn_ci_low": churn_interval["low"],
            "churn_ci_high": churn_interval["high"],
            "repeat_customers": repeat_customers,
            "one_time_customers": customers - repeat_customers,
            "one_time_share": one_time_share,
            "total_revenue": total_revenue,
            "median_recency_days": float(scored["recency_days"].median()),
            "median_frequency": float(scored["frequency"].median()),
            "median_monetary": float(scored["monetary"].median()),
        },
        "repeat_retention": retention,
        "cohorts": _cohorts(invoices, snapshot),
        "monthly_activity": _monthly_activity(invoices),
        "rfm_segments": segments,
        "rfm_score_distribution": score_distribution,
        "churn_by_value": _churn_by_value(scored),
        "win_back_list": win_back_list,
        "interpretation": interpretation,
        "methods": [
            {
                "analysis": "RFM scoring",
                "variables": "recency (days since last purchase), frequency (invoices), monetary (revenue)",
                "purpose": "Score each customer 1-5 on every dimension; 5 is always the best value.",
            },
            {
                "analysis": "Churn definition",
                "variables": f"recency_days > {inactivity_days}",
                "purpose": "Without a cancellation flag, inactivity is the only observable churn signal.",
            },
            {
                "measure": "Repeat retention",
                "definition": "share of customers whose second invoice falls inside the window after their first.",
            },
            {
                "measure": "Cohort retention",
                "definition": "the same 90-day repeat measure grouped by the quarter of the first purchase.",
            },
        ],
        "limitations": [
            "Online Retail II is a UK wholesaler; results are not representative of all e-commerce.",
            "Churn is inferred from inactivity, so a customer who is simply between purchases is counted as churned.",
            "Revenue uses the recorded line price and excludes returns and cancellations.",
        ],
    }
    return clean_numbers(payload, 4)


