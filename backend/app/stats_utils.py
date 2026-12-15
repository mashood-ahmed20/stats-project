"""Small statistical helpers shared by the five analysis modules.

Each function returns plain Python values so the result can be serialised as
JSON and displayed without extra formatting on the frontend.
"""
from __future__ import annotations

import math
from typing import Any, Sequence

import numpy as np
from scipy import stats

Z_95 = 1.959963984540054


def clean_numbers(value: Any, ndigits: int = 4) -> Any:
    """Recursively convert numpy scalars and round floats for readable JSON."""
    if isinstance(value, dict):
        return {key: clean_numbers(item, ndigits) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [clean_numbers(item, ndigits) for item in value]
    if isinstance(value, (np.bool_, bool)):
        return bool(value)
    if isinstance(value, np.integer):
        return int(value)
    if isinstance(value, (np.floating, float)):
        number = float(value)
        if math.isnan(number) or math.isinf(number):
            return None
        return round(number, ndigits)
    return value


def describe_numeric(values: Sequence[float] | np.ndarray) -> dict[str, Any]:
    """Mean, median and sample standard deviation of a numeric series."""
    array = np.asarray(values, dtype=float)
    array = array[np.isfinite(array)]
    n = int(array.size)
    if n == 0:
        return {"n": 0, "mean": None, "median": None, "std": None, "min": None, "max": None}
    return {
        "n": n,
        "mean": float(array.mean()),
        "median": float(np.median(array)),
        "std": float(array.std(ddof=1)) if n > 1 else 0.0,
        "min": float(array.min()),
        "max": float(array.max()),
    }


def wilson_interval(successes: int, n: int, z: float = Z_95) -> dict[str, Any]:
    """95% Wilson score interval for a proportion (no normal approximation issues)."""
    if n <= 0:
        return {"successes": 0, "n": 0, "rate": None, "low": None, "high": None}
    p = successes / n
    denominator = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / denominator
    margin = (z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / denominator
    return {
        "successes": int(successes),
        "n": int(n),
        "rate": float(p),
        "low": float(max(0.0, centre - margin)),
        "high": float(min(1.0, centre + margin)),
    }


def pearson_correlation(x: Sequence[float], y: Sequence[float]) -> dict[str, Any] | None:
    """Pearson r with a two-sided p-value, using only complete pairs."""
    xa = np.asarray(x, dtype=float)
    ya = np.asarray(y, dtype=float)
    if xa.size != ya.size:
        raise ValueError("x and y must have the same length")
    mask = np.isfinite(xa) & np.isfinite(ya)
    xa, ya = xa[mask], ya[mask]
    if xa.size < 3 or xa.std() == 0 or ya.std() == 0:
        return None
    result = stats.pearsonr(xa, ya)
    return {
        "r": float(result.statistic),
        "p_value": float(result.pvalue),
        "n": int(xa.size),
    }


def chi_square_test(table: Sequence[Sequence[float]]) -> dict[str, Any]:
    """Chi-square test of independence plus Cramer's V effect size."""
    array = np.asarray(table, dtype=float)
    if array.ndim != 2 or array.shape[0] < 2 or array.shape[1] < 2:
        raise ValueError("chi-square table must be at least 2x2")
    chi2, p_value, dof, expected = stats.chi2_contingency(array)
    n = float(array.sum())
    smallest = float(min(array.shape) - 1)
    cramers_v = math.sqrt(chi2 / (n * smallest)) if n > 0 and smallest > 0 else None
    return {
        "chi2": float(chi2),
        "p_value": float(p_value),
        "dof": int(dof),
        "n": int(n),
        "cramers_v": cramers_v,
        "min_expected_count": float(expected.min()),
    }
