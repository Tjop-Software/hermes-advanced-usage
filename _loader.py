"""One copy of the ``advanced_usage`` package per process, shared by the tool and the HTTP backend.

Hermes loads both halves by file path with no package, so neither can import the package as a
sibling. It is loaded here under a private name, and loaded again whenever one of its files changes:
an update to it goes live on the next call, without a gateway restart.
"""

from __future__ import annotations

import importlib.util
import sys
import threading
from pathlib import Path

_NAME = "hermes_plugin_advanced_usage"
_PACKAGE = Path(__file__).resolve().parent / "advanced_usage"

_lock = threading.Lock()


def _modified() -> float | None:
    try:
        return max(path.stat().st_mtime for path in _PACKAGE.glob("*.py"))
    except (OSError, ValueError):
        return None


def _loaded() -> dict:
    return {
        name: module for name, module in sys.modules.items() if name == _NAME or name.startswith(f"{_NAME}.")
    }


def usage():
    """The package, reloaded if any of its files has changed since it was loaded."""
    with _lock:
        current = sys.modules.get(_NAME)
        modified = _modified()
        if current is not None and getattr(current, "_loaded_mtime", None) == modified:
            return current

        previous = _loaded()
        for name in previous:
            del sys.modules[name]
        spec = importlib.util.spec_from_file_location(
            _NAME, _PACKAGE / "__init__.py", submodule_search_locations=[str(_PACKAGE)]
        )
        if spec is None or spec.loader is None:
            raise ImportError(f"cannot load Advanced Usage from {_PACKAGE}")
        fresh = importlib.util.module_from_spec(spec)
        sys.modules[_NAME] = fresh
        try:
            spec.loader.exec_module(fresh)
        except Exception:
            # A package saved half-edited must not take usage down: keep the last one that loaded.
            for name in _loaded():
                del sys.modules[name]
            sys.modules.update(previous)
            if current is None:
                raise
            return current
        fresh._loaded_mtime = modified
        return fresh
