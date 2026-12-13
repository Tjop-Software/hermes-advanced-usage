"""What Hermes itself used, read from every profile's session store (``state.db``, opened read-only).

Hermes records use per session and model with the times of the first and last call, not per call.
A record is therefore spread evenly over its span: a session that ran from 23:00 to 01:00 counts half
for each day. That makes every figure for a window an estimate, but one that puts a long session's
use where it happened instead of where the session began.
"""

from __future__ import annotations

import sqlite3
import threading
import time
from contextlib import closing
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

from . import clock, paths
from .tally import Group, Tally, add_to

CACHE_SECONDS = 60
DAYS_KEPT = 31
ANTHROPIC_API = "api.anthropic.com"

_TOKENS = "{0}input_tokens + {0}output_tokens + {0}cache_read_tokens + {0}cache_write_tokens"
_COST = "COALESCE({0}actual_cost_usd, {0}estimated_cost_usd, 0)"
_FIELDS = "{0}model, {0}billing_provider, {0}billing_base_url, {0}api_call_count, " + ", ".join(
    f"{{0}}{kind}" for kind in ("input_tokens", "output_tokens", "cache_read_tokens", "cache_write_tokens")
)

# A use record often carries no cost of its own. Its session does, so a session whose records are
# all unpriced has its cost shared among them by tokens.
_USE_RECORDS = f"""
    SELECT use.session_id, session.source, {_FIELDS.format("use.")},
           CASE WHEN whole.cost > 0 THEN {_COST.format("use.")}
                WHEN whole.tokens > 0
                THEN {_COST.format("session.")} * ({_TOKENS.format("use.")}) / whole.tokens
                ELSE 0 END,
           use.first_seen, use.last_seen
    FROM session_model_usage AS use
    JOIN (SELECT session_id, SUM({_TOKENS.format("")}) AS tokens, SUM({_COST.format("")}) AS cost
          FROM session_model_usage GROUP BY session_id) AS whole ON whole.session_id = use.session_id
    LEFT JOIN sessions AS session ON session.id = use.session_id
    WHERE use.last_seen >= :since
"""
_SESSIONS = f"""
    SELECT session.id, session.source, {_FIELDS.format("session.")}, {_COST.format("session.")},
           session.started_at, COALESCE(session.ended_at, session.started_at)
    FROM sessions AS session
    WHERE COALESCE(session.ended_at, session.started_at) >= :since
"""
_WITHOUT_USE_RECORDS = " AND session.id NOT IN (SELECT session_id FROM session_model_usage)"


@dataclass(frozen=True)
class Record:
    """Use of one model in one session, between its first and its last call."""

    profile: str
    session: str
    surface: str
    model: str
    provider: str
    on_claude_plan: bool
    first: float
    last: float
    used: Tally

    def share(self, start: float, end: float) -> float:
        """The part of this record, from 0 to 1, that falls between ``start`` and ``end``."""
        span = self.last - self.first
        if span <= 0:
            return 1.0 if start <= self.last < end else 0.0
        return max(0.0, min(self.last, end) - max(self.first, start)) / span


@dataclass
class Window:
    """Use between two instants: the total, and the same split four ways."""

    total: Tally = field(default_factory=Tally)
    sessions: set = field(default_factory=set)
    by_profile: Group = field(default_factory=dict)
    by_model: Group = field(default_factory=dict)
    by_surface: Group = field(default_factory=dict)
    by_provider: Group = field(default_factory=dict)


_cache: tuple[float, Path, list[Record]] | None = None
_lock = threading.Lock()


def _record(profile: str, row: tuple) -> Record:
    session, surface, model, provider, base_url, calls, *tokens, cost, first, last = row
    last = float(last or first or 0)
    return Record(
        profile=profile,
        session=f"{profile}:{session}",
        surface=surface or "unknown",
        model=str(model or "unknown").split("/")[-1],
        provider=provider or "unknown",
        on_claude_plan=provider == "anthropic" and ANTHROPIC_API in (base_url or ""),
        first=float(first or last),
        last=last,
        used=Tally(calls or 0, *(count or 0 for count in tokens), cost=cost or 0),
    )


def _read(database: Path, since: float) -> list[tuple]:
    """A profile's use records, plus its sessions that have none. A store from before Hermes kept
    use records gives its sessions alone."""
    connection = sqlite3.connect(f"{database.resolve().as_uri()}?mode=ro", uri=True, timeout=5)
    with closing(connection):
        try:
            rows = connection.execute(_USE_RECORDS, {"since": since}).fetchall()
        except sqlite3.OperationalError:
            return connection.execute(_SESSIONS, {"since": since}).fetchall()
        return rows + connection.execute(_SESSIONS + _WITHOUT_USE_RECORDS, {"since": since}).fetchall()


def records() -> list[Record]:
    """Every record of the last month, from all profiles. Read at most once a minute."""
    global _cache
    root = paths.hermes_root()
    with _lock:
        if _cache and _cache[1] == root and time.monotonic() - _cache[0] < CACHE_SECONDS:
            return _cache[2]
        databases = paths.profile_databases()
        since = clock.local_midnight(DAYS_KEPT).timestamp()
        found, unreadable = [], 0
        for profile, database in databases:
            try:
                found += [_record(profile, row) for row in _read(database, since)]
            except sqlite3.Error:
                unreadable += 1
        if databases and unreadable == len(databases):
            raise sqlite3.OperationalError("no session store could be read")
        _cache = (time.monotonic(), root, found)
        return found


def forget() -> None:
    """Drops what was read, so the next call reads the stores again."""
    global _cache
    with _lock:
        _cache = None


def window(used: list[Record], start: datetime, end: datetime | None = None) -> Window:
    """What ``used`` adds up to from ``start`` up to ``end``, or from ``start`` on."""
    begins, ends = start.timestamp(), end.timestamp() if end else float("inf")
    result = Window()
    for record in used:
        share = record.share(begins, ends)
        if share <= 0 or not (record.used.calls or record.used.tokens):
            continue
        result.sessions.add(record.session)
        result.total.add(record.used, share)
        add_to(result.by_profile, record.profile, record.used, share)
        add_to(result.by_model, record.model, record.used, share)
        add_to(result.by_surface, record.surface, record.used, share)
        add_to(result.by_provider, record.provider, record.used, share)
    return result


def daily(used: list[Record], days: int) -> list[dict]:
    """Tokens, cost and calls for each of the last ``days`` local days, oldest first."""
    series = []
    for days_ago in range(days - 1, -1, -1):
        start, end = clock.local_midnight(days_ago), clock.local_midnight(days_ago - 1)
        day = window(used, start, end).total
        series.append(
            {
                "date": start.date().isoformat(),
                "tokens": round(day.tokens),
                "cost": round(day.cost, 4),
                "calls": round(day.calls),
            }
        )
    return series
