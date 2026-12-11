/**
 * Advanced Usage — desktop half.
 *
 * A Monitor page (rail button, like Kanban) built around the Claude plan: limit tiles with window pace,
 * a 24 h history chart, and "what used the plan" by source and model; other usage sources (Hermes
 * activity, Nous Portal, Codex, OpenRouter, …) sit below as compact expandable cards. Also a status-bar
 * chip with the hottest meter, palette commands, in-page settings and once-per-window alerts.
 * Data comes from this plugin's backend at /api/plugins/advanced-usage.
 *
 * Plain ESM, loaded uncompiled: jsx() calls, not JSX syntax. Styles live in one scoped <style> (au-*).
 */
import { Codicon, PALETTE_AREA, ROUTES_AREA, SIDEBAR_NAV_AREA, Tip, host, queryClient, useQuery } from '@hermes/plugin-sdk'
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
  showUnavailable: false,
  activityWindow: 'session'
})
const expanded = createStore('expanded', {})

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

function useHistory() {
  return useQuery({ queryKey: [ID, 'history'], queryFn: () => rest('/history?hours=24'), staleTime: 60_000, refetchInterval: 300_000 })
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

const clock = d => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

function formatWhen(d) {
  if (!d || Number.isNaN(d.getTime())) return ''
  const today = new Date()
  const tomorrow = new Date(today.getTime() + 86_400_000)
  if (d.toDateString() === today.toDateString()) return clock(d)
  if (d.toDateString() === tomorrow.toDateString()) return `tomorrow ${clock(d)}`
  return `${d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}, ${clock(d)}`
}

function formatCountdown(minutes) {
  if (minutes == null) return ''
  if (minutes < 60) return `${minutes}m`
  const h = Math.floor(minutes / 60)
  return h < 48 ? `${h}h ${minutes % 60}m` : `${Math.floor(h / 24)}d ${h % 24}h`
}

function compact(n) {
  const v = Number(n) || 0
  for (const [size, suffix] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'k']]) if (Math.abs(v) >= size) return `${(v / size).toFixed(1)}${suffix}`
  return String(Math.round(v))
}

function levelOf(pct, s) {
  if (pct == null) return 'normal'
  return pct >= s.critical ? 'critical' : pct >= s.warn ? 'warning' : 'normal'
}

const LEVEL_WORD = { critical: 'Critical', warning: 'High', normal: 'OK' }
const GAP_SECONDS = 20 * 60
const MINOR_SHARE = 1 // sources under 1 % of tokens fold into one row
const SERIES = ['var(--ui-accent)', 'var(--ui-blue, #5b9bd5)', 'var(--ui-green, #4caf7a)', 'var(--ui-orange, #e08a3c)', 'var(--ui-yellow, #d9b44a)', 'var(--ui-purple, #a07ee0)', 'var(--ui-text-quaternary)']

/** Where a window stands: elapsed share, forecast at reset, and when 100 % would be hit at this pace. */
function paceOf(m) {
  const pct = m.percent_precise
  const win = m.window_minutes
  const el = m.elapsed_percent
  if (pct == null || !win || el == null || !m.resets_at) return null
  const reset = new Date(m.resets_at)
  if (pct >= 100) return { kind: 'over', text: `Limit reached · frees up ${formatWhen(reset)}` }
  const elapsedMin = (el / 100) * win
  if (elapsedMin < win * 0.03 || pct <= 0) return { kind: 'early', text: 'Window just started' }
  const forecast = pct * (win / elapsedMin)
  if (forecast >= 100) {
    const start = reset.getTime() - win * 60_000
    const hit = new Date(start + elapsedMin * (100 / pct) * 60_000)
    return { kind: 'hot', text: `At this pace you hit 100% around ${formatWhen(hit)}`, forecast }
  }
  return { kind: forecast >= 75 ? 'warm' : 'ok', text: `On pace for ~${Math.round(forecast)}% at reset`, forecast }
}

// ── styles (one scoped sheet: plugin classes aren't in the app's compiled CSS) ──

