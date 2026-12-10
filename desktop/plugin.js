/**
 * Advanced Usage — desktop half.
 *
 * One widget for every usage source: expandable cards (Claude plan, Hermes activity, Nous Portal,
 * Codex, OpenRouter, …) in a pane and a full page, a status-bar chip showing the hottest meter,
 * palette commands, in-widget settings, and once-per-window alerts at configurable thresholds.
 * Data comes from this plugin's backend at /api/plugins/advanced-usage.
 *
 * Plain ESM, loaded uncompiled: jsx() calls, not JSX syntax.
 */
import { PALETTE_AREA, ROUTES_AREA, SIDEBAR_NAV_AREA, Tip, host, queryClient, useQuery } from '@hermes/plugin-sdk'
import { useState, useSyncExternalStore } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const ID = 'advanced-usage'
const ROUTE = '/usage'

let pluginCtx = null

// ── tiny persisted stores ───────────────────────────────────────────────────

function createStore(key, defaults) {
  let value = defaults
  const listeners = new Set()
  return {
    key,
    get: () => value,
    set(next) {
      value = typeof next === 'function' ? next(value) : next
      listeners.forEach(fn => fn())
      try {
        pluginCtx?.storage?.set(key, value)
      } catch {}
    },
    async load() {
      try {
        const saved = await pluginCtx?.storage?.get(key)
        if (saved && typeof saved === 'object') {
          value = { ...defaults, ...saved }
          listeners.forEach(fn => fn())
        }
      } catch {}
    },
    subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    }
  }
}

const settings = createStore('settings', {
  sources: { claude: true, hermes: true, nous: true, 'openai-codex': true, openrouter: true, anthropic: false },
  warn: 80,
  critical: 95,
  refreshSec: 120,
  osNotify: true,
  showUnavailable: false
})
const expanded = createStore('expanded', { claude: true })

function useStore(store) {
  return useSyncExternalStore(store.subscribe, store.get)
}

// ── data ────────────────────────────────────────────────────────────────────

async function rest(path) {
  if (!pluginCtx) throw new Error('Plugin not ready')
  const result = await pluginCtx.rest(path, { timeoutMs: 30_000 })
  if (result && result.ok === false && result.status === 'error') throw new Error(result.message || 'Request failed')
  return result
}

function enabledIds(s) {
  return Object.entries(s.sources)
    .filter(([, on]) => on)
    .map(([id]) => id)
}

function overviewQuery(s) {
  const ids = enabledIds(s).join(',')
  return { queryKey: [ID, 'overview', ids], queryFn: () => rest(`/overview?ids=${encodeURIComponent(ids)}`), staleTime: 50_000 }
}

function useOverview() {
  const s = useStore(settings)
  return useQuery({ ...overviewQuery(s), refetchInterval: Math.max(60, s.refreshSec) * 1000, refetchOnWindowFocus: false })
}

function useSources() {
  return useQuery({ queryKey: [ID, 'sources'], queryFn: () => rest('/sources'), staleTime: Infinity })
}

function useHistory(enabled) {
  return useQuery({ queryKey: [ID, 'history'], queryFn: () => rest('/history?hours=24'), enabled, staleTime: 60_000, refetchInterval: 300_000 })
}

async function refreshNow() {
  const s = settings.get()
  try {
    const ids = enabledIds(s).join(',')
    const fresh = await rest(`/overview?ids=${encodeURIComponent(ids)}&force=true`)
    queryClient.setQueryData(overviewQuery(s).queryKey, fresh)
    queryClient.invalidateQueries({ queryKey: [ID, 'history'] })
  } catch (error) {
    host.notify({ kind: 'error', message: `Advanced Usage: ${error.message || error}` })
  }
}

function openExternal(url) {
  if (url && pluginCtx?.os?.openExternal) pluginCtx.os.openExternal(url)
}

// ── formatting ──────────────────────────────────────────────────────────────

function formatReset(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  if (d.toDateString() === new Date().toDateString()) return `Resets at ${time}`
  return `Resets ${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`
}

function formatCountdown(minutes) {
  if (minutes == null) return ''
  if (minutes < 60) return `${minutes}m`
  const h = Math.floor(minutes / 60)
  return h < 48 ? `${h}h ${minutes % 60}m` : `${Math.floor(h / 24)}d ${h % 24}h`
}

function timeOf(iso) {
  return iso ? new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''
}

