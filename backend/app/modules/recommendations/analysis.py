"""Module 2 - Product Recommendations (Instacart market-basket analysis).

Each Instacart order is treated as one basket.  Support, confidence and lift are
calculated from exact co-occurrence counts over the labelled evaluation basket
sample (``order_products__train``).  To keep the calculation fast and small
enough for a laptop, only the most frequent products are kept; the share of
basket rows that the filter keeps is reported to the interface.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

import numpy as np
import pandas as pd
from scipy import sparse

from ...data_loader import (
    load_instacart_baskets,
    load_instacart_orders,
    load_instacart_products,
)
from ...errors import DatasetError
from ...stats_utils import clean_numbers


@dataclass
class BasketModel:
    order_ids: np.ndarray
    product_ids: np.ndarray
    product_names: dict[int, str]
    pair_counts: np.ndarray
    item_counts: np.ndarray
    coverage: float
    basket_rows: int


_MODEL_CACHE: dict[tuple[int], BasketModel] = {}


def _build_model(max_products: int) -> BasketModel:
    """Binary order x product matrix per product filter, then exact co-occurrence counts."""
    key = (int(max_products),)
    cached = _MODEL_CACHE.get(key)
    if cached is not None:
        return cached

    baskets = load_instacart_baskets()
    if baskets.empty:
        raise DatasetError("Instacart order_products__train.csv contains no rows.")

    frequency = baskets["product_id"].value_counts()
    kept = frequency.head(max_products)
    product_ids = kept.index.to_numpy()
    coverage = float(baskets["product_id"].isin(kept.index).mean())

    position = {int(product_id): index for index, product_id in enumerate(product_ids)}
    order_codes, order_ids = pd.factorize(baskets["order_id"])
    subset = baskets.loc[baskets["product_id"].isin(position)]
    rows = order_codes[subset.index.to_numpy()]
    columns = subset["product_id"].map(position).to_numpy()

    matrix = sparse.csr_matrix(
        (np.ones(rows.size, dtype=np.int32), (rows, columns)),
        shape=(order_ids.size, product_ids.size),
    )
    matrix.sum_duplicates()
    matrix.data[:] = 1  # one basket can only contain a product once
    pair_counts = (matrix.T @ matrix).toarray().astype(np.int64)
    item_counts = np.diag(pair_counts).copy()

    product_frame = load_instacart_products().set_index("product_id")
    product_names = {
        int(product_id): str(product_frame["product_name"].get(product_id, f"Product {int(product_id)}"))
        for product_id in product_ids
    }

    model = BasketModel(
        order_ids=order_ids,
        product_ids=product_ids,
        product_names=product_names,
        pair_counts=pair_counts,
        item_counts=item_counts,
        coverage=coverage,
        basket_rows=int(len(baskets)),
    )
    _MODEL_CACHE.clear()
    _MODEL_CACHE[key] = model
    return model


def _pair_metrics(model: BasketModel, min_pair_count: int, min_support: float) -> dict[str, Any]:
    """All product pairs that pass the thresholds, with support/confidence/lift."""
    orders = int(model.order_ids.size)
    counts = model.item_counts.astype(float)
    pairs = model.pair_counts
    upper = np.triu(np.ones(pairs.shape, dtype=bool), k=1)
    mask = upper & (pairs >= min_pair_count) & ((pairs / orders) >= min_support)
    indexes = np.argwhere(mask)
    if indexes.size == 0:
        return {"evaluated_pairs": 0}
    left, right = indexes[:, 0], indexes[:, 1]
    pair_count = pairs[left, right].astype(float)
    support = pair_count / orders
    confidence = pair_count / counts[left]
    lift = confidence / (counts[right] / orders)
    return {
        "left": left,
        "right": right,
        "pair_count": pair_count,
        "support": support,
        "confidence": confidence,
        "lift": lift,
        "evaluated_pairs": int(indexes.shape[0]),
    }


def _pair_rows(model: BasketModel, metrics: dict[str, Any], top_n: int) -> list[dict[str, Any]]:
    if metrics.get("evaluated_pairs", 0) == 0:
        return []
    left, right, lift = metrics["left"], metrics["right"], metrics["lift"]
    order = np.lexsort((right, left, -lift))[:top_n]
    rows = []
    for rank, position in enumerate(order, start=1):
        left_index = int(left[position])
        right_index = int(right[position])
        left_id = int(model.product_ids[left_index])
        right_id = int(model.product_ids[right_index])
        rows.append(
            {
                "rank": rank,
                "product_a_id": left_id,
                "product_a_name": model.product_names.get(left_id, f"Product {left_id}"),
                "product_b_id": right_id,
                "product_b_name": model.product_names.get(right_id, f"Product {right_id}"),
                "baskets_with_pair": int(metrics["pair_count"][position]),
                "support": float(metrics["support"][position]),
                "confidence": float(metrics["confidence"][position]),
                "lift": float(metrics["lift"][position]),
                "baskets_with_product_a": int(model.item_counts[left_index]),
                "baskets_with_product_b": int(model.item_counts[right_index]),
            }
        )
    return rows


def related_products(
    product_id: int,
    max_products: int = 1500,
    min_pair_count: int = 20,
    limit: int = 6,
) -> dict[str, Any]:
    """Products most strongly associated with one selected product."""
    model = _build_model(max_products)
    matches = np.where(model.product_ids == int(product_id))[0]
    if matches.size == 0:
        return {
            "product_id": int(product_id),
            "product_name": None,
            "in_sample": False,
            "message": (
                f"Product {product_id} is not among the {int(model.product_ids.size)} most frequently purchased "
                "products used for association mining, so no related products can be calculated for it."
            ),
            "related": [],
        }

    index = int(matches[0])
    orders = int(model.order_ids.size)
    counts = model.item_counts.astype(float)
    co_counts = model.pair_counts[index].astype(float)
    candidates = np.arange(co_counts.size)
    indexes = candidates[(candidates != index) & (co_counts >= min_pair_count)]
    if indexes.size == 0:
        return {
            "product_id": int(product_id),
            "product_name": model.product_names.get(int(product_id)),
            "in_sample": True,
            "message": "No other product reaches the minimum co-occurrence count with this item.",
            "related": [],
        }

    confidence = co_counts[indexes] / counts[index]
    lift = confidence / (counts[indexes] / orders)
    order = np.lexsort((indexes, -lift))[:limit]
    related = []
    for rank, position in enumerate(order, start=1):
        other = int(indexes[position])
        other_id = int(model.product_ids[other])
        related.append(
            {
                "rank": rank,
                "product_id": other_id,
                "product_name": model.product_names.get(other_id, f"Product {other_id}"),
                "baskets_with_both": int(co_counts[other]),
                "confidence": float(confidence[position]),
                "lift": float(lift[position]),
                "baskets_with_product": int(model.item_counts[other]),
            }
        )
    return {
        "product_id": int(product_id),
        "product_name": model.product_names.get(int(product_id)),
        "in_sample": True,
        "message": (
            f"Related products ranked by lift, using pairs that appear together in at least "
            f"{min_pair_count} baskets."
        ),
        "related": related,
    }


def search_products(query: str, limit: int = 12) -> list[dict[str, Any]]:
    """Find Instacart products by name fragment or product id."""
    products = load_instacart_products()
    text = (query or "").strip()
    if text.isdigit():
        matches = products.loc[products["product_id"] == int(text)]
    elif text:
        matches = products.loc[products["product_name"].str.contains(text, case=False, regex=False, na=False)]
    else:
        matches = products.loc[products["product_name"].str.contains("milk", case=False, regex=False, na=False)]
    matches = matches.head(limit)
    return [
        {"product_id": int(row.product_id), "product_name": str(row.product_name)}
        for row in matches.itertuples(index=False)
    ]



def _interpretation(rows: list[dict[str, Any]], orders: int) -> str:
    if not rows:
        return (
            "No product pair reaches the selected thresholds. Lower the minimum basket count or the minimum "
            "support and run the analysis again."
        )
    best = rows[0]
    return (
        f"Strongest pair: '{best['product_a_name']}' and '{best['product_b_name']}'. "
        f"Support = {best['support'] * 100:.2f}% means {best['baskets_with_pair']:,} of the {orders:,} sampled "
        f"baskets contain both products. Confidence = {best['confidence'] * 100:.2f}% means "
        f"{best['confidence'] * 100:.2f}% of baskets that contain '{best['product_a_name']}' also contain "
        f"'{best['product_b_name']}'. Lift = {best['lift']:.2f} means the pair appears {best['lift']:.2f} times "
        "more often than we would expect if the two products were bought independently."
    )


def run_analysis(
    max_products: int = 1500,
    min_pair_count: int = 20,
    min_support: float = 0.001,
    top_n: int = 20,
) -> dict[str, Any]:
    """Mine association rules for the strongest Instacart product pairs."""
    max_products = max(100, min(int(max_products), 5000))
    min_pair_count = max(1, min(int(min_pair_count), 5000))
    min_support = max(0.0, min(float(min_support), 0.5))
    top_n = max(5, min(int(top_n), 50))

    model = _build_model(max_products)
    metrics = _pair_metrics(model, min_pair_count, min_support)
    rows = _pair_rows(model, metrics, top_n)
    orders = int(model.order_ids.size)

    all_orders = load_instacart_orders()
    eval_counts = {str(key): int(value) for key, value in all_orders["eval_set"].value_counts().items()}

    payload = {
        "module": "product-recommendations",
        "title": "Product Recommendations",
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "parameters": {
            "max_products": max_products,
            "min_pair_count": min_pair_count,
            "min_support": min_support,
            "top_n": top_n,
        },
        "dataset": {
            "name": "Instacart Market Basket Analysis",
            "kaggle": "https://www.kaggle.com/competitions/instacart-market-basket-analysis/data",
            "orders_in_dataset": int(len(all_orders)),
            "users_in_dataset": int(all_orders["user_id"].nunique()),
            "eval_set_orders": eval_counts,
            "baskets_used": orders,
            "basket_rows_used": model.basket_rows,
            "mean_items_per_basket": model.basket_rows / orders,
        },
        "sample": {
            "basket_source": "order_products__train.csv (the labelled evaluation orders)",
            "products_considered": int(model.product_ids.size),
            "basket_row_coverage": model.coverage,
            "note": (
                "Only the most frequently purchased products are kept so the exact pair counts fit in memory. "
                "The coverage value is the share of sampled basket rows that those products represent."
            ),
        },
        "pairs_evaluated": int(metrics.get("evaluated_pairs", 0)),
        "top_pairs": rows,
        "pair_interpretation": _interpretation(rows, orders),
        "methods": [
            {
                "analysis": "Market-basket association rules (pairs)",
                "variables": "product_id co-occurrence inside each Instacart order",
                "purpose": "Find products that are bought together more often than chance would suggest.",
            },
            {
                "measure": "Support",
                "definition": "share of sampled baskets that contain both products (pair count / baskets).",
            },
            {
                "measure": "Confidence (A -> B)",
                "definition": "share of baskets containing product A that also contain product B.",
            },
            {
                "measure": "Lift (A -> B)",
                "definition": (
                    "confidence divided by the overall share of baskets containing B. A lift above 1 means the "
                    "products appear together more often than independence would predict."
                ),
            },
        ],
        "limitations": [
            "Co-occurrence is an association, not proof that one product causes the purchase of the other.",
            "The analysis uses the labelled evaluation orders and the most frequent products only; the retained "
            "share of basket rows is reported above.",
            "Only product pairs are mined (no larger itemsets), which keeps the results explainable.",
        ],
    }
    return clean_numbers(payload, 4)

