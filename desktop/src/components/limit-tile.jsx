import { Tip } from '@hermes/plugin-sdk'
import { clamp, compact, countdown, minutesUntil, percent, when } from '../format.js'
import { LEVEL_WORDS, elapsedShare, levelOf, paceOf } from '../limits.js'

/** What a model-scoped limit covers: its share of the week's allowance and the models counted towards it. */
function Scope({ meter }) {
  const { scope, models = [] } = meter
  return (
    <div className="au-scope">
      {scope.allowance_of_weekly != null && (
        <p>
          {scope.name} may use up to {scope.allowance_of_weekly}% of the weekly allowance, and has used{' '}
          {scope.share_of_weekly ?? 0}% of it.
        </p>
      )}
      {models.map(model => (
        <p key={model.label} className="au-scope-model">
          <code>{model.label}</code>
          <span>
            {compact(model.calls)} calls · {compact(model.tokens)} tokens this week
          </span>
        </p>
      ))}
      {models.length === 0 && <p>No {scope.name} calls recorded on this machine this week.</p>}
    </div>
  )
}

/** The bar: how much is used, the user's two thresholds, and a mark for how far through the window it is. */
function Track({ meter, level, settings, now }) {
  const used = clamp(meter.percent_precise)
  const elapsed = elapsedShare(meter, now)
  const reading = `${percent(used)} used`
  return (
    <Tip label={elapsed == null ? reading : `${reading} · ${percent(elapsed)} of the window has passed (the mark)`}>
      <div
        className="au-track"
        role="progressbar"
        aria-label={meter.label}
        aria-valuenow={Math.round(used)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <i className={`au-track-fill is-${level}`} style={{ width: `${used}%` }} />
        <i className="au-track-threshold" style={{ left: `${settings.warn}%` }} />
        <i className="au-track-threshold" style={{ left: `${settings.critical}%` }} />
        {elapsed != null && <i className="au-track-now" style={{ left: `${elapsed}%` }} />}
      </div>
    </Tip>
  )
}

/** One limit of the Claude plan: the figure, where it stands in its window and where it is heading. */
export function LimitTile({ meter, settings, now }) {
  const level = levelOf(meter.percent_precise, settings)
  const pace = paceOf(meter, now)
  const reset = meter.resets_at ? new Date(meter.resets_at) : null
  const left = minutesUntil(meter.resets_at, now.getTime())
  const renamed = meter.scope && meter.scope.anthropic_name !== meter.scope.name
  const name = <h3>{meter.label}</h3>

  return (
    <article className={`au-limit is-${level}`}>
      <header>
        {renamed ? <Tip label={`Anthropic calls this limit “${meter.scope.anthropic_name}”`}>{name}</Tip> : name}
        <span className={`au-badge is-${level}`}>{LEVEL_WORDS[level]}</span>
      </header>
      <p className="au-limit-figure">
        <b>{meter.percent ?? Math.round(meter.percent_precise ?? 0)}%</b>
        <span>used</span>
      </p>
      <Track meter={meter} level={level} settings={settings} now={now} />
      <p className="au-limit-reset">
        <span>{meter.detail ?? (left == null ? '' : `Resets in ${countdown(left)}`)}</span>
        <span>{reset && when(reset, now)}</span>
      </p>
      {pace && <p className={`au-pace is-${pace.kind}`}>{pace.text}</p>}
      {meter.scope && <Scope meter={meter} />}
    </article>
  )
}
