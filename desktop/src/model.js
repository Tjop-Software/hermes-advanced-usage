import { atom, host, queryClient, useQuery, useValue } from '@hermes/plugin-sdk'

export const PLUGIN_ID = 'advanced-usage'
export const ROUTE = '/usage'

export const DEFAULT_SETTINGS = {
  /** Source id to whether its card is asked for. A source missing here follows its own default. */
  sources: {},
  warn: 80,
  critical: 95,
  refreshSec: 120,
  osNotify: true,
  showUnavailable: false,
  /** The window "what used the plan" shows: session, today or week. */
  activityWindow: 'session',
  historyHours: 24
}
export const REFRESH_RANGE = [60, 3600]
export const HISTORY_RANGES = [
  [24, '24 h'],
  [168, '7 d'],
  [336, '14 d']
]

const REQUEST_TIMEOUT_MS = 30_000
const HISTORY_REFRESH_MS = 300_000
/** Shorter than the backend's one-minute cache would make a refetch return the same cards. */
const OVERVIEW_FRESH_MS = 50_000

export const $settings = atom(DEFAULT_SETTINGS)
/** Card id to whether it is open. A card missing here opens by its own default. */
export const $expanded = atom({})

export function loadSettings(ctx) {
  $settings.set({ ...DEFAULT_SETTINGS, ...ctx.storage.get('settings', {}) })
  $expanded.set(ctx.storage.get('expanded', {}))
}

export function changeSettings(ctx, changes) {
  const next = { ...$settings.get(), ...changes }
  $settings.set(next)
  ctx.storage.set('settings', next)
}

export function setExpanded(ctx, expanded) {
  $expanded.set(expanded)
  ctx.storage.set('expanded', expanded)
}

/** The backend's own words for a failed request, without the transport's "<status>: <body>" framing. */
export function errorMessage(error) {
  const text = String(error?.message ?? error).replace(/^\d{3}:\s*/, '')
  try {
    return JSON.parse(text).message ?? text
  } catch {
    return text
  }
}

const get = (ctx, path) => ctx.rest(path, { timeoutMs: REQUEST_TIMEOUT_MS })

/** The ids to ask for: every source the user switched on, or left at a default of on. */
export function wantedSources(sources, chosen) {
  return sources.filter(source => chosen[source.id] ?? source.default).map(source => source.id)
}

const sourcesQuery = ctx => ({
  queryKey: [PLUGIN_ID, 'sources'],
  queryFn: () => get(ctx, '/sources').then(answer => answer.sources),
  staleTime: Infinity
})

function overviewPath(ids, force) {
  const query = new URLSearchParams()
  if (ids) query.set('ids', ids.join(','))
  if (force) query.set('force', 'true')
  return `/overview?${query}`
}

/** Before the list of sources has loaded, the backend's default sources are asked for. */
async function wantedIds(ctx) {
  try {
    return wantedSources(await queryClient.fetchQuery(sourcesQuery(ctx)), $settings.get().sources)
  } catch {
    return null
  }
}

export const overviewQuery = (ctx, ids) => ({
  queryKey: [PLUGIN_ID, 'overview', ids?.join(',') ?? ''],
  queryFn: () => get(ctx, overviewPath(ids)),
  staleTime: OVERVIEW_FRESH_MS
})

export const useSources = ctx => useQuery(sourcesQuery(ctx))

/** Every wanted source's card, polled at the user's refresh interval. */
export function useOverview(ctx) {
  const settings = useValue($settings)
  const sources = useSources(ctx).data
  const ids = sources ? wantedSources(sources, settings.sources) : null
  return useQuery({
    ...overviewQuery(ctx, ids),
    refetchInterval: settings.refreshSec * 1000,
    refetchOnWindowFocus: false,
    placeholderData: previous => previous,
    // The next poll is the retry.
    retry: false
  })
}

/** The Claude plan's limits over the last `hours`. */
export function useHistory(ctx, hours) {
  return useQuery({
    queryKey: [PLUGIN_ID, 'history', hours],
    queryFn: () => get(ctx, `/history?hours=${hours}`),
    staleTime: 60_000,
    refetchInterval: HISTORY_REFRESH_MS,
    placeholderData: previous => previous
  })
}

/** The cards as they are right now, for callers outside React. */
export async function fetchOverview(ctx) {
  return queryClient.fetchQuery(overviewQuery(ctx, await wantedIds(ctx)))
}

/** Reads every source past the backend's cache. */
export async function refreshUsage(ctx) {
  const ids = await wantedIds(ctx)
  try {
    queryClient.setQueryData(overviewQuery(ctx, ids).queryKey, await get(ctx, overviewPath(ids, true)))
    queryClient.invalidateQueries({ queryKey: [PLUGIN_ID, 'history'] })
  } catch (error) {
    host.notify({ kind: 'error', message: `Advanced Usage: ${errorMessage(error)}` })
  }
}
