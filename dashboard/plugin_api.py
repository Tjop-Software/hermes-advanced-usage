"""Advanced Usage HTTP backend, mounted by Hermes at ``/api/plugins/advanced-usage/``.

The routes are thin: every card is built by the ``advanced_usage`` package, which the
``usage_overview`` agent tool shares.
"""

from __future__ import annotations

import importlib.util
import logging
import sys
from pathlib import Path

from fastapi import APIRouter, Query
from fastapi.responses import JSONResponse

_log = logging.getLogger("advanced_usage.dashboard")

_LOADER_PATH = Path(__file__).resolve().parents[1] / "_loader.py"
_LOADER_NAME = "hermes_plugin_advanced_usage_loader"
HISTORY_HOURS = (1, 336)

router = APIRouter()


def usage():
    """The usage package, through the loader the agent half shares (one copy per process)."""
    loader = sys.modules.get(_LOADER_NAME)
    if loader is None:
        spec = importlib.util.spec_from_file_location(_LOADER_NAME, _LOADER_PATH)
        loader = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(loader)
        sys.modules[_LOADER_NAME] = loader
    return loader.usage()


def _refused(status: int, message: str) -> JSONResponse:
    return JSONResponse({"ok": False, "status": "error", "message": message}, status_code=status)


def _answer(read):
    """What ``read`` returns, or a 500 naming only the kind of failure: a message could hold a credential."""
    try:
        return read()
    except Exception as error:
        _log.exception("advanced-usage request failed")
        return _refused(500, f"Usage could not be read ({type(error).__name__}).")


@router.get("/health")
def health():
    return {"ok": True}


@router.get("/sources")
def sources():
    return _answer(lambda: {"sources": usage().list_sources()})


@router.get("/overview")
def overview(
    ids: str | None = Query(None, description="Comma-separated source ids; omit for the default sources"),
    force: bool = Query(False, description="Read past the one-minute cache"),
):
    wanted = [source_id.strip() for source_id in ids.split(",") if source_id.strip()] if ids else None
    return _answer(lambda: usage().overview(wanted, force=force))


@router.get("/card/{source_id}")
def card(source_id: str, force: bool = Query(False)):
    if source_id not in usage().SOURCES:
        return _refused(404, "There is no source with that id.")
    return _answer(lambda: usage().build(source_id, force=force))


@router.get("/history")
def history(hours: int = Query(24, ge=HISTORY_HOURS[0], le=HISTORY_HOURS[1])):
    return _answer(lambda: usage().history(hours))
