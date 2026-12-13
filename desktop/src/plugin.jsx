import { PALETTE_AREA, ROUTES_AREA, SIDEBAR_NAV_AREA, host, queryClient } from '@hermes/plugin-sdk'
import { dueAlerts } from './alerts.js'
import { StatusChip } from './components/status-chip.jsx'
import { $settings, PLUGIN_ID, ROUTE, fetchOverview, loadSettings, refreshUsage, setExpanded } from './model.js'
import { Page } from './page.jsx'

const ALERT_POLL_MS = 120_000
const ALERT_FIRST_POLL_MS = 8_000

const openPage = () => host.navigate(ROUTE)

/**
 * Warns when a limit crosses the user's thresholds, even with the page closed: a toast in the app
 * and, if they asked for it, a notification from the operating system.
 */
function watchLimits(ctx) {
  async function check() {
    let overview
    try {
      overview = await fetchOverview(ctx)
    } catch {
      return
    }
    const settings = $settings.get()
    const { alerts, announced } = dueAlerts(overview.cards, settings, ctx.storage.get('announced', {}))
    ctx.storage.set('announced', announced)
    for (const { level, message } of alerts) {
      host.notify({ kind: level === 'critical' ? 'error' : 'warning', message })
      if (settings.osNotify) ctx.os.notify({ title: 'Advanced Usage', body: message, onActivate: openPage })
    }
  }

  ctx.setTimeout(check, ALERT_FIRST_POLL_MS)
  ctx.setInterval(check, ALERT_POLL_MS)
}

const command = (id, label, keywords, run) => ({
  id,
  area: PALETTE_AREA,
  data: { id: `${PLUGIN_ID}.${id}`, label: `Usage: ${label}`, keywords: ['usage', ...keywords], run }
})

export default {
  id: PLUGIN_ID,
  name: 'Advanced Usage',
  description: 'Plan limits, credits, tokens and cost across Claude, Hermes, Nous Portal, Codex and OpenRouter.',
  register(ctx) {
    loadSettings(ctx)
    ctx.registerMany([
      { id: 'page', area: ROUTES_AREA, data: { path: ROUTE }, render: () => <Page ctx={ctx} /> },
      { id: 'nav', area: SIDEBAR_NAV_AREA, data: { path: ROUTE, label: 'Usage', codicon: 'pulse' } },
      { id: 'chip', area: 'statusBar.right', order: 125, render: () => <StatusChip ctx={ctx} /> },
      command('open', 'Open Advanced Usage', ['limits', 'quota', 'credits', 'cost', 'claude', 'tokens'], openPage),
      command('refresh', 'Refresh now', ['refresh', 'limits'], () => refreshUsage(ctx)),
      command('expand', 'Expand all source cards', ['expand'], async () => {
        const { cards } = await fetchOverview(ctx)
        setExpanded(ctx, Object.fromEntries(cards.map(card => [card.id, true])))
      }),
      command('collapse', 'Collapse all source cards', ['collapse'], async () => {
        const { cards } = await fetchOverview(ctx)
        setExpanded(ctx, Object.fromEntries(cards.map(card => [card.id, false])))
      })
    ])
    watchLimits(ctx)
    ctx.onEvent('gateway.ready', () => queryClient.invalidateQueries({ queryKey: [PLUGIN_ID] }))
    ctx.onDispose(() => queryClient.removeQueries({ queryKey: [PLUGIN_ID] }))
  }
}
