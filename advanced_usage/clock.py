"""Time helpers. Instants are timezone-aware UTC; they cross the wire as ISO strings ending in ``Z``."""

from __future__ import annotations

from datetime import UTC, datetime, time, timedelta
from typing import Any


def now() -> datetime:
    return datetime.now(UTC)


def iso(moment: datetime | None) -> str | None:
    if moment is None:
        return None
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=UTC)
    return moment.astimezone(UTC).isoformat().replace("+00:00", "Z")


def parse_iso(value: Any) -> datetime | None:
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=UTC)
    if not isinstance(value, str) or not value:
        return None
    try:
        moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return moment if moment.tzinfo else moment.replace(tzinfo=UTC)


def minutes_until(value: Any, at: datetime | None = None) -> int | None:
    moment = parse_iso(value)
    return max(0, int((moment - (at or now())).total_seconds() // 60)) if moment else None


def local_midnight(days_ago: int = 0) -> datetime:
    """Midnight in the machine's timezone, ``days_ago`` days before today."""
    day = now().astimezone().date() - timedelta(days=days_ago)
    return datetime.combine(day, time.min).astimezone()
