import { Codicon, Tip } from '@hermes/plugin-sdk'
import { useState } from 'react'
import { clamp, clock, compact, countdown, dayLabel, formatCount, minutesUntil, money } from '../format.js'
import { fullestMeter, levelOf } from '../limits.js'
import { Banner, Segments, ShareBar, Stat } from './primitives.jsx'

const ICONS = {
  hermes: 'hubot',
  nous: 'credit-card',
  'openai-codex': 'code',
  openrouter: 'arrow-swap',
  anthropic: 'key',
  claude: 'sparkle'
}
const COLLAPSED_METERS = 2
const HEADLINE_CHARS = 16

function Meter({ meter, settings, now }) {
  const level = levelOf(meter.percent_precise, settings)
  const left = minutesUntil(meter.resets_at, now.getTime())
  return (
    <div className="au-meter">
      <p>
        <span>{meter.label}</span>
        <span>
          {meter.percent ?? '–'}%{left != null && ` · resets in ${countdown(left)}`}
        </span>
      </p>
      <div className="au-track is-small">
        <i className={`au-track-fill is-${level}`} style={{ width: `${clamp(meter.percent_precise)}%` }} />
      </div>
    </div>
  )
}

/** A card's breakdowns, side by side where the card is wide enough. */
function Sections({ sections }) {
  if (sections.length === 0) return null
  const breakdowns = sections.map(section => (
    <div key={section.title} className="au-breakdown">
      <h3>{section.title}</h3>
      <ul className="au-rows">
        {section.rows.map(row => {
          const line = (
            <li key={row.label} className={row.share == null ? 'is-plain' : undefined}>
              <span className="au-row-name">{row.label}</span>
              {row.share != null && <ShareBar share={row.share} colour="var(--ui-accent)" />}
              <span className="au-row-figures">{row.value}</span>
            </li>
          )
          return row.hint ? (
            <Tip key={row.label} label={row.hint}>
              {line}
            </Tip>
          ) : (
            line
          )
        })}
      </ul>
    </div>
  ))
  return <div className="au-sections">{breakdowns}</div>
}

/** A card's time windows, one shown at a time. */
function Windows({ tabs }) {
  const [chosen, setChosen] = useState(tabs.items[0].key)
  const item = tabs.items.find(candidate => candidate.key === chosen) ?? tabs.items[0]
  return (
    <div className="au-windows">
      <header className="au-card-head">
        <h3>{tabs.title}</h3>
        <Segments
          label={tabs.title}
          options={tabs.items.map(({ key, label }) => [key, label])}
          value={item.key}
          onChange={setChosen}
        />
      </header>
      {item.stats?.length > 0 && (
        <div className="au-stats">
          {item.stats.map(stat => (
            <Stat key={stat.label} {...stat} />
          ))}
        </div>
      )}
      <Sections sections={item.sections ?? []} />
      {tabs.note && <p className="au-faint">{tabs.note}</p>}
    </div>
  )
}

/** A bar per day. Bars show cost, or tokens when nothing in the range was priced. */
function DailyChart({ days }) {
  const [hovered, setHovered] = useState(null)
  const measure = days.some(day => day.cost > 0) ? 'cost' : 'tokens'
  const peak = Math.max(...days.map(day => day[measure]))
  const shown = hovered ?? days.at(-1)
  return (
    <div className="au-daily">
      <p className="au-daily-reading">
        <b>{dayLabel(shown.date)}</b>
        <span>
          {money(shown.cost)} · {compact(shown.tokens)} tokens · {formatCount(shown.calls)} calls
        </span>
      </p>
      <div className="au-bars" role="img" aria-label={`${measure === 'cost' ? 'Estimated cost' : 'Tokens'} per day`}>
        {days.map(day => (
          <i
            key={day.date}
            className={day === shown ? 'is-shown' : undefined}
            onPointerEnter={() => setHovered(day)}
            onPointerLeave={() => setHovered(null)}
          >
            <b style={{ height: `${peak ? Math.max(day[measure] > 0 ? 2 : 0, (day[measure] / peak) * 100) : 0}%` }} />
          </i>
        ))}
      </div>
      <p className="au-chart-axis">
        <span>{dayLabel(days[0].date)}</span>
        <span>{measure === 'cost' ? 'estimated cost per day' : 'tokens per day'}</span>
        <span>today</span>
      </p>
    </div>
  )
}

