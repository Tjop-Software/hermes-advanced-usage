"""Advanced Usage: read-only usage sources, each turned into one card of the same shape.

Every source returns this card, so the page, the status chip, the alerts and the agent tool need to
know nothing about where a number came from::

    {id, title, subtitle, icon, status, message, stale, fetched_at, link: {label, url} | None,
     meters:   [{key, label, percent, percent_precise, resets_at, resets_in_minutes, detail, severity}],
     stats:    [{label, value, hint}],
     details:  [str],
     sections: [{title, rows: [{label, value, hint, share}]}],
     tabs:     {title, note, items: [{key, label, since, stats, sections}]} | None}

``status`` is ``ok``, ``stale``, ``unavailable`` or ``error``. ``unavailable`` means the source is
not connected on this machine (no sign-in, no key); the page hides those unless asked. A row's
``share`` is its part of the section's total, from 0 to 100, where that is a meaningful thing to draw.

A source may add fields of its own on top. The Claude plan card adds what used the plan, and the
Hermes card a ``daily`` series; the page draws them when they are there.

Nothing here refreshes, rotates or writes a credential, and no credential leaves this package.
"""

from .registry import SOURCES, build, history, list_sources, overview

__all__ = ["SOURCES", "build", "history", "list_sources", "overview"]
