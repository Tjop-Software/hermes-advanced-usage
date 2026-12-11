"""Provider accounts Hermes already knows how to read, via the published ``agent.account_usage`` API.

Only public names are used. Every read is ``read_only=True``: it never rotates or refreshes a credential.
"""
from __future__ import annotations

import re
from typing import Any, Optional

from . import common

PROVIDERS = {
    # card id: (Hermes provider slug, title, icon, link)
    "openai-codex": ("openai-codex", "OpenAI Codex", "code", ("chatgpt.com", "https://chatgpt.com/codex/settings/usage")),
    "openrouter": ("openrouter", "OpenRouter", "globe", ("openrouter.ai", "https://openrouter.ai/settings/credits")),
    "anthropic": ("anthropic", "Anthropic (Hermes route)", "sparkle", ("claude.ai", "https://claude.ai/settings/usage")),
}
_NOUS_SKIP = re.compile(r"^(📈\s*)?Nous credits$|^Provider:", re.I)
_KV = re.compile(r"^\s*([^:]{2,40}):\s*(.+)$")


def _account_usage():
    from agent import account_usage  # published plugin API (hermes_cli/data/plugin_api.json)
    return account_usage


def snapshot_to_card(card_id: str, title: str, icon: str, snap: Any, link=None) -> dict:
    out = common.card(card_id, title, icon=icon, subtitle=getattr(snap, "plan", None))
    if link:
        out["link"] = {"label": link[0], "url": link[1]}
    for i, w in enumerate(getattr(snap, "windows", ()) or ()):
        detail = getattr(w, "detail", None)
        if getattr(w, "scope", "account") == "model":
            detail = ((detail + " · ") if detail else "") + "model-specific"
        out["meters"].append(common.meter(f"w{i}:{w.label}", w.label, getattr(w, "used_percent", None),
                                          getattr(w, "reset_at", None), detail))
    for line in getattr(snap, "details", ()) or ():
        m = _KV.match(str(line))
        if m:
            out["stats"].append({"label": m.group(1).strip(), "value": m.group(2).strip(), "hint": None})
        else:
            out["details"].append(str(line))
    if getattr(snap, "unavailable_reason", None):
        out["status"] = "unavailable"
        out["message"] = snap.unavailable_reason
    fetched = getattr(snap, "fetched_at", None)
    if fetched:
        out["fetched_at"] = common.iso(fetched)
    return out


def build_provider_card(card_id: str, **_) -> dict:
    slug, title, icon, link = PROVIDERS[card_id]
    try:
        au = _account_usage()
    except Exception:
        return common.unavailable(card_id, title, "This Hermes build has no account-usage API.", icon=icon)
    errors: list = []
    snap = au.fetch_account_usage(slug, read_only=True, on_error=errors.append)
    if snap is None:
        if errors:
            reason = au.describe_fetch_error(errors[0]) if hasattr(au, "describe_fetch_error") else str(errors[0])
            out = common.unavailable(card_id, title, f"Not connected or unreadable: {reason}", icon=icon)
        else:
            out = common.unavailable(card_id, title, f"No {title} credential configured in Hermes.", icon=icon)
        return out
    return snapshot_to_card(card_id, title, icon, snap, link)


def build_nous_card(**_) -> dict:
    title = "Nous Portal"
    try:
        au = _account_usage()
        lines, _is_window = au.nous_credits_view(nous_route=False, timeout=10.0)
    except Exception:
        return common.unavailable("nous", title, "Nous Portal balance could not be read.", icon="credit-card")
    if not lines:
        return common.unavailable("nous", title, "Not signed in to Nous Portal on this profile.", icon="credit-card")
    out = common.card("nous", title, icon="credit-card", subtitle="Credits & subscription")
    out["link"] = {"label": "portal.nousresearch.com", "url": "https://portal.nousresearch.com"}
    for raw in lines:
        line = str(raw).strip()
        if not line or _NOUS_SKIP.search(line):
            continue
        m = _KV.match(line)
        # Only short "Label: value" lines are stats; sentences that merely contain a colon are details.
        if m and len(m.group(2).strip()) <= 28 and ". " not in m.group(2) and not re.search(r"[█▓░▏▎▍▌▋▊▉]", line):
            label, value = m.group(1).strip(), m.group(2).strip()
            pct = re.match(r"^(\d+(?:\.\d+)?)%", value)
            if pct:
                out["meters"].append(common.meter(f"nous:{label}", label, float(pct.group(1)), detail=value))
            else:
                out["stats"].append({"label": label, "value": value, "hint": None})
        else:
            out["details"].append(line)
    return out
