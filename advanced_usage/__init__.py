"""Advanced Usage — read-only usage sources normalised into one card shape.

Card shape (every source, so the desktop UI and the agent tool stay generic)::

    {id, title, subtitle, icon, status, message, stale, fetched_at, link: {label, url} | None,
     meters:   [{key, label, percent, percent_precise, resets_at, resets_in_minutes, detail, severity}],
     stats:    [{label, value, hint}],
     details:  [str],
     sections: [{title, rows: [{label, value, hint}]}],
     tabs:     {title, items: [{key, label, since, stats, sections}]} | None,
     sparkline: meter key with recorded history | None}

``status`` is ``ok`` / ``stale`` / ``unavailable`` / ``error``. ``unavailable`` means the source is
not connected on this machine (no sign-in, no key) — the UI hides those unless asked.
"""
