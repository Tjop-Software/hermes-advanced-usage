/*
 * Which limits to warn about. A limit is announced once per level per window: crossing the warning
 * threshold alerts once, crossing the critical one alerts again, and nothing repeats until the
 * window resets.
 */
import { when } from './format.js'

const MINUTE_MS = 60_000
const DAY_MS = 86_400_000
const LEVELS = ['warning', 'critical']

const rank = level => LEVELS.indexOf(level) + 1

/**
 * The alerts now due, and the record of what has been announced with them added and lapsed
 * windows dropped. `announced` maps a limit's window to the highest level announced for it and
 * when to forget it.
 */
export function dueAlerts(cards, { warn, critical }, announced, now = new Date()) {
  const kept = Object.fromEntries(Object.entries(announced ?? {}).filter(([, entry]) => entry.until > now.getTime()))
  const alerts = []

  for (const card of cards) {
    if (card.status === 'unavailable' || card.stale) continue
    for (const meter of card.meters ?? []) {
      const used = meter.percent_precise
      const level = used == null ? null : used >= critical ? 'critical' : used >= warn ? 'warning' : null
      if (!level) continue
      const reset = meter.resets_at ? new Date(meter.resets_at) : null
      // Anthropic reports the same reset a fraction of a second apart from one reading to the next.
      const ends = reset ? Math.round(reset.getTime() / MINUTE_MS) : now.toDateString()
      const window = `${card.id}:${meter.key}:${ends}`
      if (rank(kept[window]?.level) >= rank(level)) continue
      kept[window] = { level, until: reset ? reset.getTime() : now.getTime() + DAY_MS }
      const resets = reset ? `, resets ${when(reset, now)}` : ''
      alerts.push({ level, message: `${card.title} · ${meter.label} at ${meter.percent}%${resets}.` })
    }
  }
  return { alerts, announced: kept }
}
