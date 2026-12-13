from __future__ import annotations

import json
import sys
import types
from datetime import datetime

import pytest
from conftest import DAY, HOUR, MINUTE, NOON

from advanced_usage import accounts, claude_card, registry

NOUS = ("nous", "https://inference-api.nousresearch.com/v1")
MIDNIGHT = NOON - 12 * HOUR


def meters_by_key(card: dict) -> dict:
    return {meter["key"]: meter for meter in card["meters"]}


def windows_by_key(card: dict) -> dict:
    return {item["key"]: item for item in card["tabs"]["items"]}


def labelled(entries: list[dict]) -> dict:
    return {entry["label"]: entry for entry in entries}


@pytest.fixture
def signed_in(machine, anthropic):
    machine.sign_in_claude_code(
        "claude-code-token", NOON + 30 * DAY, plan="max", tier="default_claude_max_5x"
    )
    return machine


def test_each_limit_says_how_far_through_its_window_it_is(signed_in):
    card = claude_card.build()
    meters = meters_by_key(card)

    assert card["status"] == "ok" and card["plan"] == "Max 5x"
    assert card["subtitle"] == "Max 5x · shared by Hermes' Anthropic sign-in and Claude Code"
    assert (meters["session"]["window_minutes"], meters["session"]["elapsed_percent"]) == (300, 40.0)
    assert meters["session"]["resets_in_minutes"] == 180
    assert (meters["weekly_all"]["window_minutes"], meters["weekly_all"]["elapsed_percent"]) == (10080, 71.4)


def test_what_used_the_plan_is_counted_from_where_each_window_began(signed_in):
    store = signed_in.profile()
    for name, when in (
        ("in-session", NOON - HOUR),
        ("this-morning", NOON - 6 * HOUR),
        ("this-week", NOON - 3 * DAY),
    ):
        store.session(name, when)
        store.use(name, when, when + MINUTE, calls=2, tokens=(0, 100, 0, 0))
    store.session("last-week", NOON - 6 * DAY)
    store.use("last-week", NOON - 6 * DAY, NOON - 6 * DAY, tokens=(0, 5000, 0, 0))

    windows = windows_by_key(claude_card.build())

    assert windows["session"]["since"] == claude_card.clock.iso(NOON - 2 * HOUR)
    assert windows["week"]["since"] == claude_card.clock.iso(NOON - 5 * DAY)
    assert [windows[key]["totals"]["tokens"] for key in ("session", "today", "week")] == [100, 200, 300]
    assert windows["week"]["totals"]["calls"] == 6


def test_hermes_profiles_and_claude_code_are_the_sources_and_other_providers_are_left_out(signed_in):
    default = signed_in.profile()
    default.session("mine", NOON - HOUR)
    default.use("mine", NOON - HOUR, NOON, calls=3, tokens=(10, 290, 0, 0))
    default.session("elsewhere", NOON - HOUR)
    default.use("elsewhere", NOON - HOUR, NOON, model="gemma", route=NOUS, tokens=(0, 7000, 0, 0))
    team = signed_in.profile("team-dev")
    team.session("delegated", NOON - HOUR)
    team.use("delegated", NOON - HOUR, NOON, model="anthropic/claude-sonnet-5-5", tokens=(0, 100, 0, 0))
    reply = {"id": "a", "at": NOON - 30 * MINUTE, "tokens": (100, 200, 250, 50)}
    signed_in.transcript("project/one.jsonl", [reply, {**reply, "id": "b", "model": "<synthetic>"}])
    signed_in.transcript("project/sub/agent.jsonl", [reply, {**reply, "id": "c", "at": NOON - DAY}])

    today = windows_by_key(claude_card.build())["today"]
    sources, models = labelled(today["sources"]), labelled(today["models"])

    assert today["totals"] == {
        "calls": 5,
        "tokens": 1000,
        "input_tokens": 110,
        "output_tokens": 590,
        "cache_read_tokens": 250,
        "cache_write_tokens": 50,
    }
    assert [(entry["label"], entry["kind"], entry["share"]) for entry in today["sources"]] == [
        ("Claude Code", "claude_code", 60.0),
        ("default", "hermes", 30.0),
        ("team-dev", "hermes", 10.0),
    ]
    assert sources["Claude Code"]["calls"] == 1
    assert {label: model["tokens"] for label, model in models.items()} == {
        "claude-opus-5-5": 900,
        "claude-sonnet-5-5": 100,
    }


