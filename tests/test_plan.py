from __future__ import annotations

import json

from conftest import DAY, HOUR, MINUTE, NOON, SECOND

from advanced_usage import claude_plan, paths

SECRET = "sk-ant-oat-do-not-leak"


def limits_by_key(reading: dict) -> dict:
    return {limit["key"]: limit for limit in reading["limits"]}


def test_limits_are_read_from_the_list_and_scoped_ones_named_after_what_they_cover(machine, anthropic):
    machine.sign_in_claude_code(SECRET, NOON + HOUR)
    weekly = {"kind": "weekly_scoped", "group": "weekly", "resets_at": (NOON + 2 * DAY).isoformat()}
    anthropic.usage = {
        "limits": [
            {
                "kind": "session",
                "percent": 12,
                "percent_precise": 12.4,
                "resets_at": (NOON + HOUR).isoformat(),
            },
            {**weekly, "kind": "weekly_all", "percent": 76, "severity": "warning"},
            {**weekly, "percent": 27, "scope": {"model": {"display_name": "Fable"}}},
            {**weekly, "percent": 3, "scope": {"model": {"id": "opus"}, "surface": {"display_name": "Chat"}}},
            {"kind": "weekly_all", "percent": None},
        ],
        "weekly_scoped_shares": [
            {"limit_index": 2, "used_percent_of_weekly": 14, "allowance_percent_of_weekly": 50}
        ],
        "extra_usage": {"is_enabled": True},
    }

    reading = claude_plan.read()
    limits = limits_by_key(reading)

    assert reading["ok"] and reading["extra_usage_enabled"]
    assert list(limits) == ["session", "weekly_all", "weekly_scoped", "weekly_scoped_2"]
    assert limits["session"]["label"] == "5-hour limit"
    assert (limits["session"]["percent"], limits["session"]["percent_precise"]) == (12, 12.4)
    assert limits["session"]["resets_in_minutes"] == 60
    assert limits["weekly_all"]["severity"] == "warning"
    assert limits["weekly_scoped"]["label"] == "Weekly · Fable"
    assert (limits["weekly_scoped"]["share_of_weekly"], limits["weekly_scoped"]["allowance_of_weekly"]) == (
        14,
        50,
    )
    assert limits["weekly_scoped_2"]["label"] == "Weekly · opus · Chat"


def test_the_fixed_windows_are_read_when_the_endpoint_sends_no_list(machine, anthropic):
    machine.sign_in_claude_code(SECRET, NOON + HOUR)
    anthropic.usage = {
        "five_hour": {"utilization": 91.5, "resets_at": (NOON + HOUR).isoformat()},
        "seven_day": {"utilization": 20, "resets_at": (NOON + DAY).isoformat()},
        "seven_day_opus": None,
    }

    limits = limits_by_key(claude_plan.read())

    assert list(limits) == ["five_hour", "seven_day"]
    assert limits["five_hour"]["label"] == "5-hour limit"
    assert limits["five_hour"]["severity"] == "critical"
    assert limits["seven_day"]["label"] == "Weekly · all models"


def test_a_reading_is_reused_for_a_minute_and_a_forced_one_for_fifteen_seconds(machine, anthropic, at):
    machine.sign_in_claude_code(SECRET, NOON + HOUR)

    claude_plan.read()
    at.advance(20 * SECOND)
    claude_plan.read()
    assert anthropic.usage_calls() == 1

    claude_plan.read(force=True)
    assert anthropic.usage_calls() == 2
    claude_plan.read(force=True)
    assert anthropic.usage_calls() == 2

    at.advance(MINUTE)
    claude_plan.read()
    assert anthropic.usage_calls() == 3


def test_every_profile_shares_a_reading_taken_with_claude_codes_sign_in(machine, anthropic, monkeypatch):
    machine.sign_in_claude_code(SECRET, NOON + HOUR)
    claude_plan.read()

    monkeypatch.setenv("HERMES_HOME", str(machine.home_of("team-dev")))
    reading = claude_plan.read()

    assert reading["ok"] and anthropic.usage_calls() == 1
    assert (machine.hermes / "plugin-data" / "advanced-usage" / "last_snapshot.json").is_file()
    assert not (machine.home_of("team-dev") / "plugin-data").exists()


def test_a_profiles_own_hermes_sign_in_is_used_when_claude_codes_has_expired(machine, anthropic, monkeypatch):
    machine.sign_in_claude_code(SECRET, NOON - HOUR)
    machine.sign_in_hermes("hermes-token", NOON + HOUR, profile="team-dev")
    monkeypatch.setenv("HERMES_HOME", str(machine.home_of("team-dev")))

    reading = claude_plan.read()

    assert reading["ok"] and reading["credential_source"] == "hermes"
    assert anthropic.calls[0] == ("usage", "hermes-token")
    assert paths.data_dir(shared=False).joinpath("last_snapshot.json").is_file()
    assert not paths.data_dir(shared=True).exists()


