"""The Claude plan's limits: the plan Claude Code and Hermes' Anthropic sign-in both draw on.

Read from the endpoint behind Claude Code's ``/usage`` and claude.ai's "Plan usage limits", with a
sign-in that is already on the machine: Claude Code's (``~/.claude/.credentials.json``) or, failing
that, Hermes' own Anthropic OAuth sign-in. The sign-in is only read. Refreshing it here could sign
Claude Code out, so an expired one yields the last reading, marked stale.
"""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from typing import Any

from . import clock, paths, shape
from .readings import Readings

USAGE_URL = "https://api.anthropic.com/api/oauth/usage"
PROFILE_URL = "https://api.anthropic.com/api/oauth/profile"
REQUEST_TIMEOUT_SECONDS = 15
CACHE_SECONDS = 60
FORCED_CACHE_SECONDS = 15
PLAN_CACHE_SECONDS = 3600
HOLD_OFF_SECONDS = 300
MAX_HOLD_OFF_SECONDS = 3600

SESSION_KEYS = ("session", "five_hour")
WEEKLY_PREFIXES = ("weekly", "seven_day")
LIMIT_LABELS = {
    "session": "5-hour limit",
    "five_hour": "5-hour limit",
    "weekly_all": "Weekly · all models",
    "seven_day": "Weekly · all models",
    "weekly_opus": "Weekly · Opus",
    "seven_day_opus": "Weekly · Opus",
    "weekly_sonnet": "Weekly · Sonnet",
    "seven_day_sonnet": "Weekly · Sonnet",
}
LEGACY_WINDOWS = ("five_hour", "seven_day", "seven_day_opus", "seven_day_sonnet")
PLAN_LABELS = {"pro": "Pro", "max": "Max", "team": "Team", "enterprise": "Enterprise", "free": "Free"}
MAX_TIERS = {"5x": "Max 5x", "20x": "Max 20x"}

REFUSALS = {
    401: ("token_expired", "The Claude sign-in was rejected. Run `claude` to refresh it."),
    403: ("forbidden", "This Claude sign-in cannot read plan usage."),
    429: ("rate_limited", "Anthropic is limiting how often usage can be checked."),
}

_UNREACHABLE = (urllib.error.URLError, TimeoutError, OSError, ValueError)


@dataclass(frozen=True)
class SignIn:
    token: str = field(repr=False)
    source: str
    expires_at_ms: Any = None
    plan: str | None = None
    tier: str | None = None

    @property
    def expired(self) -> bool:
        expires = self.expires_at_ms
        return isinstance(expires, int | float) and expires / 1000 < clock.now().timestamp()


