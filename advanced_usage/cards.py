"""Source registry: build, cache and combine cards."""
from __future__ import annotations

import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from typing import Callable, Optional

from . import accounts, claude_code, common, hermes_activity

CARD_TTL_SECONDS = 60
CLAUDE_USAGE_URL = "https://claude.ai/settings/usage"
ENTRY_LABELS = {"session": "5 h", "today": "Today", "week": "Week"}


# Anthropic sometimes names a scoped limit after an internal family rather than the model id you call
# ("Fable" covers claude-mythos-*). Map family name -> substrings that identify the local model ids.
MODEL_FAMILY_ALIASES = {"fable": ("mythos",)}
WINDOW_MINUTES = {"session": 300, "five_hour": 300, "weekly": 10080, "seven_day": 10080}


def _window_minutes(key: str, group: Optional[str]) -> Optional[int]:
    for prefix, minutes in WINDOW_MINUTES.items():
        if key.startswith(prefix) or group == prefix:
            return minutes
    return None


def _family_match(scope_name: str) -> tuple[str, tuple[str, ...]]:
    """(display name, model-id substrings) for a scoped limit's model family."""
    key = scope_name.split(" · ")[0].strip().lower()
    subs = MODEL_FAMILY_ALIASES.get(key)
    if subs:
        return subs[0].capitalize(), subs
    return scope_name.split(" · ")[0], (key,)


def _activity(session_start: Optional[str], week_start: Optional[str]) -> tuple[dict, list]:
    """Per window: combined Hermes (all profiles) + Claude Code activity. Returns (windows, items)."""
    try:
        local = claude_code.local_activity(session_start, week_start)
    except Exception:
        local = None
    now = common.now()
    windows = {
        "session": common.parse_iso(session_start) or now - timedelta(hours=5),
        "today": datetime.now().astimezone().replace(hour=0, minute=0, second=0, microsecond=0),
        "week": common.parse_iso(week_start) or now - timedelta(days=7),
    }
    try:
        hermes = hermes_activity.plan_usage(windows)
    except Exception:
        hermes = None
    combined = {}
    for key in windows:
        h = (hermes or {}).get(key) or hermes_activity._plan_bucket()
        c = ((local or {}).get("windows") or {}).get(key) or claude_code._bucket()
        tok = {k: h[k] + c[k] for k in ("input_tokens", "output_tokens", "cache_read_tokens", "cache_write_tokens")}
        sources = [{"label": name, "kind": "hermes", "calls": v[0], "tokens": v[1]} for name, v in h["by_profile"].items()]
        if c["messages"]:
            sources.append({"label": "Claude Code", "kind": "claude_code", "calls": c["messages"],
                            "tokens": sum(c[k] for k in tok)})
        models: dict[str, list] = {}
        for name, v in h["by_model"].items():
            m = models.setdefault(name, [0.0, 0.0])
            m[0] += v[0]
            m[1] += v[1]
        for name, v in c["by_model"].items():
            m = models.setdefault(name, [0.0, 0.0])
            m[0] += v["messages"]
            m[1] += v["total_tokens"]
        combined[key] = {"tok": tok, "calls": h["calls"] + c["messages"], "sources": sources,
                         "models": [{"label": n, "calls": v[0], "tokens": v[1]} for n, v in models.items()]}
    return windows, combined if (local or hermes) else {}


