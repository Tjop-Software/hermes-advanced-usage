"""What Claude Code itself used, read from its session transcripts (``~/.claude/projects/**/*.jsonl``)."""

from __future__ import annotations

import json
import os
import threading
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from . import clock, paths
from .tally import Group, Tally, add_to

SOURCE_LABEL = "Claude Code"


@dataclass(frozen=True)
class Reply:
    """One assistant reply and what it used."""

    id: str
    at: float
    model: str
    used: Tally


_parsed: dict[str, tuple[float, int, list[Reply]]] = {}
_lock = threading.Lock()


def _transcripts(root: Path) -> Iterator[str]:
    """Every transcript under ``root``. Windows needs the extended-length prefix: Claude Code's
    folder names push subagent transcripts past MAX_PATH, where a plain walk skips them silently."""
    base = os.path.abspath(root)
    if os.name == "nt" and not base.startswith("\\\\?\\"):
        base = "\\\\?\\" + base
    for folder, _, names in os.walk(base):
        yield from (os.path.join(folder, name) for name in names if name.endswith(".jsonl"))


def _reply(line: str) -> Reply | None:
    if '"usage"' not in line or '"assistant"' not in line:
        return None
    try:
        record = json.loads(line)
    except ValueError:
        return None
    message = record.get("message") if isinstance(record, dict) else None
    if record.get("type") != "assistant" or not isinstance(message, dict):
        return None
    usage, at = message.get("usage"), clock.parse_iso(record.get("timestamp"))
    model = message.get("model") or "unknown"
    if not isinstance(usage, dict) or at is None or model == "<synthetic>":
        return None
    return Reply(
        id=f"{message.get('id')}:{record.get('requestId')}",
        at=at.timestamp(),
        model=model,
        used=Tally(
            calls=1,
            input_tokens=int(usage.get("input_tokens") or 0),
            output_tokens=int(usage.get("output_tokens") or 0),
            cache_read_tokens=int(usage.get("cache_read_input_tokens") or 0),
            cache_write_tokens=int(usage.get("cache_creation_input_tokens") or 0),
        ),
    )


def _replies_in(path: str) -> list[Reply]:
    try:
        with open(path, encoding="utf-8", errors="replace") as transcript:
            return [reply for reply in map(_reply, transcript) if reply]
    except OSError:
        return []


def _recent_replies(since: float) -> list[Reply]:
    """Replies from every transcript written to since ``since``. A transcript is parsed again only
    when it has changed; one reply stored in several transcripts counts once."""
    root = paths.claude_dir() / "projects"
    current: dict[str, tuple[float, int, list[Reply]]] = {}
    for path in _transcripts(root) if root.is_dir() else ():
        try:
            status = os.stat(path)
        except OSError:
            continue
        if status.st_mtime < since:
            continue
        known = _parsed.get(path)
        unchanged = known and known[:2] == (status.st_mtime, status.st_size)
        current[path] = known if unchanged else (status.st_mtime, status.st_size, _replies_in(path))
    _parsed.clear()
    _parsed.update(current)
    unique = {reply.id: reply for _, _, replies in current.values() for reply in replies}
    return list(unique.values())


def activity(windows: dict[str, datetime]) -> dict[str, tuple[Tally, Group]]:
    """For each window, Claude Code's use since it began: the total, and the same by model."""
    starts = {name: start.timestamp() for name, start in windows.items()}
    used: dict[str, tuple[Tally, Group]] = {name: (Tally(), {}) for name in windows}
    with _lock:
        replies = _recent_replies(min(starts.values()))
    for reply in replies:
        for name, start in starts.items():
            if reply.at >= start:
                total, by_model = used[name]
                total.add(reply.used)
                add_to(by_model, reply.model, reply.used)
    return used