def _read_json(path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _claude_code_sign_in() -> tuple[SignIn | None, str | None]:
    """Claude Code's sign-in, or why there is none to use."""
    path = paths.claude_dir() / ".credentials.json"
    if not path.is_file():
        return (
            None,
            f"No Claude Code sign-in found at {path}. Run `claude` and sign in with your Claude plan.",
        )
    stored = _read_json(path)
    oauth = stored.get("claudeAiOauth") if isinstance(stored, dict) else None
    if not isinstance(oauth, dict) or not oauth.get("accessToken"):
        return None, "Claude Code is not signed in with a Claude plan (an API-key login has no plan limits)."
    sign_in = SignIn(
        token=oauth["accessToken"],
        source="claude_code",
        expires_at_ms=oauth.get("expiresAt"),
        plan=oauth.get("subscriptionType"),
        tier=oauth.get("rateLimitTier"),
    )
    if sign_in.expired:
        return None, "Claude Code's sign-in has expired. Run any `claude` command to refresh it."
    return sign_in, None


def _hermes_sign_ins() -> list[SignIn]:
    """Hermes' own Anthropic OAuth sign-ins, from the credential pool in ``auth.json``."""
    stored = _read_json(paths.hermes_home() / "auth.json")
    pool = (stored.get("credential_pool") or {}).get("anthropic") if isinstance(stored, dict) else None
    sign_ins = [
        SignIn(token=entry["access_token"], source="hermes", expires_at_ms=entry.get("expires_at_ms"))
        for entry in pool or []
        if isinstance(entry, dict) and entry.get("auth_type") == "oauth" and entry.get("access_token")
    ]
    return [sign_in for sign_in in sign_ins if not sign_in.expired]


def sign_ins() -> tuple[list[SignIn], str | None]:
    """Usable sign-ins, Claude Code's first, and what is wrong with Claude Code's, if anything."""
    claude_code, problem = _claude_code_sign_in()
    return [*([claude_code] if claude_code else []), *_hermes_sign_ins()], problem


def _readings(usable: list[SignIn]) -> Readings:
    """Readings taken with Claude Code's sign-in are the same for every profile, so they are kept once
    for all of them. One taken with a profile's own Hermes sign-in stays with that profile."""
    return Readings(paths.data_dir(shared=not usable or usable[0].source == "claude_code"))


def _get(url: str, token: str) -> dict:
    request = urllib.request.Request(
        url,
        headers={
            "Authorization": f"Bearer {token}",
            "anthropic-beta": "oauth-2025-04-20",
            "Content-Type": "application/json",
            "User-Agent": "hermes-advanced-usage",
        },
    )
    with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:
        answer = json.loads(response.read().decode("utf-8"))
    if not isinstance(answer, dict):
        raise ValueError("the endpoint did not answer with an object")
    return answer


def _scope_name(scope: Any) -> str | None:
    """What a scoped limit covers: its model family, its surface, or both."""
    if not isinstance(scope, dict):
        return None
    parts = [scope.get("model"), scope.get("surface")]
    names = [part.get("display_name") or part.get("id") for part in parts if isinstance(part, dict)]
    return " · ".join(name for name in names if name) or None


def _label(key: str, scope_name: str | None) -> str:
    if not scope_name:
        return LIMIT_LABELS.get(key, key.replace("_", " ").capitalize())
    if key.startswith(WEEKLY_PREFIXES):
        return f"Weekly · {scope_name}"
    return f"5-hour · {scope_name}" if key in SESSION_KEYS else scope_name


def _limit(
    key: str, percent: Any, precise: Any, resets_at: Any, severity: str | None = None, **scope: Any
) -> dict:
    exact = float(precise if isinstance(precise, int | float) else percent or 0)
    return {
        "key": key,
        "label": _label(key, scope.get("scope_name")),
        "percent": round(float(percent)) if isinstance(percent, int | float) else round(exact),
        "percent_precise": round(exact, 2),
        "resets_at": resets_at,
        "severity": severity or shape.severity(exact),
        **scope,
    }


def _limits(raw: dict) -> list[dict]:
    """The limits of a reading. The endpoint's ``limits`` list is preferred; the fixed windows it
    used to return are read when that list is missing."""
    listed = raw.get("limits")
    if not isinstance(listed, list) or not listed:
        windows = {key: raw.get(key) for key in LEGACY_WINDOWS}
        return [
            _limit(key, window["utilization"], window.get("utilization_precise"), window.get("resets_at"))
            for key, window in windows.items()
            if isinstance(window, dict) and window.get("utilization") is not None
        ]

    shares = {
        share.get("limit_index"): share
        for share in raw.get("weekly_scoped_shares") or []
        if isinstance(share, dict)
    }
    limits, seen = [], {}
    for index, item in enumerate(listed):
        if not isinstance(item, dict) or item.get("percent") is None:
            continue
        kind = str(item.get("kind") or item.get("group") or "limit")
        seen[kind] = seen.get(kind, 0) + 1
        share = shares.get(index) or {}
        limits.append(
            _limit(
                # Several scoped limits share a kind; the history is kept by key, so keys must differ.
                kind if seen[kind] == 1 else f"{kind}_{seen[kind]}",
                item["percent"],
                item.get("percent_precise"),
                item.get("resets_at"),
                severity=item.get("severity"),
                is_active=item.get("is_active"),
                group=item.get("group"),
                scope_name=_scope_name(item.get("scope")),
                share_of_weekly=share.get("used_percent_of_weekly"),
                allowance_of_weekly=share.get("allowance_percent_of_weekly"),
            )
        )
    return limits


def _breakdown(raw: dict) -> dict | None:
    """Anthropic's own split of the week by surface."""
    breakdown = raw.get("seven_day_breakdown")
    if not isinstance(breakdown, dict) or not isinstance(breakdown.get("rows"), list):
        return None
    return {
        "window_started_at": breakdown.get("window_started_at"),
        "rows": [
            {
                "label": row.get("display_name") or row.get("key"),
                "share_percent": row.get("percent") or 0,
                "percent_of_limit": row.get("percent_of_limit") or 0,
            }
            for row in breakdown["rows"]
            if isinstance(row, dict)
        ],
    }


def _plan_name(kind: Any, tier: Any) -> str | None:
    """``claude_max`` on the ``default_claude_max_5x`` tier is "Max 5x"."""
    kind = str(kind or "").lower().removeprefix("claude_")
    plan = PLAN_LABELS.get(kind, kind.capitalize() or None)
    if plan == "Max" and isinstance(tier, str):
        return next((label for suffix, label in MAX_TIERS.items() if tier.endswith(suffix)), plan)
    return plan


def _plan(sign_in: SignIn, last: dict | None) -> dict:
    """The plan's name, looked up at most hourly. What the sign-in recorded at login is the
    fallback: it goes out of date after an upgrade."""
    checked = clock.parse_iso((last or {}).get("plan_checked_at"))
    recent = checked and (clock.now() - checked).total_seconds() < PLAN_CACHE_SECONDS
    if last and recent and last.get("credential_source") == sign_in.source:
        return {key: last.get(key) for key in ("plan", "rate_limit_tier", "plan_checked_at")}
    try:
        organisation = _get(PROFILE_URL, sign_in.token).get("organization")
    except _UNREACHABLE:
        organisation = None
    if isinstance(organisation, dict) and organisation.get("organization_type"):
        kind, tier = organisation["organization_type"], organisation.get("rate_limit_tier")
    else:
        kind, tier = sign_in.plan, sign_in.tier
    return {
        "plan": _plan_name(kind, tier) or "Claude",
        "rate_limit_tier": tier,
        "plan_checked_at": clock.iso(clock.now()),
    }


def normalise(raw: dict, source: str, plan: dict) -> dict:
    extra_usage = raw.get("extra_usage")
    return {
        **plan,
        "credential_source": source,
        "limits": _limits(raw),
        "breakdown": _breakdown(raw),
        "extra_usage_enabled": isinstance(extra_usage, dict) and bool(extra_usage.get("is_enabled")),
        "fetched_at": clock.iso(clock.now()),
    }


def _present(reading: dict | None, status: str = "ok", message: str | None = None) -> dict:
    """A reading as the caller gets it: with how it went, and countdowns that are right as of now."""
    if reading is None:
        return {"ok": False, "status": status, "message": message, "stale": False, "limits": []}
    at, stale = clock.now(), status != "ok"
    if stale:
        message = f"{message} Showing the last reading."
    limits = []
    for limit in reading["limits"]:
        reset = clock.parse_iso(limit.get("resets_at"))
        countdown = clock.minutes_until(reset, at)
        limits.append({**limit, "resets_in_minutes": countdown, "expired_window": stale and countdown == 0})
    return {
        **reading,
        "limits": limits,
        "ok": not stale,
        "status": status,
        "message": message,
        "stale": stale,
    }


def _hold_off_seconds(refusal: urllib.error.HTTPError) -> float:
    """How long to leave the endpoint alone: what it asked for, within reason, or five minutes."""
    asked = refusal.headers.get("Retry-After") or ""
    if not asked.isdigit():
        return HOLD_OFF_SECONDS
    return max(CACHE_SECONDS, min(float(asked), MAX_HOLD_OFF_SECONDS))


def read(force: bool = False) -> dict:
    """The plan's limits now, or the last reading with why a new one could not be taken.

    A reading under a minute old is reused, whichever process took it; ``force`` lowers that to
    fifteen seconds.
    """
    usable, problem = sign_ins()
    readings = _readings(usable)
    last = readings.last()
    if readings.age(last) < (FORCED_CACHE_SECONDS if force else CACHE_SECONDS):
        return _present(last)
    if not usable:
        status = "token_expired" if problem and "expired" in problem else "no_credentials"
        return _present(last, status, problem or "No Claude plan sign-in found.")
    if clock.now().timestamp() < readings.held_until():
        return _present(last, *REFUSALS[429])

    status, message = "error", None
    for sign_in in usable:
        try:
            raw = _get(USAGE_URL, sign_in.token)
        except urllib.error.HTTPError as refusal:
            status, message = REFUSALS.get(
                refusal.code, ("error", f"The usage check failed (HTTP {refusal.code}).")
            )
            if refusal.code == 429:
                readings.hold_off(_hold_off_seconds(refusal))
                break
            continue
        except _UNREACHABLE as failure:
            return _present(last, "offline", f"Could not reach Anthropic ({type(failure).__name__}).")
        reading = normalise(raw, sign_in.source, _plan(sign_in, last))
        readings.save(reading)
        return _present(reading)
    return _present(last, status, message)


def history(hours: int = 24) -> dict:
    return _readings(sign_ins()[0]).history(hours)