def test_without_a_sign_in_the_reason_is_given_and_nothing_is_asked(machine, anthropic):
    nothing = claude_plan.read()
    assert (nothing["status"], nothing["limits"]) == ("no_credentials", [])
    assert "No Claude Code sign-in found" in nothing["message"]

    machine.sign_in_claude_code(SECRET, NOON - HOUR)
    expired = claude_plan.read()
    assert expired["status"] == "token_expired"
    assert expired["message"] == "Claude Code's sign-in has expired. Run any `claude` command to refresh it."
    assert anthropic.calls == []


def test_a_rejected_sign_in_gives_way_to_the_next_one(machine, anthropic, at):
    machine.sign_in_claude_code(SECRET, NOON + HOUR)
    machine.sign_in_hermes("hermes-token", NOON + HOUR)
    anthropic.rejected_tokens = {SECRET}

    reading = claude_plan.read()

    assert reading["ok"] and reading["credential_source"] == "hermes"

    anthropic.rejected_tokens = {SECRET, "hermes-token"}
    at.advance(2 * MINUTE)
    rejected = claude_plan.read()
    assert (rejected["status"], rejected["stale"]) == ("token_expired", True)
    assert rejected["message"].endswith("Showing the last reading.")


def test_after_being_told_to_slow_down_the_endpoint_is_left_alone(machine, anthropic, at):
    machine.sign_in_claude_code(SECRET, NOON + HOUR)
    claude_plan.read()
    at.advance(2 * MINUTE)
    anthropic.refusal, anthropic.retry_after = 429, "600"

    limited = claude_plan.read()
    assert (limited["status"], limited["stale"]) == ("rate_limited", True)
    assert limits_by_key(limited)["session"]["percent"] == 40
    assert anthropic.usage_calls() == 2

    anthropic.refusal = None
    at.advance(9 * MINUTE)
    assert claude_plan.read(force=True)["status"] == "rate_limited"
    assert anthropic.usage_calls() == 2

    at.advance(2 * MINUTE)
    assert claude_plan.read()["ok"]
    assert anthropic.usage_calls() == 3


def test_offline_shows_the_last_reading_and_says_which_windows_have_since_reset(machine, anthropic, at):
    machine.sign_in_claude_code(SECRET, NOON + DAY)
    claude_plan.read()
    anthropic.unreachable = True
    at.advance(4 * HOUR)

    offline = claude_plan.read()
    limits = limits_by_key(offline)

    assert (offline["status"], offline["stale"]) == ("offline", True)
    assert offline["message"] == "Could not reach Anthropic (URLError). Showing the last reading."
    assert (limits["session"]["resets_in_minutes"], limits["session"]["expired_window"]) == (0, True)
    assert limits["weekly_all"]["expired_window"] is False


def test_the_plan_is_named_from_the_live_profile_and_looked_up_hourly(machine, anthropic, at):
    machine.sign_in_claude_code(SECRET, NOON + DAY, plan="pro")
    anthropic.profile = {
        "organization": {"organization_type": "claude_max", "rate_limit_tier": "default_claude_max_5x"}
    }

    assert claude_plan.read()["plan"] == "Max 5x"

    anthropic.profile = {"organization": {"organization_type": "claude_team"}}
    at.advance(30 * MINUTE)
    assert claude_plan.read()["plan"] == "Max 5x"
    at.advance(31 * MINUTE)
    assert claude_plan.read()["plan"] == "Team"

    anthropic.profile = None
    at.advance(61 * MINUTE)
    assert claude_plan.read()["plan"] == "Pro"


def test_history_keeps_a_point_every_five_minutes_for_fourteen_days(machine, anthropic, at):
    machine.sign_in_claude_code(SECRET, NOON + 30 * DAY)
    claude_plan.read()
    at.advance(2 * MINUTE)
    claude_plan.read()
    at.advance(4 * MINUTE)
    anthropic.usage["limits"][0]["percent"] = 55
    claude_plan.read()

    day = claude_plan.history(24)["points"]
    assert [point["l"]["session"] for point in day] == [40.0, 55.0]
    assert day[1]["t"] - day[0]["t"] == 360

    at.advance(13 * DAY)
    claude_plan.read()
    assert len(claude_plan.history(9999)["points"]) == 3
    assert len(claude_plan.history(1)["points"]) == 1

    at.advance(2 * DAY)
    claude_plan.read()
    assert [point["l"]["session"] for point in claude_plan.history(336)["points"]] == [55.0, 55.0]


def test_no_sign_in_reaches_a_reading_or_the_files_kept(machine, anthropic):
    machine.sign_in_claude_code(SECRET, NOON + HOUR)
    machine.sign_in_hermes("hermes-secret-token", NOON + HOUR)

    reading = claude_plan.read()
    kept = "".join(path.read_text(encoding="utf-8") for path in paths.data_dir(shared=True).iterdir())

    for text in (json.dumps(reading), kept, repr(claude_plan.sign_ins())):
        assert SECRET not in text and "hermes-secret-token" not in text
