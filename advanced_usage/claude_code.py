"""Claude plan-usage reader (the plan Claude Code — and Hermes' Anthropic OAuth route — draw on).

Two sources, both read-only:

* Plan limits — the same endpoint Claude Code's ``/usage`` and claude.ai's
  "Plan usage limits" card use (``/api/oauth/usage``), authenticated with the
  OAuth token Claude Code already stores in ``~/.claude/.credentials.json``.
  The token is never refreshed or written here: rotating it behind Claude
  Code's back could sign it out. An expired token yields the last good
  snapshot, marked stale.
* Local activity — token counts from Claude Code's own session transcripts
  (``~/.claude/projects/**/*.jsonl``), grouped by model and entry point.
"""
from __future__ import annotations

import json
import os
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Optional

PLUGIN_ID = "advanced-usage"
USAGE_URL = "https://api.anthropic.com/api/oauth/usage"
PROFILE_URL = "https://api.anthropic.com/api/oauth/profile"
PROFILE_TTL_SECONDS = 3600      # the plan rarely changes; look it up at most hourly
CACHE_TTL_SECONDS = 60          # never hit the endpoint more than once a minute
FORCE_MIN_SECONDS = 15          # even a forced refresh is throttled
LOCAL_CACHE_TTL_SECONDS = 60
HISTORY_MIN_INTERVAL_SECONDS = 300
HISTORY_MAX_DAYS = 14

LIMIT_LABELS = {
    "session": "5-hour limit",
    "five_hour": "5-hour limit",
    "weekly_all": "Weekly · all models",
    "seven_day": "Weekly · all models",
    "weekly_opus": "Weekly · Opus",
    "seven_day_opus": "Weekly · Opus",
    "weekly_sonnet": "Weekly · Sonnet",
    "seven_day_sonnet": "Weekly · Sonnet",
}
PLAN_LABELS = {"pro": "Pro", "max": "Max", "team": "Team", "enterprise": "Enterprise", "free": "Free"}
TIER_SUFFIXES = {"5x": "Max 5x", "20x": "Max 20x"}
ENTRYPOINT_LABELS = {
    "cli": "Claude Code CLI",
    "sdk-cli": "Headless (claude -p)",
    "sdk-ts": "Agent SDK (TS)",
    "sdk-py": "Agent SDK (Python)",
    "claude-desktop": "Claude desktop app",
    "claude-vscode": "VS Code",
    "unknown": "Unknown",
}

_lock = threading.Lock()
_cache: dict[str, Any] = {"at": 0.0, "value": None}
_profile_cache: dict[str, Any] = {"at": 0.0, "token": None, "value": None}
_local_lock = threading.Lock()
_local_files: dict[str, tuple[float, int, list]] = {}
_local_cache: dict[str, Any] = {"at": 0.0, "value": None}


# ── paths ────────────────────────────────────────────────────────────────────

def claude_dir() -> Path:
    env = os.environ.get("CLAUDE_CONFIG_DIR")
    return Path(env).expanduser() if env else Path.home() / ".claude"


def hermes_home() -> Path:
    try:
        from hermes_constants import get_hermes_home
        return Path(get_hermes_home())
    except Exception:
        return Path(os.environ.get("HERMES_HOME") or Path.home() / ".hermes")


def data_dir() -> Path:
    path = hermes_home() / "plugin-data" / PLUGIN_ID
    if not path.exists():
        legacy = hermes_home() / "plugin-data" / "claude-code-usage"  # v0.1 name
        if legacy.is_dir():
            try:
                os.replace(legacy, path)
            except OSError:
                pass
    path.mkdir(parents=True, exist_ok=True)
    return path


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def _parse_iso(value: Any) -> Optional[datetime]:
    if not isinstance(value, str) or not value:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


# ── credentials ──────────────────────────────────────────────────────────────

def _read_claude_code_credentials() -> tuple[Optional[dict], Optional[str]]:
    path = claude_dir() / ".credentials.json"
    if not path.is_file():
        return None, f"No Claude Code sign-in found at {path}. Run `claude` and sign in with your Claude plan."
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None, "Claude Code's credentials file could not be read."
    oauth = data.get("claudeAiOauth") if isinstance(data, dict) else None
    if not isinstance(oauth, dict) or not oauth.get("accessToken"):
        return None, "Claude Code is not signed in with a Claude plan (API-key logins have no plan limits)."
    return dict(oauth, source="claude_code"), None


