"""The card every source returns, and the pieces a card is made of."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from . import clock
from .tally import Group, Tally, by_tokens

WARNING_PERCENT = 75
CRITICAL_PERCENT = 90


def compact(number: Any) -> str:
    """1,234,567 as ``1.2M``."""
    try:
        value = float(number or 0)
    except (TypeError, ValueError):
        return "0"
    for size, suffix in ((1e9, "B"), (1e6, "M"), (1e3, "k")):
        if abs(value) >= size:
            return f"{value / size:.1f}{suffix}"
    return str(round(value))


def usd(amount: Any) -> str:
    try:
        value = float(amount or 0)
    except (TypeError, ValueError):
        return "$0.00"
    return f"${value:,.2f}" if value >= 0.01 or value == 0 else f"${value:.4f}"


def plural(count: float, noun: str) -> str:
    return f"{compact(count)} {noun}{'' if round(count) == 1 else 's'}"


def severity(percent: float | None) -> str:
    if percent is None or percent < WARNING_PERCENT:
        return "normal"
    return "critical" if percent >= CRITICAL_PERCENT else "warning"


def card(card_id: str, title: str, *, icon: str = "pulse", subtitle: str | None = None) -> dict:
    return {
        "id": card_id,
        "title": title,
        "subtitle": subtitle,
        "icon": icon,
        "status": "ok",
        "message": None,
        "stale": False,
        "fetched_at": clock.iso(clock.now()),
        "link": None,
        "meters": [],
        "stats": [],
        "details": [],
        "sections": [],
        "tabs": None,
    }


def unavailable(card_id: str, title: str, reason: str, *, icon: str = "pulse") -> dict:
    """A source that is not connected on this machine."""
    return {**card(card_id, title, icon=icon), "status": "unavailable", "message": reason}


def failed(card_id: str, title: str, reason: str, *, icon: str = "pulse") -> dict:
    """A source that is connected but could not be read."""
    return {**card(card_id, title, icon=icon), "status": "error", "message": reason}


def link(label: str, url: str) -> dict:
    return {"label": label, "url": url}


def meter(
    key: str,
    label: str,
    percent: float | None,
    *,
    resets_at: Any = None,
    detail: str | None = None,
    level: str | None = None,
    shown_percent: int | None = None,
) -> dict:
    """One limit. ``shown_percent`` is the source's own rounding, where it gives one."""
    precise = None if percent is None else max(0.0, min(100.0, float(percent)))
    reset = clock.iso(clock.parse_iso(resets_at))
    rounded = None if precise is None else round(precise)
    return {
        "key": key,
        "label": label,
        "percent": shown_percent if shown_percent is not None else rounded,
        "percent_precise": None if precise is None else round(precise, 2),
        "resets_at": reset,
        "resets_in_minutes": clock.minutes_until(reset),
        "detail": detail,
        "severity": level or severity(precise),
    }


def stat(label: str, value: str, hint: str | None = None) -> dict:
    return {"label": label, "value": value, "hint": hint}


def section(
    title: str,
    group: Group,
    value: Callable[[Tally], str],
    hint: Callable[[Tally], str | None] = lambda tally: None,
) -> dict | None:
    """A group as rows, largest first, each with its share of the group's tokens. None for an empty group."""
    if not group:
        return None
    total = sum(tally.tokens for tally in group.values())
    rows = [
        {
            "label": label,
            "value": value(tally),
            "hint": hint(tally),
            "share": round(tally.tokens / total * 100, 1) if total else 0,
        }
        for label, tally in by_tokens(group)
    ]
    return {"title": title, "rows": rows}