def _claude_card(force: bool = False, **_) -> dict:
    title = "Claude plan"
    usage = claude_code.get_usage(force=force)
    if not usage.get("limits") and usage.get("status") == "no_credentials":
        return common.unavailable("claude", title, usage.get("message") or "Claude Code is not signed in.",
                                  icon="sparkle")
    out = common.card("claude", title, icon="sparkle",
                      subtitle=f"{usage.get('plan') or 'Claude'} · shared by Hermes' Anthropic sign-in and Claude Code")
    out["plan"] = usage.get("plan")
    out["credential_source"] = usage.get("credential_source")
    out["link"] = {"label": "claude.ai usage", "url": CLAUDE_USAGE_URL}
    out["status"] = "ok" if usage.get("ok") else ("stale" if usage.get("limits") else "error")
    out["stale"] = bool(usage.get("stale"))
    out["message"] = usage.get("message")
    out["fetched_at"] = usage.get("fetched_at") or out["fetched_at"]

    session = next((l for l in usage.get("limits", []) if l["key"] in ("session", "five_hour")), None)
    b = usage.get("breakdown") or {}
    reset_dt = common.parse_iso(session.get("resets_at")) if session else None
    session_start = common.iso(reset_dt - timedelta(hours=5)) if reset_dt is not None else None
    windows, activity = _activity(session_start, b.get("window_started_at"))
    week_models = (activity.get("week") or {}).get("models", [])
    now = common.now()

    for l in usage.get("limits", []):
        m = common.meter(l["key"], l["label"], l.get("percent_precise"), l.get("resets_at"),
                         sev=l.get("severity"), display_percent=l.get("percent"))
        if l.get("expired_window"):
            m["detail"] = "Window has reset since this reading"
        minutes = _window_minutes(l["key"], l.get("group"))
        reset = common.parse_iso(m.get("resets_at"))
        m["window_minutes"] = minutes
        if minutes and reset:
            elapsed = minutes - (reset - now).total_seconds() / 60
            m["elapsed_percent"] = round(max(0.0, min(100.0, elapsed / minutes * 100)), 1)
        scope = l.get("scope_name")
        if scope:
            family, subs = _family_match(scope)
            m["scope"] = {"name": family, "anthropic_name": scope.split(" · ")[0],
                          "share_of_weekly": l.get("share_of_weekly"),
                          "allowance_of_weekly": l.get("allowance_of_weekly")}
            m["label"] = f"Weekly · {family}" if l["key"].startswith(("weekly", "seven_day")) else family
            matched = [x for x in week_models if any(s in x["label"].lower() for s in subs)]
            m["models"] = sorted(matched, key=lambda x: -x["tokens"])
            for x in matched:
                x["scoped_limit"] = m["label"]
        out["meters"].append(m)
    if session:
        out["sparkline"] = session["key"]

    rows = [r for r in b.get("rows", []) if r.get("share_percent") or r.get("percent_of_limit")]
    if rows:
        out["surfaces"] = [{"label": r["label"], "share_percent": r.get("share_percent") or 0,
                            "percent_of_limit": r.get("percent_of_limit") or 0} for r in rows]
        out["sections"].append({"title": "This week by surface", "rows": [
            {"label": r["label"], "value": f"{r.get('share_percent') or 0}% of use · {r.get('percent_of_limit') or 0}% of limit",
             "hint": None} for r in rows]})
    if usage.get("extra_usage_enabled"):
        out["details"].append("Extra usage (pay-as-you-go credits) is switched on for this plan.")

    # What drew on the plan in each of its own windows. The meters are Anthropic's figures; this is context.
    if activity:
        items = []
        for key, since in windows.items():
            a = activity[key]
            tok, total = a["tok"], sum(a["tok"].values())
            for row in a["sources"] + a["models"]:
                row["share"] = round(row["tokens"] / total * 100, 1) if total else 0
            sources = sorted([s for s in a["sources"] if s["tokens"] or s["calls"]], key=lambda s: -s["tokens"])
            models = sorted(a["models"], key=lambda s: -s["tokens"])
            sections = []
            if sources:
                sections.append({"title": "By source", "rows": [
                    {"label": (f"Hermes · {s['label']}" if s["kind"] == "hermes" else s["label"]),
                     "value": f"{common.compact(s['calls'])} calls · {common.compact(s['tokens'])} tok",
                     "hint": f"{s['share']:.0f}% of tokens"} for s in sources]})
            if models:
                sections.append({"title": "By model", "rows": [
                    {"label": s["label"], "value": f"{common.compact(s['calls'])} calls · {common.compact(s['tokens'])} tok",
                     "hint": f"{s['share']:.0f}% of tokens"} for s in models]})
            items.append({"key": key, "label": ENTRY_LABELS.get(key, key), "since": common.iso(since),
                          "totals": {"calls": round(a["calls"]), "tokens": round(total), **{k: round(v) for k, v in tok.items()}},
                          "sources": sources, "models": models,
                          "stats": [
                              {"label": "API calls", "value": common.compact(a["calls"]), "hint": None},
                              {"label": "Output tokens", "value": common.compact(tok["output_tokens"]), "hint": None},
                              {"label": "Total tokens", "value": common.compact(total),
                               "hint": (f"Input {common.compact(tok['input_tokens'])} · cache read {common.compact(tok['cache_read_tokens'])}"
                                        f" · cache write {common.compact(tok['cache_write_tokens'])} · output {common.compact(tok['output_tokens'])}")},
                          ], "sections": sections})
        out["tabs"] = {"title": "What used the plan", "items": items}
        out["details"].append("Activity is Hermes' Anthropic calls from every profile plus local Claude Code "
                              "transcripts. Sessions spanning a window edge are pro-rated, so treat it as an estimate; "
                              "the limit meters are Anthropic's own figures.")
    return out