const CSS = `
.au{height:100%;overflow-y:auto;overflow-x:hidden;box-sizing:border-box;padding:18px 22px 28px;font-size:12.5px;container-type:inline-size}
.au *{box-sizing:border-box}
.au-wrap{max-width:1180px;display:flex;flex-direction:column;gap:14px}
.au-head{display:flex;align-items:flex-start;gap:10px}
.au-grow{flex:1;min-width:0}
.au-title{display:flex;align-items:center;gap:8px;font-size:16px;font-weight:650;letter-spacing:.1px}
.au-sub{color:var(--ui-text-tertiary);font-size:11.5px;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.au-tools{display:flex;gap:2px;flex:none}
.au-ib{display:inline-grid;place-items:center;width:28px;height:28px;border-radius:7px;border:0;background:none;color:var(--ui-text-secondary);cursor:pointer}
.au-ib:hover{background:color-mix(in srgb,var(--ui-text-secondary) 12%,transparent);color:inherit}
.au-ib:focus-visible,.au-seg button:focus-visible,.au-btn:focus-visible,.au-fold:focus-visible{outline:2px solid var(--ui-accent);outline-offset:1px}
.au-ib[aria-pressed=true]{color:var(--ui-accent);background:color-mix(in srgb,var(--ui-accent) 14%,transparent)}
.au-pill{display:inline-flex;align-items:center;gap:5px;font-size:9.5px;font-weight:700;letter-spacing:.6px;padding:1px 7px;border-radius:999px;border:1px solid color-mix(in srgb,var(--ui-accent) 45%,transparent);color:var(--ui-accent)}
.au-pill.is-stale{border-color:var(--ui-stroke-secondary);color:var(--ui-text-quaternary)}
.au-pill.is-plan{border-color:var(--ui-stroke-secondary);color:var(--ui-text-secondary);letter-spacing:.2px;font-weight:600;font-size:10.5px}
.au-dot{width:6px;height:6px;border-radius:3px;flex:none;background:currentColor}
.au-dot.is-live{animation:au-pulse 1.8s ease-in-out infinite}
@keyframes au-pulse{0%,100%{opacity:1}50%{opacity:.35}}
.au-banner{padding:8px 11px;border-radius:9px;border:1px solid color-mix(in srgb,var(--ui-warning,#e0a030) 45%,transparent);background:color-mix(in srgb,var(--ui-warning,#e0a030) 8%,transparent);color:var(--ui-text-secondary);font-size:12px}
.au-card{border:1px solid var(--ui-stroke-secondary);border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:10px;min-width:0}
.au-h{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:10.5px;font-weight:650;letter-spacing:.6px;text-transform:uppercase;color:var(--ui-text-tertiary)}
.au-h small{font-weight:400;letter-spacing:0;text-transform:none;color:var(--ui-text-quaternary);font-size:11px}
.au-limits{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}
.au-limit{border:1px solid var(--ui-stroke-secondary);border-radius:12px;padding:13px 14px 12px;display:flex;flex-direction:column;gap:9px;min-width:0}
.au-limit.is-critical{border-color:color-mix(in srgb,var(--ui-danger,var(--ui-red,#d9534f)) 55%,transparent);background:color-mix(in srgb,var(--ui-danger,var(--ui-red,#d9534f)) 6%,transparent)}
.au-limit.is-warning{border-color:color-mix(in srgb,var(--ui-warning,#e0a030) 50%,transparent)}
.au-lh{display:flex;align-items:center;justify-content:space-between;gap:8px}
.au-lname{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.au-badge{font-size:10px;font-weight:650;letter-spacing:.3px;padding:1px 7px;border-radius:999px;border:1px solid var(--ui-stroke-secondary);color:var(--ui-text-tertiary);white-space:nowrap}
.au-badge.is-critical{border-color:transparent;background:var(--ui-danger,var(--ui-red,#d9534f));color:#fff}
.au-badge.is-warning{border-color:transparent;background:var(--ui-warning,#e0a030);color:#1b1b1b}
.au-big{display:flex;align-items:baseline;gap:6px}
.au-big b{font-size:30px;line-height:1;font-weight:650;font-variant-numeric:tabular-nums;letter-spacing:-.5px}
.au-big span{color:var(--ui-text-tertiary);font-size:11.5px}
.au-track{position:relative;height:8px;border-radius:5px;background:color-mix(in srgb,var(--ui-text-secondary) 14%,transparent)}
.au-fill{position:absolute;left:0;top:0;bottom:0;border-radius:5px;transition:width .5s ease}
.au-tick{position:absolute;top:-3px;bottom:-3px;width:2px;border-radius:1px;background:var(--foreground,currentColor);opacity:.75}
.au-thr{position:absolute;top:0;bottom:0;width:1px;background:var(--ui-text-quaternary);opacity:.5}
.au-lf{display:flex;justify-content:space-between;gap:8px;font-size:11px;color:var(--ui-text-tertiary);font-variant-numeric:tabular-nums}
.au-pace{font-size:11.5px;color:var(--ui-text-secondary)}
.au-pace.is-hot{color:var(--ui-danger,var(--ui-red,#d9534f));font-weight:550}
.au-pace.is-warm{color:var(--ui-warning,#e0a030)}
.au-scope{display:flex;flex-direction:column;gap:5px;padding-top:8px;border-top:1px dashed var(--ui-stroke-secondary)}
.au-mrow{display:flex;justify-content:space-between;gap:8px;font-size:11.5px}
.au-mono{font-family:var(--font-mono,ui-monospace,Consolas,monospace);font-size:11px}
.au-faint{color:var(--ui-text-quaternary);font-size:11px}
.au-muted{color:var(--ui-text-tertiary)}
.au-cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;align-items:start}
@container (max-width: 760px){.au-cols{grid-template-columns:minmax(0,1fr)}}
.au-stackcol{display:flex;flex-direction:column;gap:12px;min-width:0}
.au-seg{display:inline-flex;border:1px solid var(--ui-stroke-secondary);border-radius:7px;overflow:hidden;flex:none}
.au-seg button{background:transparent;border:0;padding:3px 10px;cursor:pointer;color:var(--ui-text-secondary);font:inherit;font-size:11.5px;text-transform:none;letter-spacing:0}
.au-seg button[aria-pressed=true]{background:color-mix(in srgb,var(--ui-accent) 16%,transparent);color:var(--foreground,inherit);font-weight:600}
.au-totals{display:flex;gap:18px;flex-wrap:wrap}
.au-total b{display:block;font-size:17px;font-weight:650;font-variant-numeric:tabular-nums}
.au-total span{font-size:10.5px;color:var(--ui-text-quaternary)}
.au-stack{display:flex;height:10px;border-radius:5px;overflow:hidden;gap:2px}
.au-stack span{display:block;height:100%;min-width:3px}
.au-list{display:flex;flex-direction:column;gap:2px}
.au-lrow{display:grid;grid-template-columns:10px minmax(0,1fr) minmax(60px,110px) auto;gap:8px;align-items:center;padding:4px 2px;border-radius:6px}
.au-lrow:hover{background:color-mix(in srgb,var(--ui-text-secondary) 7%,transparent)}
.au-sw{width:8px;height:8px;border-radius:2px}
.au-lbl{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.au-mini{height:5px;border-radius:3px;background:color-mix(in srgb,var(--ui-text-secondary) 12%,transparent);overflow:hidden}
.au-mini span{display:block;height:100%;border-radius:3px}
.au-num{font-size:11px;color:var(--ui-text-tertiary);font-variant-numeric:tabular-nums;white-space:nowrap;text-align:right;min-width:92px}
.au-tag{display:inline-flex;align-items:center;margin-left:6px;padding:0 6px;border-radius:5px;font-family:inherit;font-size:9.5px;font-weight:650;color:var(--ui-accent);border:1px solid color-mix(in srgb,var(--ui-accent) 45%,transparent);vertical-align:1px}
.au-chart{position:relative}
.au-chart svg{display:block;width:100%;height:120px;overflow:visible}
.au-axis{display:flex;justify-content:space-between;font-size:10px;color:var(--ui-text-quaternary);margin-top:4px;font-variant-numeric:tabular-nums}
.au-legend{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:11px;color:var(--ui-text-tertiary)}
.au-legend i{display:inline-block;width:10px;height:3px;border-radius:2px;margin-right:5px;vertical-align:3px}
.au-sources{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px;align-items:start}
.au-fold{display:flex;align-items:center;gap:10px;width:100%;padding:0;background:none;border:0;cursor:pointer;color:inherit;font:inherit;text-align:left}
.au-ico{width:28px;height:28px;border-radius:8px;display:grid;place-items:center;flex:none;background:color-mix(in srgb,var(--ui-accent) 13%,transparent);color:var(--ui-accent)}
.au-ctitle{font-weight:600}
.au-chev{color:var(--ui-text-quaternary);transition:transform .15s;flex:none;display:inline-grid}
.au-chev.is-open{transform:rotate(90deg)}
.au-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(84px,1fr));gap:8px}
.au-stat b{display:block;font-size:14px;font-weight:620;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.au-stat span{font-size:10.5px;color:var(--ui-text-quaternary)}
.au-sec{display:flex;flex-direction:column;gap:3px}
.au-kv{display:flex;justify-content:space-between;gap:10px;font-size:12px;padding:2px 0}
.au-kv span:last-child{color:var(--ui-text-tertiary);font-variant-numeric:tabular-nums;white-space:nowrap}
.au-cmeter{display:flex;flex-direction:column;gap:5px}
.au-btn{padding:4px 11px;border-radius:7px;border:1px solid var(--ui-stroke-secondary);background:none;color:inherit;font:inherit;font-size:11.5px;cursor:pointer}
.au-btn:hover{border-color:color-mix(in srgb,var(--ui-accent) 50%,transparent)}
.au-link{border:0;background:none;padding:0;color:var(--ui-accent);font:inherit;font-size:11.5px;cursor:pointer}
.au-set{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px 22px}
.au-field{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:12px;padding:3px 0}
.au-check{display:flex;gap:9px;align-items:flex-start;cursor:pointer;padding:3px 0}
.au-check input{margin-top:2px;accent-color:var(--ui-accent)}
.au-input{width:70px;padding:3px 7px;border-radius:6px;border:1px solid var(--ui-stroke-secondary);background:transparent;color:inherit;font:inherit;font-size:12px}
.au-empty{padding:26px;text-align:center;color:var(--ui-text-tertiary);border:1px dashed var(--ui-stroke-secondary);border-radius:12px}
.au-skel{height:118px;border-radius:12px;background:linear-gradient(90deg,color-mix(in srgb,var(--ui-text-secondary) 6%,transparent),color-mix(in srgb,var(--ui-text-secondary) 12%,transparent),color-mix(in srgb,var(--ui-text-secondary) 6%,transparent));background-size:200% 100%;animation:au-sh 1.4s linear infinite}
@keyframes au-sh{to{background-position:-200% 0}}
@media (prefers-reduced-motion: reduce){.au-dot.is-live,.au-skel{animation:none}.au-fill{transition:none}}
`

