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


def _rows(since_ts: float) -> list[tuple]:
    uri = _db_path().resolve().as_uri() + "?mode=ro"
    conn = sqlite3.connect(uri, uri=True, timeout=5)
    try:
        return conn.execute(f"SELECT {COLUMNS} FROM sessions WHERE started_at >= ?", (since_ts,)).fetchall()
    finally:
        conn.close()


def _window(rows: list[tuple], since: datetime, key: str, label: str) -> dict:
    ts = since.timestamp()
    sessions = calls = tools = 0
    tok = {"in": 0, "out": 0, "cr": 0, "cw": 0, "rs": 0}
    cost = 0.0
    models: dict[str, list] = {}
    platforms: dict[str, list] = {}
    providers: dict[str, float] = {}
    for (src, model, prov, i, o, cr, cw, rs, est, act, api_calls, tool_calls, started) in rows:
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
    total_tokens = tok["in"] + tok["out"] + tok["cr"] + tok["cw"]
    sections = []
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
    if not _db_path().is_file():
        return common.unavailable("hermes", title, "No Hermes session store found for this profile.", icon="hubot")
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
    out = common.card("hermes", title, icon="hubot", subtitle="Tokens & estimated cost from Hermes sessions")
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
