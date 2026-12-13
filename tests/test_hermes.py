from __future__ import annotations

import pytest
from conftest import DAY, HOUR, MINUTE, NOON

from advanced_usage import hermes_card, hermes_usage

NOUS = ("nous", "https://inference-api.nousresearch.com/v1")
MIDNIGHT = NOON - 12 * HOUR


def stats_of(item: dict) -> dict:
    return {stat["label"]: stat["value"] for stat in item["stats"]}


def rows_of(item: dict, title: str) -> dict:
    section = next(section for section in item["sections"] if section["title"] == title)
    return {row["label"]: row for row in section["rows"]}


def test_a_session_that_crosses_midnight_counts_for_each_day_by_the_part_in_it(machine):
    store = machine.profile()
    store.session("night", MIDNIGHT - 3 * HOUR, cost=8.0)
    store.use("night", MIDNIGHT - 3 * HOUR, MIDNIGHT + HOUR, calls=40, tokens=(0, 4000, 0, 0))

    used = hermes_usage.records()
    today = hermes_usage.window(used, MIDNIGHT)
    days = hermes_usage.daily(used, 3)

    assert (today.total.calls, today.total.tokens, today.total.cost) == (10, 1000, 2.0)
    assert [(day["date"], day["tokens"], day["cost"]) for day in days] == [
        ("2026-03-08", 0, 0.0),
        ("2026-03-09", 3000, 6.0),
        ("2026-03-10", 1000, 2.0),
    ]


def test_a_single_call_counts_whole_for_the_moment_it_was_made(machine):
    store = machine.profile()
    store.session("one-shot", NOON - HOUR, cost=1.0)
    store.use("one-shot", NOON - HOUR, NOON - HOUR, tokens=(100, 0, 0, 0))

    used = hermes_usage.records()

    assert hermes_usage.window(used, MIDNIGHT).total.tokens == 100
    assert hermes_usage.window(used, NOON - 30 * MINUTE).total.tokens == 0
    assert hermes_usage.window(used, MIDNIGHT - DAY, MIDNIGHT).total.tokens == 0


def test_a_sessions_cost_is_shared_among_its_unpriced_records_by_tokens(machine):
    store = machine.profile()
    store.session("mixed", NOON - HOUR, cost=10.0)
    store.use("mixed", NOON - HOUR, NOON, model="claude-opus-5-5", tokens=(0, 900, 0, 0))
    store.use("mixed", NOON - HOUR, NOON, model="claude-haiku-5-5", tokens=(0, 100, 0, 0))
    store.session("priced", NOON - HOUR, cost=99.0)
    store.use("priced", NOON - HOUR, NOON, model="gemma", route=NOUS, tokens=(0, 500, 0, 0), cost=0.25)
    store.use("priced", NOON - HOUR, NOON, model="gemma-free", route=NOUS, tokens=(0, 500, 0, 0))

    by_model = hermes_usage.window(hermes_usage.records(), MIDNIGHT).by_model

    assert {model: round(tally.cost, 2) for model, tally in by_model.items()} == {
        "claude-opus-5-5": 9.0,
        "claude-haiku-5-5": 1.0,
        "gemma": 0.25,
        "gemma-free": 0.0,
    }


def test_sessions_without_use_records_and_stores_without_the_table_still_count(machine):
    mixed = machine.profile()
    mixed.session("recorded", NOON - HOUR)
    mixed.use("recorded", NOON - HOUR, NOON, tokens=(0, 100, 0, 0))
    mixed.session("bare", NOON - 2 * HOUR, NOON - HOUR, calls=3, tokens=(10, 20, 0, 0), cost=0.5)
    old = machine.profile("team-old", use_records=False)
    old.session("legacy", NOON - 3 * HOUR, NOON - 2 * HOUR, calls=2, tokens=(1, 2, 3, 4), cost=0.1)

    today = hermes_usage.window(hermes_usage.records(), MIDNIGHT)

    assert today.sessions == {"default:recorded", "default:bare", "team-old:legacy"}
    assert (today.total.calls, today.total.tokens, round(today.total.cost, 2)) == (6, 140, 0.6)
    assert {profile: tally.tokens for profile, tally in today.by_profile.items()} == {
        "default": 130,
        "team-old": 10,
    }