const LEVEL_FILL = {
  critical: 'var(--ui-danger, var(--ui-red, #d9534f))',
  warning: 'var(--ui-warning, #e0a030)',
  normal: 'var(--ui-accent)'
}

// ── small pieces ────────────────────────────────────────────────────────────

const Icon = (name, size = '0.9rem') => jsx(Codicon, { name, size })

function IconButton({ icon, label, onClick, pressed }) {
  return jsx(Tip, { label, children: jsx('button', { type: 'button', className: 'au-ib', 'aria-label': label, 'aria-pressed': pressed, onClick, children: Icon(icon) }) })
}

function Chevron({ open }) {
  return jsx('span', { className: `au-chev${open ? ' is-open' : ''}`, children: Icon('chevron-right', '0.85rem') })
}

function Bar({ pct, colour }) {
  return jsx('div', { className: 'au-mini', children: jsx('span', { style: { width: `${Math.max(0, Math.min(100, pct || 0))}%`, background: colour } }) })
}

// ── header ──────────────────────────────────────────────────────────────────

function Header({ data, claude, isFetching, showSettings, onSettings }) {
  const hot = data?.hottest
  const stale = claude?.stale
  const updated = data?.generated_at ? clock(new Date(data.generated_at)) : null
  const sub = !data
    ? 'Reading your usage sources…'
    : [hot ? `Highest: ${hot.label} ${hot.percent}%` : 'All limits clear', updated ? `updated ${updated}` : null].filter(Boolean).join(' · ')
  return jsxs('div', {
    className: 'au-head',
    children: [
      jsxs('div', {
        className: 'au-grow',
        children: [
          jsxs('div', {
            className: 'au-title',
            children: [
              'Usage',
              claude?.plan ? jsx('span', { className: 'au-pill is-plan', children: `Claude ${claude.plan}` }) : null,
              data ? jsxs('span', { className: `au-pill${stale ? ' is-stale' : ''}`, children: [jsx('span', { className: `au-dot${stale ? '' : ' is-live'}` }), stale ? 'STALE' : 'LIVE'] }) : null
            ]
          }),
          jsx('div', { className: 'au-sub', children: sub })
        ]
      }),
      jsxs('div', {
        className: 'au-tools',
        children: [
          claude?.link ? jsx(IconButton, { icon: 'link-external', label: 'Open usage on claude.ai', onClick: () => openExternal(claude.link.url) }) : null,
          jsx(IconButton, { icon: isFetching ? 'loading' : 'refresh', label: 'Refresh now', onClick: refreshNow }),
          jsx(IconButton, { icon: 'settings-gear', label: 'Settings', pressed: showSettings, onClick: onSettings })
        ]
      })
    ]
  })
}

