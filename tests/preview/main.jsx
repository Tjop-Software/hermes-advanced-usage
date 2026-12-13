/*
 * Mounts the real plugin page in a plain browser, on the stub SDK and the cards fixture.py built.
 * Query string: `light` for the light theme, `stale` for a plan reading that could not be renewed,
 * `hot` for limits past both thresholds, `missing` to list the sources that are not connected,
 * `empty` for a machine with nothing connected and `fail` for a backend that refuses.
 */
import { QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import plugin from '../../desktop/src/plugin.jsx'
import { ROUTES_AREA, queryClient } from './sdk.jsx'

const params = new URLSearchParams(location.search)
const contributions = []
const stored = new Map([['settings', { showUnavailable: params.has('missing') }]])
const fixture = fetch('./fixture.json').then(response => response.json())

const STALE = {
  status: 'stale',
  stale: true,
  message: 'Anthropic is limiting how often usage can be checked. Showing the last reading.'
}
const HOT = { session: 97, weekly_all: 88 }

function adjusted(card) {
  if (params.has('empty')) return { ...card, status: 'unavailable', message: 'Not signed in on this machine.' }
  if (card.id !== 'claude') return card
  const meters = card.meters.map(meter =>
    params.has('hot') && HOT[meter.key] ? { ...meter, percent: HOT[meter.key], percent_precise: HOT[meter.key] } : meter
  )
  return { ...card, meters, ...(params.has('stale') ? STALE : {}) }
}

async function rest(path) {
  if (params.has('fail')) {
    throw Object.assign(new Error('500: {"ok": false, "message": "Usage could not be read (OperationalError)."}'), {
      statusCode: 500
    })
  }
  const { sources, overview, history } = await fixture
  const url = new URL(path, location.origin)
  if (url.pathname === '/sources') return { sources }
  if (url.pathname === '/history') {
    const since = Date.now() / 1000 - Number(url.searchParams.get('hours')) * 3600
    return { ...history, points: history.points.filter(point => point.t >= since) }
  }
  const ids =
    url.searchParams.get('ids')?.split(',') ?? sources.filter(source => source.default).map(source => source.id)
  const cards = overview.cards.filter(card => ids.includes(card.id)).map(adjusted)
  const fullest = cards
    .find(card => card.id === 'claude')
    ?.meters.toSorted((a, b) => b.percent_precise - a.percent_precise)[0]
  const hottest = params.has('empty') ? null : fullest ? { ...overview.hottest, ...fullest } : overview.hottest
  return { ...overview, cards, hottest, generated_at: new Date().toISOString() }
}

const ctx = {
  rest,
  storage: {
    get: (key, fallback) => (stored.has(key) ? stored.get(key) : fallback),
    set: (key, value) => stored.set(key, value)
  },
  os: {
    notify: message => console.log('[ctx.os.notify]', JSON.stringify(message)),
    openExternal: async url => console.log('[ctx.os.openExternal]', url)
  },
  registerMany: list => contributions.push(...list),
  setTimeout: (run, ms) => setTimeout(run, ms),
  setInterval: (run, ms) => setInterval(run, ms),
  onEvent: () => {},
  onDispose: () => {}
}

document.documentElement.classList.toggle('dark', !params.has('light'))
plugin.register(ctx)
window.__commands = Object.fromEntries(
  contributions.filter(item => item.data?.run).map(item => [item.id, item.data.run])
)
const render = id => contributions.find(item => item.id === id).render()

createRoot(document.getElementById('root')).render(
  <QueryClientProvider client={queryClient}>
    {contributions.find(item => item.area === ROUTES_AREA).render()}
    <footer id="status-bar">{render('chip')}</footer>
  </QueryClientProvider>
)