/** The figure a closed card leads with: its fullest meter, or failing that its first short stat. */
function headline(card, settings) {
  const meter = fullestMeter(card)
  if (meter) return { value: `${meter.percent}%`, label: meter.label, level: levelOf(meter.percent_precise, settings) }
  const stat = (card.stats ?? []).find(candidate => String(candidate.value).length <= HEADLINE_CHARS)
  return stat ? { value: stat.value, label: stat.label, level: 'normal' } : null
}

/**
 * Any source's card. Closed, it shows its headline figure and its fullest meters; open, everything
 * the source reported. A card with a daily series is laid out wide.
 */
export function SourceCard({ card, open, settings, now, onToggle, onOpenLink }) {
  const lead = headline(card, settings)
  const meters = card.meters ?? []
  const failed = card.status === 'error'
  return (
    <section className={`au-card au-source${card.daily ? ' is-wide' : ''}${open ? ' is-open' : ''}`}>
      <button type="button" className="au-source-head" aria-expanded={open} onClick={onToggle}>
        <span className="au-source-icon">
          <Codicon name={ICONS[card.id] ?? card.icon ?? 'pulse'} />
        </span>
        <span className="au-source-name">
          <b>
            {card.title}
            {card.stale && <small> · stale</small>}
          </b>
          {card.subtitle && <small>{card.subtitle}</small>}
        </span>
        {lead && (
          <span className={`au-source-lead is-${failed ? 'critical' : lead.level}`}>
            <b>{lead.value}</b>
            <small>{lead.label}</small>
          </span>
        )}
        <Codicon name="chevron-right" className="au-chevron" />
      </button>

      {!open &&
        meters
          .slice(0, COLLAPSED_METERS)
          .map(meter => <Meter key={meter.key} meter={meter} settings={settings} now={now} />)}
      {!open && failed && <Banner tone="error">{card.message}</Banner>}
      {open && (
        <div className="au-source-body">
          {card.message && <Banner tone={failed ? 'error' : 'warning'}>{card.message}</Banner>}
          <div className="au-source-main">
            {meters.map(meter => (
              <Meter key={meter.key} meter={meter} settings={settings} now={now} />
            ))}
            {card.stats?.length > 0 && (
              <div className="au-stats">
                {card.stats.map(stat => (
                  <Stat key={stat.label} {...stat} />
                ))}
              </div>
            )}
            {card.daily?.length > 0 && <DailyChart days={card.daily} />}
            <Sections sections={card.sections ?? []} />
          </div>
          {card.tabs?.items?.length > 0 && <Windows tabs={card.tabs} />}
          <footer>
            {(card.details ?? []).map(detail => (
              <p key={detail} className="au-faint">
                {detail}
              </p>
            ))}
            <p className="au-source-foot">
              <span>
                {card.fetched_at && `${card.stale ? 'Last reading' : 'Updated'} ${clock(new Date(card.fetched_at))}`}
              </span>
              {card.link && (
                <button type="button" className="au-link" onClick={() => onOpenLink(card.link.url)}>
                  {card.link.label}
                  <Codicon name="link-external" />
                </button>
              )}
            </p>
          </footer>
        </div>
      )}
    </section>
  )
}

/** The sources this machine is not signed in to, and why. */
export function NotConnected({ cards }) {
  return (
    <section className="au-card is-dashed">
      <header className="au-card-head">
        <h2>Not connected · {cards.length}</h2>
      </header>
      <ul className="au-rows">
        {cards.map(card => (
          <li key={card.id} className="is-plain">
            <span className="au-row-name">{card.title}</span>
            <span className="au-row-figures">{card.message}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