// ── Claude plan: limit tiles ────────────────────────────────────────────────

function LimitTile({ m }) {
  const s = useStore(settings)
  const pct = Math.max(0, Math.min(100, m.percent_precise ?? 0))
  const level = levelOf(m.percent_precise, s)
  const pace = paceOf(m)
  const reset = m.resets_at ? new Date(m.resets_at) : null
  const scope = m.scope
  return jsxs('div', {
    className: `au-limit is-${level}`,
    children: [
      jsxs('div', {
        className: 'au-lh',
        children: [
          scope?.anthropic_name && scope.anthropic_name !== scope.name
            ? jsx(Tip, { label: `Anthropic calls this limit "${scope.anthropic_name}"`, children: jsx('span', { className: 'au-lname', children: m.label }) })
            : jsx('span', { className: 'au-lname', children: m.label }),
          jsx('span', { className: `au-badge is-${level}`, children: LEVEL_WORD[level] })
        ]
      }),
      jsxs('div', { className: 'au-big', children: [jsx('b', { children: `${m.percent ?? Math.round(pct)}%` }), jsx('span', { children: 'used' })] }),
      jsx(Tip, {
        label: m.elapsed_percent != null ? `${Math.round(pct)}% used · ${Math.round(m.elapsed_percent)}% of the window has passed (white mark)` : `${Math.round(pct)}% used`,
        children: jsxs('div', {
          className: 'au-track',
          role: 'progressbar',
          'aria-label': m.label,
          'aria-valuenow': Math.round(pct),
          'aria-valuemin': 0,
          'aria-valuemax': 100,
          children: [
            jsx('span', { className: 'au-thr', style: { left: `${s.warn}%` } }),
            jsx('span', { className: 'au-thr', style: { left: `${s.critical}%` } }),
            jsx('span', { className: 'au-fill', style: { width: `${pct}%`, background: LEVEL_FILL[level] } }),
            m.elapsed_percent != null ? jsx('span', { className: 'au-tick', style: { left: `calc(${m.elapsed_percent}% - 1px)` } }) : null
          ]
        })
      }),
      jsxs('div', {
        className: 'au-lf',
        children: [
          jsx('span', { children: m.resets_in_minutes != null ? `Resets in ${formatCountdown(m.resets_in_minutes)}` : m.detail || '' }),
          jsx('span', { children: reset ? formatWhen(reset) : '' })
        ]
      }),
      pace ? jsx('div', { className: `au-pace is-${pace.kind}`, children: pace.text }) : null,
      scope ? jsx(ScopeDetail, { m }) : null
    ]
  })
}

function ScopeDetail({ m }) {
  const sc = m.scope
  const models = m.models || []
  return jsxs('div', {
    className: 'au-scope',
    children: [
      sc.allowance_of_weekly != null
        ? jsx('div', {
            className: 'au-faint',
            children: `${sc.name} may use up to ${sc.allowance_of_weekly}% of the weekly allowance · ${sc.share_of_weekly ?? 0}% used so far`
          })
        : null,
      models.length
        ? models.map(x =>
            jsxs(
              'div',
              {
                className: 'au-mrow',
                children: [jsx('span', { className: 'au-mono', children: x.label }), jsx('span', { className: 'au-muted', children: `${compact(x.calls)} calls · ${compact(x.tokens)} tok this week` })]
              },
              x.label
            )
          )
        : jsx('div', { className: 'au-faint', children: `No ${sc.name} calls recorded locally this week.` })
    ]
  })
}

// ── Claude plan: 24 h history ───────────────────────────────────────────────

