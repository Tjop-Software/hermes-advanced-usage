"""What is kept between readings of the Claude plan: the last one, a history of its limits, and
when the endpoint may next be asked.

The last reading doubles as the cache every Hermes process on the machine shares: whichever reads
the plan first spares the others the call, which matters because the endpoint allows very few.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

from . import clock

HISTORY_INTERVAL_SECONDS = 300
HISTORY_DAYS = 14


def _read_json(path: Path) -> dict | None:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return value if isinstance(value, dict) else None


def _write(path: Path, text: str) -> None:
    """Replaces a file in one step, so a reader never sees half of it. A failed write is dropped:
    a reading that could not be kept must not cost the reading itself."""
    scratch = path.with_name(f"{path.name}.{os.getpid()}.tmp")
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        scratch.write_text(text, encoding="utf-8")
        os.replace(scratch, path)
    except OSError:
        scratch.unlink(missing_ok=True)


def _points(path: Path) -> list[dict]:
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except OSError:
        return []
    points = []
    for line in lines:
        try:
            point = json.loads(line)
        except ValueError:
            continue
        if isinstance(point, dict) and isinstance(point.get("t"), int | float):
            points.append(point)
    return points


class Readings:
    def __init__(self, folder: Path):
        self._last = folder / "last_snapshot.json"
        self._history = folder / "history.jsonl"
        self._hold = folder / "hold.json"

    def last(self) -> dict | None:
        reading = _read_json(self._last)
        return reading if reading and isinstance(reading.get("limits"), list) else None

    def age(self, reading: dict | None) -> float:
        """Seconds since a reading was taken; infinite for none."""
        taken = clock.parse_iso((reading or {}).get("fetched_at"))
        return (clock.now() - taken).total_seconds() if taken else float("inf")

    def save(self, reading: dict) -> None:
        _write(self._last, json.dumps(reading))
        self._record(reading)

    def _record(self, reading: dict) -> None:
        """Adds a point to the history, at most one every five minutes, and drops points past 14 days."""
        at = clock.now().timestamp()
        points = _points(self._history)
        if points and at - points[-1]["t"] < HISTORY_INTERVAL_SECONDS:
            return
        kept = [point for point in points if point["t"] >= at - HISTORY_DAYS * 86400]
        kept.append(
            {"t": int(at), "l": {limit["key"]: limit["percent_precise"] for limit in reading["limits"]}}
        )
        _write(self._history, "".join(json.dumps(point) + "\n" for point in kept))

    def history(self, hours: int) -> dict:
        hours = max(1, min(hours, HISTORY_DAYS * 24))
        since = clock.now().timestamp() - hours * 3600
        return {"hours": hours, "points": [point for point in _points(self._history) if point["t"] >= since]}

    def held_until(self) -> float:
        """When the endpoint may be asked again after it refused for asking too often; 0 if it may now."""
        until = (_read_json(self._hold) or {}).get("until")
        return float(until) if isinstance(until, int | float) else 0.0

    def hold_off(self, seconds: float) -> None:
        _write(self._hold, json.dumps({"until": clock.now().timestamp() + seconds}))
