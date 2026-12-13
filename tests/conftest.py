from __future__ import annotations

import sys
from datetime import datetime, timedelta
from pathlib import Path

import pytest

PLUGIN = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(PLUGIN), str(PLUGIN / "tests")]

from machine import Anthropic, Machine  # noqa: E402

import advanced_usage  # noqa: E402
from advanced_usage import claude_plan, clock, hermes_usage, registry, transcripts  # noqa: E402

NOON = datetime(2026, 3, 10, 12).astimezone()
SECOND, MINUTE, HOUR, DAY = timedelta(seconds=1), timedelta(minutes=1), timedelta(hours=1), timedelta(days=1)


class Clock:
    """The time the package sees, which a test moves forward by hand."""

    def __init__(self):
        self.now = NOON

    def __call__(self) -> datetime:
        return self.now

    def advance(self, by: timedelta) -> None:
        self.now += by


@pytest.fixture
def at(monkeypatch) -> Clock:
    """Noon on a fixed day, local time."""
    frozen = Clock()
    monkeypatch.setattr(clock, "now", frozen)
    return frozen


@pytest.fixture
def machine(tmp_path, monkeypatch, at) -> Machine:
    """An empty machine: no profiles, no sign-ins, nothing cached from an earlier test."""
    built = Machine(tmp_path)
    monkeypatch.setenv("HERMES_HOME", str(built.hermes))
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(built.claude))
    registry._cards.clear()
    transcripts._parsed.clear()
    hermes_usage.forget()
    return built


@pytest.fixture
def anthropic(monkeypatch) -> Anthropic:
    """Anthropic's endpoints, answering with a 5-hour limit at 40% and a weekly one at 60%."""
    service = Anthropic(
        usage={
            "limits": [
                {
                    "kind": "session",
                    "group": "session",
                    "percent": 40,
                    "resets_at": (NOON + 3 * HOUR).isoformat(),
                },
                {
                    "kind": "weekly_all",
                    "group": "weekly",
                    "percent": 60,
                    "resets_at": (NOON + 2 * DAY).isoformat(),
                },
            ]
        }
    )
    monkeypatch.setattr(claude_plan, "_get", service.get)
    return service


@pytest.fixture
def usage():
    return advanced_usage