function HistoryCard({ meters }) {
  const s = useStore(settings)
  const { data } = useHistory()
  const points = data?.points || []
  const W = 600
  const H = 120
  const now = Date.now() / 1000
  const t0 = now - 24 * 3600
  const x = t => ((t - t0) / (now - t0)) * W
  const y = v => H - (Math.max(0, Math.min(100, v)) / 100) * H
  const series = (meters || [])
    .map((m, i) => {
      const pts = points.map(p => [p.t, p.l?.[m.key]]).filter(([t, v]) => typeof v === 'number' && t >= t0)
      // Readings stop while Hermes is closed: break the line over gaps instead of drawing a fake ramp.
      const segs = []
      for (const pt of pts) {
        const last = segs[segs.length - 1]
        if (last && pt[0] - last[last.length - 1][0] <= GAP_SECONDS) last.push(pt)
        else segs.push([pt])
      }
      return { key: m.key, label: m.label, colour: SERIES[i % SERIES.length], pts, segs }
    })
    .filter(se => se.pts.length)
  return jsxs('div', {
    className: 'au-card',
    children: [
      jsxs('div', { className: 'au-h', children: ['Last 24 hours', jsx('small', { children: 'one reading every 5 min' })] }),
      series.some(se => se.pts.length > 1)
        ? jsxs('div', {
            className: 'au-chart',
            children: [
              jsxs('svg', {
                viewBox: `0 0 ${W} ${H}`,
                preserveAspectRatio: 'none',
                role: 'img',
                'aria-label': 'Plan usage over the last 24 hours',
                children: [
                  ...[0, 50, 100].map(v => jsx('line', { x1: 0, x2: W, y1: y(v), y2: y(v), stroke: 'var(--ui-stroke-secondary)', vectorEffect: 'non-scaling-stroke' }, `g${v}`)),
                  jsx('line', { x1: 0, x2: W, y1: y(s.warn), y2: y(s.warn), stroke: 'var(--ui-warning, #e0a030)', strokeDasharray: '4 4', opacity: 0.6, vectorEffect: 'non-scaling-stroke' }),
                  ...series.flatMap(se =>
                    se.segs.map((seg, j) =>
                      seg.length > 1
                        ? jsx('polyline', { points: seg.map(([t, v]) => `${x(t).toFixed(1)},${y(v).toFixed(1)}`).join(' '), fill: 'none', stroke: se.colour, strokeWidth: 2, strokeLinejoin: 'round', vectorEffect: 'non-scaling-stroke' }, `${se.key}${j}`)
                        : jsx('circle', { cx: x(seg[0][0]), cy: y(seg[0][1]), r: 2, fill: se.colour }, `${se.key}${j}`)
                    )
                  )
                ]
              }),
              jsxs('div', { className: 'au-axis', children: [jsx('span', { children: '24 h ago' }), jsx('span', { children: '12 h ago' }), jsx('span', { children: 'now' })] })
            ]
          })
        : jsx('div', { className: 'au-faint', children: 'History builds up as readings are taken (one every 5 minutes).' }),
      series.length
        ? jsx('div', {
            className: 'au-legend',
            children: series.map(se => jsxs('span', { children: [jsx('i', { style: { background: se.colour } }), se.label] }, se.key))
          })
        : null
    ]
  })
}

// ── Claude plan: what used it ───────────────────────────────────────────────

