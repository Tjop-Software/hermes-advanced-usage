import { useValue } from '@hermes/plugin-sdk'
import { useState } from 'react'
import { Header } from './components/header.jsx'
import { HistoryChart } from './components/history-chart.jsx'
import { LimitTile } from './components/limit-tile.jsx'
import { PlanActivity } from './components/plan-activity.jsx'
import { Banner } from './components/primitives.jsx'
import { SettingsPanel } from './components/settings.jsx'
import { NotConnected, SourceCard } from './components/source-card.jsx'
import { useNow } from './hooks.js'
import { $expanded, $settings, changeSettings, errorMessage, refreshUsage, setExpanded, useOverview } from './model.js'
import styles from './styles.css'

const LOADING_TILES = [0, 1, 2]

/**
 * The Claude plan, which the page is built around: a tile per limit, what used it, and its history.
 * `children` are the small cards of other sources, which sit under the history.
 */
function ClaudePlan({ ctx, card, settings, now, onChange, children }) {
  return (
    <>
      {card.message && <Banner tone={card.status === 'error' ? 'error' : 'warning'}>{card.message}</Banner>}
      <div className="au-limits">
        {card.meters.map(meter => (
          <LimitTile key={meter.key} meter={meter} settings={settings} now={now} />
        ))}
      </div>
      <div className="au-columns">
        <PlanActivity
          card={card}
          windowKey={settings.activityWindow}
          onWindow={activityWindow => onChange({ activityWindow })}
        />
        <div className="au-stack-column">
          <HistoryChart
            ctx={ctx}
            meters={card.meters}
            settings={settings}
            now={now}
            onRange={historyHours => onChange({ historyHours })}
          />
          {children}
        </div>
      </div>
      {card.details.map(detail => (
        <p key={detail} className="au-faint">
          {detail}
        </p>
      ))}
    </>
  )
}

export function Page({ ctx }) {
  const settings = useValue($settings)
  const expanded = useValue($expanded)
  const overview = useOverview(ctx)
  const now = useNow()
  const [settingsOpen, setSettingsOpen] = useState(false)

  const cards = overview.data?.cards ?? []
  const connected = cards.filter(card => card.status !== 'unavailable')
  const claude = connected.find(card => card.id === 'claude')
  const others = connected.filter(card => card !== claude)
  const missing = cards.filter(card => card.status === 'unavailable')
  const change = changes => changeSettings(ctx, changes)
  const openLink = url => ctx.os.openExternal(url)
  const isOpen = card => expanded[card.id] ?? Boolean(card.daily)
  const sourceCard = card => (
    <SourceCard
      key={card.id}
      card={card}
      open={isOpen(card)}
      settings={settings}
      now={now}
      onToggle={() => setExpanded(ctx, { ...expanded, [card.id]: !isOpen(card) })}
      onOpenLink={openLink}
    />
  )

  return (
    <div className="au">
      <style>{styles}</style>
      <div className="au-page">
        <Header
          data={overview.data}
          claude={claude}
          failed={overview.isError}
          fetching={overview.isFetching}
          settingsOpen={settingsOpen}
          onOpenLink={openLink}
          onRefresh={() => refreshUsage(ctx)}
          onToggleSettings={() => setSettingsOpen(!settingsOpen)}
        />
        {settingsOpen && (
          <SettingsPanel ctx={ctx} settings={settings} onChange={change} onClose={() => setSettingsOpen(false)} />
        )}
        {overview.isError && <Banner tone="error">Usage could not be read: {errorMessage(overview.error)}</Banner>}
        {overview.isPending && (
          <div className="au-limits" aria-busy="true">
            {LOADING_TILES.map(tile => (
              <div key={tile} className="au-skeleton" />
            ))}
          </div>
        )}

        {claude && (
          <ClaudePlan ctx={ctx} card={claude} settings={settings} now={now} onChange={change}>
            {others.filter(card => !card.daily).map(sourceCard)}
          </ClaudePlan>
        )}
        {others.some(card => !claude || card.daily) && (
          <div className="au-sources">{others.filter(card => !claude || card.daily).map(sourceCard)}</div>
        )}
        {settings.showUnavailable && missing.length > 0 && <NotConnected cards={missing} />}
        {overview.data && connected.length === 0 && (
          <p className="au-empty">
            No usage source is connected on this machine. Sign in to Claude Code, or add a provider in Hermes, and it
            shows up here.
          </p>
        )}
      </div>
    </div>
  )
}
