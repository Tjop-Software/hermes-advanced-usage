"""Advanced Usage, agent half: the read-only ``usage_overview`` tool.

It returns the same cards the desktop page shows, so an agent can check how much of a limit is left
before it starts heavy work.
"""

from __future__ import annotations

import importlib.util
import json
import logging
import sys
from pathlib import Path

_log = logging.getLogger("advanced_usage.tool")

_LOADER_PATH = Path(__file__).resolve().parent / "_loader.py"
_LOADER_NAME = "hermes_plugin_advanced_usage_loader"

TOOL_NAME = "usage_overview"
SOURCE_IDS = ["claude", "hermes", "nous", "openai-codex", "openrouter", "anthropic"]
SUMMARY_FIELDS = (
    "id",
    "title",
    "subtitle",
    "status",
    "message",
    "stale",
    "fetched_at",
    "meters",
    "stats",
    "details",
)
DETAIL_FIELDS = ("sections", "tabs", "daily")

TOOL_SCHEMA = {
    "name": TOOL_NAME,
    "description": (
        "Read the user's AI usage across sources in one call: Claude plan limits (5-hour and weekly, shared "
        "by Claude Code and Hermes' Anthropic route), Hermes' own token use and estimated cost, Nous Portal "
        "credits, and OpenAI Codex / OpenRouter limits when connected. Each source returns meters (percent "
        "used, reset time), stats and breakdowns. Check this before delegating large or long-running work "
        "(e.g. to Claude Code) and warn the user when a meter is above ~80%. Read-only; cached for 60 "
        "seconds. The user does not see this result: state the numbers they asked for in your answer."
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


def _usage():
    """The usage package, through the loader the HTTP backend shares (one copy per process)."""
    loader = sys.modules.get(_LOADER_NAME)
    if loader is None:
        spec = importlib.util.spec_from_file_location(_LOADER_NAME, _LOADER_PATH)
        loader = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(loader)
        sys.modules[_LOADER_NAME] = loader
    return loader.usage()


def _brief(card: dict, detail: bool) -> dict:
    """A card without what only the page needs, and without its empty fields."""
    fields = SUMMARY_FIELDS + (DETAIL_FIELDS if detail else ())
    return {name: card[name] for name in fields if card.get(name) not in (None, [], "")}


def overview(sources: list[str] | None = None, detail: bool = False) -> dict:
    result = _usage().overview(sources or None)
    connected = [card for card in result["cards"] if card["status"] != "unavailable"]
    return {
        "cards": [_brief(card, detail) for card in connected],
        "not_connected": [card["title"] for card in result["cards"] if card["status"] == "unavailable"],
        "hottest": result["hottest"],
    }


def _handle(args, **_):
    args = args or {}
    try:
        payload = overview(args.get("sources"), bool(args.get("detail")))
    except Exception as error:
        # Only the kind of failure goes to the model: a message could carry a credential.
        _log.exception("usage_overview failed")
        payload = {"ok": False, "status": "error", "message": f"Usage check failed: {type(error).__name__}"}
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