function ActivityCard({ card }) {
  const s = useStore(settings)
  const items = card.tabs?.items || []
  const item = items.find(i => i.key === s.activityWindow) || items[0]
  if (!item) return null
  const allSources = item.sources || []
  const major = allSources.filter(src => src.share >= MINOR_SHARE)
  const minor = allSources.filter(src => src.share < MINOR_SHARE)
  const sources = minor.length > 1
    ? [...major, { label: `${minor.length} more`, kind: 'minor', calls: minor.reduce((a, b) => a + b.calls, 0), tokens: minor.reduce((a, b) => a + b.tokens, 0), share: minor.reduce((a, b) => a + b.share, 0), names: minor.map(m => m.label) }]
    : allSources
  const models = item.models || []
  const colourOf = Object.fromEntries(sources.map((src, i) => [src.label, SERIES[i % SERIES.length]]))
  const scopeNames = Object.fromEntries((card.meters || []).flatMap(m => (m.models || []).map(x => [x.label, m.scope?.name])))
  const t = item.totals || {}
  return jsxs('div', {
    className: 'au-card',
    children: [
      jsxs('div', {
        className: 'au-h',
        children: [
          'What used the plan',
          jsx('div', {
            className: 'au-seg',
            role: 'group',
            'aria-label': 'Window',
            children: items.map(i => jsx('button', { type: 'button', 'aria-pressed': i.key === item.key, onClick: () => settings.set(p => ({ ...p, activityWindow: i.key })), children: i.label }, i.key))
          })
        ]
      }),
      jsxs('div', {
        className: 'au-totals',
        children: [
          jsx(Tip, { label: 'Model requests across every source', children: jsxs('div', { className: 'au-total', children: [jsx('b', { children: compact(t.calls) }), jsx('span', { children: 'API calls' })] }) }),
          jsx(Tip, {
            label: `Input ${compact(t.input_tokens)} · cache read ${compact(t.cache_read_tokens)} · cache write ${compact(t.cache_write_tokens)} · output ${compact(t.output_tokens)}`,
            children: jsxs('div', { className: 'au-total', children: [jsx('b', { children: compact(t.tokens) }), jsx('span', { children: 'tokens' })] })
          }),
          jsxs('div', { className: 'au-total', children: [jsx('b', { children: compact(t.output_tokens) }), jsx('span', { children: 'output tokens' })] })
        ]
      }),
      sources.length
        ? jsx('div', {
            className: 'au-stack',
            children: sources.filter(src => src.share > 0).map(src => jsx(Tip, { label: `${src.label}: ${Math.round(src.share)}%`, children: jsx('span', { style: { width: `${src.share}%`, background: colourOf[src.label] } }) }, src.label))
          })
        : jsx('div', { className: 'au-faint', children: 'Nothing used the plan in this window.' }),
      sources.length
        ? jsxs('div', {
            className: 'au-sec',
            children: [
              jsx('div', { className: 'au-h', children: 'By source' }),
              jsx('div', {
                className: 'au-list',
                children: sources.map(src => {
                  const row = jsxs(
                    'div',
                    {
                      className: 'au-lrow',
                      children: [
                        jsx('span', { className: 'au-sw', style: { background: colourOf[src.label] } }),
                        jsx('span', {
                          className: 'au-lbl',
                          children: src.kind === 'claude_code' ? jsxs('span', { children: [src.label, jsx('span', { className: 'au-faint', children: ' · local' })] }) : src.kind === 'minor' ? jsx('span', { className: 'au-muted', children: src.label }) : src.label
                        }),
                        jsx(Bar, { pct: src.share, colour: colourOf[src.label] }),
                        jsx('span', { className: 'au-num', children: `${compact(src.tokens)} · ${src.share < 1 ? '<1' : Math.round(src.share)}%` })
                      ]
                    },
                    src.label
                  )
                  return src.names ? jsx(Tip, { label: src.names.join(', '), children: row }, src.label) : row
                })
              })
            ]
          })
        : null,
      models.length
        ? jsxs('div', {
            className: 'au-sec',
            children: [
              jsx('div', { className: 'au-h', children: 'By model' }),
              jsx('div', {
                className: 'au-list',
                children: models.map(mo =>
                  jsxs(
                    'div',
                    {
                      className: 'au-lrow',
                      children: [
                        jsx('span', {}),
                        jsxs('span', { className: 'au-lbl au-mono', children: [mo.label, scopeNames[mo.label] ? jsx('span', { className: 'au-tag', children: `${scopeNames[mo.label]} limit` }) : null] }),
                        jsx(Bar, { pct: mo.share, colour: 'var(--ui-accent)' }),
                        jsx('span', { className: 'au-num', children: `${compact(mo.calls)} calls · ${compact(mo.tokens)}` })
                      ]
                    },
                    mo.label
                  )
                )
              })
            ]
          })
        : null,
      card.surfaces?.length
        ? jsx('div', {
            className: 'au-faint',
            children: `Anthropic's own split this week: ${card.surfaces.map(r => `${r.label} ${r.share_percent}%`).join(' · ')} (Hermes on OAuth counts as Claude Code).`
          })
        : null,
      jsx('div', { className: 'au-faint', children: 'Estimate from Hermes (every profile) and local Claude Code transcripts; the limit tiles above are Anthropic’s own figures.' })
    ]
  })
}

function ClaudeSection({ card, others }) {
  return jsxs('div', {
    style: { display: 'flex', flexDirection: 'column', gap: 12 },
    children: [
      card.message ? jsx('div', { className: 'au-banner', children: card.message }) : null,
      jsx('div', { className: 'au-limits', children: (card.meters || []).map(m => jsx(LimitTile, { m }, m.key)) }),
      jsxs('div', {
        className: 'au-cols',
        children: [
          jsx(ActivityCard, { card }),
          jsxs('div', {
            className: 'au-stackcol',
            children: [jsx(HistoryCard, { meters: card.meters }), others?.length ? jsx(OtherSources, { cards: others }) : null]
          })
        ]
      }),
      (card.details || []).filter(d => !d.startsWith('Activity is')).map((d, i) => jsx('div', { className: 'au-faint', children: d }, i))
    ]
  })
}

function OtherSources({ cards }) {
  return jsxs('div', {
    className: 'au-sec',
    style: { gap: 8 },
    children: [jsx('div', { className: 'au-h', style: { padding: '0 2px' }, children: 'Other sources' }), ...cards.map(c => jsx(SourceCard, { card: c }, c.id))]
  })
}

// ── other sources: compact expandable cards ─────────────────────────────────

const CARD_ICONS = { hermes: 'hubot', nous: 'globe', 'openai-codex': 'code', openrouter: 'arrow-swap', anthropic: 'key', claude: 'sparkle' }

function CompactMeter({ m }) {
  const s = useStore(settings)
  const level = levelOf(m.percent_precise, s)
  return jsxs('div', {
    className: 'au-cmeter',
    children: [
      jsxs('div', { className: 'au-kv', children: [jsx('span', { children: m.label }), jsx('span', { children: `${m.percent ?? '–'}%${m.resets_in_minutes != null ? ` · resets in ${formatCountdown(m.resets_in_minutes)}` : ''}` })] }),
      jsx('div', { className: 'au-track', style: { height: 6 }, children: jsx('span', { className: 'au-fill', style: { width: `${Math.max(0, Math.min(100, m.percent_precise ?? 0))}%`, background: LEVEL_FILL[level] } }) })
    ]
  })
}

function Stats({ stats }) {
  if (!stats?.length) return null
  return jsx('div', {
    className: 'au-stats',
    children: stats.map(st => {
      const body = jsxs('div', { className: 'au-stat', children: [jsx('b', { children: st.value }), jsx('span', { children: st.label })] })
      return st.hint ? jsx(Tip, { label: st.hint, children: body }, st.label) : jsx('div', { children: body }, st.label)
    })
  })
}

