import { clock } from '../format.js'
import { IconButton } from './primitives.jsx'

function summary(data, failed) {
  if (!data) return failed ? 'Usage could not be read' : 'Reading your usage sources…'
  const { hottest, generated_at: generatedAt } = data
  const highest = hottest
    ? `Highest: ${hottest.card_title} · ${hottest.label} ${hottest.percent}%`
    : 'No limits to report'
  return `${highest} · updated ${clock(new Date(generatedAt))}`
}

export function Header({ data, claude, failed, fetching, settingsOpen, onOpenLink, onRefresh, onToggleSettings }) {
  const stale = claude?.stale
  return (
    <header className="au-header">
      <div className="au-title">
        <h1>
          Usage
          {claude?.plan && <span className="au-pill">Claude {claude.plan}</span>}
          {claude && <span className={`au-pill ${stale ? 'is-stale' : 'is-live'}`}>{stale ? 'Stale' : 'Live'}</span>}
        </h1>
        <p>{summary(data, failed)}</p>
      </div>
      <div className="au-header-tools">
        {claude?.link && (
          <IconButton
            icon="link-external"
            label="Open usage on claude.ai"
            onClick={() => onOpenLink(claude.link.url)}
          />
        )}
        <IconButton icon="refresh" label="Refresh now" spinning={fetching} onClick={onRefresh} />
        <IconButton icon="settings-gear" label="Settings" pressed={settingsOpen} onClick={onToggleSettings} />
      </div>
    </header>
  )
}
