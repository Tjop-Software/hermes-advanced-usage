"""Write what the preview page shows: a made-up machine, read by the real backend.

python tests/preview/fixture.py

The machine has a Claude Max plan part-way through its week, a small team of Hermes profiles with a
month of sessions, Claude Code transcripts, and Codex and Nous Portal accounts. Nothing is read
from this computer and nothing is sent anywhere, so the README screenshots hold no real figures.
"""

from __future__ import annotations

import json
import math
import os
import random
import sys
import tempfile
import types
from datetime import datetime, timedelta
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parents[1]), str(HERE.parent)]

from machine import ANTHROPIC, Anthropic, Machine  # noqa: E402

import advanced_usage  # noqa: E402
from advanced_usage import claude_plan, clock, paths  # noqa: E402

NOW = datetime.now().astimezone()
MINUTE, HOUR, DAY = timedelta(minutes=1), timedelta(hours=1), timedelta(days=1)
NOUS = ("nous", "https://inference-api.nousresearch.com/v1")

SESSION_RESET = NOW + 110 * MINUTE
WEEK_RESET = NOW + 2 * DAY + 9 * HOUR
LIMITS = {"session": 64.0, "weekly_all": 82.0, "weekly_scoped": 31.0}
HISTORY_DAYS = 14
HISTORY_STEP = 5 * MINUTE

# profile, sessions a day, share of them delegated, models with their weights
TEAM = (
    ("default", 3, 0.0, {"claude-mythos-5-2": 3, "claude-opus-5-5": 2}),
    ("harbour-hq", 9, 0.7, {"claude-opus-5-5": 6, "claude-sonnet-5-5": 3}),
    ("harbour-dev", 5, 0.2, {"claude-opus-5-5": 4, "claude-haiku-5-5": 1}),
    ("harbour-qa", 3, 0.1, {"claude-sonnet-5-5": 3, "gemma-4-27b": 2}),
    ("harbour-ux", 2, 0.0, {"claude-sonnet-5-5": 1}),
)
# dollars per million tokens: input, output, cache read, cache write
PRICES = {
    "claude-mythos-5-2": (15, 75, 1.5, 18.75),
    "claude-opus-5-5": (5, 25, 0.5, 6.25),
    "claude-sonnet-5-5": (3, 15, 0.3, 3.75),
    "claude-haiku-5-5": (1, 5, 0.1, 1.25),
    "gemma-4-27b": (0.1, 0.3, 0.0, 0.0),
}


def usage_answer() -> dict:
    weekly = {"group": "weekly", "resets_at": WEEK_RESET.isoformat()}
    return {
        "limits": [
            {
                "kind": "session",
                "group": "session",
                "percent": LIMITS["session"],
                "resets_at": SESSION_RESET.isoformat(),
            },
            {**weekly, "kind": "weekly_all", "percent": LIMITS["weekly_all"], "severity": "warning"},
            {
                **weekly,
                "kind": "weekly_scoped",
                "percent": LIMITS["weekly_scoped"],
                "scope": {"model": {"display_name": "Fable"}},
            },
        ],
        "weekly_scoped_shares": [
            {"limit_index": 2, "used_percent_of_weekly": 16, "allowance_percent_of_weekly": 50}
        ],
        "seven_day_breakdown": {
            "rows": [
                {"display_name": "Claude Code", "percent": 91, "percent_of_limit": 75},
                {"display_name": "Chat", "percent": 9, "percent_of_limit": 7},
            ]
        },
    }


def write_sessions(machine: Machine, dice: random.Random) -> None:
    """A month of sessions for every profile, busier on weekdays and growing towards today."""
    for profile, per_day, delegated, models in TEAM:
        store = machine.profile(profile)
        for days_ago in range(34, -1, -1):
            day = NOW - days_ago * DAY
            growth = 0.35 + 0.65 * (1 - days_ago / 34)
            quiet = 0.25 if day.weekday() >= 5 else 1.0
            for index in range(round(per_day * growth * quiet + dice.random() * 0.8)):
                start = day - dice.random() * 11 * HOUR
                end = min(NOW, start + dice.uniform(4, 150) * MINUTE)
                model = dice.choices(list(models), weights=list(models.values()))[0]
                calls = dice.randint(6, 140)
                tokens = (
                    calls * 40,
                    calls * dice.randint(600, 1800),
                    calls * dice.randint(40, 190) * 1000,
                    calls * 4000,
                )
                cost = sum(count * price for count, price in zip(tokens, PRICES[model], strict=True)) / 1e6
                route = NOUS if model.startswith("gemma") else ANTHROPIC
                session = f"{profile}-{days_ago}-{index}"
                source = (
                    "subagent"
                    if dice.random() < delegated
                    else dice.choice(["local", "local", "gui", "cron"])
                )
                store.session(session, start, end, source=source, model=model, route=route, cost=cost)
                store.use(session, start, end, model=model, route=route, calls=calls, tokens=tokens)


