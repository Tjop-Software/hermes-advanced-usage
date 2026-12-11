"""Hermes' own activity: tokens, API calls and estimated cost from the session store (read-only).

Sessions are attributed to the window they *started* in, so a long session that crosses midnight
counts towards the day it began. Costs are Hermes' estimates at API list prices — on a subscription
route (e.g. Anthropic OAuth) they show what the usage would have cost, not what you were billed.
"""
from __future__ import annotations

import sqlite3
from datetime import datetime, timedelta
from pathlib import Path

from . import common
from .claude_code import hermes_home

COLUMNS = ("source, model, billing_provider, input_tokens, output_tokens, cache_read_tokens, "
           "cache_write_tokens, reasoning_tokens, estimated_cost_usd, actual_cost_usd, api_call_count, "
           "tool_call_count, started_at")
PLATFORM_LABELS = {"local": "Desktop / CLI", "oneshot": "One-shot (hermes -z)", "cron": "Routines (cron)",
                   "api_server": "API server", "acp": "IDE (ACP)"}


def _db_path() -> Path:
    return hermes_home() / "state.db"


def hermes_root() -> Path:
    """The Hermes root that holds every profile (``<root>/profiles/<name>``), even when run from a profile."""
    home = hermes_home()
    return home.parent.parent if home.parent.name == "profiles" else home


def profile_dbs() -> list[tuple[str, Path]]:
    """``(profile name, state.db)`` for the default profile and every named profile that has a session store."""
    root = hermes_root()
    out = [("default", root / "state.db")]
    prof = root / "profiles"
    if prof.is_dir():
        out += [(p.name, p / "state.db") for p in sorted(prof.iterdir()) if p.is_dir()]
    return [(name, db) for name, db in out if db.is_file()]


def _query(db: Path, sql: str, args: tuple) -> list[tuple]:
    conn = sqlite3.connect(db.resolve().as_uri() + "?mode=ro", uri=True, timeout=5)
    try:
        return conn.execute(sql, args).fetchall()
    finally:
        conn.close()


def _rows(since_ts: float) -> list[tuple]:
    """Sessions from every profile, each tagged with its profile name (last column)."""
    rows: list[tuple] = []
    errors = 0
    dbs = profile_dbs()
    for name, db in dbs:
        try:
            rows += [r + (name,) for r in _query(db, f"SELECT {COLUMNS} FROM sessions WHERE started_at >= ?", (since_ts,))]
        except sqlite3.Error:
            errors += 1
    if dbs and errors == len(dbs):
        raise sqlite3.Error("no session store could be read")
    return rows


# ── Anthropic plan usage from Hermes (all profiles) ──────────────────────────

def _plan_bucket() -> dict:
    return {"calls": 0, "input_tokens": 0, "output_tokens": 0, "cache_read_tokens": 0, "cache_write_tokens": 0,
            "by_profile": {}, "by_model": {}}


def plan_usage(windows: dict) -> dict:
    """Hermes' calls on the Anthropic route (the Claude plan when signed in with OAuth), per window, across profiles.

    Hermes records usage per session and model with first/last call times, not per call, so a session that
    straddles a window edge is pro-rated linearly over its active span. Treat the result as an estimate.
    """
    out = {name: _plan_bucket() for name in windows}
    oldest = min(w.timestamp() for w in windows.values())
    now_ts = common.now().timestamp()
    for profile, db in profile_dbs():
        try:
            rows = _query(db, "SELECT model, api_call_count, input_tokens, output_tokens, cache_read_tokens, "
                              "cache_write_tokens, first_seen, last_seen FROM session_model_usage "
                              "WHERE billing_provider = 'anthropic' AND COALESCE(billing_base_url, '') "
                              "LIKE '%api.anthropic.com%' AND last_seen >= ?", (oldest,))
        except sqlite3.Error:
            continue
        for model, calls, i, o, cr, cw, first, last in rows:
            last = float(last or now_ts)
            first = float(first or last)
            span = max(last - first, 0.0)
            for name, since in windows.items():
                start = since.timestamp()
                if last < start:
                    continue
                share = 1.0 if first >= start or span == 0 else (last - start) / span
                b = out[name]
                vals = [(calls or 0) * share, (i or 0) * share, (o or 0) * share, (cr or 0) * share, (cw or 0) * share]
                for k, v in zip(("calls", "input_tokens", "output_tokens", "cache_read_tokens", "cache_write_tokens"), vals):
                    b[k] += v
                total = sum(vals[1:])
                p = b["by_profile"].setdefault(profile, [0.0, 0.0])
                p[0] += vals[0]
                p[1] += total
                m = b["by_model"].setdefault(str(model or "unknown").split("/")[-1], [0.0, 0.0])
                m[0] += vals[0]
                m[1] += total
    return out


