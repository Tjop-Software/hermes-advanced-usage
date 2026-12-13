import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dueAlerts } from '../desktop/src/alerts.js'
import { compact, countdown, minutesUntil, money, percent, when } from '../desktop/src/format.js'
import { elapsedShare, foldSmall, fullestMeter, levelOf, paceOf, runsOf } from '../desktop/src/limits.js'

const NOW = new Date(2026, 2, 10, 12, 0)
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const THRESHOLDS = { warn: 80, critical: 95 }
const later = ms => new Date(NOW.getTime() + ms).toISOString()

/** A 5-hour limit that is `used` percent full, `hoursIn` hours into its window. */
const session = (used, hoursIn) => ({
  key: 'session',
  label: '5-hour limit',
  percent: Math.round(used),
  percent_precise: used,
  window_minutes: 300,
  resets_at: later((5 - hoursIn) * HOUR)
})
const card = (meters, extra = {}) => ({
  id: 'claude',
  title: 'Claude plan',
  status: 'ok',
  stale: false,
  meters,
  ...extra
})

test('a level follows the thresholds the user set', () => {
  assert.equal(levelOf(79.9, THRESHOLDS), 'normal')
  assert.equal(levelOf(80, THRESHOLDS), 'warning')
  assert.equal(levelOf(95, THRESHOLDS), 'critical')
  assert.equal(levelOf(null, THRESHOLDS), 'normal')
  assert.equal(levelOf(60, { warn: 50, critical: 55 }), 'critical')
})

test('pace forecasts where a limit ends up from how fast it has filled', () => {
  assert.equal(paceOf(session(20, 2.5), NOW).text, 'On pace for about 40% at reset')
  assert.equal(paceOf(session(20, 2.5), NOW).kind, 'ok')
  assert.equal(paceOf(session(40, 2.5), NOW).kind, 'warm')

  const hot = paceOf(session(50, 1), NOW)
  assert.equal(hot.kind, 'hot')
  assert.equal(hot.text, 'At this pace you hit 100% around 13:00')
  assert.equal(Math.round(hot.forecast), 250)

  assert.equal(paceOf(session(100, 4), NOW).text, 'Limit reached · frees up 13:00')
  assert.equal(paceOf(session(3, 0.1), NOW).kind, 'early')
  assert.equal(paceOf(session(0, 3), NOW).kind, 'early')
  assert.equal(paceOf({ percent_precise: 50, resets_at: later(HOUR) }, NOW), null)
  assert.equal(paceOf({ percent_precise: null, window_minutes: 300, resets_at: later(HOUR) }, NOW), null)
})

test('the share of a window that has passed is counted now, not when it was read', () => {
  assert.equal(Math.round(elapsedShare(session(10, 1), NOW)), 20)
  assert.equal(Math.round(elapsedShare(session(10, 1), new Date(NOW.getTime() + HOUR))), 40)
  assert.equal(elapsedShare(session(10, 1), new Date(NOW.getTime() + 9 * HOUR)), 100)
  assert.equal(elapsedShare({ resets_at: later(HOUR) }, NOW), null)
})

test('the fullest meter of a card ignores meters without a reading', () => {
  const meters = [
    { key: 'a', percent_precise: 12 },
    { key: 'b', percent_precise: null },
    { key: 'c', percent_precise: 40 }
  ]
  assert.equal(fullestMeter({ meters }).key, 'c')
  assert.equal(fullestMeter({ meters: [{ key: 'b', percent_precise: null }] }), undefined)
  assert.equal(fullestMeter({}), undefined)
})

test('sources too small to see fold into one row, unless there is only one of them', () => {
  const entry = (label, share) => ({ label, kind: 'hermes', calls: 2, tokens: share * 100, share })
  const folded = foldSmall([entry('hq', 90), entry('dev', 9.2), entry('qa', 0.5), entry('ux', 0.3)])

  assert.deepEqual(
    folded.map(source => source.label),
    ['hq', 'dev', '2 more']
  )
  assert.deepEqual(folded.at(-1), {
    label: '2 more',
    kind: 'folded',
    calls: 4,
    tokens: 80,
    share: 0.8,
    names: ['qa', 'ux']
  })

  const one = [entry('hq', 99.5), entry('qa', 0.5)]
  assert.equal(foldSmall(one), one)
})

