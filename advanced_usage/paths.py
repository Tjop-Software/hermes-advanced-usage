"""Where things live: the Hermes home and its profiles, Claude Code's folder and this plugin's data."""

from __future__ import annotations

import os
from pathlib import Path

PLUGIN_ID = "advanced-usage"


def hermes_home() -> Path:
    try:
        from hermes_constants import get_hermes_home

        return Path(get_hermes_home())
    except Exception:
        return Path(os.environ.get("HERMES_HOME") or Path.home() / ".hermes")


def hermes_root() -> Path:
    """The home that holds every profile, also when this process runs inside ``profiles/<name>``."""
    home = hermes_home()
    return home.parent.parent if home.parent.name == "profiles" else home


def claude_dir() -> Path:
    configured = os.environ.get("CLAUDE_CONFIG_DIR")
    return Path(configured).expanduser() if configured else Path.home() / ".claude"


def data_dir(shared: bool) -> Path:
    """This plugin's folder: the one every profile shares, or the current profile's own."""
    return (hermes_root() if shared else hermes_home()) / "plugin-data" / PLUGIN_ID


def profile_databases() -> list[tuple[str, Path]]:
    """``(profile, state.db)`` for the default profile and every named profile that has a session store."""
    root = hermes_root()
    profiles = root / "profiles"
    named = sorted(entry for entry in profiles.iterdir() if entry.is_dir()) if profiles.is_dir() else []
    stores = [("default", root / "state.db"), *((entry.name, entry / "state.db") for entry in named)]
    return [(name, database) for name, database in stores if database.is_file()]
