"""Load the sibling ``advanced_usage`` package by path (Hermes imports plugin files standalone)."""
from __future__ import annotations

import hashlib
import importlib
import importlib.util
import sys
from pathlib import Path

_PACKAGE_PATH = Path(__file__).resolve().parent / "advanced_usage"
_PACKAGE_NAME = "_advanced_usage_" + hashlib.sha256(str(_PACKAGE_PATH).encode()).hexdigest()[:12]


def load(submodule: str = "cards"):
    if _PACKAGE_NAME not in sys.modules:
        spec = importlib.util.spec_from_file_location(_PACKAGE_NAME, _PACKAGE_PATH / "__init__.py",
                                                      submodule_search_locations=[str(_PACKAGE_PATH)])
        package = importlib.util.module_from_spec(spec)
        sys.modules[_PACKAGE_NAME] = package
        try:
            spec.loader.exec_module(package)
        except Exception:
            sys.modules.pop(_PACKAGE_NAME, None)
            raise
    return importlib.import_module(f".{submodule}", _PACKAGE_NAME)
