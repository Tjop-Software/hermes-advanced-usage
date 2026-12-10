/**
 * Claude Code Usage — desktop half.
 *
 * A pane (and a full page) mirroring claude.ai's "Plan usage limits" card,
 * a status-bar chip, palette commands, and once-per-window alerts at 80% / 95%.
 * Data comes from this plugin's backend at /api/plugins/claude-code-usage.
 *
 * Plain ESM, loaded uncompiled: jsx() calls, not JSX syntax.
 */
import {
  PALETTE_AREA,
  ROUTES_AREA,
  SIDEBAR_NAV_AREA,
  Tip,
  host,
  queryClient,
  useQuery
} from '@hermes/plugin-sdk'
import { useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const ID = 'claude-code-usage'
const ROUTE = '/claude-usage'
const USAGE_URL = 'https://claude.ai/settings/usage'
const REFRESH_MS = 120_000
const ALERT_LEVELS = [95, 80]

let pluginCtx = null

// ── data ────────────────────────────────────────────────────────────────────

async function rest(path) {
  if (!pluginCtx) throw new Error('Plugin not ready')
  const result = await pluginCtx.rest(path, { timeoutMs: 25_000 })
  if (result && result.ok === false && result.status === 'error') throw new Error(result.message || 'Request failed')
  return result
}

const usageQuery = {
  queryKey: [ID, 'usage'],
  queryFn: () => rest('/usage'),
  staleTime: 60_000
}

function useUsage() {
  return useQuery({ ...usageQuery, refetchInterval: REFRESH_MS, refetchOnWindowFocus: false })
}

function sessionStart(usage) {
  const s = usage?.limits?.find(l => l.key === 'session' || l.key === 'five_hour')
  if (!s?.resets_at) return null
  return new Date(new Date(s.resets_at).getTime() - 5 * 3600_000).toISOString()
}

function useLocal(usage) {
  const start = sessionStart(usage)
  const week = usage?.breakdown?.window_started_at || null
  const qs = new URLSearchParams()
  if (start) qs.set('session_start', start)
  if (week) qs.set('week_start', week)
  return useQuery({
    queryKey: [ID, 'local', start, week],
    queryFn: () => rest(`/local?${qs}`),
    enabled: !!usage,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: false
  })
}

function useHistory() {
  return useQuery({
    queryKey: [ID, 'history'],
    queryFn: () => rest('/history?hours=24'),
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: false
  })
}

async function refreshNow() {
  try {
    const fresh = await rest('/usage?force=true')
    queryClient.setQueryData(usageQuery.queryKey, fresh)
    queryClient.invalidateQueries({ queryKey: [ID, 'local'] })
    queryClient.invalidateQueries({ queryKey: [ID, 'history'] })
    if (fresh?.stale && fresh?.message) host.notify({ kind: 'warning', message: fresh.message })
  } catch (error) {
    host.notify({ kind: 'error', message: `Claude usage: ${error.message || error}` })
  }
}

function openUsagePage() {
  if (pluginCtx?.os?.openExternal) pluginCtx.os.openExternal(USAGE_URL)
}

// ── formatting ──────────────────────────────────────────────────────────────

function formatReset(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const now = new Date()
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  if (d.toDateString() === now.toDateString()) return `Resets at ${time}`
  return `Resets ${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`
}

function formatCountdown(minutes) {
  if (minutes == null) return ''
  if (minutes < 60) return `${minutes}m`
  const h = Math.floor(minutes / 60)
  if (h < 48) return `${h}h ${minutes % 60}m`
  return `${Math.floor(h / 24)}d ${h % 24}h`
}

function compact(n) {
  if (!n) return '0'
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`
  return String(n)
}

function barColour(limit) {
  if (limit.severity === 'critical' || limit.percent_precise >= 90) return 'var(--ui-danger, var(--destructive, #d9534f))'
  if (limit.severity === 'warning' || limit.percent_precise >= 75) return 'var(--ui-warning, #e0a030)'
  return 'var(--ui-accent)'
}

// ── styles (inline: plugin classes aren't in the app's compiled CSS) ────────

const S = {
  root: { display: 'flex', flexDirection: 'column', gap: 14, padding: 14, fontSize: 13, height: '100%', overflowY: 'auto', boxSizing: 'border-box' },
  card: { display: 'flex', flexDirection: 'column', gap: 12, padding: 14, borderRadius: 10, border: '1px solid var(--ui-stroke-secondary)' },
  header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  muted: { color: 'var(--ui-text-tertiary)' },
  faint: { color: 'var(--ui-text-quaternary)', fontSize: 11.5 },
  link: { background: 'none', border: 0, padding: 0, cursor: 'pointer', color: 'inherit', font: 'inherit', fontWeight: 500 },
  row: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  track: { height: 6, borderRadius: 3, background: 'var(--ui-stroke-secondary)', overflow: 'hidden' },
  banner: { padding: '8px 10px', borderRadius: 8, border: '1px solid var(--ui-stroke-secondary)', color: 'var(--ui-text-secondary)', fontSize: 12 },
  section: { fontSize: 11.5, fontWeight: 600, letterSpacing: 0.3, textTransform: 'uppercase', color: 'var(--ui-text-tertiary)' },
  seg: { display: 'inline-flex', border: '1px solid var(--ui-stroke-secondary)', borderRadius: 6, overflow: 'hidden' },
  stats: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 },
  stat: { display: 'flex', flexDirection: 'column', gap: 2 },
  statValue: { fontSize: 16, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }
}

function segButton(active) {
  return {
    background: active ? 'var(--ui-stroke-secondary)' : 'transparent',
    border: 0,
    padding: '3px 9px',
    cursor: 'pointer',
    color: 'inherit',
    font: 'inherit',
    fontSize: 11.5
  }
}

// ── components ──────────────────────────────────────────────────────────────

function LimitRow({ limit }) {
  const pct = Math.max(0, Math.min(100, limit.percent_precise ?? limit.percent ?? 0))
  const reset = limit.expired_window ? 'Window has reset' : formatReset(limit.resets_at)
  return jsxs('div', {
    style: { display: 'flex', flexDirection: 'column', gap: 6 },
    children: [
      jsxs('div', {
        style: S.row,
        children: [
          jsx('span', { style: { fontWeight: 500 }, children: limit.label }),
          jsx(Tip, {
            label: limit.resets_in_minutes != null ? `Resets in ${formatCountdown(limit.resets_in_minutes)}` : reset,
            children: jsxs('span', {
              style: { ...S.muted, fontSize: 12, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' },
              children: [reset, jsx('span', { style: { marginLeft: 12, color: 'var(--ui-text-secondary)' }, children: `${limit.percent}%` })]
            })
          })
        ]
      }),
      jsx('div', {
        style: S.track,
        role: 'progressbar',
        'aria-valuenow': Math.round(pct),
        'aria-valuemin': 0,
        'aria-valuemax': 100,
        'aria-label': limit.label,
        children: jsx('div', { style: { width: `${pct}%`, height: '100%', borderRadius: 3, background: barColour(limit), transition: 'width .4s ease' } })
      })
    ]
  })
}

function Sparkline({ points, keyName }) {
  const vals = (points || []).map(p => [p.t, p.l?.[keyName]]).filter(([, v]) => typeof v === 'number')
  if (vals.length < 2) return jsx('div', { style: S.faint, children: 'History builds up as readings are taken (one every 5 min).' })
  const w = 300
  const h = 40
  const t0 = vals[0][0]
  const t1 = vals[vals.length - 1][0] || t0 + 1
  const pts = vals.map(([t, v]) => `${(((t - t0) / Math.max(1, t1 - t0)) * w).toFixed(1)},${(h - (v / 100) * h).toFixed(1)}`).join(' ')
  return jsxs('svg', {
    viewBox: `0 0 ${w} ${h}`,
    preserveAspectRatio: 'none',
    style: { width: '100%', height: h, display: 'block' },
    children: [
      jsx('line', { x1: 0, x2: w, y1: h * 0.2, y2: h * 0.2, stroke: 'var(--ui-stroke-secondary)', strokeDasharray: '3 3', strokeWidth: 1, vectorEffect: 'non-scaling-stroke' }),
      jsx('polyline', { points: pts, fill: 'none', stroke: 'var(--ui-accent)', strokeWidth: 1.5, vectorEffect: 'non-scaling-stroke' })
    ]
  })
}

function Breakdown({ breakdown }) {
  const rows = (breakdown?.rows || []).filter(r => r.share_percent || r.percent_of_limit)
  if (!rows.length) return null
  return jsxs('div', {
    style: { display: 'flex', flexDirection: 'column', gap: 6 },
    children: [
      jsx('div', { style: S.section, children: 'This week by surface' }),
      ...rows.map(r =>
        jsxs('div', {
          style: S.row,
          children: [
            jsx('span', { children: r.label }),
            jsx('span', { style: { ...S.muted, fontSize: 12 }, children: `${r.share_percent ?? 0}% of use · ${r.percent_of_limit ?? 0}% of limit` })
          ]
        }, r.key)
      )
    ]
  })
}

const WINDOWS = [
  ['session', '5 h'],
  ['today', 'Today'],
  ['week', 'Week']
]

function LocalActivity({ usage }) {
  const [win, setWin] = useState('session')
  const { data, isLoading, error } = useLocal(usage)
  const bucket = data?.windows?.[win]
  const models = Object.entries(bucket?.by_model || {}).sort((a, b) => b[1].total_tokens - a[1].total_tokens)
  const entries = Object.entries(bucket?.by_entrypoint || {}).sort((a, b) => b[1].messages - a[1].messages)
  const total = bucket ? bucket.input_tokens + bucket.output_tokens + bucket.cache_read_tokens + bucket.cache_write_tokens : 0
  return jsxs('div', {
    style: S.card,
    children: [
      jsxs('div', {
        style: S.header,
        children: [
          jsx('span', { style: { fontWeight: 500 }, children: 'Local Claude Code activity' }),
          jsx('div', {
            style: S.seg,
            role: 'group',
            children: WINDOWS.map(([key, label]) => jsx('button', { type: 'button', style: segButton(win === key), 'aria-pressed': win === key, onClick: () => setWin(key), children: label }, key))
          })
        ]
      }),
      error
        ? jsx('div', { style: S.muted, children: `Could not read transcripts: ${error.message || error}` })
        : isLoading || !bucket
          ? jsx('div', { style: S.muted, children: 'Scanning transcripts…' })
          : jsxs('div', {
              style: { display: 'flex', flexDirection: 'column', gap: 10 },
              children: [
                jsxs('div', {
                  style: S.stats,
                  children: [
                    stat('Responses', compact(bucket.messages)),
                    stat('Output tokens', compact(bucket.output_tokens)),
                    stat('Total tokens', compact(total), `Input ${compact(bucket.input_tokens)} · cache read ${compact(bucket.cache_read_tokens)} · cache write ${compact(bucket.cache_write_tokens)} · output ${compact(bucket.output_tokens)}`)
                  ]
                }),
                models.length
                  ? jsxs('div', {
                      style: { display: 'flex', flexDirection: 'column', gap: 4 },
                      children: [
                        jsx('div', { style: S.section, children: 'By model' }),
                        ...models.map(([m, v]) =>
                          jsxs('div', { style: S.row, children: [jsx('span', { children: m }), jsx('span', { style: { ...S.muted, fontSize: 12 }, children: `${v.messages} resp · ${compact(v.total_tokens)} tok` })] }, m)
                        )
                      ]
                    })
                  : jsx('div', { style: S.muted, children: 'No Claude Code activity in this window.' }),
                entries.length
                  ? jsxs('div', {
                      style: { display: 'flex', flexDirection: 'column', gap: 4 },
                      children: [
                        jsx('div', { style: S.section, children: 'By entry point' }),
                        ...entries.map(([e, v]) =>
                          jsxs('div', { style: S.row, children: [jsx('span', { children: e }), jsx('span', { style: { ...S.muted, fontSize: 12 }, children: `${v.messages} resp · ${compact(v.output_tokens)} out` })] }, e)
                        )
                      ]
                    })
                  : null,
                jsx('div', { style: S.faint, children: `Since ${new Date(bucket.since).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} · ${data.files_scanned} transcript file(s)` })
              ]
            })
    ]
  })
}

function stat(label, value, tip) {
  const body = jsxs('div', { style: S.stat, children: [jsx('span', { style: S.statValue, children: value }), jsx('span', { style: S.faint, children: label })] })
  return tip ? jsx(Tip, { label: tip, children: body }, label) : jsx('div', { children: body }, label)
}

function UsagePanel() {
  const { data, isLoading, error, isFetching } = useUsage()
  const historyQ = useHistory()
  const limits = data?.limits || []
  const sessionKey = limits.find(l => l.key === 'session' || l.key === 'five_hour')?.key
  return jsxs('div', {
    style: S.root,
    children: [
      jsxs('div', {
        style: S.card,
        children: [
          jsxs('div', {
            style: S.header,
            children: [
              jsx('span', { style: S.muted, children: `Plan usage limits${data?.plan ? ` · ${data.plan}` : ''}` }),
              jsx('button', { type: 'button', style: S.link, onClick: openUsagePage, children: 'See all →' })
            ]
          }),
          error
            ? jsx('div', { style: S.banner, children: `Could not load usage: ${error.message || error}` })
            : null,
          data?.message ? jsx('div', { style: S.banner, children: data.message }) : null,
          isLoading
            ? jsx('div', { style: S.muted, children: 'Loading…' })
            : limits.length
              ? limits.map(l => jsx(LimitRow, { limit: l }, l.key))
              : !error && !data?.message
                ? jsx('div', { style: S.muted, children: 'No plan limits reported for this sign-in.' })
                : null,
          sessionKey
            ? jsxs('div', {
                style: { display: 'flex', flexDirection: 'column', gap: 4 },
                children: [jsx('div', { style: S.section, children: '5-hour usage · last 24 h' }), jsx(Sparkline, { points: historyQ.data?.points, keyName: sessionKey })]
              })
            : null,
          jsx(Breakdown, { breakdown: data?.breakdown }),
          jsxs('div', {
            style: { ...S.row, ...S.faint },
            children: [
              jsx('span', {
                children: data?.fetched_at
                  ? `${data.stale ? 'Last reading' : 'Updated'} ${new Date(data.fetched_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}${data.extra_usage_enabled ? ' · extra usage on' : ''}`
                  : ''
              }),
              jsx('button', { type: 'button', style: { ...S.link, fontWeight: 400 }, disabled: isFetching, onClick: refreshNow, children: isFetching ? 'Refreshing…' : 'Refresh' })
            ]
          })
        ]
      }),
      data ? jsx(LocalActivity, { usage: data }) : null
    ]
  })
}

function UsageChip() {
  const { data } = useUsage()
  const limits = data?.limits || []
  const text = limits.length ? `Claude ${limits.map(l => `${l.percent}%`).join(' · ')}` : 'Claude —'
  const tip = limits.length
    ? limits.map(l => `${l.label}: ${l.percent}% (${formatReset(l.resets_at)})`).join('\n') + (data?.stale ? '\n(last reading)' : '')
    : data?.message || 'Claude plan usage'
  const hot = limits.some(l => l.percent_precise >= 80)
  return jsx(Tip, {
    label: tip,
    children: jsx('button', {
      type: 'button',
      onClick: () => host.navigate(ROUTE),
      style: {
        display: 'inline-flex',
        alignItems: 'center',
        height: '100%',
        padding: '0 6px',
        background: 'none',
        border: 0,
        cursor: 'pointer',
        font: 'inherit',
        fontSize: 11,
        fontVariantNumeric: 'tabular-nums',
        color: hot ? 'var(--ui-warning, inherit)' : 'var(--ui-text-tertiary)',
        opacity: data?.stale ? 0.7 : 1
      },
      children: text
    })
  })
}

// ── threshold alerts (once per limit window per level) ──────────────────────

async function checkThresholds() {
  if (!pluginCtx) return
  let usage
  try {
    usage = await queryClient.fetchQuery(usageQuery)
  } catch {
    return
  }
  if (!usage || usage.stale) return
  for (const limit of usage.limits || []) {
    const level = ALERT_LEVELS.find(n => limit.percent_precise >= n)
    if (!level) continue
    const key = `alert:${limit.key}:${limit.resets_at}`
    const already = await pluginCtx.storage.get(key)
    if (already && already >= level) continue
    await pluginCtx.storage.set(key, level)
    const message = `${limit.label} at ${limit.percent}% — ${formatReset(limit.resets_at).toLowerCase()}.`
    host.notify({ kind: level >= 95 ? 'error' : 'warning', message: `Claude usage: ${message}` })
    pluginCtx.os?.notify?.({ title: 'Claude usage', body: message, activate: ROUTE })
  }
}

// ── registration ────────────────────────────────────────────────────────────

export default {
  id: ID,
  name: 'Claude Code Usage',
  register(ctx) {
    pluginCtx = ctx
    ctx.registerMany([
      {
        id: 'pane',
        area: 'panes',
        title: 'Claude usage',
        data: { placement: 'right', width: '320px' },
        render: () => jsx(UsagePanel, {})
      },
      { id: 'page', area: ROUTES_AREA, data: { path: ROUTE }, render: () => jsx('div', { style: { height: '100%', maxWidth: 640 }, children: jsx(UsagePanel, {}) }) },
      { id: 'nav', area: SIDEBAR_NAV_AREA, data: { path: ROUTE, label: 'Claude usage', codicon: 'pulse' } },
      { id: 'chip', area: 'statusBar.right', order: 125, render: () => jsx(UsageChip, {}) },
      {
        id: 'open',
        area: PALETTE_AREA,
        data: { id: `${ID}.open`, label: 'Claude usage: Open', keywords: ['claude', 'usage', 'limits', 'quota', 'plan'], run: () => host.navigate(ROUTE) }
      },
      {
        id: 'refresh',
        area: PALETTE_AREA,
        data: { id: `${ID}.refresh`, label: 'Claude usage: Refresh now', keywords: ['claude', 'usage', 'refresh'], run: refreshNow }
      },
      {
        id: 'web',
        area: PALETTE_AREA,
        data: { id: `${ID}.web`, label: 'Claude usage: Open claude.ai usage settings', keywords: ['claude', 'usage', 'settings'], run: openUsagePage }
      }
    ])
    const timer = setInterval(checkThresholds, REFRESH_MS)
    setTimeout(checkThresholds, 5_000)
    ctx.onEvent?.('gateway.ready', () => queryClient.invalidateQueries({ queryKey: [ID] }))
    ctx.onDispose(() => {
      clearInterval(timer)
      queryClient.removeQueries({ queryKey: [ID] })
      pluginCtx = null
    })
  }
}