def test_a_scoped_limit_is_named_after_the_models_it_covers_and_lists_them(signed_in, anthropic):
    scoped = {
        "kind": "weekly_scoped",
        "group": "weekly",
        "percent": 27,
        "resets_at": (NOON + 2 * DAY).isoformat(),
    }
    anthropic.usage["limits"].append({**scoped, "scope": {"model": {"display_name": "Fable"}}})
    anthropic.usage["weekly_scoped_shares"] = [
        {"limit_index": 2, "used_percent_of_weekly": 14, "allowance_percent_of_weekly": 50}
    ]
    store = signed_in.profile()
    for model in ("claude-mythos-5-2", "claude-opus-5-5"):
        store.session(model, NOON - DAY)
        store.use(model, NOON - DAY, NOON - DAY, model=model, calls=4, tokens=(0, 500, 0, 0))

    meter = meters_by_key(claude_card.build())["weekly_scoped"]

    assert meter["label"] == "Weekly · Mythos"
    assert meter["scope"] == {
        "name": "Mythos",
        "anthropic_name": "Fable",
        "share_of_weekly": 14,
        "allowance_of_weekly": 50,
    }
    assert [(model["label"], model["calls"], model["tokens"]) for model in meter["models"]] == [
        ("claude-mythos-5-2", 4, 500)
    ]


def test_anthropics_own_split_by_surface_is_passed_on(signed_in, anthropic):
    anthropic.usage["seven_day_breakdown"] = {
        "rows": [
            {"display_name": "Claude Code", "percent": 80, "percent_of_limit": 48},
            {"key": "chat", "percent": 20, "percent_of_limit": 12},
            {"key": "unused", "percent": 0, "percent_of_limit": 0},
        ]
    }
    anthropic.usage["extra_usage"] = {"is_enabled": True}

    card = claude_card.build()

    assert [row["label"] for row in card["surfaces"]] == ["Claude Code", "chat"]
    assert card["sections"][0]["rows"][0]["value"] == "80% of use · 48% of limit"
    assert card["details"] == ["Extra usage (pay-as-you-go credits) is switched on for this plan."]


def test_the_card_is_not_connected_without_a_sign_in_and_stale_when_one_stops_working(machine, anthropic, at):
    missing = claude_card.build()
    assert missing["status"] == "unavailable" and "No Claude Code sign-in found" in missing["message"]

    machine.sign_in_claude_code("token", NOON + DAY)
    claude_card.build()
    anthropic.unreachable = True
    at.advance(4 * HOUR)

    stale = claude_card.build()
    session = meters_by_key(stale)["session"]
    assert (stale["status"], stale["stale"]) == ("stale", True)
    assert session["detail"] == "This window has reset since the reading."
    assert windows_by_key(stale)["session"]["since"] == claude_card.clock.iso(at.now - 5 * HOUR)


def test_the_overview_builds_the_default_sources_and_names_the_fullest_meter(signed_in, usage):
    signed_in.profile().session("s", NOON - HOUR)

    overview = usage.overview()

    assert [card["id"] for card in overview["cards"]] == [
        "claude",
        "hermes",
        "nous",
        "openai-codex",
        "openrouter",
    ]
    assert [card["status"] for card in overview["cards"]] == [
        "ok",
        "ok",
        "unavailable",
        "unavailable",
        "unavailable",
    ]
    assert overview["hottest"]["key"] == "weekly_all"
    assert (overview["hottest"]["card"], overview["hottest"]["card_title"]) == ("claude", "Claude plan")
    assert [card["id"] for card in usage.overview(["hermes", "nonsense", "anthropic"])["cards"]] == [
        "hermes",
        "anthropic",
    ]
    assert [source["id"] for source in usage.list_sources() if not source["default"]] == ["anthropic"]


def test_a_source_that_breaks_becomes_a_card_that_says_so(signed_in, usage, monkeypatch):
    def broken(force=False):
        raise RuntimeError("token sk-secret leaked into a message")

    monkeypatch.setitem(registry.SOURCES, "hermes", registry.Source("Hermes activity", "", broken))

    cards = {card["id"]: card for card in usage.overview(["claude", "hermes"])["cards"]}

    assert cards["claude"]["status"] == "ok"
    assert (cards["hermes"]["status"], cards["hermes"]["message"]) == (
        "error",
        "This source failed (RuntimeError).",
    )


def test_a_card_is_built_once_a_minute_unless_forced(signed_in, usage, anthropic, at):
    usage.build("claude")
    at.advance(5 * MINUTE)
    assert usage.build("claude")["fetched_at"] == claude_card.clock.iso(NOON)
    assert usage.build("claude", force=True)["fetched_at"] == claude_card.clock.iso(NOON + 5 * MINUTE)
    assert anthropic.usage_calls() == 2


