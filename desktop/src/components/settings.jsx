import { useEffect, useState } from 'react'
import { clamp } from '../format.js'
import { REFRESH_RANGE, useSources } from '../model.js'
import { Card, IconButton } from './primitives.jsx'

/** A number that is committed when the field is left, so a half-typed value is never clamped mid-keystroke. */
function NumberField({ label, value, range: [low, high], onCommit }) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])

  function commit() {
    const typed = Number(draft)
    const next = draft.trim() && Number.isFinite(typed) ? clamp(Math.round(typed), low, high) : value
    setDraft(String(next))
    if (next !== value) onCommit(next)
  }

  return (
    <label className="au-field">
      <span>{label}</span>
      <input
        type="number"
        min={low}
        max={high}
        value={draft}
        onChange={event => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={event => event.key === 'Enter' && commit()}
      />
    </label>
  )
}

function Toggle({ label, about, checked, onChange }) {
  return (
    <label className="au-toggle">
      <input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} />
      <span>
        {label}
        {about && <small>{about}</small>}
      </span>
    </label>
  )
}

export function SettingsPanel({ ctx, settings, onChange, onClose }) {
  const sources = useSources(ctx).data ?? []
  return (
    <Card
      title="Settings"
      aside={<IconButton icon="close" label="Close settings" onClick={onClose} />}
      className="au-settings"
    >
      <div className="au-settings-columns">
        <fieldset>
          <legend>Sources</legend>
          {sources.map(source => (
            <Toggle
              key={source.id}
              label={source.title}
              about={source.about}
              checked={settings.sources[source.id] ?? source.default}
              onChange={on => onChange({ sources: { ...settings.sources, [source.id]: on } })}
            />
          ))}
          <Toggle
            label="List the sources that are not connected"
            about="With the reason each one could not be read."
            checked={settings.showUnavailable}
            onChange={showUnavailable => onChange({ showUnavailable })}
          />
        </fieldset>
        <div>
          <fieldset>
            <legend>Alerts</legend>
            <NumberField
              label="Warn at (%)"
              value={settings.warn}
              range={[1, settings.critical - 1]}
              onCommit={warn => onChange({ warn })}
            />
            <NumberField
              label="Critical at (%)"
              value={settings.critical}
              range={[settings.warn + 1, 100]}
              onCommit={critical => onChange({ critical })}
            />
            <Toggle
              label="Notify through the operating system"
              about="When Hermes is in the background. Each limit alerts once per window and level."
              checked={settings.osNotify}
              onChange={osNotify => onChange({ osNotify })}
            />
          </fieldset>
          <fieldset>
            <legend>Refresh</legend>
            <NumberField
              label="Every (seconds)"
              value={settings.refreshSec}
              range={REFRESH_RANGE}
              onCommit={refreshSec => onChange({ refreshSec })}
            />
          </fieldset>
        </div>
      </div>
    </Card>
  )
}