test('readings split into runs where they stopped for a while', () => {
  const at = (t, value) => ({ t, l: { session: value, weekly: 50 } })
  const points = [at(0, 5), at(300, 6), at(600, 7), at(3000, 1), at(3300, 2), { t: 3600, l: {} }, at(9000, 3)]

  assert.deepEqual(runsOf(points, 'session', 0, 1200), [
    [
      [0, 5],
      [300, 6],
      [600, 7]
    ],
    [
      [3000, 1],
      [3300, 2]
    ],
    [[9000, 3]]
  ])
  assert.equal(runsOf(points, 'session', 3100, 1200).length, 2)
  assert.deepEqual(runsOf(points, 'missing', 0, 1200), [])
})

test('a limit alerts once per level per window, and again when it gets worse', () => {
  const first = dueAlerts([card([session(82, 3)])], THRESHOLDS, {}, NOW)
  assert.deepEqual(first.alerts, [{ level: 'warning', message: 'Claude plan · 5-hour limit at 82%, resets 14:00.' }])

  const jittered = { ...session(88, 3), resets_at: later(2 * HOUR + 420) }
  const again = dueAlerts([card([jittered])], THRESHOLDS, first.announced, NOW)
  assert.deepEqual(again.alerts, [])

  const worse = dueAlerts([card([session(96, 3)])], THRESHOLDS, again.announced, NOW)
  assert.equal(worse.alerts[0].level, 'critical')
  assert.deepEqual(dueAlerts([card([session(99, 3)])], THRESHOLDS, worse.announced, NOW).alerts, [])
})

test('a new window alerts afresh and lapsed windows are forgotten', () => {
  const first = dueAlerts([card([session(90, 4)])], THRESHOLDS, {}, NOW)
  const nextWindow = new Date(NOW.getTime() + 2 * HOUR)
  const meter = { ...session(85, 1), resets_at: later(6 * HOUR) }

  const second = dueAlerts([card([meter])], THRESHOLDS, first.announced, nextWindow)

  assert.equal(second.alerts.length, 1)
  assert.equal(Object.keys(second.announced).length, 1)
})

test('stale readings, sources that are not connected and limits under the threshold stay quiet', () => {
  const quiet = [
    card([session(99, 1)], { stale: true }),
    card([session(99, 1)], { id: 'codex', status: 'unavailable' }),
    card([session(79, 1), { key: 'none', percent_precise: null }], { id: 'nous' })
  ]
  assert.deepEqual(dueAlerts(quiet, THRESHOLDS, undefined, NOW), { alerts: [], announced: {} })
})

test('a meter with no reset time alerts once a day', () => {
  const balance = { key: 'credits', label: 'Credits used', percent: 97, percent_precise: 97, resets_at: null }
  const source = card([balance], { id: 'nous', title: 'Nous Portal' })

  const first = dueAlerts([source], THRESHOLDS, {}, NOW)
  assert.deepEqual(first.alerts, [{ level: 'critical', message: 'Nous Portal · Credits used at 97%.' }])
  assert.deepEqual(dueAlerts([source], THRESHOLDS, first.announced, new Date(NOW.getTime() + 5 * HOUR)).alerts, [])
  assert.equal(dueAlerts([source], THRESHOLDS, first.announced, new Date(NOW.getTime() + 25 * HOUR)).alerts.length, 1)
})

test('numbers and times read the way the page shows them', () => {
  assert.equal(compact(999), '999')
  assert.equal(compact(1_234_567), '1.2M')
  assert.equal(compact(2_900_000_000), '2.9B')
  assert.equal(compact(undefined), '0')
  assert.equal(money(12.6), '$12.60')
  assert.equal(money(3179.85), '$3,180')
  assert.equal(money(null), '$0.00')
  assert.equal(percent(0), '0%')
  assert.equal(percent(0.4), '<1%')
  assert.equal(percent(81.6), '82%')
  assert.equal(percent(null), '–')
  assert.equal(countdown(45), '45m')
  assert.equal(countdown(185), '3h 05m')
  assert.equal(countdown(56 * 60 + 20), '2d 8h')
  assert.equal(countdown(null), '')
  assert.equal(when(new Date(2026, 2, 10, 14, 5), NOW), '14:05')
  assert.equal(when(new Date(2026, 2, 11, 9, 0), NOW), 'tomorrow 09:00')
  assert.match(when(new Date(2026, 2, 15, 17, 45), NOW), /15.*17:45$/)
  assert.equal(when(new Date(NaN), NOW), '')
  assert.equal(minutesUntil(later(90 * MINUTE + 5000), NOW.getTime()), 90)
  assert.equal(minutesUntil(later(-HOUR), NOW.getTime()), 0)
  assert.equal(minutesUntil(null), null)
})