def write_transcripts(machine: Machine, dice: random.Random) -> None:
    replies = [
        {
            "id": f"reply-{index}",
            "at": NOW - dice.random() * 4 * DAY,
            "model": dice.choice(["claude-opus-5-5", "claude-opus-5-5", "claude-sonnet-5-5"]),
            "tokens": (30, dice.randint(400, 2600), dice.randint(40, 160) * 1000, 3000),
        }
        for index in range(260)
    ]
    machine.transcript("harbour-app/session.jsonl", sorted(replies, key=lambda reply: reply["at"]))


def write_history(dice: random.Random) -> None:
    """Fourteen days of readings: the 5-hour limit climbing and resetting, the weekly ones building
    up to today's figures, with the gaps of a machine that sleeps at night."""
    week_start = WEEK_RESET - 7 * DAY
    points = []
    at = NOW - HISTORY_DAYS * DAY
    while at <= NOW:
        asleep = at.hour < 6 or (at.hour == 13 and at.day % 3 == 0)
        if not asleep:
            into_week = ((at - week_start) % (7 * DAY)) / (7 * DAY)
            this_week = at >= week_start
            weekly = (LIMITS["weekly_all"] if this_week else 94.0) * min(
                1.0, into_week / (0.66 if this_week else 1.0)
            )
            into_session = ((at - (SESSION_RESET - 5 * HOUR)) % (5 * HOUR)) / (5 * HOUR)
            busy = 0.35 + 0.65 * abs(math.sin(at.timestamp() / 40_000))
            session = min(100.0, into_session * 150 * busy * (0.62 if at > NOW - 5 * HOUR else 1.0))
            points.append(
                {
                    "t": int(at.timestamp()),
                    "l": {
                        "session": round(min(100.0, session + dice.random()), 1),
                        "weekly_all": round(weekly, 1),
                        "weekly_scoped": round(weekly * LIMITS["weekly_scoped"] / LIMITS["weekly_all"], 1),
                    },
                }
            )
        at += HISTORY_STEP
    points[-1]["l"] = LIMITS
    folder = paths.data_dir(shared=True)
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "history.jsonl").write_text(
        "".join(json.dumps(point) + "\n" for point in points), encoding="utf-8"
    )


class AccountUsage:
    """What Hermes' ``agent.account_usage`` would report for this machine's other accounts."""

    def fetch_account_usage(self, provider, *, read_only, on_error):
        if provider != "openai-codex":
            return None
        window = types.SimpleNamespace
        return types.SimpleNamespace(
            plan="ChatGPT Plus",
            fetched_at=clock.now(),
            windows=(
                window(
                    label="5-hour", used_percent=22, reset_at=NOW + 3 * HOUR, detail=None, scope="account"
                ),
                window(label="Weekly", used_percent=41, reset_at=NOW + 4 * DAY, detail=None, scope="account"),
            ),
            details=("Credits: 0",),
            unavailable_reason=None,
        )

    def nous_credits_view(self, nous_route, timeout):
        return ["📈 Nous credits", "Balance: $18.40", "Subscription: Pro", "Renews: in 12 days"], False


def main() -> None:
    dice = random.Random(7)
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        machine = Machine(Path(folder))
        os.environ.update(HERMES_HOME=str(machine.hermes), CLAUDE_CONFIG_DIR=str(machine.claude))
        machine.sign_in_claude_code("demo", NOW + DAY, plan="max", tier="default_claude_max_5x")
        claude_plan._get = Anthropic(usage=usage_answer()).get
        sys.modules["agent"] = types.SimpleNamespace(account_usage=AccountUsage())
        write_sessions(machine, dice)
        write_transcripts(machine, dice)
        write_history(dice)

        fixture = {
            "sources": advanced_usage.list_sources(),
            "overview": advanced_usage.overview(list(advanced_usage.SOURCES)),
            "history": advanced_usage.history(HISTORY_DAYS * 24),
        }
    (HERE / "fixture.json").write_text(json.dumps(fixture), encoding="utf-8")
    connected = [card["id"] for card in fixture["overview"]["cards"] if card["status"] != "unavailable"]
    print(f"{len(connected)} sources connected, {len(fixture['history']['points'])} readings in the history")


if __name__ == "__main__":
    main()
