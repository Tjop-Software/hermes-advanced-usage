"""A throwaway machine for the tests and the preview: a Hermes home with profiles and session
stores, Claude Code's folder with a sign-in and transcripts, and a stand-in for Anthropic's endpoint."""

from __future__ import annotations

import json
import sqlite3
import urllib.error
from contextlib import closing
from datetime import datetime
from email.message import Message
from pathlib import Path

ANTHROPIC = ("anthropic", "https://api.anthropic.com")
SCHEMA = """
    CREATE TABLE sessions (
        id TEXT PRIMARY KEY, source TEXT, model TEXT, billing_provider TEXT, billing_base_url TEXT,
        api_call_count INTEGER, input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
        cache_write_tokens INTEGER, estimated_cost_usd REAL, actual_cost_usd REAL,
        started_at REAL, ended_at REAL
    );
"""
USE_RECORDS = """
    CREATE TABLE session_model_usage (
        session_id TEXT, model TEXT, billing_provider TEXT, billing_base_url TEXT, api_call_count INTEGER,
        input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER, cache_write_tokens INTEGER,
        estimated_cost_usd REAL, actual_cost_usd REAL, first_seen REAL, last_seen REAL
    );
"""


def _seconds(moment: datetime | float | None) -> float | None:
    return moment.timestamp() if isinstance(moment, datetime) else moment


class Store:
    """One profile's ``state.db``."""

    def __init__(self, path: Path, use_records: bool = True):
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(path)) as connection, connection:
            connection.executescript(SCHEMA + (USE_RECORDS if use_records else ""))

    def _insert(self, table: str, values: tuple) -> None:
        with closing(sqlite3.connect(self.path)) as connection, connection:
            connection.execute(f"INSERT INTO {table} VALUES ({', '.join('?' * len(values))})", values)

    def session(
        self,
        session_id: str,
        started,
        ended=None,
        *,
        source: str = "local",
        model: str = "claude-opus-5-5",
        route: tuple[str, str] = ANTHROPIC,
        calls: int = 0,
        tokens: tuple[int, int, int, int] = (0, 0, 0, 0),
        cost: float = 0.0,
    ) -> None:
        times = (_seconds(started), _seconds(ended))
        self._insert("sessions", (session_id, source, model, *route, calls, *tokens, cost, None, *times))

    def use(
        self,
        session_id: str,
        first,
        last,
        *,
        model: str = "claude-opus-5-5",
        route: tuple[str, str] = ANTHROPIC,
        calls: int = 1,
        tokens: tuple[int, int, int, int] = (0, 0, 0, 0),
        cost: float = 0.0,
    ) -> None:
        """A use record: one model's use in a session, between its first and last call."""
        times = (_seconds(first), _seconds(last))
        self._insert("session_model_usage", (session_id, model, *route, calls, *tokens, cost, None, *times))


class Machine:
    def __init__(self, folder: Path):
        self.hermes = folder / "hermes"
        self.claude = folder / "claude"
        self.hermes.mkdir(parents=True)
        self.claude.mkdir()

    def home_of(self, profile: str) -> Path:
        return self.hermes if profile == "default" else self.hermes / "profiles" / profile

    def profile(self, name: str = "default", use_records: bool = True) -> Store:
        return Store(self.home_of(name) / "state.db", use_records)

    def sign_in_claude_code(
        self, token: str, expires: datetime, plan: str = "pro", tier: str | None = None
    ) -> None:
        oauth = {
            "accessToken": token,
            "expiresAt": expires.timestamp() * 1000,
            "subscriptionType": plan,
            "rateLimitTier": tier,
        }
        (self.claude / ".credentials.json").write_text(json.dumps({"claudeAiOauth": oauth}), encoding="utf-8")

    def sign_in_hermes(self, token: str, expires: datetime, profile: str = "default") -> None:
        entry = {"auth_type": "oauth", "access_token": token, "expires_at_ms": expires.timestamp() * 1000}
        home = self.home_of(profile)
        home.mkdir(parents=True, exist_ok=True)
        (home / "auth.json").write_text(
            json.dumps({"credential_pool": {"anthropic": [entry]}}), encoding="utf-8"
        )

    def transcript(self, name: str, replies: list[dict]) -> None:
        """A Claude Code transcript. Each reply: ``id``, ``at``, ``model`` and ``tokens`` as
        (input, output, cache read, cache write)."""
        lines = []
        for reply in replies:
            tokens = dict(
                zip(
                    (
                        "input_tokens",
                        "output_tokens",
                        "cache_read_input_tokens",
                        "cache_creation_input_tokens",
                    ),
                    reply["tokens"],
                    strict=True,
                )
            )
            message = {"id": reply["id"], "model": reply.get("model", "claude-opus-5-5"), "usage": tokens}
            record = {
                "type": "assistant",
                "requestId": f"req-{reply['id']}",
                "timestamp": reply["at"].isoformat(),
                "message": message,
            }
            lines.append(json.dumps(record))
        path = self.claude / "projects" / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("\n".join(lines) + "\n", encoding="utf-8")


class Anthropic:
    """Stands in for the two endpoints the plugin reads. ``usage`` and ``profile`` are what they
    return; setting ``refusal`` to an HTTP status makes the usage endpoint refuse with it."""

    def __init__(self, usage: dict | None = None, profile: dict | None = None):
        self.usage = usage or {}
        self.profile = profile
        self.refusal: int | None = None
        self.retry_after: str | None = None
        self.rejected_tokens: set[str] = set()
        self.unreachable = False
        self.calls: list[tuple[str, str]] = []

    def _refuse(self, url: str, status: int):
        headers = Message()
        if self.retry_after:
            headers["Retry-After"] = self.retry_after
        return urllib.error.HTTPError(url, status, "refused", headers, None)

    def get(self, url: str, token: str) -> dict:
        kind = url.rsplit("/", 1)[-1]
        self.calls.append((kind, token))
        if self.unreachable:
            raise urllib.error.URLError("no route")
        if kind == "profile":
            if self.profile is None:
                raise self._refuse(url, 404)
            return self.profile
        if token in self.rejected_tokens:
            raise self._refuse(url, 401)
        if self.refusal:
            raise self._refuse(url, self.refusal)
        return self.usage

    def usage_calls(self) -> int:
        return sum(1 for kind, _ in self.calls if kind == "usage")
