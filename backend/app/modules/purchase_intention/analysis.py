"""Module 5 - Purchase Intention (logistic regression on Online Shoppers).

The Online Shoppers dataset labels every browsing session with ``Revenue`` (did the
session end in a purchase?).  The module fits an L2-regularised logistic regression,
reports how well the session signals separate buyers from non-buyers and which
signals carry the most weight.  ``PageValues`` is left out of the model: it is
recorded by the analytics tool after the visit and leaks the outcome.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import numpy as np
import pandas as pd
from sklearn.calibration import calibration_curve
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    brier_score_loss,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
    roc_curve,
)
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from ... import config
from ...data_loader import load_online_shoppers
from ...errors import DatasetError
from ...stats_utils import chi_square_test, clean_numbers, pearson_correlation

NUMERIC_FEATURES = [
    "Administrative",
    "Administrative_Duration",
    "Informational",
    "Informational_Duration",
    "ProductRelated",
    "ProductRelated_Duration",
    "BounceRates",
    "ExitRates",
    "SpecialDay",
]
CATEGORICAL_FEATURES = ["Month", "OperatingSystems", "Browser", "Region", "TrafficType", "VisitorType", "Weekend"]
EXCLUDED_FEATURES = {
    "PageValues": "recorded by the analytics tool after the session; using it would leak the outcome.",
}
TARGET = "Revenue"


def _preprocessor(numeric_features: list[str] | None = None) -> ColumnTransformer:
    """Median-impute + scale numeric features, mode-impute + one-hot encode categoricals."""
    numeric = Pipeline(
        [
            ("impute", SimpleImputer(strategy="median")),
            ("scale", StandardScaler()),
        ]
    )
    categorical = Pipeline(
        [
            ("impute", SimpleImputer(strategy="most_frequent")),
            ("encode", OneHotEncoder(handle_unknown="ignore")),
        ]
    )
    return ColumnTransformer(
        [
            ("numeric", numeric, numeric_features or NUMERIC_FEATURES),
            ("categorical", categorical, CATEGORICAL_FEATURES),
        ],
        verbose_feature_names_out=True,
    )


def _coefficient_rows(pipeline: Pipeline, limit: int) -> list[dict[str, Any]]:
    """Standardised coefficients: how a one-unit change shifts the log-odds."""
    names = list(pipeline.named_steps["prep"].get_feature_names_out())
    coefficients = pipeline.named_steps["model"].coef_[0]
    order = np.argsort(-np.abs(coefficients))[:limit]
    rows = []
    for rank, index in enumerate(order, start=1):
        name = names[index].replace("numeric__", "").replace("categorical__", "")
        value = float(coefficients[index])
        rows.append(
            {
                "rank": rank,
                "feature": name,
                "coefficient": value,
                "odds_ratio": float(np.exp(value)),
                "direction": "raises" if value > 0 else "lowers",
                "kind": "numeric" if names[index].startswith("numeric__") else "category",
            }
        )
    return rows


def _roc_points(probabilities: np.ndarray, target: np.ndarray, points: int = 40) -> list[dict[str, float]]:
    false_positive, true_positive, _ = roc_curve(target, probabilities)
    if len(false_positive) <= points:
        indexes = range(len(false_positive))
    else:
        indexes = np.unique(np.linspace(0, len(false_positive) - 1, points).round().astype(int))
    return [
        {"false_positive_rate": float(false_positive[i]), "true_positive_rate": float(true_positive[i])}
        for i in indexes
    ]


def _calibration_points(probabilities: np.ndarray, target: np.ndarray, bins: int = 10) -> list[dict[str, float]]:
    """Predicted probability vs the share of sessions that actually purchased."""
    observed, predicted = calibration_curve(target, probabilities, n_bins=bins, strategy="quantile")
    return [
        {"predicted": float(value), "observed": float(actual)}
        for value, actual in zip(predicted, observed)
    ]


def _driver_tests(frame: pd.DataFrame, limit: int = 15) -> list[dict[str, Any]]:
    """Chi-square association of every session signal with the purchase outcome."""
    rows = []
    for feature in NUMERIC_FEATURES:
        try:
            binned = pd.qcut(frame[feature], 4, duplicates="drop")
        except ValueError:
            continue
        table = pd.crosstab(binned, frame[TARGET])
        if table.shape[0] < 2 or table.shape[1] < 2:
            continue
        result = chi_square_test(table.to_numpy())
        rows.append(
            {
                "feature": feature,
                "variable": "quartile of the numeric value",
                "groups": int(table.shape[0]),
                **result,
            }
        )
    for feature in CATEGORICAL_FEATURES:
        table = pd.crosstab(frame[feature], frame[TARGET])
        if table.shape[0] < 2 or table.shape[1] < 2:
            continue
        result = chi_square_test(table.to_numpy())
        rows.append(
            {
                "feature": feature,
                "variable": "raw category",
                "groups": int(table.shape[0]),
                **result,
            }
        )
    rows.sort(key=lambda row: (row["cramers_v"] or 0.0), reverse=True)
    return rows[:limit]


def _profile_table(frame: pd.DataFrame) -> list[dict[str, Any]]:
    """Average session behaviour of buyers vs non-buyers, with a point-biserial correlation."""
    target = frame[TARGET].astype(int)
    rows = []
    for feature in NUMERIC_FEATURES:
        buyers = frame.loc[frame[TARGET], feature]
        non_buyers = frame.loc[~frame[TARGET], feature]
        correlation = pearson_correlation(frame[feature], target)
        rows.append(
            {
                "feature": feature,
                "buyer_mean": float(buyers.mean()),
                "non_buyer_mean": float(non_buyers.mean()),
                "difference": float(buyers.mean() - non_buyers.mean()),
                "correlation": correlation["r"] if correlation else None,
                "p_value": correlation["p_value"] if correlation else None,
            }
        )
    rows.sort(key=lambda row: abs(row["correlation"] or 0.0), reverse=True)
    return rows


def _leakage_check(frame: pd.DataFrame, target: pd.Series, test_size: float, regularization: float) -> float:
    """Refit with the post-session PageValues column to show how much leakage it adds."""
    numeric = NUMERIC_FEATURES + ["PageValues"]
    features = frame[numeric + CATEGORICAL_FEATURES]
    train_x, test_x, train_y, test_y = train_test_split(
        features,
        target,
        test_size=test_size,
        random_state=config.PREDICTION_RANDOM_STATE,
        stratify=target,
    )
    model = Pipeline(
        [
            ("prep", _preprocessor(numeric)),
            (
                "model",
                LogisticRegression(
                    max_iter=3000,
                    C=regularization,
                    solver="lbfgs",
                    random_state=config.PREDICTION_RANDOM_STATE,
                ),
            ),
        ]
    )
    model.fit(train_x, train_y)
    return float(roc_auc_score(test_y, model.predict_proba(test_x)[:, 1]))


def _sample_predictions(
    test_features: pd.DataFrame, probabilities: np.ndarray, actual: np.ndarray, limit: int = 12
) -> list[dict[str, Any]]:
    """A spread of real test sessions with their predicted purchase probability."""
    order = np.argsort(probabilities)
    picks = np.unique(np.linspace(0, len(order) - 1, limit).round().astype(int))
    rows = []
    for position in picks:
        row_index = int(order[position])
        record = test_features.iloc[row_index]
        rows.append(
            {
                "month": str(record["Month"]),
                "visitor_type": str(record["VisitorType"]),
                "product_related_pages": int(record["ProductRelated"]),
                "product_related_seconds": float(record["ProductRelated_Duration"]),
                "exit_rate": float(record["ExitRates"]),
                "bounce_rate": float(record["BounceRates"]),
                "predicted_probability": float(probabilities[row_index]),
                "actual_purchase": int(actual[row_index]),
            }
        )
    return rows


def _threshold_table(probabilities: np.ndarray, target: np.ndarray) -> list[dict[str, Any]]:
    """How precision and recall trade off as the targeting score changes."""
    rows = []
    for threshold in (0.2, 0.3, 0.4, 0.5, 0.6, 0.7):
        predicted = (probabilities >= threshold).astype(int)
        positives = int(predicted.sum())
        if positives == 0:
            continue
        rows.append(
            {
                "threshold": threshold,
                "sessions_targeted": positives,
                "share_targeted": positives / len(probabilities),
                "precision": float(precision_score(target, predicted, zero_division=0)),
                "recall": float(recall_score(target, predicted, zero_division=0)),
                "f1": float(f1_score(target, predicted, zero_division=0)),
            }
        )
    return rows


def run_analysis(
    test_size: float = 0.2,
    regularization: float = 1.0,
    top_features: int = 12,
) -> dict[str, Any]:
    """Fit a logistic regression that scores the purchase intention of a session."""
    test_size = max(0.1, min(float(test_size), 0.4))
    regularization = max(0.01, min(float(regularization), 10.0))
    top_features = max(5, min(int(top_features), 20))

    frame = load_online_shoppers()
    if frame.empty:
        raise DatasetError("Online Shoppers Purchasing Intention contains no rows.")
    frame = frame.copy()
    frame[TARGET] = frame[TARGET].astype(bool)

    target = frame[TARGET].astype(int)
    features = frame[NUMERIC_FEATURES + CATEGORICAL_FEATURES]
    train_features, test_features, train_target, test_target = train_test_split(
        features,
        target,
        test_size=test_size,
        random_state=config.PREDICTION_RANDOM_STATE,
        stratify=target,
    )

    pipeline = Pipeline(
        [
            ("prep", _preprocessor()),
            (
                "model",
                LogisticRegression(
                    max_iter=3000,
                    C=regularization,
                    solver="lbfgs",
                    random_state=config.PREDICTION_RANDOM_STATE,
                ),
            ),
        ]
    )
    pipeline.fit(train_features, train_target)
    probabilities = pipeline.predict_proba(test_features)[:, 1]
    actual = test_target.to_numpy()
    predicted = (probabilities >= 0.5).astype(int)

    matrix = confusion_matrix(actual, predicted, labels=[0, 1])
    true_negative, false_positive, false_negative, true_positive = (int(value) for value in matrix.ravel())
    base_rate = float(actual.mean())
    feature_names = list(pipeline.named_steps["prep"].get_feature_names_out())

    ranked = np.argsort(-probabilities)
    decile_size = max(1, int(round(len(probabilities) * 0.1)))
    decile_targets = actual[ranked[:decile_size]]
    decile_rate = float(decile_targets.mean())
    captured = float(decile_targets.sum() / actual.sum()) if actual.sum() else 0.0

    scores = cross_val_score(
        pipeline,
        features,
        target,
        scoring="roc_auc",
        cv=StratifiedKFold(n_splits=5, shuffle=True, random_state=config.PREDICTION_RANDOM_STATE),
        n_jobs=1,
    )

    metrics = {
        "roc_auc": float(roc_auc_score(actual, probabilities)),
        "accuracy": float(accuracy_score(actual, predicted)),
        "precision": float(precision_score(actual, predicted, zero_division=0)),
        "recall": float(recall_score(actual, predicted, zero_division=0)),
        "f1": float(f1_score(actual, predicted, zero_division=0)),
        "brier_score": float(brier_score_loss(actual, probabilities)),
        "baseline_accuracy": float(max(base_rate, 1 - base_rate)),
        "test_purchase_rate": base_rate,
        "threshold": 0.5,
    }
    coefficients = _coefficient_rows(pipeline, top_features)
    drivers = _driver_tests(frame, top_features)
    profile = _profile_table(frame)
    roc_points = _roc_points(probabilities, actual)
    calibration = _calibration_points(probabilities, actual)
    thresholds = _threshold_table(probabilities, actual)
    leaky_auc = _leakage_check(frame, target, test_size, regularization)
    samples = _sample_predictions(test_features, probabilities, actual)

    strongest = drivers[0] if drivers else None
    operating = next((row for row in thresholds if row["threshold"] == 0.2), None)
    interpretation = (
        f"The session signals rank buyers above non-buyers with a ROC AUC of {metrics['roc_auc']:.3f} "
        f"(5-fold cross-validated AUC {scores.mean():.3f} +/- {scores.std():.3f}). "
        f"Because only {base_rate * 100:.1f}% of sessions end in a purchase, plain accuracy is misleading: "
        f"the model's {metrics['accuracy'] * 100:.1f}% is no better than always predicting 'no purchase' "
        f"({metrics['baseline_accuracy'] * 100:.1f}%). At the 0.5 cut-off {metrics['precision'] * 100:.1f}% "
        f"of flagged sessions bought but only {metrics['recall'] * 100:.1f}% of purchases were caught"
        + (
            f"; lowering the cut-off to {operating['threshold']:.1f} targets "
            f"{operating['share_targeted'] * 100:.1f}% of sessions and catches "
            f"{operating['recall'] * 100:.1f}% of purchases at {operating['precision'] * 100:.1f}% precision."
            if operating
            else "."
        )
        + f" The 10% of sessions with the highest scores contain {captured * 100:.1f}% of purchases, "
        f"{decile_rate / base_rate:.2f} times the base rate. "
        + (
            f"The strongest single signal is '{strongest['feature']}' (Cramer's V {strongest['cramers_v']:.2f})."
            if strongest and strongest.get("cramers_v") is not None
            else ""
        )
    )

    payload = {
        "module": "purchase-intention",
        "title": "Purchase Intention Prediction",
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "parameters": {
            "test_size": test_size,
            "regularization_C": regularization,
            "top_features": top_features,
            "random_state": config.PREDICTION_RANDOM_STATE,
            "excluded_features": EXCLUDED_FEATURES,
        },
        "dataset": {
            "name": "Online Shoppers Purchasing Intention",
            "kaggle": "https://www.kaggle.com/datasets/imakash3011/online-shoppers-purchasing-intention",
            "rows_used": int(len(frame)),
            "features_used": int(len(feature_names)),
            "numeric_features": NUMERIC_FEATURES,
            "categorical_features": CATEGORICAL_FEATURES,
            "target": "Revenue (True = the session ended in a purchase)",
            "target_balance": float(target.mean()),
        },
        "split": {
            "train_sessions": int(len(train_target)),
            "test_sessions": int(len(test_target)),
            "train_purchase_rate": float(train_target.mean()),
            "test_purchase_rate": float(test_target.mean()),
        },
        "model": {
            "algorithm": "Logistic regression (L2 penalty, standardised numeric features, one-hot categories)",
            "regularization_C": regularization,
            "solver": "lbfgs",
            "max_iter": 3000,
        },
        "metrics": metrics,
        "confusion_matrix": {
            "true_negative": true_negative,
            "false_positive": false_positive,
            "false_negative": false_negative,
            "true_positive": true_positive,
            "note": "Counts on the held-out test sessions at the 0.5 probability cut-off.",
        },
        "cross_validation": {
            "folds": 5,
            "scoring": "roc_auc",
            "auc_mean": float(scores.mean()),
            "auc_std": float(scores.std()),
            "note": "Stratified 5-fold cross-validation on all sessions, refitting the whole pipeline per fold.",
        },
        "roc_curve": roc_points,
        "calibration": {
            "points": calibration,
            "note": "Each point compares the mean predicted probability with the observed purchase rate in that bin.",
        },
        "thresholds": thresholds,
        "top_decile": {
            "share_of_sessions": 0.1,
            "sessions": decile_size,
            "purchase_rate": decile_rate,
            "lift_vs_base_rate": decile_rate / base_rate if base_rate else None,
            "share_of_purchases_captured": captured,
        },
        "coefficients": coefficients,
        "drivers": drivers,
        "profile": profile,
        "sample_predictions": samples,
        "leakage_check": {
            "auc_without_page_values": metrics["roc_auc"],
            "auc_with_page_values": leaky_auc,
            "note": (
                "PageValues is a score the analytics tool writes after the visit ends. Adding it back to the same "
                "model and split raises the test AUC from "
                f"{metrics['roc_auc']:.3f} to {leaky_auc:.3f}, which is exactly the leakage that the first model "
                "avoids."
            ),
        },
        "interpretation": interpretation,
        "methods": [
            {
                "analysis": "Logistic regression",
                "variables": "all behavioural, traffic and visitor fields except PageValues",
                "purpose": (
                    "Estimate the probability that a session ends in a purchase and rank sessions by that "
                    "probability."
                ),
            },
            {
                "measure": "ROC AUC",
                "definition": (
                    "probability that a randomly chosen buying session gets a higher score than a randomly chosen "
                    "non-buying session (0.5 = no signal, 1.0 = perfect ranking)."
                ),
            },
            {
                "measure": "Precision / recall",
                "definition": (
                    "precision = share of flagged sessions that purchase; recall = share of purchases that the "
                    "model flags."
                ),
            },
            {
                "measure": "Brier score",
                "definition": "mean squared error of the predicted probabilities (lower is better); checks calibration.",
            },
            {
                "measure": "Coefficient",
                "definition": (
                    "change in log-odds per one-unit increase for numeric features (already standardised); "
                    "odds ratio = exp(coefficient)."
                ),
            },
        ],
        "limitations": [
            f"PageValues is excluded from the model because the analytics tool records it after the visit. Adding it "
            f"back would lift the test AUC to {leaky_auc:.3f} by leaking the outcome rather than predicting it.",
            "The dataset describes one retailer's sessions, so the coefficients are that retailer's behaviour, not a "
            "general law of e-commerce.",
            "A single stratified split is reported; cross-validated AUC is included as a stability check.",
            "The 0.5 cut-off is not a business rule: the threshold table shows the precision/recall trade-off.",
        ],
    }
    return clean_numbers(payload, 4)