def _read_hermes_credentials() -> list[dict]:
    """Hermes' own Anthropic OAuth sign-ins (``auth.json`` credential pool). Read-only, never refreshed."""
    try:
        data = json.loads((hermes_home() / "auth.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    pool = (data.get("credential_pool") or {}).get("anthropic") if isinstance(data, dict) else None
    out = []
    for entry in pool or []:
        if not isinstance(entry, dict) or entry.get("auth_type") != "oauth" or not entry.get("access_token"):
            continue
        out.append({"accessToken": entry["access_token"], "expiresAt": entry.get("expires_at_ms"),
                    "subscriptionType": None, "rateLimitTier": None, "source": "hermes"})
    return out


def _expired(oauth: dict) -> bool:
    expires = oauth.get("expiresAt")
    return isinstance(expires, (int, float)) and expires / 1000 < time.time()


def _candidates() -> tuple[list[dict], Optional[str]]:
    """Usable plan tokens, Claude Code's first, then Hermes' Anthropic route."""
    cc, error = _read_claude_code_credentials()
    tokens = [cc] if cc and not _expired(cc) else []
    if cc and _expired(cc):
        error = "Claude Code's sign-in token has expired. Run any `claude` command to refresh it."
    tokens += [c for c in _read_hermes_credentials() if not _expired(c)]
    return tokens, error


def _read_credentials() -> tuple[Optional[dict], Optional[str]]:  # kept for callers of v0.2
    tokens, error = _candidates()
    return (tokens[0], None) if tokens else (None, error)


# ── snapshot persistence ─────────────────────────────────────────────────────

def _snapshot_path() -> Path:
    return data_dir() / "last_snapshot.json"


def _history_path() -> Path:
    return data_dir() / "history.jsonl"


def _load_snapshot() -> Optional[dict]:
    try:
        return json.loads(_snapshot_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _save_snapshot(value: dict) -> None:
    try:
        tmp = _snapshot_path().with_suffix(".tmp")
        tmp.write_text(json.dumps(value), encoding="utf-8")
        os.replace(tmp, _snapshot_path())
    except OSError:
        pass


def _append_history(value: dict) -> None:
    """One compact point per five minutes, pruned to HISTORY_MAX_DAYS."""
    path = _history_path()
    now = time.time()
    lines: list[str] = []
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except OSError:
        pass
    if lines:
        try:
            if now - json.loads(lines[-1]).get("t", 0) < HISTORY_MIN_INTERVAL_SECONDS:
                return
        except ValueError:
            pass
    point = {"t": int(now), "l": {l["key"]: l["percent_precise"] for l in value.get("limits", [])}}
    cutoff = now - HISTORY_MAX_DAYS * 86400
    kept = []
    for line in lines:
        try:
            if json.loads(line).get("t", 0) >= cutoff:
                kept.append(line)
        except ValueError:
            continue
    kept.append(json.dumps(point))
    try:
        tmp = path.with_suffix(".tmp")
        tmp.write_text("\n".join(kept) + "\n", encoding="utf-8")
        os.replace(tmp, path)
    except OSError:
        pass


def history(hours: int = 24) -> dict:
    cutoff = time.time() - max(1, min(hours, HISTORY_MAX_DAYS * 24)) * 3600
    points = []
    try:
        for line in _history_path().read_text(encoding="utf-8").splitlines():
            try:
                p = json.loads(line)
            except ValueError:
                continue
            if p.get("t", 0) >= cutoff:
                points.append(p)
    except OSError:
        pass
    return {"hours": hours, "points": points}


# ── plan limits ──────────────────────────────────────────────────────────────

def _scope_names(scope: Any) -> Optional[str]:
    if not isinstance(scope, dict):
        return None
    names = [part.get("display_name") or part.get("id") for part in (scope.get("model"), scope.get("surface"))
             if isinstance(part, dict) and (part.get("display_name") or part.get("id"))]
    return " · ".join(names) or None


def _scope_label(key: str, scope: Any) -> Optional[str]:
    """``weekly_scoped`` limits carry the model/surface they cover (e.g. Fable); name the meter after it."""
    names = _scope_names(scope)
    if not names:
        return None
    period = "Weekly" if key.startswith(("weekly", "seven_day")) else "5-hour" if key in ("session", "five_hour") else None
    return f"{period} · {names}" if period else names


def _limit(key: str, percent: Any, precise: Any, resets_at: Any, severity: Any = None,
           is_active: Any = None, scope: Any = None) -> dict:
    p = float(precise if isinstance(precise, (int, float)) else percent or 0)
    return {
        "key": key,
        "label": _scope_label(key, scope) or LIMIT_LABELS.get(key, key.replace("_", " ").capitalize()),
        "percent": int(round(float(percent))) if isinstance(percent, (int, float)) else int(round(p)),
        "percent_precise": round(p, 2),
        "resets_at": resets_at,
        "severity": severity or ("critical" if p >= 90 else "warning" if p >= 75 else "normal"),
        "is_active": bool(is_active) if is_active is not None else None,
    }


def normalise(raw: dict, oauth: dict) -> dict:
    limits: list[dict] = []
    if isinstance(raw.get("limits"), list) and raw["limits"]:
        shares = {s.get("limit_index"): s for s in (raw.get("weekly_scoped_shares") or []) if isinstance(s, dict)}
        seen: dict[str, int] = {}
        for index, item in enumerate(raw["limits"]):
            if not isinstance(item, dict) or item.get("percent") is None:
                continue
            key = str(item.get("kind") or item.get("group") or "limit")
            seen[key] = seen.get(key, 0) + 1
            if seen[key] > 1:  # several scoped limits share a kind; keys must stay unique for history/sparklines
                key = f"{key}_{seen[key]}"
            lim = _limit(key, item.get("percent"), item.get("percent_precise"), item.get("resets_at"),
                         item.get("severity"), item.get("is_active"), item.get("scope"))
            lim["group"] = item.get("group")
            lim["scope_name"] = _scope_names(item.get("scope"))
            share = shares.get(index)
            if share:
                lim["share_of_weekly"] = share.get("used_percent_of_weekly")
                lim["allowance_of_weekly"] = share.get("allowance_percent_of_weekly")
            limits.append(lim)
    else:
        for key in ("five_hour", "seven_day", "seven_day_opus", "seven_day_sonnet"):
            window = raw.get(key)
            if isinstance(window, dict) and window.get("utilization") is not None:
                limits.append(_limit(key, window.get("utilization"), window.get("utilization_precise"),
                                     window.get("resets_at")))
    now = _now()
    for item in limits:
        reset = _parse_iso(item["resets_at"])
        item["resets_in_minutes"] = max(0, int((reset - now).total_seconds() // 60)) if reset else None

    breakdown = None
    b = raw.get("seven_day_breakdown")
    if isinstance(b, dict) and isinstance(b.get("rows"), list):
        breakdown = {
            "as_of": b.get("as_of"),
            "window_started_at": b.get("window_started_at"),
            "rows": [{"key": r.get("key"), "label": r.get("display_name") or r.get("key"),
                      "share_percent": r.get("percent"), "percent_of_limit": r.get("percent_of_limit")}
                     for r in b["rows"] if isinstance(r, dict)],
        }
    extra = raw.get("extra_usage") if isinstance(raw.get("extra_usage"), dict) else {}
    plan, tier = _plan_from_profile(oauth.get("_profile"))
    if not plan:  # login-time fields: go stale after an upgrade until the next sign-in
        plan_key = str(oauth.get("subscriptionType") or "").lower()
        plan = PLAN_LABELS.get(plan_key, plan_key.capitalize() or "Unknown")
        tier = oauth.get("rateLimitTier")
    return {
        "plan": plan,
        "rate_limit_tier": tier,
        "credential_source": oauth.get("source"),
        "limits": limits,
        "breakdown": breakdown,
        "extra_usage_enabled": bool(extra.get("is_enabled")),
        "fetched_at": _iso(now),
    }


def _plan_from_profile(profile: Any) -> tuple[Optional[str], Optional[str]]:
    org = profile.get("organization") if isinstance(profile, dict) else None
    if not isinstance(org, dict):
        return None, None
    tier = org.get("rate_limit_tier")
    key = str(org.get("organization_type") or "").lower().removeprefix("claude_")
    plan = PLAN_LABELS.get(key, key.capitalize() or None)
    if plan == "Max" and isinstance(tier, str):
        plan = next((label for suffix, label in TIER_SUFFIXES.items() if tier.endswith(suffix)), plan)
    return plan, tier


def _fetch_profile(token: str) -> Optional[dict]:
    """Live plan lookup (cached hourly). Failure is harmless: we fall back to the login-time fields."""
    if _profile_cache["token"] == token and time.time() - _profile_cache["at"] < PROFILE_TTL_SECONDS:
        return _profile_cache["value"]
    try:
        value = _fetch(token, PROFILE_URL)
    except (urllib.error.URLError, TimeoutError, OSError, ValueError):
        value = None
    _profile_cache.update(at=time.time(), token=token, value=value)
    return value


def _fetch(token: str, url: str = USAGE_URL) -> dict:
    req = urllib.request.Request(url, headers={
        "Authorization": f"Bearer {token}",
        "anthropic-beta": "oauth-2025-04-20",
        "Content-Type": "application/json",
        "User-Agent": "hermes-advanced-usage/0.2",
    })
    with urllib.request.urlopen(req, timeout=15) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _with_status(value: Optional[dict], status: str, message: Optional[str]) -> dict:
    if value is None:
        return {"ok": False, "status": status, "message": message, "stale": False, "limits": []}
    out = dict(value)
    out.update(ok=status == "ok", status=status, message=message, stale=status != "ok")
    if out["stale"]:  # reset countdowns on an old snapshot must still be right
        now = _now()
        for item in out.get("limits", []):
            reset = _parse_iso(item.get("resets_at"))
            item["resets_in_minutes"] = max(0, int((reset - now).total_seconds() // 60)) if reset else None
            if reset and reset <= now:
                item["expired_window"] = True
    return out


def get_usage(force: bool = False) -> dict:
    with _lock:
        age = time.time() - _cache["at"]
        if _cache["value"] is not None and (age < CACHE_TTL_SECONDS and not force or age < FORCE_MIN_SECONDS):
            return _cache["value"]
        result = _get_usage_uncached()
        _cache.update(at=time.time(), value=result)
        return result


def _get_usage_uncached() -> dict:
    tokens, error = _candidates()
    if not tokens:
        status = "token_expired" if error and "expired" in error else "no_credentials"
        return _with_status(_load_snapshot(), status,
                            (error or "No Claude plan sign-in found.") +
                            " Hermes has no usable Anthropic sign-in either; showing the last reading.")
    status, message = "error", None
    for oauth in tokens:  # first token that works wins
        try:
            raw = _fetch(oauth["accessToken"])
        except urllib.error.HTTPError as exc:
            status = {401: "token_expired", 403: "forbidden", 429: "rate_limited"}.get(exc.code, "error")
            message = {
                "token_expired": "The Claude sign-in was rejected. Run `claude` to refresh it; showing the last reading.",
                "forbidden": "This Claude sign-in cannot read plan usage.",
                "rate_limited": "Anthropic is rate-limiting usage checks; showing the last reading.",
            }.get(status, f"Usage check failed (HTTP {exc.code}); showing the last reading.")
            if status == "rate_limited":
                break
            continue
        except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
            return _with_status(_load_snapshot(), "offline", f"Could not reach Anthropic ({type(exc).__name__}); "
                                                             "showing the last reading.")
        value = normalise(raw, dict(oauth, _profile=_fetch_profile(oauth["accessToken"])))
        _save_snapshot(value)
        _append_history(value)
        return _with_status(value, "ok", None)
    return _with_status(_load_snapshot(), status, message)


# ── local transcript activity ────────────────────────────────────────────────

def _walk_jsonl(root: Path):
    """Every ``*.jsonl`` under *root*. On Windows, walk with the extended-length prefix: Claude Code's
    mangled project folder names push subagent transcripts past MAX_PATH, and ``Path.rglob`` silently
    skips them."""
    base = os.path.abspath(str(root))
    if os.name == "nt" and not base.startswith("\\\\?\\"):
        base = "\\\\?\\" + base
    for dirpath, _dirs, files in os.walk(base):
        for name in files:
            if name.endswith(".jsonl"):
                yield os.path.join(dirpath, name)


def _parse_file(path: str) -> list:
    entries = []
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as fh:
            for line in fh:
                if '"usage"' not in line or '"assistant"' not in line:
                    continue
                try:
                    rec = json.loads(line)
                except ValueError:
                    continue
                msg = rec.get("message")
                if rec.get("type") != "assistant" or not isinstance(msg, dict):
                    continue
                usage = msg.get("usage")
                ts = _parse_iso(rec.get("timestamp"))
                if not isinstance(usage, dict) or ts is None:
                    continue
                model = msg.get("model") or "unknown"
                if model == "<synthetic>":
                    continue
                entries.append((
                    f"{msg.get('id')}:{rec.get('requestId')}",
                    ts.timestamp(),
                    model,
                    rec.get("entrypoint") or "unknown",
                    int(usage.get("input_tokens") or 0),
                    int(usage.get("output_tokens") or 0),
                    int(usage.get("cache_read_input_tokens") or 0),
                    int(usage.get("cache_creation_input_tokens") or 0),
                ))
    except OSError:
        pass
    return entries


def _bucket() -> dict:
    return {"messages": 0, "input_tokens": 0, "output_tokens": 0, "cache_read_tokens": 0,
            "cache_write_tokens": 0, "by_model": {}, "by_entrypoint": {}}


def local_activity(session_start: Optional[str] = None, week_start: Optional[str] = None) -> dict:
    """Token totals from Claude Code transcripts for the current 5-hour window, today, and this week."""
    with _local_lock:
        key = f"{session_start}|{week_start}"
        if _local_cache["value"] is not None and _local_cache.get("key") == key \
                and time.time() - _local_cache["at"] < LOCAL_CACHE_TTL_SECONDS:
            return _local_cache["value"]
        now = _now()
        local_midnight = datetime.now().astimezone().replace(hour=0, minute=0, second=0, microsecond=0)
        windows = {
            "session": _parse_iso(session_start) or now - timedelta(hours=5),
            "today": local_midnight.astimezone(timezone.utc),
            "week": _parse_iso(week_start) or now - timedelta(days=7),
        }
        oldest = min(windows.values()).timestamp()
        root = claude_dir() / "projects"
        seen_paths = set()
        if root.is_dir():
            for sp in _walk_jsonl(root):
                try:
                    st = os.stat(sp)
                except OSError:
                    continue
                if st.st_mtime < oldest:
                    continue
                seen_paths.add(sp)
                cached = _local_files.get(sp)
                if not cached or cached[0] != st.st_mtime or cached[1] != st.st_size:
                    _local_files[sp] = (st.st_mtime, st.st_size, _parse_file(sp))
        for sp in list(_local_files):
            if sp not in seen_paths:
                del _local_files[sp]

        out = {name: _bucket() for name in windows}
        seen_ids = set()
        for _, _, entries in _local_files.values():
            for (mid, ts, model, entry, inp, outp, cread, cwrite) in entries:
                if mid in seen_ids:
                    continue
                seen_ids.add(mid)
                for name, start in windows.items():
                    if ts < start.timestamp():
                        continue
                    b = out[name]
                    b["messages"] += 1
                    b["input_tokens"] += inp
                    b["output_tokens"] += outp
                    b["cache_read_tokens"] += cread
                    b["cache_write_tokens"] += cwrite
                    m = b["by_model"].setdefault(model, {"messages": 0, "output_tokens": 0, "total_tokens": 0})
                    m["messages"] += 1
                    m["output_tokens"] += outp
                    m["total_tokens"] += inp + outp + cread + cwrite
                    label = ENTRYPOINT_LABELS.get(entry, entry)
                    e = b["by_entrypoint"].setdefault(label, {"messages": 0, "output_tokens": 0})
                    e["messages"] += 1
                    e["output_tokens"] += outp
        value = {
            "windows": {name: {"since": _iso(start), **out[name]} for name, start in windows.items()},
            "files_scanned": len(seen_paths),
            "computed_at": _iso(now),
        }
        _local_cache.update(at=time.time(), key=key, value=value)
        return value


def summary(include_local: bool = False) -> dict:
    usage = get_usage()
    result = {k: usage.get(k) for k in ("ok", "status", "message", "stale", "plan", "limits", "breakdown",
                                         "extra_usage_enabled", "fetched_at")}
    if include_local:
        session = next((l for l in usage.get("limits", []) if l["key"] in ("session", "five_hour")), None)
        session_start = None
        if session and _parse_iso(session.get("resets_at")):
            session_start = _iso(_parse_iso(session["resets_at"]) - timedelta(hours=5))
        week_start = (usage.get("breakdown") or {}).get("window_started_at")
        result["local_activity"] = local_activity(session_start, week_start)
    return result
