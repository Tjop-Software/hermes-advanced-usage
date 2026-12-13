"""Provider accounts Hermes already knows how to read, through its published ``agent.account_usage`` API.

Every read is ``read_only``: it never rotates or refreshes a credential.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

from . import clock, shape

NOUS_ID = "nous"
NOUS_TITLE = "Nous Portal"
NOUS_ICON = "credit-card"
NOUS_ABOUT = "Nous Portal subscription and credit balance."
NOUS_PORTAL = shape.link("portal.nousresearch.com", "https://portal.nousresearch.com")
NOUS_TIMEOUT_SECONDS = 10.0
NOUS_HEADINGS = re.compile(r"^(📈\s*)?Nous credits$|^Provider:", re.I)

LABELLED = re.compile(r"^\s*([^:]{2,40}):\s*(.+)$")
LEADING_PERCENT = re.compile(r"^(\d+(?:\.\d+)?)%")
BAR_GLYPHS = re.compile(r"[█▓░▏▎▍▌▋▊▉]")
SHORT_VALUE_CHARS = 28


@dataclass(frozen=True)
class Provider:
    id: str
    title: str
    icon: str
    about: str
    link: dict
    default: bool = True


PROVIDERS = (
    Provider(
        "openai-codex",
        "OpenAI Codex",
        "code",
        "Codex (ChatGPT plan) 5-hour and weekly windows.",
        shape.link("chatgpt.com", "https://chatgpt.com/codex/settings/usage"),
    ),
    Provider(
        "openrouter",
        "OpenRouter",
        "globe",
        "OpenRouter credit balance.",
        shape.link("openrouter.ai", "https://openrouter.ai/settings/credits"),
    ),
    Provider(
        "anthropic",
        "Anthropic (Hermes route)",
        "key",
        "Hermes' own Anthropic credential. Usually the same plan as the Claude card, so it starts off.",
        shape.link("claude.ai", "https://claude.ai/settings/usage"),
        default=False,
    ),
)


def _account_usage():
    from agent import account_usage

    return account_usage


def _labelled(line: str) -> tuple[str, str] | None:
    """``Label: value`` split in two, for a line that is one. A sentence that merely holds a colon is not."""
    match = LABELLED.match(line)
    if not match:
        return None
    label, value = match.group(1).strip(), match.group(2).strip()
    is_sentence = len(value) > SHORT_VALUE_CHARS or ". " in value or BAR_GLYPHS.search(line)
    return None if is_sentence else (label, value)


def _card_of(provider: Provider, snapshot: Any) -> dict:
    card = shape.card(
        provider.id, provider.title, icon=provider.icon, subtitle=getattr(snapshot, "plan", None)
    )
    card["link"] = provider.link
    for index, window in enumerate(getattr(snapshot, "windows", None) or ()):
        details = [getattr(window, "detail", None)]
        if getattr(window, "scope", "account") == "model":
            details.append("model-specific")
        card["meters"].append(
            shape.meter(
                f"w{index}:{window.label}",
                window.label,
                getattr(window, "used_percent", None),
                resets_at=getattr(window, "reset_at", None),
                detail=" · ".join(detail for detail in details if detail) or None,
            )
        )
    for line in map(str, getattr(snapshot, "details", None) or ()):
        labelled = LABELLED.match(line)
        if labelled:
            card["stats"].append(shape.stat(labelled.group(1).strip(), labelled.group(2).strip()))
        else:
            card["details"].append(line)
    reason = getattr(snapshot, "unavailable_reason", None)
    if reason:
        card.update(status="unavailable", message=reason)
    card["fetched_at"] = clock.iso(getattr(snapshot, "fetched_at", None)) or card["fetched_at"]
    return card


def build_provider(provider: Provider, force: bool = False) -> dict:
    def missing(reason: str) -> dict:
        return shape.unavailable(provider.id, provider.title, reason, icon=provider.icon)

    try:
        account_usage = _account_usage()
    except ImportError:
        return missing("This Hermes build has no account-usage API.")
    failures: list[BaseException] = []
    snapshot = account_usage.fetch_account_usage(provider.id, read_only=True, on_error=failures.append)
    if snapshot is not None:
        return _card_of(provider, snapshot)
    if not failures:
        return missing(f"No {provider.title} credential configured in Hermes.")
    describe = getattr(account_usage, "describe_fetch_error", lambda failure: type(failure).__name__)
    return missing(f"Not connected or unreadable: {describe(failures[0])}")


def build_nous(force: bool = False) -> dict:
    def missing(reason: str) -> dict:
        return shape.unavailable(NOUS_ID, NOUS_TITLE, reason, icon=NOUS_ICON)

    try:
        lines, _ = _account_usage().nous_credits_view(nous_route=False, timeout=NOUS_TIMEOUT_SECONDS)
    except Exception:
        return missing("The Nous Portal balance could not be read.")
    if not lines:
        return missing("Not signed in to Nous Portal on this profile.")

    card = shape.card(NOUS_ID, NOUS_TITLE, icon=NOUS_ICON, subtitle="Credits and subscription")
    card["link"] = NOUS_PORTAL
    for line in (str(line).strip() for line in lines):
        if not line or NOUS_HEADINGS.search(line):
            continue
        labelled = _labelled(line)
        if not labelled:
            card["details"].append(line)
            continue
        label, value = labelled
        percent = LEADING_PERCENT.match(value)
        if percent:
            card["meters"].append(shape.meter(f"nous:{label}", label, float(percent.group(1)), detail=value))
        else:
            card["stats"].append(shape.stat(label, value))
    return card
