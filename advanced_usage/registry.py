"""The sources, and what is done with them: build one card, build them all, find the fullest meter."""

from __future__ import annotations

import threading
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from functools import partial

from . import accounts, claude_card, claude_plan, clock, hermes_card, shape

CACHE_SECONDS = 60
MAX_WORKERS = 6


@dataclass(frozen=True)
class Source:
    title: str
    about: str
    build: Callable[..., dict]
    default: bool = True
    lock: threading.Lock = field(default_factory=threading.Lock, compare=False)


SOURCES: dict[str, Source] = {
    claude_card.ID: Source(claude_card.TITLE, claude_card.ABOUT, claude_card.build),
    hermes_card.ID: Source(hermes_card.TITLE, hermes_card.ABOUT, hermes_card.build),
    accounts.NOUS_ID: Source(accounts.NOUS_TITLE, accounts.NOUS_ABOUT, accounts.build_nous),
    **{
        provider.id: Source(
            provider.title, provider.about, partial(accounts.build_provider, provider), provider.default
        )
        for provider in accounts.PROVIDERS
    },
}

_cards: dict[str, tuple[float, dict]] = {}


def list_sources() -> list[dict]:
    return [
        {"id": source_id, "title": source.title, "default": source.default, "about": source.about}
        for source_id, source in SOURCES.items()
    ]


def build(source_id: str, force: bool = False) -> dict:
    """A source's card, built at most once a minute unless forced. A source that breaks becomes a
    card that says so: it must never take the others down with it."""
    source = SOURCES[source_id]
    with source.lock:
        cached = _cards.get(source_id)
        if cached and not force and time.monotonic() - cached[0] < CACHE_SECONDS:
            return cached[1]
        try:
            card = source.build(force=force)
        except Exception as error:
            card = shape.failed(source_id, source.title, f"This source failed ({type(error).__name__}).")
        _cards[source_id] = (time.monotonic(), card)
        return card


def _hottest(cards: list[dict]) -> dict | None:
    """The fullest meter of all, with the card it belongs to."""
    meters = [
        {**meter, "card": card["id"], "card_title": card["title"]}
        for card in cards
        for meter in card["meters"]
        if meter["percent_precise"] is not None
    ]
    return max(meters, key=lambda meter: meter["percent_precise"], default=None)


def overview(ids: list[str] | None = None, force: bool = False) -> dict:
    """The cards of the sources asked for, or of the default ones, built side by side."""
    wanted = [source_id for source_id in ids or SOURCES if source_id in SOURCES]
    if ids is None:
        wanted = [source_id for source_id in wanted if SOURCES[source_id].default]
    with ThreadPoolExecutor(max_workers=min(MAX_WORKERS, max(1, len(wanted)))) as pool:
        cards = list(pool.map(lambda source_id: build(source_id, force), wanted))
    return {"cards": cards, "hottest": _hottest(cards), "generated_at": clock.iso(clock.now())}


def history(hours: int = 24) -> dict:
    """The Claude plan's limits over the last ``hours``, one point every five minutes."""
    return claude_plan.history(hours)
