"""Claude Code Usage backend, mounted by Hermes at /api/plugins/claude-code-usage/.

Imported standalone: load the sibling core module by path, never via sys.path.
"""
from __future__ import annotations

import hashlib
import importlib.util
import logging
import sys
from pathlib import Path

from fastapi import APIRouter, Query
from fastapi.responses import JSONResponse

_CORE_PATH = Path(__file__).resolve().parents[1] / "usage_core.py"
_CORE_NAME = "_claude_code_usage_core_" + hashlib.sha256(str(_CORE_PATH).encode()).hexdigest()[:12]
if _CORE_NAME not in sys.modules:
    _spec = importlib.util.spec_from_file_location(_CORE_NAME, _CORE_PATH)
    _module = importlib.util.module_from_spec(_spec)
    sys.modules[_CORE_NAME] = _module
    try:
        _spec.loader.exec_module(_module)
    except Exception:
        sys.modules.pop(_CORE_NAME, None)
        raise
core = sys.modules[_CORE_NAME]

_log = logging.getLogger("claude_code_usage.dashboard")
router = APIRouter()


def _fail(exc: Exception) -> JSONResponse:
    _log.exception("claude-code-usage request failed")
    return JSONResponse({"ok": False, "status": "error", "message": f"Internal error ({type(exc).__name__})"},
                        status_code=500)


@router.get("/health")
def health():
    return {"ok": True}


@router.get("/usage")
def usage(force: bool = Query(False)):
    try:
        return core.get_usage(force=force)
    except Exception as exc:
        return _fail(exc)


@router.get("/local")
def local(session_start: str | None = Query(None), week_start: str | None = Query(None)):
    try:
        return core.local_activity(session_start, week_start)
    except Exception as exc:
        return _fail(exc)


@router.get("/history")
def history(hours: int = Query(24, ge=1, le=336)):
    try:
        return core.history(hours)
    except Exception as exc:
        return _fail(exc)
