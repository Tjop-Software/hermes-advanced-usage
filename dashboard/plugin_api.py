"""Advanced Usage backend, mounted by Hermes at /api/plugins/advanced-usage/."""
from __future__ import annotations

import importlib.util
import logging
import sys
from pathlib import Path

from fastapi import APIRouter, Query
from fastapi.responses import JSONResponse

_LOADER_PATH = Path(__file__).resolve().parents[1] / "_loader.py"
_LOADER_NAME = "_advanced_usage_loader"
if _LOADER_NAME not in sys.modules:
    _spec = importlib.util.spec_from_file_location(_LOADER_NAME, _LOADER_PATH)
    _mod = importlib.util.module_from_spec(_spec)
    sys.modules[_LOADER_NAME] = _mod
    _spec.loader.exec_module(_mod)
cards = sys.modules[_LOADER_NAME].load("cards")

_log = logging.getLogger("advanced_usage.dashboard")
router = APIRouter()


def _fail(exc: Exception) -> JSONResponse:
    _log.exception("advanced-usage request failed")
    return JSONResponse({"ok": False, "status": "error", "message": f"Internal error ({type(exc).__name__})"},
                        status_code=500)


@router.get("/health")
def health():
    return {"ok": True}


@router.get("/sources")
def sources():
    return {"sources": cards.list_sources()}


@router.get("/overview")
def overview(ids: str | None = Query(None, description="Comma-separated source ids"), force: bool = Query(False)):
    try:
        wanted = [i.strip() for i in ids.split(",") if i.strip()] if ids else None
        return cards.overview(wanted, force=force)
    except Exception as exc:
        return _fail(exc)


@router.get("/card/{source_id}")
def card(source_id: str, force: bool = Query(False)):
    if source_id not in cards.SOURCES:
        return JSONResponse({"ok": False, "status": "error", "message": "Unknown source"}, status_code=404)
    try:
        return cards.build(source_id, force=force)
    except Exception as exc:
        return _fail(exc)


@router.get("/history")
def history(hours: int = Query(24, ge=1, le=336)):
    try:
        return cards.history(hours)
    except Exception as exc:
        return _fail(exc)