def test_the_card_totals_today_the_week_and_the_month_and_charts_each_day(machine):
    store = machine.profile()
    team = machine.profile("team-dev")
    for name, when, cost in (
        ("today", NOON - HOUR, 1.0),
        ("week", NOON - 3 * DAY, 2.0),
        ("month", NOON - 20 * DAY, 4.0),
    ):
        store.session(name, when, source="cron" if name == "month" else "local", cost=cost)
        store.use(name, when, when + MINUTE, calls=5, tokens=(100, 200, 300, 400))
    team.session(
        "delegated", NOON - 2 * HOUR, source="subagent", model="openrouter/gemma", route=NOUS, cost=0.5
    )
    team.use(
        "delegated",
        NOON - 2 * HOUR,
        NOON - HOUR,
        model="openrouter/gemma",
        route=NOUS,
        tokens=(0, 1000, 0, 0),
    )
    store.session("too-old", NOON - 40 * DAY, cost=50.0)
    store.use("too-old", NOON - 40 * DAY, NOON - 40 * DAY, tokens=(0, 9999, 0, 0))

    card = hermes_card.build()
    today, week, month = card["tabs"]["items"]

    assert card["status"] == "ok" and card["subtitle"] == "Tokens and estimated cost · 2 profiles"
    assert [(stat["label"], stat["value"]) for stat in card["stats"]] == [
        ("Today", "$1.50"),
        ("7 days", "$3.50"),
        ("30 days", "$7.50"),
    ]
    assert stats_of(today) == {"Sessions": "2", "Tokens": "2.0k", "Est. cost": "$1.50"}
    assert today["stats"][0]["hint"] == "6 calls"
    assert today["stats"][1]["hint"] == "Input 100 · cache read 300 · cache write 400 · output 1.2k"
    assert stats_of(month)["Sessions"] == "4"

    assert rows_of(today, "By profile")["default"]["share"] == 50.0
    assert rows_of(today, "By model")["gemma"]["value"] == "1.0k tok · $0.50"
    assert set(rows_of(today, "By surface")) == {"Desktop / CLI", "Delegated agents"}
    assert set(rows_of(month, "By surface")) == {"Desktop / CLI", "Delegated agents", "Routines (cron)"}
    assert rows_of(week, "By provider")["anthropic"]["hint"] == "10 calls"

    daily = card["daily"]
    assert len(daily) == 30 and daily[-1]["date"] == "2026-03-10"
    assert round(sum(day["cost"] for day in daily), 2) == 7.5
    assert [day["cost"] for day in daily[-4:]] == [2.0, 0.0, 0.0, 1.5]


def test_one_profile_gets_no_profile_split_and_none_is_not_connected(machine):
    assert hermes_card.build()["status"] == "unavailable"

    store = machine.profile()
    store.session("only", NOON - HOUR)
    store.use("only", NOON - HOUR, NOON, tokens=(0, 10, 0, 0))
    hermes_usage.forget()

    today = hermes_card.build()["tabs"]["items"][0]
    assert [section["title"] for section in today["sections"]] == ["By model", "By surface", "By provider"]


def test_an_unreadable_store_is_skipped_and_only_all_of_them_failing_is_an_error(machine):
    store = machine.profile()
    store.session("good", NOON - HOUR)
    store.use("good", NOON - HOUR, NOON, tokens=(0, 10, 0, 0))
    broken = machine.home_of("team-broken") / "state.db"
    broken.parent.mkdir(parents=True)
    broken.write_text("not a database", encoding="utf-8")

    assert hermes_usage.window(hermes_usage.records(), MIDNIGHT).total.tokens == 10

    store.path.write_text("not a database either", encoding="utf-8")
    card = hermes_card.build(force=True)
    assert (card["status"], card["message"]) == (
        "error",
        "The session stores could not be read (OperationalError).",
    )


@pytest.mark.parametrize(
    ("first", "last", "start", "end", "share"),
    [
        (0, 100, 0, 100, 1.0),
        (0, 100, 50, 100, 0.5),
        (0, 100, 100, 200, 0.0),
        (0, 100, 25, 50, 0.25),
        (50, 50, 0, 50, 0.0),
    ],
)
def test_the_share_of_a_record_in_a_window(first, last, start, end, share):
    record = hermes_usage.Record("p", "s", "local", "m", "anthropic", True, first, last, hermes_usage.Tally())
    assert record.share(start, end) == share