class AccountUsage:
    """A stand-in for Hermes' ``agent.account_usage``, answering from ``snapshots`` and ``nous_lines``."""

    def __init__(self):
        self.snapshots: dict = {}
        self.failure: BaseException | None = None
        self.nous_lines: list[str] = []

    def fetch_account_usage(self, provider, *, read_only, on_error):
        assert read_only
        if self.failure:
            on_error(self.failure)
        return self.snapshots.get(provider)

    def describe_fetch_error(self, failure):
        return f"{type(failure).__name__}: HTTP 401"

    def nous_credits_view(self, nous_route, timeout):
        return self.nous_lines, False


@pytest.fixture
def account_usage(monkeypatch) -> AccountUsage:
    stand_in = AccountUsage()
    monkeypatch.setitem(sys.modules, "agent", types.SimpleNamespace(account_usage=stand_in))
    return stand_in


def test_a_provider_card_is_made_from_what_hermes_reports(machine, account_usage):
    codex = next(provider for provider in accounts.PROVIDERS if provider.id == "openai-codex")
    account_usage.snapshots["openai-codex"] = types.SimpleNamespace(
        plan="Plus",
        fetched_at=datetime(2026, 3, 10, 9, 30),
        windows=(
            types.SimpleNamespace(
                label="5-hour", used_percent=91.2, reset_at=NOON + HOUR, detail=None, scope="account"
            ),
            types.SimpleNamespace(
                label="Weekly", used_percent=None, reset_at=None, detail="GPT-5", scope="model"
            ),
        ),
        details=("Credits: 12.50", "Banked resets carry over to next week."),
        unavailable_reason=None,
    )

    card = accounts.build_provider(codex)

    assert (card["status"], card["subtitle"], card["fetched_at"]) == ("ok", "Plus", "2026-03-10T09:30:00Z")
    assert card["link"]["url"] == "https://chatgpt.com/codex/settings/usage"
    five_hour, weekly = card["meters"]
    assert (five_hour["percent"], five_hour["severity"], five_hour["resets_in_minutes"]) == (
        91,
        "critical",
        60,
    )
    assert (weekly["percent"], weekly["detail"]) == (None, "GPT-5 · model-specific")
    assert card["stats"] == [{"label": "Credits", "value": "12.50", "hint": None}]
    assert card["details"] == ["Banked resets carry over to next week."]


def test_a_provider_that_is_not_connected_says_why(machine, account_usage, monkeypatch):
    openrouter = next(provider for provider in accounts.PROVIDERS if provider.id == "openrouter")

    absent = accounts.build_provider(openrouter)
    assert (absent["status"], absent["message"]) == (
        "unavailable",
        "No OpenRouter credential configured in Hermes.",
    )

    account_usage.failure = PermissionError("key sk-or-secret was refused")
    refused = accounts.build_provider(openrouter)
    assert refused["message"] == "Not connected or unreadable: PermissionError: HTTP 401"

    monkeypatch.setitem(sys.modules, "agent", None)
    assert accounts.build_provider(openrouter)["message"] == "This Hermes build has no account-usage API."


def test_nous_lines_become_stats_meters_and_details(machine, account_usage):
    assert accounts.build_nous()["message"] == "Not signed in to Nous Portal on this profile."

    account_usage.nous_lines = [
        "📈 Nous credits",
        "Provider: nous",
        "Balance: $12.40",
        "Monthly allowance: 62% used",
        "Note: credits bought today expire a year from now. Top up any time.",
        "Usage ████░░░░ 50%",
        "",
    ]

    card = accounts.build_nous()

    assert card["stats"] == [{"label": "Balance", "value": "$12.40", "hint": None}]
    assert [(meter["label"], meter["percent"], meter["detail"]) for meter in card["meters"]] == [
        ("Monthly allowance", 62, "62% used")
    ]
    assert card["details"] == [
        "Note: credits bought today expire a year from now. Top up any time.",
        "Usage ████░░░░ 50%",
    ]


def test_no_sign_in_reaches_a_card(signed_in, usage):
    signed_in.sign_in_hermes("hermes-secret-token", NOON + HOUR)

    everything = json.dumps([usage.overview(list(usage.SOURCES)), usage.history(24), usage.list_sources()])

    assert "claude-code-token" not in everything and "hermes-secret-token" not in everything