function levelOf(pct, s) {
  if (pct == null) return 'normal'
  return pct >= s.critical ? 'critical' : pct >= s.warn ? 'warning' : 'normal'
}

const LEVEL_COLOUR = {
  critical: 'var(--ui-danger, var(--destructive, #d9534f))',
  warning: 'var(--ui-warning, #e0a030)',
  normal: 'var(--ui-accent)'
}

// ── styles (inline: plugin classes aren't in the app's compiled CSS) ────────

const S = {
  root: { display: 'flex', flexDirection: 'column', gap: 10, padding: 12, fontSize: 13, height: '100%', overflowY: 'auto', boxSizing: 'border-box' },
  top: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '0 2px' },
  card: { borderRadius: 10, border: '1px solid var(--ui-stroke-secondary)', overflow: 'hidden', flexShrink: 0 },
  head: { display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '10px 12px', background: 'none', border: 0, cursor: 'pointer', color: 'inherit', font: 'inherit', textAlign: 'left' },
  body: { display: 'flex', flexDirection: 'column', gap: 12, padding: '2px 12px 12px' },
  muted: { color: 'var(--ui-text-tertiary)' },
  faint: { color: 'var(--ui-text-quaternary)', fontSize: 11.5 },
  btn: { background: 'none', border: '1px solid var(--ui-stroke-secondary)', borderRadius: 6, padding: '3px 8px', cursor: 'pointer', color: 'inherit', font: 'inherit', fontSize: 11.5 },
  link: { background: 'none', border: 0, padding: 0, cursor: 'pointer', color: 'inherit', font: 'inherit', fontWeight: 500, fontSize: 12 },
  row: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  track: { height: 6, borderRadius: 3, background: 'var(--ui-stroke-secondary)', overflow: 'hidden' },
  banner: { padding: '7px 9px', borderRadius: 8, border: '1px solid var(--ui-stroke-secondary)', color: 'var(--ui-text-secondary)', fontSize: 12 },
  section: { fontSize: 11, fontWeight: 600, letterSpacing: 0.3, textTransform: 'uppercase', color: 'var(--ui-text-tertiary)' },
  seg: { display: 'inline-flex', border: '1px solid var(--ui-stroke-secondary)', borderRadius: 6, overflow: 'hidden' },
  stats: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(84px, 1fr))', gap: 8 },
  statValue: { fontSize: 15, fontWeight: 600, fontVariantNumeric: 'tabular-nums' },
  mini: { width: 44, height: 4, borderRadius: 2, background: 'var(--ui-stroke-secondary)', overflow: 'hidden', flex: 'none' }
}

function segButton(active) {
  return { background: active ? 'var(--ui-stroke-secondary)' : 'transparent', border: 0, padding: '3px 9px', cursor: 'pointer', color: 'inherit', font: 'inherit', fontSize: 11.5 }
}

