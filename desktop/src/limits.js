/*
 * What a limit means beyond its number: how serious it is, where it is heading and how to say so.
 */
import { clamp, when } from './format.js'

const MINUTE_MS = 60_000
/** A window younger than this share of its length says too little to forecast from. */
const TOO_EARLY = 0.03
const WARM_FORECAST = 75

export const LEVEL_WORDS = { critical: 'Critical', warning: 'High', normal: 'OK' }

/** How serious a percentage is, against the user's own thresholds. */
export function levelOf(percentUsed, { warn, critical }) {
  if (percentUsed == null) return 'normal'
  return percentUsed >= critical ? 'critical' : percentUsed >= warn ? 'warning' : 'normal'
}

/** The fullest meter of a card, or undefined when none has a reading. */
export function fullestMeter(card) {
  return (card.meters ?? [])
    .filter(meter => meter.percent_precise != null)
    .reduce(
      (fullest, meter) => (fullest && fullest.percent_precise >= meter.percent_precise ? fullest : meter),
      undefined
    )
}

/**
 * Where a limit is heading, for a meter that knows its window: `kind` is over, early, hot, warm or
 * ok, `forecast` the percentage it reaches by the reset at the pace so far. Null without a window.
 */
export function paceOf(meter, now = new Date()) {
  const { percent_precise: used, window_minutes: length, resets_at: resetsAt } = meter
  if (used == null || !length || !resetsAt) return null
  const reset = new Date(resetsAt)
  const start = reset.getTime() - length * MINUTE_MS
  const elapsed = clamp((now.getTime() - start) / MINUTE_MS, 0, length)

  if (used >= 100) return { kind: 'over', text: `Limit reached · frees up ${when(reset, now)}` }
  if (elapsed < length * TOO_EARLY || used <= 0) return { kind: 'early', text: 'Window just started' }

  const forecast = used * (length / elapsed)
  if (forecast >= 100) {
    const full = new Date(start + elapsed * (100 / used) * MINUTE_MS)
    return { kind: 'hot', forecast, text: `At this pace you hit 100% around ${when(full, now)}` }
  }
  return {
    kind: forecast >= WARM_FORECAST ? 'warm' : 'ok',
    forecast,
    text: `On pace for about ${Math.round(forecast)}% at reset`
  }
}

/** How far through its window a meter is, from 0 to 100, as of now. Null without a window. */
export function elapsedShare(meter, now = new Date()) {
  const { window_minutes: length, resets_at: resetsAt } = meter
  if (!length || !resetsAt) return null
  const left = (new Date(resetsAt).getTime() - now.getTime()) / MINUTE_MS
  return clamp((1 - left / length) * 100)
}

/**
 * Sources too small to tell apart in a bar, folded into one row. `floor` is the share, from 0 to
 * 100, below which a source is folded; one small source alone stays as it is.
 */
export function foldSmall(entries, floor = 1) {
  const small = entries.filter(entry => entry.share < floor)
  if (small.length < 2) return entries
  const sum = field => small.reduce((total, entry) => total + entry[field], 0)
  return [
    ...entries.filter(entry => entry.share >= floor),
    {
      label: `${small.length} more`,
      kind: 'folded',
      calls: sum('calls'),
      tokens: sum('tokens'),
      share: sum('share'),
      names: small.map(entry => entry.label)
    }
  ]
}

/**
 * A meter's readings over time as runs of consecutive points. A run ends where readings stopped
 * for longer than `gapSeconds`: Hermes was closed, and a line across the gap would invent a ramp.
 */
export function runsOf(points, key, since, gapSeconds) {
  const runs = []
  for (const point of points) {
    const value = point.l?.[key]
    if (typeof value !== 'number' || point.t < since) continue
    const run = runs.at(-1)
    if (run && point.t - run.at(-1)[0] <= gapSeconds) run.push([point.t, value])
    else runs.push([[point.t, value]])
  }
  return runs
}
