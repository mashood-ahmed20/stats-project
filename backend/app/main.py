"""FastAPI application exposing the five analysis modules.

Run locally with::

    cd backend
    uvicorn app.main:app --reload --port 8000

All analysis endpoints are plain ``GET`` requests with query parameters so a run
is reproducible from the URL and can be replayed from the browser history.
"""
from __future__ import annotations

import logging
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from . import config
from .data_loader import dataset_status
from .errors import DatasetError
from .modules import (
    cart_abandonment,
    customer_analytics,
    purchase_intention,
    recommendations,
    retention_churn,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger("ecommerce.analysis")

app = FastAPI(
    title="E-Commerce Customer Behaviour Intelligence API",
    version="1.0.0",
    description=(
        "Five statistical analyses over four public e-commerce datasets. "
        "Every endpoint reads the CSV files in the local Datasets folder on demand, "
        "so results always come from the real data."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET"],
    allow_headers=["*"],
)


def _run(module: Any, **parameters: Any) -> dict[str, Any]:
    """Call a module and translate data problems into readable HTTP errors."""
    try:
        return module.run_analysis(**parameters)
    except DatasetError as exc:
        logger.warning("Dataset problem: %s", exc)
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except ValueError as exc:
        logger.warning("Invalid analysis input: %s", exc)
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/health", tags=["System"], summary="Liveness probe")
def health() -> dict[str, str]:
    return {"status": "ok", "version": app.version}


@app.get("/api/datasets/status", tags=["System"], summary="Are the Kaggle files ready?")
def datasets() -> dict[str, Any]:
    return dataset_status()


@app.get("/", tags=["System"], summary="API index")
def index() -> dict[str, Any]:
    return {
        "name": app.title,
        "version": app.version,
        "docs": "/docs",
        "datasets": "/api/datasets/status",
        "analyses": [
            "/api/analysis/customer-behaviour",
            "/api/analysis/product-recommendations",
            "/api/analysis/cart-abandonment",
            "/api/analysis/retention-churn",
            "/api/analysis/purchase-intention",
        ],
    }


@app.get(
    "/api/analysis/customer-behaviour",
    tags=["Module 1 - Customer Behaviour Analytics"],
    summary="Funnel, session engagement, chi-square tests and correlations",
)
def customer_behaviour(
    session_gap_minutes: int = Query(
        config.SESSION_GAP_MINUTES,
        ge=5,
        le=240,
        description="Gap in minutes that starts a new session for the same visitor.",
    ),
) -> dict[str, Any]:
    return _run(customer_analytics, session_gap_minutes=session_gap_minutes)


@app.get(
    "/api/analysis/product-recommendations",
    tags=["Module 2 - Product Recommendations"],
    summary="Market-basket association rules (support, confidence, lift)",
)
def product_recommendations(
    max_products: int = Query(
        config.RECOMMENDATION_MAX_PRODUCTS,
        ge=100,
        le=5000,
        description="Most frequent products kept in the basket matrix.",
    ),
    min_pair_count: int = Query(
        config.RECOMMENDATION_MIN_PAIR_COUNT,
        ge=1,
        le=5000,
        description="Minimum number of baskets in which a pair must co-occur.",
    ),
    min_support: float = Query(
        config.RECOMMENDATION_MIN_SUPPORT,
        ge=0.0,
        le=0.5,
        description="Minimum support (share of baskets) for a reported rule.",
    ),
    top_n: int = Query(15, ge=5, le=50, description="Number of rules and products returned."),
) -> dict[str, Any]:
    return _run(
        recommendations,
        max_products=max_products,
        min_pair_count=min_pair_count,
        min_support=min_support,
        top_n=top_n,
    )


@app.get(
    "/api/analysis/cart-abandonment",
    tags=["Module 3 - Cart Abandonment Analysis"],
    summary="Cart-add to purchase matching, abandonment rate and recovery delay",
)
def cart_abandonment_route(
    window_hours: int = Query(
        config.CART_MATCH_WINDOW_HOURS,
        ge=1,
        le=720,
        description="Hours after a cart-add event in which a matching purchase counts as recovered.",
    ),
    min_cart_additions: int = Query(
        10, ge=1, le=5000, description="Minimum cart-add events for an item to enter the top list."
    ),
    top_n: int = Query(15, ge=5, le=50, description="Number of top abandoned items returned."),
) -> dict[str, Any]:
    return _run(
        cart_abandonment,
        window_hours=window_hours,
        min_cart_additions=min_cart_additions,
        top_n=top_n,
    )


@app.get(
    "/api/analysis/retention-churn",
    tags=["Module 4 - Retention and Churn"],
    summary="RFM segments, retention curves and churn by customer value",
)
def retention_churn_route(
    inactivity_days: int = Query(
        config.RFM_INACTIVITY_DAYS,
        ge=30,
        le=365,
        description="Days without a purchase after which a customer is counted as inactive (churned).",
    ),
    top_n: int = Query(10, ge=5, le=25, description="Number of customers or items in top lists."),
) -> dict[str, Any]:
    return _run(retention_churn, inactivity_days=inactivity_days, top_n=top_n)


@app.get(
    "/api/analysis/purchase-intention",
    tags=["Module 5 - Purchase Intention Prediction"],
    summary="Logistic regression scoring the probability that a session purchases",
)
def purchase_intention_route(
    test_size: float = Query(0.2, ge=0.1, le=0.4, description="Share of sessions held out for testing."),
    regularization: float = Query(
        1.0, ge=0.01, le=10.0, description="Inverse L2 regularisation strength (C)."
    ),
    top_features: int = Query(12, ge=5, le=20, description="Number of features shown in rankings."),
) -> dict[str, Any]:
    return _run(
        purchase_intention,
        test_size=test_size,
        regularization=regularization,
        top_features=top_features,
    )


@app.get(
    "/api/recommendations/search",
    tags=["Module 2 - Product Recommendations"],
    summary="Search Instacart product names",
)
def recommendation_search(
    q: str = Query(..., min_length=1, max_length=60, description="Product name fragment."),
    limit: int = Query(10, ge=1, le=50),
) -> dict[str, Any]:
    try:
        matches = recommendations.search_products(q, limit=limit)
    except DatasetError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return {"query": q, "results": matches}


@app.get(
    "/api/recommendations/related",
    tags=["Module 2 - Product Recommendations"],
    summary="Products frequently bought with one product",
)
def recommendation_related(
    product_id: int = Query(..., ge=1, description="Instacart product_id."),
    max_products: int = Query(config.RECOMMENDATION_MAX_PRODUCTS, ge=100, le=5000),
    min_pair_count: int = Query(config.RECOMMENDATION_MIN_PAIR_COUNT, ge=1, le=500),
    limit: int = Query(10, ge=1, le=50),
) -> dict[str, Any]:
    try:
        return recommendations.related_products(
            product_id,
            max_products=max_products,
            min_pair_count=min_pair_count,
            limit=limit,
        )
    except DatasetError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
