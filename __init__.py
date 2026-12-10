"""Advanced Usage — agent half: one read-only tool over every usage source."""
from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path

_LOADER_PATH = Path(__file__).resolve().parent / "_loader.py"
_LOADER_NAME = "_advanced_usage_loader"

SOURCE_IDS = ["claude", "hermes", "nous", "openai-codex", "openrouter", "anthropic"]
TOOL_NAME = "usage_overview"
TOOL_SCHEMA = {
    "name": TOOL_NAME,
    "description": (
        "Read the user's AI usage across sources in one call: Claude plan limits (5-hour and weekly, shared by "
        "Claude Code and Hermes' Anthropic route), Hermes' own token use and estimated cost, Nous Portal credits, "
        "and OpenAI Codex / OpenRouter limits when connected. Each source returns meters (percent used, reset "
        "time), stats and breakdowns. Check this before delegating large or long-running work (e.g. to Claude "
        "Code) and warn the user when a meter is above ~80%. Read-only; cached for 60 seconds. The user does not "
        "see this result: state the numbers they asked for in your answer."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "sources": {
                "type": "array",
                "items": {"type": "string", "enum": SOURCE_IDS},
                "description": "Sources to read. Default: claude, hermes, nous, openai-codex, openrouter.",
            },
            "detail": {
                "type": "boolean",
                "default": False,
                "description": "Include per-model / per-surface breakdowns (larger result).",
            },
        },
        "additionalProperties": False,
    },
}


def _cards():
    if _LOADER_NAME not in sys.modules:
        spec = importlib.util.spec_from_file_location(_LOADER_NAME, _LOADER_PATH)
        mod = importlib.util.module_from_spec(spec)
        sys.modules[_LOADER_NAME] = mod
        spec.loader.exec_module(mod)
    return sys.modules[_LOADER_NAME].load("cards")


def _slim(card: dict, detail: bool) -> dict:
    keep = ("id", "title", "subtitle", "status", "message", "stale", "fetched_at", "meters", "stats", "details")
    out = {k: card.get(k) for k in keep if card.get(k) not in (None, [], "")}
    if detail:
        if card.get("sections"):
            out["sections"] = card["sections"]
        if card.get("tabs"):
            out["tabs"] = card["tabs"]
    return out


def _handle(args, **kwargs):
    args = args or {}
    try:
        result = _cards().overview(args.get("sources") or None)
        detail = bool(args.get("detail"))
        payload = {
            "cards": [_slim(c, detail) for c in result["cards"] if c.get("status") != "unavailable"],
            "not_connected": [c["title"] for c in result["cards"] if c.get("status") == "unavailable"],
            "hottest": result.get("hottest"),
        }
    except Exception as exc:  # never surface a traceback (or a credential) to the model
        payload = {"ok": False, "status": "error", "message": f"Usage check failed: {type(exc).__name__}"}
    return json.dumps(payload, ensure_ascii=False)


def register(ctx):
    ctx.register_tool(
        name=TOOL_NAME,
        toolset="advanced_usage",
        schema=TOOL_SCHEMA,
        handler=_handle,
        description=TOOL_SCHEMA["description"],
        emoji="📊",
    )


__all__ = ["register"]
