"""Errors that are reported to the interface as readable messages."""
from __future__ import annotations


class DatasetError(Exception):
    """A dataset file or required column is missing or unreadable."""
