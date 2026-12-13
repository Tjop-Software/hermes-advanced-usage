from __future__ import annotations

import importlib.util
import json
import os
import shutil
import sys

import pytest
from conftest import HOUR, NOON, PLUGIN

pytest.importorskip("fastapi")
from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

PACKAGE = "hermes_plugin_advanced_usage"
LOADER = "hermes_plugin_advanced_usage_loader"


def load(name: str, path):
    """Load a plugin file the way Hermes does: by path, under a module name of its own."""
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


def unload() -> None:
    for name in [name for name in sys.modules if name.startswith(PACKAGE)]:
        del sys.modules[name]


@pytest.fixture
def plugin(tmp_path, machine, anthropic, monkeypatch):
    """A copy of the plugin this test may rewrite, its tool and routes loaded the way Hermes loads them."""
    unload()
    folder = tmp_path / "plugin"
    for part in ("advanced_usage", "dashboard"):
        shutil.copytree(PLUGIN / part, folder / part, ignore=shutil.ignore_patterns("__pycache__"))
    for part in ("__init__.py", "_loader.py"):
        shutil.copy(PLUGIN / part, folder / part)

    tool = load("advanced_usage_test_tool", folder / "__init__.py")
    api = load("advanced_usage_test_api", folder / "dashboard" / "plugin_api.py")
    package = api.usage()
    monkeypatch.setattr(package.claude_plan, "_get", anthropic.get)
    monkeypatch.setattr(package.clock, "now", lambda: NOON)

    app = FastAPI()
    app.include_router(api.router, prefix="/api/plugins/advanced-usage")
    client = TestClient(app)
    client.base_url = "http://testserver/api/plugins/advanced-usage"
    yield client, tool, folder
    unload()


def test_the_routes_serve_the_sources_their_cards_and_the_history(plugin, machine):
    client, _, _ = plugin
    machine.sign_in_claude_code("token", NOON + HOUR)

    assert client.get("/health").json() == {"ok": True}
    assert [source["id"] for source in client.get("/sources").json()["sources"]][:2] == ["claude", "hermes"]

    overview = client.get("/overview", params={"ids": "claude, hermes ,nonsense"}).json()
    assert [card["id"] for card in overview["cards"]] == ["claude", "hermes"]
    assert overview["hottest"]["percent"] == 60
    assert len(client.get("/overview").json()["cards"]) == 5

    assert client.get("/card/claude", params={"force": "true"}).json()["status"] == "ok"
    assert client.get("/card/nonsense").status_code == 404
    assert len(client.get("/history", params={"hours": 24}).json()["points"]) == 1
    assert client.get("/history", params={"hours": 0}).status_code == 422
    assert client.get("/history", params={"hours": 337}).status_code == 422


def test_a_failed_request_names_the_kind_of_failure_and_nothing_else(plugin, monkeypatch):
    client, tool, _ = plugin

    def broken(*args, **kwargs):
        raise RuntimeError("Bearer sk-secret was rejected")

    monkeypatch.setattr(sys.modules[PACKAGE], "overview", broken)

    response = client.get("/overview")
    assert response.status_code == 500
    assert response.json() == {
        "ok": False,
        "status": "error",
        "message": "Usage could not be read (RuntimeError).",
    }
    assert json.loads(tool._handle({})) == {
        "ok": False,
        "status": "error",
        "message": "Usage check failed: RuntimeError",
    }


def test_the_tool_gives_agents_the_cards_without_what_only_the_page_needs(plugin, machine):
    _, tool, _ = plugin
    machine.sign_in_claude_code("token", NOON + HOUR)
    store = machine.profile()
    store.session("s", NOON - HOUR, cost=1.0)
    store.use("s", NOON - HOUR, NOON, tokens=(0, 100, 0, 0))

    brief = json.loads(tool._handle({"sources": ["claude", "hermes", "openrouter"]}))
    claude, hermes = brief["cards"]

    assert brief["not_connected"] == ["OpenRouter"]
    assert brief["hottest"]["label"] == "Weekly · all models"
    assert [meter["percent"] for meter in claude["meters"]] == [40, 60]
    assert not {"icon", "link", "tabs", "sections", "daily", "message"} & set(claude)
    assert hermes["stats"][0] == {"label": "Today", "value": "$1.00", "hint": "100 tokens"}

    detailed = json.loads(tool._handle({"sources": ["hermes"], "detail": True}))["cards"][0]
    assert {"tabs", "daily"} <= set(detailed)
    assert json.loads(tool._handle(None))["not_connected"] == ["Nous Portal", "OpenAI Codex", "OpenRouter"]


def test_the_tool_declares_itself_to_hermes(plugin):
    _, tool, _ = plugin
    registered = {}

    class Context:
        def register_tool(self, **tool_fields):
            registered.update(tool_fields)

    tool.register(Context())

    assert (registered["name"], registered["toolset"]) == ("usage_overview", "advanced_usage")
    assert registered["handler"] is tool._handle
    assert set(registered["schema"]["parameters"]["properties"]) == {"sources", "detail"}


def test_the_tool_and_the_routes_share_one_package_that_reloads_when_a_file_changes(plugin):
    client, tool, folder = plugin
    loader = sys.modules[LOADER]
    first = loader.usage()
    assert tool._usage() is first

    def rewrite(source: str, modified: int) -> None:
        path = folder / "advanced_usage" / "__init__.py"
        path.write_text(source, encoding="utf-8")
        os.utime(path, (modified, modified))

    rewrite("def list_sources():\n    return ['rewritten']\n", modified=4_000_000_000)
    assert client.get("/sources").json() == {"sources": ["rewritten"]}
    assert f"{PACKAGE}.registry" not in sys.modules

    rewrite("def list_sources(:\n", modified=4_000_000_001)
    assert client.get("/sources").json() == {"sources": ["rewritten"]}

    rewrite("def list_sources():\n    return ['again']\n", modified=4_000_000_002)
    assert client.get("/sources").json() == {"sources": ["again"]}