function Sections({ sections }) {
  return (sections || []).map(sec =>
    jsxs(
      'div',
      {
        className: 'au-sec',
        children: [
          jsx('div', { className: 'au-h', children: sec.title }),
          ...sec.rows.map(r => {
            const row = jsxs('div', { className: 'au-kv', children: [jsx('span', { className: 'au-lbl', children: r.label }), jsx('span', { children: r.value })] })
            return r.hint ? jsx(Tip, { label: r.hint, children: row }, r.label) : jsx('div', { children: row }, r.label)
          })
        ]
      },
      sec.title
    )
  )
}

function TabsBlock({ tabs }) {
  const [active, setActive] = useState(tabs.items[0]?.key)
  const item = tabs.items.find(i => i.key === active) || tabs.items[0]
  if (!item) return null
  return jsxs('div', {
    className: 'au-sec',
    style: { gap: 10, paddingTop: 10, borderTop: '1px solid var(--ui-stroke-secondary)' },
    children: [
      jsxs('div', {
        className: 'au-h',
        children: [tabs.title, jsx('div', { className: 'au-seg', role: 'group', children: tabs.items.map(i => jsx('button', { type: 'button', 'aria-pressed': i.key === item.key, onClick: () => setActive(i.key), children: i.label }, i.key)) })]
      }),
      jsx(Stats, { stats: item.stats }),
      jsx(Sections, { sections: item.sections })
    ]
  })
}

function SourceCard({ card }) {
  const s = useStore(settings)
  const exp = useStore(expanded)
  const open = !!exp[card.id]
  const top = [...(card.meters || [])].filter(m => m.percent_precise != null).sort((a, b) => b.percent_precise - a.percent_precise)[0]
  const level = card.status === 'error' ? 'critical' : levelOf(top?.percent_precise, s)
  const firstStat = (card.stats || []).find(st => String(st.value).length <= 16)
  const summary = top ? `${top.percent}%` : firstStat ? `${firstStat.value}` : ''
  const summaryLabel = top ? top.label : firstStat?.label
  return jsxs('div', {
    className: 'au-card',
    children: [
      jsxs('button', {
        type: 'button',
        className: 'au-fold',
        'aria-expanded': open,
        onClick: () => expanded.set(p => ({ ...p, [card.id]: !p[card.id] })),
        children: [
          jsx('span', { className: 'au-ico', children: Icon(CARD_ICONS[card.id] || card.icon || 'pulse') }),
          jsxs('span', {
            className: 'au-grow',
            children: [
              jsxs('div', { className: 'au-ctitle', children: [card.title, card.stale ? jsx('span', { className: 'au-faint', children: ' · stale' }) : null] }),
              card.subtitle ? jsx('div', { className: 'au-sub', style: { marginTop: 0 }, children: card.subtitle }) : null
            ]
          }),
          summary
            ? jsxs('span', {
                style: { textAlign: 'right', flex: 'none' },
                children: [
                  jsx('div', { style: { fontWeight: 650, fontSize: 14, fontVariantNumeric: 'tabular-nums', color: level === 'normal' ? 'inherit' : LEVEL_FILL[level] }, children: summary }),
                  summaryLabel ? jsx('div', { className: 'au-faint', children: summaryLabel }) : null
                ]
              })
            : null,
          jsx(Chevron, { open })
        ]
      }),
      !open && (card.meters || []).length ? (card.meters || []).slice(0, 2).map(m => jsx(CompactMeter, { m }, m.key)) : null,
      open
        ? jsxs('div', {
            style: { display: 'flex', flexDirection: 'column', gap: 12 },
            children: [
              card.message ? jsx('div', { className: 'au-banner', children: card.message }) : null,
              ...(card.meters || []).map(m => jsx(CompactMeter, { m }, m.key)),
              jsx(Stats, { stats: card.stats }),
              jsx(Sections, { sections: card.sections }),
              card.tabs?.items?.length ? jsx(TabsBlock, { tabs: card.tabs }) : null,
              ...(card.details || []).map((d, i) => jsx('div', { className: 'au-faint', children: d }, `d${i}`)),
              jsxs('div', {
                className: 'au-lf',
                children: [
                  jsx('span', { children: card.fetched_at ? `${card.stale ? 'Last reading' : 'Updated'} ${clock(new Date(card.fetched_at))}` : '' }),
                  card.link ? jsx('button', { type: 'button', className: 'au-link', onClick: () => openExternal(card.link.url), children: `${card.link.label} →` }) : null
                ]
              })
            ]
          })
        : null
    ]
  })
}

function NotConnected({ cards }) {
  if (!cards.length) return null
  return jsxs('div', {
    className: 'au-card',
    style: { borderStyle: 'dashed' },
    children: [
      jsx('div', { className: 'au-h', children: `Not connected (${cards.length})` }),
      ...cards.map(c => jsxs('div', { className: 'au-kv', children: [jsx('span', { children: c.title }), jsx('span', { className: 'au-faint', children: c.message })] }, c.id))
    ]
  })
}

// ── settings ────────────────────────────────────────────────────────────────

