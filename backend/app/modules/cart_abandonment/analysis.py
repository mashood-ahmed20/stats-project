"""Module 3 - Cart Abandonment (Retailrocket event log).

Retailrocket records ``view`` / ``addtocart`` / ``transaction`` events for the same
visitor and item but no price or cart contents.  A cart addition therefore counts
as *recovered* when the same visitor buys the same item within the matching
window, and as *abandoned* otherwise.  This is an item-level proxy: the dataset
cannot show whether other items in the basket were purchased.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import numpy as np
import pandas as pd

from ... import config
from ...data_loader import load_retailrocket_events
from ...errors import DatasetError
from ...stats_utils import clean_numbers, describe_numeric


def _event_frames() -> tuple[pd.DataFrame, pd.DataFrame]:
    """Cart events and transaction events, one row per logged event."""
    events = load_retailrocket_events()
    cart = events.loc[
        events["event"] == "addtocart", ["visitorid", "itemid", "timestamp"]
    ].reset_index(drop=True)
    transaction = events.loc[
        events["event"] == "transaction", ["visitorid", "itemid", "timestamp"]
    ].reset_index(drop=True)
    return cart, transaction


def _match(cart: pd.DataFrame, transaction: pd.DataFrame, window_hours: float) -> pd.DataFrame:
    """Attach the first purchase that follows each cart addition inside the window."""
    left = cart.sort_values("timestamp", kind="stable").reset_index(drop=True)
    right = transaction.sort_values("timestamp", kind="stable").reset_index(drop=True)
    right = right.assign(purchase_time=right["timestamp"])
    matched = pd.merge_asof(
        left,
        right,
        on="timestamp",
        by=["visitorid", "itemid"],
        direction="forward",
        tolerance=pd.Timedelta(hours=window_hours),
    )
    return matched


def _cart_intensity(matched: pd.DataFrame) -> list[dict[str, Any]]:
    """Abandonment split by how many items a visitor puts in the cart."""
    per_visitor = matched.groupby("visitorid").agg(
        cart_events=("itemid", "size"),
        recovered=("purchase_time", lambda values: int(values.notna().sum())),
    )
    buckets = [
        ("1 cart add", 1, 1),
        ("2 cart adds", 2, 2),
        ("3-5 cart adds", 3, 5),
        ("6-10 cart adds", 6, 10),
        ("11+ cart adds", 11, None),
    ]
    rows = []
    for label, low, high in buckets:
        if high is None:
            mask = per_visitor["cart_events"] >= low
        else:
            mask = per_visitor["cart_events"].between(low, high)
        subset = per_visitor.loc[mask]
        carts = int(subset["cart_events"].sum())
        recovered = int(subset["recovered"].sum())
        rows.append(
            {
                "bucket": label,
                "visitors": int(len(subset)),
                "cart_additions": carts,
                "recovered_carts": recovered,
                "abandoned_carts": carts - recovered,
                "abandonment_rate": (carts - recovered) / carts if carts else 0.0,
            }
        )
    return rows


def _top_items(matched: pd.DataFrame, min_cart_additions: int, limit: int) -> list[dict[str, Any]]:
    """Items whose cart additions most often stay unpurchased."""
    grouped = matched.groupby("itemid").agg(
        cart_additions=("visitorid", "size"),
        visitors=("visitorid", "nunique"),
        recovered=("purchase_time", lambda values: int(values.notna().sum())),
    )
    grouped["abandoned"] = grouped["cart_additions"] - grouped["recovered"]
    grouped["abandonment_rate"] = grouped["abandoned"] / grouped["cart_additions"]
    eligible = grouped.loc[grouped["cart_additions"] >= min_cart_additions]
    eligible = eligible.sort_values(
        ["abandonment_rate", "cart_additions"], ascending=[False, False]
    ).head(limit)
    rows = []
    for rank, (item_id, row) in enumerate(eligible.iterrows(), start=1):
        rows.append(
            {
                "rank": rank,
                "item_id": int(item_id),
                "cart_additions": int(row["cart_additions"]),
                "visitors": int(row["visitors"]),
                "recovered_carts": int(row["recovered"]),
                "abandoned_carts": int(row["abandoned"]),
                "abandonment_rate": float(row["abandonment_rate"]),
            }
        )
    return rows



def _purchases_without_cart(cart: pd.DataFrame, transaction: pd.DataFrame, window_hours: float) -> int:
    """Transactions with no cart addition for the same item in the preceding window."""
    left = transaction.sort_values("timestamp", kind="stable").reset_index(drop=True)
    right = cart.sort_values("timestamp", kind="stable").reset_index(drop=True)
    right = right.assign(cart_time=right["timestamp"])
    matched = pd.merge_asof(
        left,
        right,
        on="timestamp",
        by=["visitorid", "itemid"],
        direction="backward",
        tolerance=pd.Timedelta(hours=window_hours),
    )
    return int(matched["cart_time"].isna().sum())


def _session_summary(gap_minutes: float) -> dict[str, Any]:
    """Session-level view: how many cart sessions end without a purchase."""
    events = load_retailrocket_events()
    frame = events[["visitorid", "timestamp", "event"]].copy()
    frame = frame.sort_values(["visitorid", "timestamp"], kind="stable")
    gap_seconds = frame.groupby("visitorid")["timestamp"].diff().dt.total_seconds()
    new_session = gap_seconds.isna() | (gap_seconds > gap_minutes * 60)
    frame["session_id"] = new_session.groupby(frame["visitorid"]).cumsum()
    frame["has_cart"] = (frame["event"] == "addtocart").astype("int8")
    frame["has_purchase"] = (frame["event"] == "transaction").astype("int8")
    sessions = frame.groupby(["visitorid", "session_id"]).agg(
        carts=("has_cart", "sum"),
        purchases=("has_purchase", "sum"),
    )
    with_cart = sessions.loc[sessions["carts"] > 0]
    cart_sessions = int(len(with_cart))
    converted = int((with_cart["purchases"] > 0).sum())
    return {
        "definition": (
            "A session is a run of events from one visitor without an inactivity gap longer than "
            f"{int(gap_minutes)} minutes."
        ),
        "sessions_with_cart": cart_sessions,
        "cart_sessions_with_purchase": converted,
        "cart_sessions_without_purchase": cart_sessions - converted,
        "session_conversion_rate": converted / cart_sessions if cart_sessions else 0.0,
        "note": (
            "Session-level abandonment counts a cart session as abandoned when the visitor leaves without a "
            "transaction in that same session. Some of those visitors return and buy later, which is why the "
            "cart-level view above also measures recoveries inside the matching window."
        ),
    }


def run_analysis(
    window_hours: float = 24,
    min_cart_additions: int = 50,
    top_n: int = 15,
    gap_minutes: float | None = None,
) -> dict[str, Any]:
    """Quantify how much of the Retailrocket cart activity is abandoned."""
    window_hours = max(1.0, min(float(window_hours), 720.0))
    min_cart_additions = max(1, min(int(min_cart_additions), 5000))
    top_n = max(5, min(int(top_n), 50))
    gap_minutes = float(config.SESSION_GAP_MINUTES if gap_minutes is None else gap_minutes)
    gap_minutes = max(5.0, min(gap_minutes, 240.0))

    cart, transaction = _event_frames()
    if cart.empty:
        raise DatasetError("Retailrocket events.csv contains no addtocart events.")

    matched = _match(cart, transaction, window_hours)
    recovered_mask = matched["purchase_time"].notna()
    recovered = int(recovered_mask.sum())
    cart_additions = int(len(matched))
    abandoned = cart_additions - recovered

    delay = (
        matched.loc[recovered_mask, "purchase_time"] - matched.loc[recovered_mask, "timestamp"]
    ).dt.total_seconds() / 3600.0
    delay_summary = describe_numeric(delay)
    delay_quantiles = {
        "p50": float(np.percentile(delay, 50)) if delay.size else None,
        "p75": float(np.percentile(delay, 75)) if delay.size else None,
        "p90": float(np.percentile(delay, 90)) if delay.size else None,
    }

    intensity = _cart_intensity(matched)
    items = _top_items(matched, min_cart_additions, top_n)
    sessions = _session_summary(gap_minutes)
    purchases_without_cart = _purchases_without_cart(cart, transaction, window_hours)
    purchase_events = int(len(transaction))

    abandonment_rate = abandoned / cart_additions
    strongest = intensity[0] if intensity else None
    heaviest = intensity[-1] if intensity else None
    median_hours = delay_summary["median"]
    delay_text = f"{median_hours * 60:.0f} minutes" if median_hours is not None and median_hours < 1 else f"{median_hours:.2f} hours"
    interpretation = (
        f"{abandoned:,} of {cart_additions:,} cart additions ({abandonment_rate * 100:.1f}%) are not followed by a "
        f"purchase of the same item within {window_hours:g} hours, so they count as abandoned. "
        f"{recovered:,} carts ({recovered / cart_additions * 100:.1f}%) were recovered, and when a cart converts the "
        f"median recovery takes {delay_text}. Visitors who add a single item abandon "
        f"{strongest['abandonment_rate'] * 100:.1f}% of those carts, while visitors with 11 or more cart additions "
        f"abandon {heaviest['abandonment_rate'] * 100:.1f}% of them, so the largest recoverable loss sits with "
        "shoppers who signal intent once and then leave."
        if strongest and heaviest
        else ""
    )

    payload = {
        "module": "cart-abandonment",
        "title": "Cart Abandonment Analysis",
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "parameters": {
            "window_hours": window_hours,
            "min_cart_additions": min_cart_additions,
            "top_n": top_n,
            "session_gap_minutes": gap_minutes,
        },
        "dataset": {
            "name": "Retailrocket E-Commerce",
            "kaggle": "https://www.kaggle.com/retailrocket/ecommerce-dataset",
            "rows_used": int(len(cart) + len(transaction)),
            "cart_additions_logged": cart_additions,
            "transaction_events_logged": purchase_events,
            "notes": (
                "Event log without price, quantity or basket identifiers: a cart addition can only be linked to "
                "the purchase of the same item by the same visitor."
            ),
        },
        "overall": {
            "cart_additions": cart_additions,
            "visitors_with_cart": int(cart["visitorid"].nunique()),
            "items_carted": int(cart["itemid"].nunique()),
            "recovered_carts": recovered,
            "abandoned_carts": abandoned,
            "abandonment_rate": abandonment_rate,
            "recovery_rate": recovered / cart_additions,
            "matching_window_hours": window_hours,
        },
        "delay_to_purchase_hours": {
            "summary": delay_summary,
            "quantiles": delay_quantiles,
            "note": "Only cart additions that were followed by a purchase inside the window.",
        },
        "purchases": {
            "transaction_events": purchase_events,
            "purchases_without_cart_in_window": purchases_without_cart,
            "purchases_with_cart_in_window": purchase_events - purchases_without_cart,
            "share_without_cart": purchases_without_cart / purchase_events if purchase_events else 0.0,
            "note": (
                "Some purchases follow a cart addition for a different item, which is invisible without basket "
                "identifiers."
            ),
        },
        "cart_intensity": intensity,
        "top_abandoned_items": items,
        "sessions": sessions,
        "interpretation": interpretation.strip(),
        "methods": _methods(gap_minutes),
        "limitations": _LIMITATIONS,
    }
    return clean_numbers(payload, 4)


def _methods(gap_minutes: float) -> list[dict[str, Any]]:
    return [
        {
            "analysis": "Cart-to-purchase matching",
            "variables": "visitorid + itemid + timestamp from events.csv",
            "purpose": "Decide whether each addtocart event was followed by a transaction for the same item.",
        },
        {
            "measure": "Abandonment rate",
            "definition": (
                "cart additions with no matching transaction inside the window divided by all cart additions."
            ),
        },
        {
            "measure": "Recovery delay",
            "definition": "hours between the cart addition and the matching purchase, for recovered carts.",
        },
        {
            "measure": "Session abandonment",
            "definition": (
                f"cart sessions built with a {gap_minutes:g} minute inactivity gap that end without a transaction "
                "in the same session."
            ),
        },
    ]


_LIMITATIONS = [
    "Retailrocket has no cart or basket identifier and no prices, so monetary loss cannot be calculated.",
    "A cart addition for item A can be followed by a purchase of item B; that behaviour counts as abandonment for A.",
    "Recovery depends on the matching window: a longer window classifies more carts as recovered.",
]


