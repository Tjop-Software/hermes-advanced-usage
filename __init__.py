"""Claude Code Usage — agent half: a read-only tool for checking plan headroom."""
from __future__ import annotations

import hashlib
import importlib.util
import json
import sys
from pathlib import Path

_CORE_PATH = Path(__file__).resolve().parent / "usage_core.py"
_CORE_NAME = "_claude_code_usage_core_" + hashlib.sha256(str(_CORE_PATH).encode()).hexdigest()[:12]


def _core():
    module = sys.modules.get(_CORE_NAME)
    if module is None:
        spec = importlib.util.spec_from_file_location(_CORE_NAME, _CORE_PATH)
        module = importlib.util.module_from_spec(spec)
        sys.modules[_CORE_NAME] = module
        try:
            spec.loader.exec_module(module)
        except Exception:
            sys.modules.pop(_CORE_NAME, None)
            raise
    return module


TOOL_NAME = "claude_code_usage"
TOOL_SCHEMA = {
    "name": TOOL_NAME,
    "description": (
        "Read the user's Claude plan usage limits as used by Claude Code: the rolling 5-hour session limit "
        "and the weekly limit(s), each with percent used and reset time, plus this week's split by surface "
        "(Claude Code, chat, …). Check this before delegating large or long-running work to Claude Code, "
        "and tell the user if a limit is above ~80%. Set include_local=true for token totals by model from "
        "Claude Code's local transcripts. Read-only; results are cached for 60 seconds."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "include_local": {
                "type": "boolean",
                "description": "Also return local token totals (5-hour window, today, this week) by model.",
                "default": False,
            }
        },
        "additionalProperties": False,
    },
}


def _handle(args, **kwargs):
    try:
        result = _core().summary(include_local=bool((args or {}).get("include_local")))
    except Exception as exc:  # never surface a traceback (or a token) to the model
        result = {"ok": False, "status": "error", "message": f"Usage check failed: {type(exc).__name__}"}
    return json.dumps(result, ensure_ascii=False)


def register(ctx):
    ctx.register_tool(
        name=TOOL_NAME,
        toolset="claude_code_usage",
        schema=TOOL_SCHEMA,
        handler=_handle,
        description=TOOL_SCHEMA["description"],
        emoji="📊",
    )


__all__ = ["register"]