SOURCES: dict[str, dict] = {
    "claude": {"title": "Claude plan", "build": _claude_card, "default": True,
               "about": "5-hour and weekly limits of your Claude Pro/Max plan, plus what used it (Hermes profiles, Claude Code)."},
    "hermes": {"title": "Hermes activity", "build": hermes_activity.build_card, "default": True,
               "about": "Hermes' own sessions: tokens, API calls and estimated cost by model and surface."},
    "nous": {"title": "Nous Portal", "build": accounts.build_nous_card, "default": True,
             "about": "Nous Portal subscription and credit balance."},
    "openai-codex": {"title": "OpenAI Codex", "build": lambda **kw: accounts.build_provider_card("openai-codex", **kw),
                     "default": True, "about": "Codex (ChatGPT plan) 5-hour and weekly windows."},
    "openrouter": {"title": "OpenRouter", "build": lambda **kw: accounts.build_provider_card("openrouter", **kw),
                   "default": True, "about": "OpenRouter credit balance."},
    "anthropic": {"title": "Anthropic (Hermes route)", "build": lambda **kw: accounts.build_provider_card("anthropic", **kw),
                  "default": False,
                  "about": "Hermes' own Anthropic credential. Usually the same plan as the Claude card — off by default."},
}

_cache: dict[str, tuple[float, dict]] = {}
_locks: dict[str, threading.Lock] = {sid: threading.Lock() for sid in SOURCES}


def list_sources() -> list[dict]:
    return [{"id": sid, "title": s["title"], "default": s["default"], "about": s["about"]} for sid, s in SOURCES.items()]


def build(source_id: str, force: bool = False) -> dict:
    spec = SOURCES[source_id]
    with _locks[source_id]:
        hit = _cache.get(source_id)
        if hit and not force and time.time() - hit[0] < CARD_TTL_SECONDS:
            return hit[1]
        try:
            result = spec["build"](force=force)
        except Exception as exc:  # a broken source must never take the others down
            result = common.unavailable(source_id, spec["title"], f"Source failed ({type(exc).__name__}).")
            result["status"] = "error"
        _cache[source_id] = (time.time(), result)
        return result


def overview(ids: Optional[list[str]] = None, force: bool = False) -> dict:
    wanted = [i for i in (ids or [s for s, v in SOURCES.items() if v["default"]]) if i in SOURCES]
    with ThreadPoolExecutor(max_workers=min(6, max(1, len(wanted)))) as pool:
        cards = list(pool.map(lambda sid: build(sid, force), wanted))
    hottest = None
    for c in cards:
        for m in c.get("meters", []):
            if m.get("percent_precise") is not None and (hottest is None or m["percent_precise"] > hottest["percent_precise"]):
                hottest = {**m, "card": c["id"], "card_title": c["title"]}
    return {"cards": cards, "hottest": hottest, "generated_at": common.iso(common.now())}


def history(hours: int = 24) -> dict:
    return claude_code.history(hours)