function Chevron({ open }) {
  return jsx('svg', {
    width: 10,
    height: 10,
    viewBox: '0 0 10 10',
    style: { flex: 'none', transition: 'transform .15s', transform: open ? 'rotate(90deg)' : 'none', color: 'var(--ui-text-tertiary)' },
    children: jsx('path', { d: 'M3 1.5 L7 5 L3 8.5', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' })
  })
}

function Dot({ level }) {
  return jsx('span', { style: { width: 7, height: 7, borderRadius: 4, flex: 'none', background: LEVEL_COLOUR[level] || LEVEL_COLOUR.normal } })
}

// ── card pieces ─────────────────────────────────────────────────────────────

function Meter({ m, s }) {
  const pct = Math.max(0, Math.min(100, m.percent_precise ?? 0))
  const level = levelOf(m.percent_precise, s)
  const right = m.resets_at ? formatReset(m.resets_at) : m.detail || ''
  return jsxs('div', {
    style: { display: 'flex', flexDirection: 'column', gap: 6 },
    children: [
      jsxs('div', {
        style: S.row,
        children: [
          jsx('span', { style: { fontWeight: 500 }, children: m.label }),
          jsx(Tip, {
            label: [m.resets_in_minutes != null ? `Resets in ${formatCountdown(m.resets_in_minutes)}` : null, m.detail].filter(Boolean).join(' · ') || m.label,
            children: jsxs('span', {
              style: { ...S.muted, fontSize: 12, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' },
              children: [right, jsx('span', { style: { marginLeft: 12, color: 'var(--ui-text-secondary)' }, children: m.percent != null ? `${m.percent}%` : '' })]
            })
          })
        ]
      }),
      m.percent_precise != null
        ? jsx('div', {
            style: S.track,
            role: 'progressbar',
            'aria-valuenow': Math.round(pct),
            'aria-valuemin': 0,
            'aria-valuemax': 100,
            'aria-label': m.label,
            children: jsx('div', { style: { width: `${pct}%`, height: '100%', borderRadius: 3, background: LEVEL_COLOUR[level], transition: 'width .4s ease' } })
          })
        : null,
      m.resets_at && m.detail ? jsx('span', { style: S.faint, children: m.detail }) : null
    ]
  })
}

function Stats({ stats }) {
  if (!stats?.length) return null
  return jsx('div', {
    style: S.stats,
    children: stats.map(st => {
      const body = jsxs('div', {
        style: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 },
        children: [
          jsx('span', { style: { ...S.statValue, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, children: st.value }),
          jsx('span', { style: S.faint, children: st.label })
        ]
      })
      return st.hint ? jsx(Tip, { label: st.hint, children: body }, st.label) : jsx('div', { children: body }, st.label)
    })
  })
}

function Sections({ sections }) {
  if (!sections?.length) return null
  return sections.map(sec =>
    jsxs(
      'div',
      {
        style: { display: 'flex', flexDirection: 'column', gap: 4 },
        children: [
          jsx('div', { style: S.section, children: sec.title }),
          ...sec.rows.map(r => {
            const row = jsxs('div', {
              style: S.row,
              children: [
                jsx('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, children: r.label }),
                jsx('span', { style: { ...S.muted, fontSize: 12, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }, children: r.value })
              ]
            })
            return r.hint ? jsx(Tip, { label: r.hint, children: row }, r.label) : jsx('div', { children: row }, r.label)
          })
        ]
      },
      sec.title
    )
  )
}

function Tabs({ tabs }) {
  const firstBusy = tabs.items.find(i => i.stats?.[0] && i.stats[0].value !== '0') || tabs.items[0]
  const [active, setActive] = useState(firstBusy?.key)
  const item = tabs.items.find(i => i.key === active) || tabs.items[0]
  if (!item) return null
  return jsxs('div', {
    style: { display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 10, borderTop: '1px solid var(--ui-stroke-secondary)' },
    children: [
      jsxs('div', {
        style: S.row,
        children: [
          jsx('span', { style: { fontWeight: 500 }, children: tabs.title }),
          jsx('div', {
            style: S.seg,
            role: 'group',
            children: tabs.items.map(i => jsx('button', { type: 'button', style: segButton(i.key === item.key), 'aria-pressed': i.key === item.key, onClick: () => setActive(i.key), children: i.label }, i.key))
          })
        ]
      }),
      jsx(Stats, { stats: item.stats }),
      jsx(Sections, { sections: item.sections }),
      item.since ? jsx('div', { style: S.faint, children: `Since ${new Date(item.since).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` }) : null
    ]
  })
}

function Sparkline({ meterKey }) {
  const { data } = useHistory(true)
  const vals = (data?.points || []).map(p => [p.t, p.l?.[meterKey]]).filter(([, v]) => typeof v === 'number')
  if (vals.length < 2) return jsx('div', { style: S.faint, children: 'Usage history builds up as readings are taken (one every 5 min).' })
  const w = 300
  const h = 36
  const t0 = vals[0][0]
  const t1 = vals[vals.length - 1][0]
  const pts = vals.map(([t, v]) => `${(((t - t0) / Math.max(1, t1 - t0)) * w).toFixed(1)},${(h - (v / 100) * h).toFixed(1)}`).join(' ')
  return jsxs('div', {
    style: { display: 'flex', flexDirection: 'column', gap: 4 },
    children: [
      jsx('div', { style: S.section, children: 'Last 24 h' }),
      jsxs('svg', {
        viewBox: `0 0 ${w} ${h}`,
        preserveAspectRatio: 'none',
        style: { width: '100%', height: h, display: 'block' },
        children: [
          jsx('line', { x1: 0, x2: w, y1: h * 0.2, y2: h * 0.2, stroke: 'var(--ui-stroke-secondary)', strokeDasharray: '3 3', vectorEffect: 'non-scaling-stroke' }),
          jsx('polyline', { points: pts, fill: 'none', stroke: 'var(--ui-accent)', strokeWidth: 1.5, vectorEffect: 'non-scaling-stroke' })
        ]
      })
    ]
  })
}

function summaryOf(card, s) {
  const top = [...(card.meters || [])].filter(m => m.percent_precise != null).sort((a, b) => b.percent_precise - a.percent_precise)[0]
  if (top) return { kind: 'meter', meter: top, level: levelOf(top.percent_precise, s) }
  const st = card.stats?.[0]
  if (st) return { kind: 'stat', text: `${st.value}`, label: st.label, level: 'normal' }
  return { kind: 'none', level: 'normal' }
}

function UsageCard({ card }) {
  const s = useStore(settings)
  const exp = useStore(expanded)
  const open = !!exp[card.id]
  const sum = summaryOf(card, s)
  const toggle = () => expanded.set(prev => ({ ...prev, [card.id]: !prev[card.id] }))
  return jsxs('div', {
    style: S.card,
    children: [
      jsxs('button', {
        type: 'button',
        style: S.head,
        'aria-expanded': open,
        onClick: toggle,
        children: [
          jsx(Chevron, { open }),
          jsx(Dot, { level: card.status === 'error' ? 'critical' : sum.level }),
          jsxs('span', {
            style: { display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 },
            children: [
              jsxs('span', { style: { fontWeight: 600 }, children: [card.title, card.stale ? jsx('span', { style: { ...S.faint, marginLeft: 6 }, children: 'stale' }) : null] }),
              card.subtitle ? jsx('span', { style: { ...S.faint, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, children: card.subtitle }) : null
            ]
          }),
          sum.kind === 'meter'
            ? jsxs('span', {
                style: { display: 'flex', alignItems: 'center', gap: 6, flex: 'none' },
                children: [
                  jsx('span', { style: S.mini, children: jsx('span', { style: { display: 'block', height: '100%', width: `${Math.min(100, sum.meter.percent_precise)}%`, background: LEVEL_COLOUR[sum.level] } }) }),
                  jsx('span', { style: { fontSize: 12, fontVariantNumeric: 'tabular-nums', color: 'var(--ui-text-secondary)' }, children: `${sum.meter.percent}%` })
                ]
              })
            : sum.kind === 'stat'
              ? jsx(Tip, { label: sum.label, children: jsx('span', { style: { fontSize: 12, color: 'var(--ui-text-secondary)', flex: 'none' }, children: sum.text }) })
              : null
        ]
      }),
      open
        ? jsxs('div', {
            style: S.body,
            children: [
              card.message ? jsx('div', { style: S.banner, children: card.message }) : null,
              ...(card.meters || []).map(m => jsx(Meter, { m, s }, m.key)),
              card.sparkline ? jsx(Sparkline, { meterKey: card.sparkline }) : null,
              jsx(Stats, { stats: card.stats }),
              jsx(Sections, { sections: card.sections }),
              card.tabs?.items?.length ? jsx(Tabs, { tabs: card.tabs }) : null,
              ...(card.details || []).map((d, i) => jsx('div', { style: S.faint, children: d }, `d${i}`)),
              jsxs('div', {
                style: { ...S.row, ...S.faint },
                children: [
                  jsx('span', { children: card.fetched_at ? `${card.stale ? 'Last reading' : 'Updated'} ${timeOf(card.fetched_at)}` : '' }),
                  card.link ? jsx('button', { type: 'button', style: S.link, onClick: () => openExternal(card.link.url), children: `${card.link.label} →` }) : null
                ]
              })
            ]
          })
        : null
    ]
  })
}

function NotConnected({ cards }) {
  const [open, setOpen] = useState(false)
  if (!cards.length) return null
  return jsxs('div', {
    style: { ...S.card, borderStyle: 'dashed' },
    children: [
      jsxs('button', {
        type: 'button',
        style: { ...S.head, ...S.muted },
        onClick: () => setOpen(!open),
        children: [jsx(Chevron, { open }), jsx('span', { children: `Not connected (${cards.length})` })]
      }),
      open
        ? jsx('div', {
            style: S.body,
            children: cards.map(c => jsxs('div', { style: { display: 'flex', flexDirection: 'column', gap: 2 }, children: [jsx('span', { style: { fontWeight: 500 }, children: c.title }), jsx('span', { style: S.faint, children: c.message })] }, c.id))
          })
        : null
    ]
  })
}

function SettingsView({ onClose }) {
  const s = useStore(settings)
  const { data } = useSources()
  const sources = data?.sources || []
  const num = (key, min, max) =>
    jsx('input', {
      type: 'number',
      min,
      max,
      value: s[key],
      onChange: e => {
        const v = Number(e.target.value)
        if (Number.isFinite(v)) settings.set(prev => ({ ...prev, [key]: Math.max(min, Math.min(max, v)) }))
      },
      style: { width: 64, padding: '3px 6px', borderRadius: 6, border: '1px solid var(--ui-stroke-secondary)', background: 'transparent', color: 'inherit', font: 'inherit' }
    })
  const check = (checked, onChange, label, about, key) =>
    jsxs(
      'label',
      {
        style: { display: 'flex', gap: 8, alignItems: 'flex-start', cursor: 'pointer' },
        children: [
          jsx('input', { type: 'checkbox', checked, onChange: e => onChange(e.target.checked), style: { marginTop: 3 } }),
          jsxs('span', { style: { display: 'flex', flexDirection: 'column' }, children: [jsx('span', { children: label }), about ? jsx('span', { style: S.faint, children: about }) : null] })
        ]
      },
      key
    )
  return jsxs('div', {
    style: { ...S.card, ...S.body, paddingTop: 12 },
    children: [
      jsxs('div', { style: S.row, children: [jsx('span', { style: { fontWeight: 600 }, children: 'Settings' }), jsx('button', { type: 'button', style: S.btn, onClick: onClose, children: 'Done' })] }),
      jsx('div', { style: S.section, children: 'Sources' }),
      ...sources.map(src =>
        check(!!s.sources[src.id], on => settings.set(prev => ({ ...prev, sources: { ...prev.sources, [src.id]: on } })), src.title, src.about, src.id)
      ),
      jsx('div', { style: S.section, children: 'Alerts' }),
      jsxs('div', { style: S.row, children: [jsx('span', { children: 'Warn at (%)' }), num('warn', 1, 100)] }),
      jsxs('div', { style: S.row, children: [jsx('span', { children: 'Critical at (%)' }), num('critical', 1, 100)] }),
      check(s.osNotify, on => settings.set(prev => ({ ...prev, osNotify: on })), 'OS notifications when Hermes is in the background', null, 'os'),
      jsx('div', { style: S.section, children: 'Display' }),
      jsxs('div', { style: S.row, children: [jsx('span', { children: 'Refresh every (seconds)' }), num('refreshSec', 60, 3600)] }),
      check(s.showUnavailable, on => settings.set(prev => ({ ...prev, showUnavailable: on })), 'Show sources that are not connected', null, 'unavail')
    ]
  })
}

function UsagePanel() {
  const { data, isLoading, error, isFetching } = useOverview()
  const s = useStore(settings)
  const [showSettings, setShowSettings] = useState(false)
  const cards = data?.cards || []
  const live = cards.filter(c => c.status !== 'unavailable')
  const off = cards.filter(c => c.status === 'unavailable')
  const hottest = data?.hottest
  return jsxs('div', {
    style: S.root,
    children: [
      jsxs('div', {
        style: S.top,
        children: [
          jsxs('span', {
            style: { display: 'flex', flexDirection: 'column' },
            children: [
              jsx('span', { style: { fontWeight: 600 }, children: 'Advanced Usage' }),
              jsx('span', { style: S.faint, children: hottest ? `Highest: ${hottest.card_title} · ${hottest.label} ${hottest.percent}%` : isLoading ? 'Loading…' : 'All clear' })
            ]
          }),
          jsxs('span', {
            style: { display: 'flex', gap: 6 },
            children: [
              jsx('button', { type: 'button', style: S.btn, disabled: isFetching, onClick: refreshNow, children: isFetching ? '…' : 'Refresh' }),
              jsx('button', { type: 'button', style: S.btn, 'aria-pressed': showSettings, onClick: () => setShowSettings(!showSettings), children: 'Settings' })
            ]
          })
        ]
      }),
      showSettings ? jsx(SettingsView, { onClose: () => setShowSettings(false) }) : null,
      error ? jsx('div', { style: S.banner, children: `Could not load usage: ${error.message || error}` }) : null,
      isLoading ? jsx('div', { style: S.muted, children: 'Reading usage sources…' }) : null,
      ...live.map(c => jsx(UsageCard, { card: c }, c.id)),
      s.showUnavailable ? jsx(NotConnected, { cards: off }) : null,
      !isLoading && !live.length && !error ? jsx('div', { style: S.muted, children: 'No connected sources. Open Settings to choose some.' }) : null
    ]
  })
}

function UsageChip() {
  const { data } = useOverview()
  const s = useStore(settings)
  const hot = data?.hottest
  const lines = (data?.cards || [])
    .filter(c => c.status !== 'unavailable')
    .flatMap(c => (c.meters || []).filter(m => m.percent != null).map(m => `${c.title} · ${m.label}: ${m.percent}%`))
  const level = levelOf(hot?.percent_precise, s)
  return jsx(Tip, {
    label: lines.length ? lines.join('\n') : 'Advanced Usage',
    children: jsxs('button', {
      type: 'button',
      onClick: () => host.navigate(ROUTE),
      style: { display: 'inline-flex', alignItems: 'center', gap: 5, height: '100%', padding: '0 6px', background: 'none', border: 0, cursor: 'pointer', font: 'inherit', fontSize: 11, fontVariantNumeric: 'tabular-nums', color: 'var(--ui-text-tertiary)' },
      children: [jsx(Dot, { level }), hot ? `Usage ${hot.percent}%` : 'Usage']
    })
  })
}

// ── threshold alerts (once per meter per window per level) ──────────────────

async function checkThresholds() {
  if (!pluginCtx) return
  const s = settings.get()
  let data
  try {
    data = await queryClient.fetchQuery(overviewQuery(s))
  } catch {
    return
  }
  const today = new Date().toDateString()
  for (const card of data?.cards || []) {
    if (card.status === 'unavailable' || card.stale) continue
    for (const m of card.meters || []) {
      if (m.percent_precise == null) continue
      const level = m.percent_precise >= s.critical ? s.critical : m.percent_precise >= s.warn ? s.warn : 0
      if (!level) continue
      const key = `alert:${card.id}:${m.key}:${m.resets_at || today}`
      const already = await pluginCtx.storage.get(key)
      if (already && already >= level) continue
      await pluginCtx.storage.set(key, level)
      const when = m.resets_at ? ` — ${formatReset(m.resets_at).toLowerCase()}` : ''
      const message = `${card.title} · ${m.label} at ${m.percent}%${when}.`
      host.notify({ kind: level >= s.critical ? 'error' : 'warning', message })
      if (s.osNotify) pluginCtx.os?.notify?.({ title: 'Advanced Usage', body: message, activate: ROUTE })
    }
  }
}

// ── registration ────────────────────────────────────────────────────────────

export default {
  id: ID,
  name: 'Advanced Usage',
  register(ctx) {
    pluginCtx = ctx
    settings.load()
    expanded.load()
    ctx.registerMany([
      { id: 'pane', area: 'panes', title: 'Usage', data: { placement: 'right', width: '340px' }, render: () => jsx(UsagePanel, {}) },
      { id: 'page', area: ROUTES_AREA, data: { path: ROUTE }, render: () => jsx('div', { style: { height: '100%', maxWidth: 720 }, children: jsx(UsagePanel, {}) }) },
      { id: 'nav', area: SIDEBAR_NAV_AREA, data: { path: ROUTE, label: 'Usage', codicon: 'pulse' } },
      { id: 'chip', area: 'statusBar.right', order: 125, render: () => jsx(UsageChip, {}) },
      { id: 'open', area: PALETTE_AREA, data: { id: `${ID}.open`, label: 'Usage: Open Advanced Usage', keywords: ['usage', 'limits', 'quota', 'credits', 'cost', 'claude', 'tokens'], run: () => host.navigate(ROUTE) } },
      { id: 'refresh', area: PALETTE_AREA, data: { id: `${ID}.refresh`, label: 'Usage: Refresh now', keywords: ['usage', 'refresh'], run: refreshNow } },
      {
        id: 'expand',
        area: PALETTE_AREA,
        data: {
          id: `${ID}.expand`,
          label: 'Usage: Expand all cards',
          keywords: ['usage', 'expand'],
          run: () => expanded.set(Object.fromEntries(Object.keys(settings.get().sources).map(k => [k, true])))
        }
      },
      { id: 'collapse', area: PALETTE_AREA, data: { id: `${ID}.collapse`, label: 'Usage: Collapse all cards', keywords: ['usage', 'collapse'], run: () => expanded.set({}) } }
    ])
    const timer = setInterval(checkThresholds, 120_000)
    const first = setTimeout(checkThresholds, 8_000)
    ctx.onEvent?.('gateway.ready', () => queryClient.invalidateQueries({ queryKey: [ID] }))
    ctx.onDispose(() => {
      clearInterval(timer)
      clearTimeout(first)
      queryClient.removeQueries({ queryKey: [ID] })
      pluginCtx = null
    })
  }
}
