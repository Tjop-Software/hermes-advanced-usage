"""The Hermes activity card: sessions, tokens and estimated cost across every profile."""

from __future__ import annotations

import sqlite3

from . import clock, hermes_usage, paths, shape
from .hermes_usage import Record, Window
from .tally import Tally

ID = "hermes"
TITLE = "Hermes activity"
ICON = "hubot"
ABOUT = "Hermes' own sessions in every profile: tokens, API calls and estimated cost by model and surface."

# key, label, how many local days it covers, today included
WINDOWS = (("today", "Today", 1), ("week", "7 days", 7), ("month", "30 days", 30))
DAYS_CHARTED = 30
SURFACES = {
    "local": "Desktop / CLI",
    "gui": "Desktop app",
    "subagent": "Delegated agents",
    "oneshot": "One-shot (hermes -z)",
    "cron": "Routines (cron)",
    "api_server": "API server",
    "acp": "IDE (ACP)",
}
COST_NOTE = (
    "Costs are Hermes' estimates at API list prices. On a subscription such as a Claude plan they show "
    "what the use would have cost, not what you were billed."
)
SPREAD_NOTE = "A session that crosses midnight counts towards each day for the part that fell in it."


def _tokens_and_cost(tally: Tally) -> str:
    return f"{shape.compact(tally.tokens)} tok · {shape.usd(tally.cost)}"


def _calls(tally: Tally) -> str:
    return shape.plural(tally.calls, "call")


def _split(tally: Tally) -> str:
    kinds = (
        ("Input", "input"),
        ("cache read", "cache_read"),
        ("cache write", "cache_write"),
        ("output", "output"),
    )
    return " · ".join(f"{label} {shape.compact(getattr(tally, f'{kind}_tokens'))}" for label, kind in kinds)


def _surface(source: str) -> str:
    return SURFACES.get(source) or source.replace("_", " ").capitalize()


def _item(key: str, label: str, days: int, used: list[Record]) -> tuple[dict, Window]:
    since = clock.local_midnight(days - 1)
    window = hermes_usage.window(used, since)
    by_surface = {_surface(surface): tally for surface, tally in window.by_surface.items()}
    sections = [
        shape.section(
            "By profile", window.by_profile if len(window.by_profile) > 1 else {}, _tokens_and_cost, _calls
        ),
        shape.section("By model", window.by_model, _tokens_and_cost, _calls),
        shape.section("By surface", by_surface, _tokens_and_cost, _calls),
        shape.section("By provider", window.by_provider, _tokens_and_cost, _calls),
    ]
    item = {
        "key": key,
        "label": label,
        "since": clock.iso(since),
        "stats": [
            shape.stat("Sessions", str(len(window.sessions)), _calls(window.total)),
            shape.stat("Tokens", shape.compact(window.total.tokens), _split(window.total)),
            shape.stat("Est. cost", shape.usd(window.total.cost), COST_NOTE),
        ],
        "sections": [section for section in sections if section],
    }
    return item, window


def build(force: bool = False) -> dict:
    profiles = len(paths.profile_databases())
    if not profiles:
        return shape.unavailable(ID, TITLE, "No Hermes session store found.", icon=ICON)
    if force:
        hermes_usage.forget()
    try:
        used = hermes_usage.records()
    except sqlite3.Error as error:
        return shape.failed(
            ID, TITLE, f"The session stores could not be read ({type(error).__name__}).", icon=ICON
        )

    items = [_item(key, label, days, used) for key, label, days in WINDOWS]
    subtitle = f"Tokens and estimated cost · {profiles} profile{'' if profiles == 1 else 's'}"
    card = shape.card(ID, TITLE, icon=ICON, subtitle=subtitle)
    card.update(
        stats=[
            shape.stat(
                item["label"], shape.usd(window.total.cost), f"{shape.compact(window.total.tokens)} tokens"
            )
            for item, window in items
        ],
        tabs={"title": "Breakdown", "note": None, "items": [item for item, _ in items]},
        daily=hermes_usage.daily(used, DAYS_CHARTED),
        details=[COST_NOTE, SPREAD_NOTE],
    )
    return card
