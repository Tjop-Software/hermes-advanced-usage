"""The Claude plan card: Anthropic's own limits, and an estimate of what drew on them."""

from __future__ import annotations

import sqlite3
from datetime import datetime, timedelta

from . import claude_plan, clock, hermes_usage, shape, transcripts
from .tally import Group, Tally, add_to, by_tokens

ID = "claude"
TITLE = "Claude plan"
ICON = "sparkle"
ABOUT = "5-hour and weekly limits of your Claude plan, and what used it: each Hermes profile and Claude Code."
USAGE_PAGE = shape.link("claude.ai usage", "https://claude.ai/settings/usage")

SESSION = timedelta(hours=5)
WEEK = timedelta(days=7)
WINDOW_LABELS = {"session": "5 h", "today": "Today", "week": "Week"}
ESTIMATE_NOTE = (
    "An estimate, from Hermes' Anthropic calls in every profile and Claude Code's local transcripts. "
    "A session that crosses the edge of a window counts for the part inside it. "
    "The limits above are Anthropic's own figures."
)
# Anthropic names some scoped limits after a model family, not after the model ids you call:
# family, then what those model ids contain.
MODEL_FAMILIES = {"fable": ("mythos",)}


def _length(limit: dict) -> timedelta | None:
    """How long a limit's window is."""
    key, group = limit["key"], limit.get("group")
    if key in claude_plan.SESSION_KEYS or group == "session":
        return SESSION
    return WEEK if key.startswith(claude_plan.WEEKLY_PREFIXES) or group == "weekly" else None


def _start(limits: list[dict], length: timedelta, now: datetime) -> datetime:
    """When the current window of that length began: its reset time less its length. A window whose
    reset has passed, or that no limit describes, is taken to end now."""
    resets = [clock.parse_iso(limit.get("resets_at")) for limit in limits if _length(limit) == length]
    upcoming = [reset for reset in resets if reset and reset > now]
    return (min(upcoming) if upcoming else now) - length


def _family(scope_name: str) -> tuple[str, tuple[str, ...]]:
    """The name to show for a scoped limit's model family, and what its model ids contain."""
    anthropic_name = scope_name.split(" · ")[0].strip()
    contained = MODEL_FAMILIES.get(anthropic_name.lower())
    return (
        (contained[0].capitalize(), contained) if contained else (anthropic_name, (anthropic_name.lower(),))
    )


def _entries(group: Group, total: float, **extra: str) -> list[dict]:
    return [
        {
            "label": label,
            **extra,
            "calls": round(tally.calls),
            "tokens": round(tally.tokens),
            "share": round(tally.tokens / total * 100, 1) if total else 0,
        }
        for label, tally in by_tokens(group)
        if tally.calls or tally.tokens
    ]


def _used(windows: dict[str, datetime]) -> list[dict]:
    """For each window: the total drawn on the plan, by source and by model."""
    try:
        on_plan = [record for record in hermes_usage.records() if record.on_claude_plan]
    except sqlite3.Error:
        on_plan = []
    claude_code = transcripts.activity(windows)

    items = []
    for key, start in windows.items():
        hermes = hermes_usage.window(on_plan, start)
        code_total, code_models = claude_code[key]
        total = Tally()
        total.add(hermes.total)
        total.add(code_total)
        models: Group = {}
        for group in (hermes.by_model, code_models):
            for label, tally in group.items():
                add_to(models, label, tally)
        items.append(
            {
                "key": key,
                "label": WINDOW_LABELS[key],
                "since": clock.iso(start),
                "totals": total.counts(),
                "sources": sorted(
                    _entries(hermes.by_profile, total.tokens, kind="hermes")
                    + _entries({transcripts.SOURCE_LABEL: code_total}, total.tokens, kind="claude_code"),
                    key=lambda entry: -entry["tokens"],
                ),
                "models": _entries(models, total.tokens),
            }
        )
    return items


def _meter(limit: dict, week_models: list[dict], now: datetime) -> dict:
    meter = shape.meter(
        limit["key"],
        limit["label"],
        limit["percent_precise"],
        resets_at=limit.get("resets_at"),
        level=limit.get("severity"),
        shown_percent=limit.get("percent"),
        detail="This window has reset since the reading." if limit.get("expired_window") else None,
    )
    length, reset = _length(limit), clock.parse_iso(meter["resets_at"])
    meter["window_minutes"] = int(length.total_seconds() // 60) if length else None
    if length and reset:
        elapsed = 1 - (reset - now) / length
        meter["elapsed_percent"] = round(max(0.0, min(1.0, elapsed)) * 100, 1)

    scope_name = limit.get("scope_name")
    if scope_name:
        family, contained = _family(scope_name)
        meter["label"] = f"Weekly · {family}" if length == WEEK else family
        meter["scope"] = {
            "name": family,
            "anthropic_name": scope_name.split(" · ")[0],
            "share_of_weekly": limit.get("share_of_weekly"),
            "allowance_of_weekly": limit.get("allowance_of_weekly"),
        }
        meter["models"] = [
            model for model in week_models if any(part in model["label"].lower() for part in contained)
        ]
    return meter


def build(force: bool = False) -> dict:
    reading = claude_plan.read(force=force)
    limits = reading["limits"]
    if not limits and reading["status"] == "no_credentials":
        return shape.unavailable(ID, TITLE, reading["message"], icon=ICON)

    now = clock.now()
    windows = {
        "session": _start(limits, SESSION, now),
        "today": clock.local_midnight(),
        "week": _start(limits, WEEK, now),
    }
    used = _used(windows)
    week_models = next(item["models"] for item in used if item["key"] == "week")
    surfaces = [
        row
        for row in (reading.get("breakdown") or {}).get("rows", [])
        if row["share_percent"] or row["percent_of_limit"]
    ]

    plan = reading.get("plan") or "Claude"
    card = shape.card(
        ID, TITLE, icon=ICON, subtitle=f"{plan} · shared by Hermes' Anthropic sign-in and Claude Code"
    )
    card.update(
        status="ok" if reading["ok"] else "stale" if limits else "error",
        stale=reading["stale"],
        message=reading["message"],
        fetched_at=reading.get("fetched_at") or card["fetched_at"],
        link=USAGE_PAGE,
        plan=reading.get("plan"),
        credential_source=reading.get("credential_source"),
        meters=[_meter(limit, week_models, now) for limit in limits],
        surfaces=surfaces,
        tabs={"title": "What used the plan", "note": ESTIMATE_NOTE, "items": used},
    )
    if surfaces:
        rows = [
            {
                "label": row["label"],
                "value": f"{row['share_percent']}% of use · {row['percent_of_limit']}% of limit",
                "hint": None,
                "share": row["share_percent"],
            }
            for row in surfaces
        ]
        card["sections"].append({"title": "This week by surface, as Anthropic counts it", "rows": rows})
    if reading.get("extra_usage_enabled"):
        card["details"].append("Extra usage (pay-as-you-go credits) is switched on for this plan.")
    return card
