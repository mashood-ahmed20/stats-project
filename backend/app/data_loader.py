"""Cached readers for the four public datasets used by the project.

Only the columns needed by the analysis modules are read, which keeps the large
Retailrocket and Instacart files manageable on a single laptop.  Every reader
raises :class:`DatasetError` with a readable message when a file or column is
missing, so the interface can show a clear error instead of a stack trace.
"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Iterable

import pandas as pd

from . import config
from .errors import DatasetError

RETAILROCKET_EVENT_COLUMNS = ["timestamp", "visitorid", "event", "itemid", "transactionid"]
SHOPPERS_COLUMNS = [
    "Administrative",
    "Administrative_Duration",
    "Informational",
    "Informational_Duration",
    "ProductRelated",
    "ProductRelated_Duration",
    "BounceRates",
    "ExitRates",
    "PageValues",
    "SpecialDay",
    "Month",
    "OperatingSystems",
    "Browser",
    "Region",
    "TrafficType",
    "VisitorType",
    "Weekend",
    "Revenue",
]


def read_header_columns(path: Path) -> list[str]:
    """Read only the header row of a CSV file."""
    if not path.exists():
        raise DatasetError(f"Dataset file not found: {path}")
    try:
        return list(pd.read_csv(path, nrows=0).columns)
    except Exception as exc:  # noqa: BLE001 - surface any reader problem as a dataset error
        raise DatasetError(f"Could not read the header of {path.name}: {exc}") from exc


def _require_file(path: Path) -> None:
    if not path.exists():
        raise DatasetError(
            f"Dataset file not found: {path}. "
            "Place the Kaggle CSV files in the Datasets folder described in README.md."
        )


def _require_columns(columns: Iterable[str], required: Iterable[str], name: str) -> None:
    missing = [column for column in required if column not in columns]
    if missing:
        raise DatasetError(f"{name} is missing the required column(s): {', '.join(missing)}.")


def _read_retailrocket_events(path: Path) -> pd.DataFrame:
    _require_file(path)
    try:
        frame = pd.read_csv(
            path,
            usecols=RETAILROCKET_EVENT_COLUMNS,
            dtype={
                "visitorid": "int64",
                "itemid": "int64",
                "event": "string",
                "transactionid": "Int64",
            },
        )
    except ValueError as exc:
        raise DatasetError(f"Retailrocket events.csv could not be read: {exc}") from exc
    _require_columns(frame.columns, RETAILROCKET_EVENT_COLUMNS, "Retailrocket events.csv")
    frame["event"] = frame["event"].astype(str).str.strip().str.lower()
    # Retailrocket timestamps are milliseconds since the Unix epoch.
    frame["timestamp"] = pd.to_datetime(frame["timestamp"], unit="ms")
    return frame


def _read_instacart_baskets(path: Path) -> pd.DataFrame:
    _require_file(path)
    try:
        frame = pd.read_csv(
            path,
            usecols=["order_id", "product_id"],
            dtype={"order_id": "int64", "product_id": "int64"},
        )
    except ValueError as exc:
        raise DatasetError(f"Instacart order_products__train.csv could not be read: {exc}") from exc
    _require_columns(frame.columns, ["order_id", "product_id"], "Instacart order_products__train.csv")
    return frame


def _read_instacart_orders(path: Path) -> pd.DataFrame:
    _require_file(path)
    try:
        frame = pd.read_csv(
            path,
            usecols=["order_id", "user_id", "eval_set"],
            dtype={"order_id": "int64", "user_id": "int64", "eval_set": "string"},
        )
    except ValueError as exc:
        raise DatasetError(f"Instacart orders.csv could not be read: {exc}") from exc
    _require_columns(frame.columns, ["order_id", "user_id", "eval_set"], "Instacart orders.csv")
    return frame


def _read_instacart_products(path: Path) -> pd.DataFrame:
    _require_file(path)
    try:
        frame = pd.read_csv(
            path,
            usecols=["product_id", "product_name"],
            dtype={"product_id": "int64", "product_name": "string"},
        )
    except ValueError as exc:
        raise DatasetError(f"Instacart products.csv could not be read: {exc}") from exc
    _require_columns(frame.columns, ["product_id", "product_name"], "Instacart products.csv")
    return frame

def _read_online_retail(path: Path) -> pd.DataFrame:
    _require_file(path)
    try:
        frame = pd.read_csv(
            path,
            usecols=["Invoice", "Quantity", "InvoiceDate", "Price", "Customer ID"],
            dtype={"Invoice": "string", "Quantity": "int64", "Price": "float64", "Customer ID": "float64"},
        )
    except ValueError as exc:
        raise DatasetError(f"Online Retail II could not be read: {exc}") from exc
    _require_columns(frame.columns, ["Invoice", "Quantity", "InvoiceDate", "Price", "Customer ID"], "Online Retail II")
    try:
        frame["InvoiceDate"] = pd.to_datetime(frame["InvoiceDate"], format="mixed", dayfirst=False)
    except (ValueError, TypeError) as exc:
        raise DatasetError(f"Online Retail II has an unreadable InvoiceDate column: {exc}") from exc
    return frame


def _read_online_shoppers(path: Path) -> pd.DataFrame:
    _require_file(path)
    try:
        frame = pd.read_csv(path)
    except Exception as exc:  # noqa: BLE001 - surface any reader problem as a dataset error
        raise DatasetError(f"Online Shoppers Purchasing Intention could not be read: {exc}") from exc
    _require_columns(frame.columns, SHOPPERS_COLUMNS, "Online Shoppers Purchasing Intention")
    return frame


@lru_cache(maxsize=1)
def load_retailrocket_events() -> pd.DataFrame:
    """Retailrocket events with a real datetime column (2.7M rows, ~1 second)."""
    return _read_retailrocket_events(config.RETAILROCKET_EVENTS)


@lru_cache(maxsize=1)
def load_instacart_baskets() -> pd.DataFrame:
    """The 131,209 labelled Instacart evaluation orders used as the basket sample."""
    return _read_instacart_baskets(config.INSTACART_ORDER_PRODUCTS_TRAIN)


@lru_cache(maxsize=1)
def load_instacart_orders() -> pd.DataFrame:
    """All Instacart orders, used for dataset context (prior + train + test)."""
    return _read_instacart_orders(config.INSTACART_ORDERS)


@lru_cache(maxsize=1)
def load_instacart_products() -> pd.DataFrame:
    return _read_instacart_products(config.INSTACART_PRODUCTS)


@lru_cache(maxsize=1)
def load_online_retail() -> pd.DataFrame:
    """Online Retail II transaction lines (1.07M rows, ~1 second)."""
    return _read_online_retail(config.ONLINE_RETAIL_II)


@lru_cache(maxsize=1)
def load_online_shoppers() -> pd.DataFrame:
    return _read_online_shoppers(config.ONLINE_SHOPPERS)


def clear_caches() -> None:
    """Drop cached DataFrames (used by tests after pointing at new files)."""
    for reader in (
        load_retailrocket_events,
        load_instacart_baskets,
        load_instacart_orders,
        load_instacart_products,
        load_online_retail,
        load_online_shoppers,
    ):
        reader.cache_clear()

DATASET_SPECS = [
    {
        "key": "retailrocket",
        "label": "Retailrocket E-Commerce",
        "kaggle": "https://www.kaggle.com/retailrocket/ecommerce-dataset",
        "used_by": ["Customer Behaviour Analytics", "Cart Abandonment Analysis"],
        "files": [
            {"path": config.RETAILROCKET_EVENTS, "columns": RETAILROCKET_EVENT_COLUMNS},
        ],
    },
    {
        "key": "instacart",
        "label": "Instacart Market Basket Analysis",
        "kaggle": "https://www.kaggle.com/competitions/instacart-market-basket-analysis/data",
        "used_by": ["Product Recommendations"],
        "files": [
            {"path": config.INSTACART_ORDER_PRODUCTS_TRAIN, "columns": ["order_id", "product_id"]},
            {"path": config.INSTACART_PRODUCTS, "columns": ["product_id", "product_name"]},
            {"path": config.INSTACART_ORDERS, "columns": ["order_id", "user_id", "eval_set"]},
        ],
    },
    {
        "key": "online_retail_ii",
        "label": "Online Retail II",
        "kaggle": "https://www.kaggle.com/datasets/mashlyn/online-retail-ii-uci",
        "used_by": ["Customer Retention and Churn"],
        "files": [
            {
                "path": config.ONLINE_RETAIL_II,
                "columns": ["Invoice", "Quantity", "InvoiceDate", "Price", "Customer ID"],
            },
        ],
    },
    {
        "key": "online_shoppers",
        "label": "Online Shoppers Purchasing Intention",
        "kaggle": "https://www.kaggle.com/datasets/imakash3011/online-shoppers-purchasing-intention",
        "used_by": ["Customer Behaviour Analytics", "Purchase Intention Prediction"],
        "files": [
            {"path": config.ONLINE_SHOPPERS, "columns": SHOPPERS_COLUMNS},
        ],
    },
]


def dataset_status() -> dict:
    """Check that every dataset file and required column is available."""
    datasets = []
    for spec in DATASET_SPECS:
        files = []
        for entry in spec["files"]:
            path: Path = entry["path"]
            info = {
                "file": path.name,
                "path": str(path),
                "exists": path.exists(),
                "size_mb": round(path.stat().st_size / (1024 * 1024), 2) if path.exists() else None,
                "columns_ok": False,
                "missing_columns": [],
                "error": None,
            }
            if path.exists():
                try:
                    columns = read_header_columns(path)
                    missing = [column for column in entry["columns"] if column not in columns]
                    info["columns_ok"] = not missing
                    info["missing_columns"] = missing
                    if missing:
                        info["error"] = f"Missing column(s): {', '.join(missing)}"
                except DatasetError as exc:
                    info["error"] = str(exc)
            else:
                info["error"] = f"File not found: {path}"
            files.append(info)
        datasets.append(
            {
                "key": spec["key"],
                "label": spec["label"],
                "kaggle": spec["kaggle"],
                "used_by": spec["used_by"],
                "ready": all(item["exists"] and item["columns_ok"] for item in files),
                "files": files,
            }
        )
    return {
        "data_dir": str(config.DATA_DIR),
        "all_ready": all(dataset["ready"] for dataset in datasets),
        "datasets": datasets,
    }