function SettingsCard({ onClose }) {
  const s = useStore(settings)
  const { data } = useSources()
  const sources = data?.sources || []
  const num = (key, min, max) =>
    jsx('input', {
      className: 'au-input',
      type: 'number',
      min,
      max,
      value: s[key],
      onChange: e => {
        const v = Number(e.target.value)
        if (Number.isFinite(v)) settings.set(prev => ({ ...prev, [key]: Math.max(min, Math.min(max, v)) }))
      }
    })
  const check = (checked, onChange, label, about, key) =>
    jsxs(
      'label',
      {
        className: 'au-check',
        children: [
          jsx('input', { type: 'checkbox', checked, onChange: e => onChange(e.target.checked) }),
          jsxs('span', { children: [jsx('div', { children: label }), about ? jsx('div', { className: 'au-faint', children: about }) : null] })
        ]
      },
      key
    )
  return jsxs('div', {
    className: 'au-card',
    children: [
      jsxs('div', { className: 'au-lh', children: [jsx('span', { className: 'au-ctitle', children: 'Settings' }), jsx('button', { type: 'button', className: 'au-btn', onClick: onClose, children: 'Done' })] }),
      jsxs('div', {
        className: 'au-set',
        children: [
          jsxs('div', {
            className: 'au-sec',
            children: [jsx('div', { className: 'au-h', children: 'Sources' }), ...sources.map(src => check(!!s.sources[src.id], on => settings.set(prev => ({ ...prev, sources: { ...prev.sources, [src.id]: on } })), src.title, src.about, src.id))]
          }),
          jsxs('div', {
            className: 'au-sec',
            children: [
              jsx('div', { className: 'au-h', children: 'Alerts' }),
              jsxs('div', { className: 'au-field', children: [jsx('span', { children: 'Warn at (%)' }), num('warn', 1, 100)] }),
              jsxs('div', { className: 'au-field', children: [jsx('span', { children: 'Critical at (%)' }), num('critical', 1, 100)] }),
              check(s.osNotify, on => settings.set(prev => ({ ...prev, osNotify: on })), 'OS notifications when Hermes is in the background', null, 'os'),
              jsx('div', { className: 'au-h', style: { marginTop: 8 }, children: 'Display' }),
              jsxs('div', { className: 'au-field', children: [jsx('span', { children: 'Refresh every (seconds)' }), num('refreshSec', 60, 3600)] }),
              check(s.showUnavailable, on => settings.set(prev => ({ ...prev, showUnavailable: on })), 'Show sources that are not connected', null, 'unavail')
            ]
          })
        ]
      })
    ]
  })
}

// ── page ────────────────────────────────────────────────────────────────────

function UsagePage() {
  const { data, isLoading, error, isFetching } = useOverview()
  const s = useStore(settings)
  const [showSettings, setShowSettings] = useState(false)
  const cards = data?.cards || []
  const claude = cards.find(c => c.id === 'claude' && c.status !== 'unavailable')
  const others = cards.filter(c => c.id !== 'claude' && c.status !== 'unavailable')
  const off = cards.filter(c => c.status === 'unavailable')
  return jsxs('div', {
    className: 'au',
    children: [
      jsx('style', { children: CSS }),
      jsxs('div', {
        className: 'au-wrap',
        children: [
          jsx(Header, { data, claude, isFetching, showSettings, onSettings: () => setShowSettings(!showSettings) }),
          showSettings ? jsx(SettingsCard, { onClose: () => setShowSettings(false) }) : null,
          error ? jsx('div', { className: 'au-banner', children: `Could not load usage: ${error.message || error}` }) : null,
          isLoading ? jsx('div', { className: 'au-limits', children: [0, 1, 2].map(i => jsx('div', { className: 'au-skel' }, i)) }) : null,
          claude ? jsx(ClaudeSection, { card: claude, others }) : null,
          !claude && others.length
            ? jsx('div', { className: 'au-sources', children: others.map(c => jsx(SourceCard, { card: c }, c.id)) })
            : null,
          s.showUnavailable ? jsx(NotConnected, { cards: off }) : null,
          !isLoading && !claude && !others.length && !error ? jsx('div', { className: 'au-empty', children: 'No connected sources yet. Open Settings to choose some.' }) : null
        ]
      })
    ]
  })
}

// ── status-bar chip ─────────────────────────────────────────────────────────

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
      children: [jsx('span', { style: { width: 7, height: 7, borderRadius: 4, background: LEVEL_FILL[level] } }), hot ? `Usage ${hot.percent}%` : 'Usage']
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
      const when = m.resets_at ? ` — resets ${formatWhen(new Date(m.resets_at))}` : ''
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
      { id: 'page', area: ROUTES_AREA, data: { path: ROUTE }, render: () => jsx(UsagePage, {}) },
      { id: 'nav', area: SIDEBAR_NAV_AREA, data: { path: ROUTE, label: 'Usage', codicon: 'pulse' } },
      { id: 'chip', area: 'statusBar.right', order: 125, render: () => jsx(UsageChip, {}) },
      { id: 'open', area: PALETTE_AREA, data: { id: `${ID}.open`, label: 'Usage: Open Advanced Usage', keywords: ['usage', 'limits', 'quota', 'credits', 'cost', 'claude', 'tokens'], run: () => host.navigate(ROUTE) } },
      { id: 'refresh', area: PALETTE_AREA, data: { id: `${ID}.refresh`, label: 'Usage: Refresh now', keywords: ['usage', 'refresh'], run: refreshNow } },
      {
        id: 'expand',
        area: PALETTE_AREA,
        data: {
          id: `${ID}.expand`,
          label: 'Usage: Expand all source cards',
          keywords: ['usage', 'expand'],
          run: () => expanded.set(Object.fromEntries(Object.keys(settings.get().sources).map(k => [k, true])))
        }
      },
      { id: 'collapse', area: PALETTE_AREA, data: { id: `${ID}.collapse`, label: 'Usage: Collapse all source cards', keywords: ['usage', 'collapse'], run: () => expanded.set({}) } }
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
