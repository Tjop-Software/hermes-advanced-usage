"""Shared helpers for card building."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Optional


def now() -> datetime:
    return datetime.now(timezone.utc)


def iso(dt: Optional[datetime]) -> Optional[str]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def parse_iso(value: Any) -> Optional[datetime]:
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    if not isinstance(value, str) or not value:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def severity(percent: Optional[float]) -> str:
    if percent is None:
        return "normal"
    return "critical" if percent >= 90 else "warning" if percent >= 75 else "normal"


def minutes_until(value: Any) -> Optional[int]:
    dt = parse_iso(value)
    return max(0, int((dt - now()).total_seconds() // 60)) if dt else None


def meter(key: str, label: str, percent: Optional[float], resets_at: Any = None, detail: Optional[str] = None,
          sev: Optional[str] = None, display_percent: Optional[int] = None) -> dict:
    p = None if percent is None else max(0.0, min(100.0, float(percent)))
    reset = iso(parse_iso(resets_at)) if resets_at else None
    return {
        "key": key,
        "label": label,
        "percent": display_percent if display_percent is not None else (None if p is None else int(round(p))),
        "percent_precise": None if p is None else round(p, 2),
        "resets_at": reset,
        "resets_in_minutes": minutes_until(reset),
        "detail": detail,
        "severity": sev or severity(p),
    }


def compact(n: Any) -> str:
    try:
        n = float(n or 0)
    except (TypeError, ValueError):
        return "0"
    for size, suffix in ((1e9, "B"), (1e6, "M"), (1e3, "k")):
        if abs(n) >= size:
            return f"{n / size:.1f}{suffix}"
    return str(int(n))


def usd(n: Any) -> str:
    try:
        n = float(n or 0)
    except (TypeError, ValueError):
        return "$0.00"
    return f"${n:,.2f}" if n >= 0.01 or n == 0 else f"${n:.4f}"


def card(id: str, title: str, *, icon: str = "pulse", subtitle: Optional[str] = None) -> dict:
    return {
        "id": id, "title": title, "subtitle": subtitle, "icon": icon,
        "status": "ok", "message": None, "stale": False, "fetched_at": iso(now()), "link": None,
        "meters": [], "stats": [], "details": [], "sections": [], "tabs": None, "sparkline": None,
    }


def unavailable(id: str, title: str, reason: str, *, icon: str = "pulse") -> dict:
    out = card(id, title, icon=icon)
    out.update(status="unavailable", message=reason)
    return out
