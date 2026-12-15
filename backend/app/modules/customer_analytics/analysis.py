"""Module 1 - Customer Behaviour Analytics (Retailrocket + Online Shoppers)."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import numpy as np
import pandas as pd

from ...data_loader import load_online_shoppers, load_retailrocket_events
from ...errors import DatasetError
from ...stats_utils import (
    chi_square_test,
    clean_numbers,
    describe_numeric,
    pearson_correlation,
    wilson_interval,
)

EVENT_LABELS = {"view": "Product views", "addtocart": "Cart additions", "transaction": "Transactions"}
EVENT_INDEX = {"view": 0, "addtocart": 1, "transaction": 2}
SESSION_BUCKETS = [
    (1, 1, "1 event"),
    (2, 2, "2 events"),
    (3, 5, "3-5 events"),
    (6, 10, "6-10 events"),
    (11, 20, "11-20 events"),
    (21, None, "21+ events"),
]
SHOPPER_DESCRIPTIVE_FIELDS = [
    "Administrative",
    "Informational",
    "ProductRelated",
    "ProductRelated_Duration",
    "BounceRates",
    "ExitRates",
    "SpecialDay",
]


def _p_text(p_value: float) -> str:
    return "p < 0.001" if p_value < 0.001 else f"p = {p_value:.3f}"


def _with_sessions(events: pd.DataFrame, gap_minutes: int) -> pd.DataFrame:
    """Assign a session id per visitor using an inactivity gap rule."""
    ordered = events.sort_values(["visitorid", "timestamp"], kind="mergesort").reset_index(drop=True)
    gaps = ordered.groupby("visitorid", sort=False)["timestamp"].diff()
    new_session = gaps.isna() | (gaps > pd.Timedelta(minutes=gap_minutes))
    ordered["session_id"] = new_session.cumsum()
    return ordered


def _session_size_distribution(sizes: pd.Series) -> list[dict[str, Any]]:
    total = int(sizes.size)
    rows = []
    for low, high, label in SESSION_BUCKETS:
        if high is None:
            count = int((sizes >= low).sum())
        else:
            count = int(((sizes >= low) & (sizes <= high)).sum())
        rows.append({"bucket": label, "sessions": count, "share": (count / total) if total else None})
    return rows


def _retailrocket_section(events: pd.DataFrame, gap_minutes: int) -> dict[str, Any]:
    n_events = int(len(events))
    if n_events == 0:
        raise DatasetError("Retailrocket events.csv contains no rows.")

    counts = events["event"].value_counts()
    event_rows = [
        {
            "event": key,
            "label": label,
            "count": int(counts.get(key, 0)),
            "share": float(counts.get(key, 0)) / n_events,
        }
        for key, label in EVENT_LABELS.items()
    ]
    other = n_events - sum(row["count"] for row in event_rows)
    if other > 0:
        event_rows.append({"event": "other", "label": "Other events", "count": int(other), "share": other / n_events})

    sessions = _with_sessions(events, gap_minutes)

    events_per_visitor = sessions.groupby("visitorid", sort=False).size()
    sessions_per_visitor = sessions.groupby("visitorid", sort=False)["session_id"].nunique()
    events_per_session = sessions.groupby("session_id", sort=False).size()

    cart_by_session = (
        sessions.loc[sessions["event"] == "addtocart"]
        .groupby("session_id", sort=False)
        .size()
        .reindex(events_per_session.index, fill_value=0)
    )

    transaction_rows = sessions.loc[sessions["event"] == "transaction"]
    items_per_transaction = transaction_rows.groupby("transactionid").size()

    visitor_codes, unique_visitors = pd.factorize(events["visitorid"])
    event_codes = events["event"].map(EVENT_INDEX)
    known = event_codes.notna().to_numpy()
    presence = np.zeros((unique_visitors.size, 3), dtype=bool)
    presence[visitor_codes[known], event_codes.to_numpy()[known].astype(int)] = True

    viewers = int(presence[:, 0].sum())
    carters = int(presence[:, 1].sum())
    buyers = int(presence[:, 2].sum())
    viewed_and_carted = int((presence[:, 0] & presence[:, 1]).sum())
    all_three = int((presence[:, 0] & presence[:, 1] & presence[:, 2]).sum())

    def step(label: str, count: int, previous: int | None) -> dict[str, Any]:
        return {
            "step": label,
            "visitors": count,
            "share_of_all_visitors": count / unique_visitors.size if unique_visitors.size else None,
            "share_of_previous_step": (count / previous) if previous else None,
        }

    per_visitor = (
        sessions.groupby(["visitorid", "event"], observed=True)
        .size()
        .unstack(fill_value=0)
        .reindex(columns=["view", "addtocart", "transaction"], fill_value=0)
    )
    correlation = pearson_correlation(per_visitor["view"].to_numpy(), per_visitor["addtocart"].to_numpy())

    sessions_with_cart = int(sessions.loc[sessions["event"] == "addtocart", "session_id"].nunique())
    sessions_with_transaction = int(transaction_rows["session_id"].nunique())
    total_sessions = int(events_per_session.size)

    start = events["timestamp"].min()
    end = events["timestamp"].max()

    return {
        "totals": {
            "events": n_events,
            "unique_visitors": int(unique_visitors.size),
            "unique_items": int(events["itemid"].nunique()),
            "views": int(counts.get("view", 0)),
            "cart_additions": int(counts.get("addtocart", 0)),
            "transaction_events": int(counts.get("transaction", 0)),
            "distinct_transactions": int(transaction_rows["transactionid"].nunique()),
            "date_range": {
                "start": start.isoformat(sep=" ") if pd.notna(start) else None,
                "end": end.isoformat(sep=" ") if pd.notna(end) else None,
            },
        },
        "event_counts": event_rows,
        "visitor_funnel": {
            "steps": [
                step("Viewed a product", viewers, None),
                step("Viewed a product and added to cart", viewed_and_carted, viewers),
                step("Viewed, added to cart and purchased", all_three, viewed_and_carted),
            ],
            "visitors_with_view": viewers,
            "visitors_with_cart": carters,
            "visitors_with_transaction": buyers,
        },
        "sessions": {
            "definition": (
                f"A session is a run of events from the same visitor without an inactivity gap longer than "
                f"{gap_minutes} minutes. Retailrocket does not publish session identifiers, so this rule is our "
                f"documented proxy."
            ),
            "total_sessions": total_sessions,
            "sessions_with_cart": sessions_with_cart,
            "sessions_with_transaction": sessions_with_transaction,
            "sessions_with_cart_share": sessions_with_cart / total_sessions if total_sessions else None,
            "sessions_with_transaction_share": sessions_with_transaction / total_sessions if total_sessions else None,
            "events_per_session": describe_numeric(events_per_session.to_numpy()),
            "events_per_visitor": describe_numeric(events_per_visitor.to_numpy()),
            "sessions_per_visitor": describe_numeric(sessions_per_visitor.to_numpy()),
            "cart_additions_per_session": describe_numeric(cart_by_session.to_numpy()),
            "items_per_transaction": describe_numeric(items_per_transaction.to_numpy()),
            "size_distribution": _session_size_distribution(events_per_session),
            "visitors_in_correlation": int(len(per_visitor)),
        },
        "relationship": _relationship_section(per_visitor, correlation),
    }

def _relationship_section(per_visitor: pd.DataFrame, correlation: dict[str, Any] | None) -> dict[str, Any]:
    if correlation is None:
        interpretation = (
            "The correlation could not be calculated because there are too few visitors "
            "or one of the two measures has no variation."
        )
    else:
        significant = correlation["p_value"] < 0.05
        interpretation = (
            f"Across {int(len(per_visitor)):,} visitors, product views and cart additions have a Pearson "
            f"correlation of r = {correlation['r']:.3f} ({_p_text(correlation['p_value'])}). "
            + (
                "The association is statistically significant at the 5% level, but correlation shows only that "
                "the two behaviours move together - it does not prove that viewing causes cart additions."
                if significant
                else "The association is not statistically significant at the 5% level."
            )
        )
    return {
        "variables": "product views per visitor vs cart additions per visitor",
        "method": "Pearson correlation (two-sided test, alpha = 0.05)",
        "result": correlation,
        "interpretation": interpretation,
    }


def _shoppers_section() -> dict[str, Any]:
    shoppers = load_online_shoppers()
    if shoppers.empty:
        raise DatasetError("Online Shoppers Purchasing Intention contains no rows.")

    rows = int(len(shoppers))
    revenue = shoppers["Revenue"].astype(bool)
    purchase_summary = wilson_interval(int(revenue.sum()), rows)

    contingency = pd.crosstab(shoppers["VisitorType"].astype(str), revenue)
    test = chi_square_test(contingency.to_numpy())

    visitor_rates = []
    positive_column = True if True in contingency.columns else None
    for visitor_type, row in contingency.iterrows():
        sessions = int(row.sum())
        purchases = int(row[positive_column]) if positive_column is not None else 0
        interval = wilson_interval(purchases, sessions)
        visitor_rates.append(
            {
                "visitor_type": str(visitor_type),
                "sessions": sessions,
                "purchases": purchases,
                "purchase_rate": interval["rate"],
                "ci_low": interval["low"],
                "ci_high": interval["high"],
            }
        )
    visitor_rates.sort(key=lambda item: item["purchase_rate"] or 0.0, reverse=True)

    significant = test["p_value"] < 0.05
    interpretation = (
        f"Visitor type vs purchase outcome: chi-square = {test['chi2']:.1f} with {test['dof']} degree(s) of "
        f"freedom, {_p_text(test['p_value'])}, Cramer's V = {test['cramers_v']:.3f} (n = {rows:,}). "
        + (
            "There is a statistically significant association between visitor type and purchase at the 5% level; "
            "the effect size shows how strong that association is."
            if significant
            else "There is no statistically significant association between visitor type and purchase at the 5% level."
        )
    )

    descriptive = [
        {"field": field, **describe_numeric(shoppers[field].to_numpy())}
        for field in SHOPPER_DESCRIPTIVE_FIELDS
        if field in shoppers.columns
    ]

    return {
        "rows": rows,
        "purchase_rate": purchase_summary,
        "visitor_type_rates": visitor_rates,
        "chi_square": {**test, "variables": "VisitorType (New / Returning / Other) vs Revenue (purchase)", "interpretation": interpretation},
        "descriptive": descriptive,
        "monthly_sessions": [
            {
                "month": str(month),
                "sessions": int(group["Revenue"].size),
                "purchase_rate": float(group["Revenue"].astype(bool).mean()),
            }
            for month, group in shoppers.groupby("Month", sort=False)
        ],
    }




def run_analysis(session_gap_minutes: int = 30) -> dict[str, Any]:
    """Run the full Module 1 analysis and return a JSON-serialisable payload."""
    gap = max(5, min(int(session_gap_minutes), 240))
    events = load_retailrocket_events()
    retailrocket = _retailrocket_section(events, gap)
    online_shoppers = _shoppers_section()

    payload = {
        "module": "customer-behaviour",
        "title": "Customer Behaviour Analytics",
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "parameters": {"session_gap_minutes": gap},
        "datasets": [
            {
                "name": "Retailrocket E-Commerce",
                "kaggle": "https://www.kaggle.com/retailrocket/ecommerce-dataset",
                "rows_used": retailrocket["totals"]["events"],
                "columns_used": ["timestamp", "visitorid", "event", "itemid", "transactionid"],
                "notes": "Event log of one retailer (views, cart additions, transactions).",
            },
            {
                "name": "Online Shoppers Purchasing Intention",
                "kaggle": "https://www.kaggle.com/datasets/imakash3011/online-shoppers-purchasing-intention",
                "rows_used": online_shoppers["rows"],
                "columns_used": ["VisitorType", "Revenue", "Month", *SHOPPER_DESCRIPTIVE_FIELDS],
                "notes": "One row per browsing session from a different retailer; analysed separately.",
            },
        ],
        "retailrocket": retailrocket,
        "online_shoppers": online_shoppers,
        "methods": [
            {
                "analysis": "Event counts and shares",
                "variables": "event type (view, addtocart, transaction)",
                "purpose": "Describe how much browsing happens before and during a purchase.",
            },
            {
                "analysis": "Session construction",
                "variables": "visitorid, timestamp",
                "purpose": (
                    "Retailrocket has no session id, so sessions are approximated with an inactivity gap. "
                    "Session counts then allow per-session comparisons."
                ),
            },
            {
                "analysis": "Descriptive statistics",
                "variables": "events per session, events per visitor, cart additions per session, items per transaction",
                "purpose": "Summarise typical activity with mean, median and sample standard deviation.",
            },
            {
                "analysis": "Visitor funnel (proxy)",
                "variables": "visitors with view, with view + cart, with view + cart + transaction",
                "purpose": "Show how the browsing audience narrows towards purchase.",
            },
            {
                "analysis": "Pearson correlation",
                "variables": "product views per visitor, cart additions per visitor",
                "purpose": "Test whether two numeric behaviour measures move together.",
            },
            {
                "analysis": "Purchase rate with 95% Wilson interval",
                "variables": "Revenue (Online Shoppers)",
                "purpose": "Report the purchase rate with uncertainty from the sample size.",
            },
            {
                "analysis": "Chi-square test of independence",
                "variables": "VisitorType vs Revenue (Online Shoppers)",
                "purpose": "Test whether purchase outcome depends on visitor type, with Cramer's V as effect size.",
            },
        ],
        "limitations": [
            "Retailrocket does not record a checkout step, so the visitor funnel is a behavioural proxy based on event order.",
            "Sessions are derived from a documented inactivity gap because Retailrocket has no session identifier.",
            "Retailrocket and Online Shoppers describe different retailers and are never merged; each result is reported per dataset.",
            "A correlation shows co-movement only and is not evidence of causation.",
        ],
    }
    return clean_numbers(payload, 4)

