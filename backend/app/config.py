"""Local paths and documented analysis defaults.

Datasets are read in place from the ``Datasets`` folder that sits next to the
``backend`` and ``frontend`` folders.  Set the ``ECOMMERCE_DATA_DIR`` environment
variable to point at a different folder (for example when the CSV files live on
another drive).
"""
from __future__ import annotations

import os
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = Path(os.environ.get("ECOMMERCE_DATA_DIR", PROJECT_ROOT / "Datasets")).resolve()

RETAILROCKET_DIR = DATA_DIR / "retailrocket"
INSTACART_DIR = DATA_DIR / "instacart"

RETAILROCKET_EVENTS = RETAILROCKET_DIR / "events.csv"
INSTACART_ORDERS = INSTACART_DIR / "orders.csv"
INSTACART_ORDER_PRODUCTS_TRAIN = INSTACART_DIR / "order_products__train.csv"
INSTACART_PRODUCTS = INSTACART_DIR / "products.csv"
ONLINE_RETAIL_II = DATA_DIR / "online_retail_II.csv"
ONLINE_SHOPPERS = DATA_DIR / "online_shoppers_intention.csv"

# --- Documented analysis defaults -------------------------------------------
# Module 1: a visit/session is a run of events by one visitor without a gap
# longer than this many minutes (Retailrocket has no explicit session id).
SESSION_GAP_MINUTES = 30

# Module 3: a cart-add event is treated as "matched" when the same visitor buys
# the same item within this many hours after the cart-add event.
CART_MATCH_WINDOW_HOURS = 24

# Module 4: customers whose last purchase is older than this many days are
# described as "possibly inactive" (never as confirmed churn).
RFM_INACTIVITY_DAYS = 90

# Module 2: association rules are mined on the labelled Instacart basket sample
# (order_products__train) using the most frequent products only, which keeps the
# calculation exact but small enough to run locally.
RECOMMENDATION_MAX_PRODUCTS = 1500
RECOMMENDATION_MIN_PAIR_COUNT = 20
RECOMMENDATION_MIN_SUPPORT = 0.001

# Module 5: reproducible train/test split for the logistic regression.
PREDICTION_TEST_SIZE = 0.2
PREDICTION_RANDOM_STATE = 42

CORS_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]
