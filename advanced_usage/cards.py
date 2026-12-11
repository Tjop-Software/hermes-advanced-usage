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


def _claude_card(force: bool = False, **_) -> dict:
    title = "Claude plan"
    usage = claude_code.get_usage(force=force)
    if not usage.get("limits") and usage.get("status") == "no_credentials":
        return common.unavailable("claude", title, usage.get("message") or "Claude Code is not signed in.",
                                  icon="sparkle")
    out = common.card("claude", title, icon="sparkle",
                      subtitle=f"{usage.get('plan') or 'Claude'} · shared by Hermes' Anthropic sign-in and Claude Code")
    out["link"] = {"label": "See all", "url": CLAUDE_USAGE_URL}
    out["status"] = "ok" if usage.get("ok") else ("stale" if usage.get("limits") else "error")
    out["stale"] = bool(usage.get("stale"))
    out["message"] = usage.get("message")
    out["fetched_at"] = usage.get("fetched_at") or out["fetched_at"]
    for l in usage.get("limits", []):
        m = common.meter(l["key"], l["label"], l.get("percent_precise"), l.get("resets_at"),
                         sev=l.get("severity"), display_percent=l.get("percent"))
        if l.get("expired_window"):
            m["detail"] = "Window has reset since this reading"
        out["meters"].append(m)
    session = next((l for l in usage.get("limits", []) if l["key"] in ("session", "five_hour")), None)
    if session:
        out["sparkline"] = session["key"]
    b = usage.get("breakdown") or {}
    rows = [r for r in b.get("rows", []) if r.get("share_percent") or r.get("percent_of_limit")]
    if rows:
        out["sections"].append({"title": "This week by surface", "rows": [
            {"label": r["label"], "value": f"{r.get('share_percent') or 0}% of use · {r.get('percent_of_limit') or 0}% of limit",
             "hint": None} for r in rows]})
    if usage.get("extra_usage_enabled"):
        out["details"].append("Extra usage (pay-as-you-go credits) is switched on for this plan.")

    # What drew on the plan in each of its own windows: Hermes (every profile, Anthropic route) and local
    # Claude Code transcripts. The meters above are Anthropic's authoritative numbers; this is context.
    reset_dt = common.parse_iso(session.get("resets_at")) if session else None
    session_start = common.iso(reset_dt - timedelta(hours=5)) if reset_dt is not None else None
    week_start = b.get("window_started_at")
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
    if local or hermes:
        items = []
        for key, since in windows.items():
            h = (hermes or {}).get(key) or hermes_activity._plan_bucket()
            c = ((local or {}).get("windows") or {}).get(key) or claude_code._bucket()
            tok = {k: h[k] + c[k] for k in ("input_tokens", "output_tokens", "cache_read_tokens", "cache_write_tokens")}
            total = sum(tok.values())
            calls = h["calls"] + c["messages"]
            sources = [(f"Hermes · {name}", v[0], v[1]) for name, v in h["by_profile"].items()]
            if c["messages"]:
                cc_total = sum(c[k] for k in tok)
                sources.append(("Claude Code (local)", c["messages"], cc_total))
            models: dict[str, list] = {}
            for name, v in h["by_model"].items():
                m = models.setdefault(name, [0.0, 0.0])
                m[0] += v[0]
                m[1] += v[1]
            for name, v in c["by_model"].items():
                m = models.setdefault(name, [0.0, 0.0])
                m[0] += v["messages"]
                m[1] += v["total_tokens"]
            sections = []
            if sources:
                sections.append({"title": "By source", "rows": [
                    {"label": label, "value": f"{common.compact(n)} calls · {common.compact(t)} tok",
                     "hint": f"{(t / total * 100) if total else 0:.0f}% of tokens"}
                    for label, n, t in sorted(sources, key=lambda s: -s[2]) if t or n]})
            if models:
                sections.append({"title": "By model", "rows": [
                    {"label": name, "value": f"{common.compact(v[0])} calls · {common.compact(v[1])} tok", "hint": None}
                    for name, v in sorted(models.items(), key=lambda kv: -kv[1][1])]})
            items.append({"key": key, "label": ENTRY_LABELS.get(key, key), "since": common.iso(since), "stats": [
                {"label": "API calls", "value": common.compact(calls), "hint": None},
                {"label": "Output tokens", "value": common.compact(tok["output_tokens"]), "hint": None},
                {"label": "Total tokens", "value": common.compact(total),
                 "hint": (f"Input {common.compact(tok['input_tokens'])} · cache read {common.compact(tok['cache_read_tokens'])}"
                          f" · cache write {common.compact(tok['cache_write_tokens'])} · output {common.compact(tok['output_tokens'])}")},
            ], "sections": sections})
        out["tabs"] = {"title": "What used the plan (estimate)", "items": items}
        out["details"].append("Activity tabs: Hermes' Anthropic calls from every profile plus local Claude Code "
                              "transcripts. Sessions spanning a window edge are pro-rated, so treat them as estimates; "
                              "the meters are Anthropic's own figures.")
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