def _window(rows: list[tuple], since: datetime, key: str, label: str) -> dict:
    ts = since.timestamp()
    sessions = calls = tools = 0
    tok = {"in": 0, "out": 0, "cr": 0, "cw": 0, "rs": 0}
    cost = 0.0
    models: dict[str, list] = {}
    platforms: dict[str, list] = {}
    providers: dict[str, float] = {}
    profiles: dict[str, list] = {}
    for (src, model, prov, i, o, cr, cw, rs, est, act, api_calls, tool_calls, started, profile) in rows:
        if (started or 0) < ts:
            continue
        total = (i or 0) + (o or 0) + (cr or 0) + (cw or 0)
        if not total and not (api_calls or 0):
            continue  # sessions that never reached a model (aborted one-shots) are noise
        sessions += 1
        calls += api_calls or 0
        tools += tool_calls or 0
        tok["in"] += i or 0
        tok["out"] += o or 0
        tok["cr"] += cr or 0
        tok["cw"] += cw or 0
        tok["rs"] += rs or 0
        c = float(act if act is not None else est or 0)
        cost += c
        m = models.setdefault(str(model or "unknown").split("/")[-1], [0, 0, 0.0])
        m[0] += 1
        m[1] += total
        m[2] += c
        p = platforms.setdefault(PLATFORM_LABELS.get(src, src or "unknown"), [0, 0])
        p[0] += 1
        p[1] += total
        if prov:
            providers[prov] = providers.get(prov, 0.0) + total
        pr = profiles.setdefault(profile, [0, 0, 0.0])
        pr[0] += 1
        pr[1] += total
        pr[2] += c
    total_tokens = tok["in"] + tok["out"] + tok["cr"] + tok["cw"]
    sections = []
    if len(profiles) > 1:
        sections.append({"title": "By profile", "rows": [
            {"label": name, "value": f"{common.compact(v[1])} tok · {common.usd(v[2])}", "hint": f"{v[0]} session(s)"}
            for name, v in sorted(profiles.items(), key=lambda kv: -kv[1][1])]})
    if models:
        sections.append({"title": "By model", "rows": [
            {"label": name, "value": f"{common.compact(v[1])} tok · {common.usd(v[2])}", "hint": f"{v[0]} session(s)"}
            for name, v in sorted(models.items(), key=lambda kv: -kv[1][1])]})
    if platforms:
        sections.append({"title": "By surface", "rows": [
            {"label": name, "value": f"{v[0]} session(s) · {common.compact(v[1])} tok", "hint": None}
            for name, v in sorted(platforms.items(), key=lambda kv: -kv[1][1])]})
    if providers:
        sections.append({"title": "By provider", "rows": [
            {"label": name, "value": f"{common.compact(v)} tok", "hint": None}
            for name, v in sorted(providers.items(), key=lambda kv: -kv[1])]})
    return {
        "key": key, "label": label, "since": common.iso(since),
        "stats": [
            {"label": "Sessions", "value": str(sessions), "hint": f"{calls} API calls · {tools} tool calls"},
            {"label": "Total tokens", "value": common.compact(total_tokens),
             "hint": (f"Input {common.compact(tok['in'])} · cache read {common.compact(tok['cr'])} · "
                      f"cache write {common.compact(tok['cw'])} · output {common.compact(tok['out'])} · "
                      f"reasoning {common.compact(tok['rs'])}")},
            {"label": "Est. cost", "value": common.usd(cost),
             "hint": "Hermes' estimate at API list prices; on a subscription route this is the API-equivalent value."},
        ],
        "sections": sections,
        "_cost": cost,
        "_tokens": total_tokens,
    }


def build_card(**_) -> dict:
    title = "Hermes activity"
    if not profile_dbs():
        return common.unavailable("hermes", title, "No Hermes session store found.", icon="hubot")
    local_midnight = datetime.now().astimezone().replace(hour=0, minute=0, second=0, microsecond=0)
    now = common.now()
    windows = [("today", "Today", local_midnight), ("week", "7 days", now - timedelta(days=7)),
               ("month", "30 days", now - timedelta(days=30))]
    try:
        rows = _rows(min(w[2] for w in windows).timestamp())
    except sqlite3.Error as exc:
        out = common.unavailable("hermes", title, f"Session store could not be read ({type(exc).__name__}).",
                                 icon="hubot")
        out["status"] = "error"
        return out
    items = [_window(rows, since, key, label) for key, label, since in windows]
    n = len(profile_dbs())
    out = common.card("hermes", title, icon="hubot",
                      subtitle=f"Tokens & estimated cost from Hermes sessions · {n} profile{'s' if n != 1 else ''}")
    today = items[0]
    out["stats"] = [
        {"label": "Today", "value": common.usd(today["_cost"]), "hint": f"{common.compact(today['_tokens'])} tokens"},
        {"label": "7 days", "value": common.usd(items[1]["_cost"]), "hint": f"{common.compact(items[1]['_tokens'])} tokens"},
        {"label": "30 days", "value": common.usd(items[2]["_cost"]), "hint": f"{common.compact(items[2]['_tokens'])} tokens"},
    ]
    for item in items:
        item.pop("_cost")
        item.pop("_tokens")
    out["tabs"] = {"title": "Breakdown", "items": items}
    out["details"] = ["Costs are estimates at API list prices; subscription routes are not billed per token."]
    return out
