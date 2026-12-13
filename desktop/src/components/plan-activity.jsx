import { Tip, profileColor } from '@hermes/plugin-sdk'
import { compact, formatCount, percent } from '../format.js'
import { foldSmall } from '../limits.js'
import { Card, Segments, ShareBar, Stat } from './primitives.jsx'

const HERMES_DEFAULT_COLOUR = 'var(--ui-accent)'
const CLAUDE_CODE_COLOUR = 'var(--ui-orange)'
const FOLDED_COLOUR = 'var(--ui-text-quaternary)'
const TOKEN_KINDS = [
  ['cache_read_tokens', 'cache read', 'var(--ui-blue)'],
  ['cache_write_tokens', 'cache write', 'var(--ui-purple)'],
  ['input_tokens', 'input', 'var(--ui-green)'],
  ['output_tokens', 'output', 'var(--ui-accent)']
]

/** A Hermes profile wears the colour it has in the app's rail. */
function colourOf(source) {
  if (source.kind === 'claude_code') return CLAUDE_CODE_COLOUR
  return source.kind === 'folded' ? FOLDED_COLOUR : (profileColor(source.label) ?? HERMES_DEFAULT_COLOUR)
}

function sourceName(source) {
  if (source.kind === 'hermes') return `Hermes · ${source.label}`
  return source.kind === 'claude_code' ? `${source.label} · local transcripts` : source.label
}

/** Parts of a whole as one bar: `parts` is a list of {label, share, colour}. */
function StackedBar({ parts, label }) {
  return (
    <div className="au-stack" role="img" aria-label={label}>
      {parts
        .filter(part => part.share > 0)
        .map(part => (
          <Tip key={part.label} label={`${part.label}: ${percent(part.share)}`}>
            <i style={{ flexGrow: part.share, background: part.colour }} />
          </Tip>
        ))}
    </div>
  )
}

function TokenMix({ totals }) {
  const parts = TOKEN_KINDS.map(([field, label, colour]) => ({
    label,
    colour,
    share: totals.tokens ? (totals[field] / totals.tokens) * 100 : 0
  })).filter(part => part.share > 0)
  if (parts.length === 0) return null
  return (
    <div className="au-mix">
      <StackedBar parts={parts} label="Tokens by kind" />
      <ul className="au-legend">
        {parts.map(part => (
          <li key={part.label}>
            <i style={{ background: part.colour }} />
            {part.label} {percent(part.share)}
          </li>
        ))}
      </ul>
    </div>
  )
}

function Row({ swatch, name, share, colour, figures, hint }) {
  const row = (
    <li>
      <i className="au-swatch" style={{ background: swatch }} />
      <span className="au-row-name">{name}</span>
      <ShareBar share={share} colour={colour} />
      <span className="au-row-figures">{figures}</span>
    </li>
  )
  return hint ? <Tip label={hint}>{row}</Tip> : row
}

/**
 * What drew on the Claude plan in one of its windows: totals, then every source and model by
 * tokens. An estimate from local records, beside Anthropic's own figures in the limit tiles.
 */
export function PlanActivity({ card, windowKey, onWindow }) {
  const items = card.tabs?.items ?? []
  const item = items.find(candidate => candidate.key === windowKey) ?? items[0]
  if (!item?.totals) return null

  const { totals, models = [] } = item
  const sources = foldSmall(item.sources ?? []).map(source => ({ ...source, colour: colourOf(source) }))
  const scopeOf = Object.fromEntries(
    (card.meters ?? []).flatMap(meter => (meter.models ?? []).map(model => [model.label, meter.scope?.name]))
  )

  return (
    <Card
      title="What used the plan"
      aside={
        <Segments
          label="Window"
          options={items.map(({ key, label }) => [key, label])}
          value={item.key}
          onChange={onWindow}
        />
      }
    >
      <div className="au-stats">
        <Stat value={compact(totals.calls)} label="API calls" hint={`${formatCount(totals.calls)} model requests`} />
        <Stat
          value={compact(totals.tokens)}
          label="tokens"
          hint={`${formatCount(totals.tokens)} tokens of every kind`}
        />
        <Stat value={compact(totals.output_tokens)} label="output tokens" />
      </div>
      {totals.tokens === 0 && <p className="au-faint">Nothing on this machine used the plan in this window.</p>}
      <TokenMix totals={totals} />

      {sources.length > 0 && (
        <div className="au-breakdown">
          <h3>By source</h3>
          <StackedBar parts={sources} label="Tokens by source" />
          <ul className="au-rows">
            {sources.map(source => (
              <Row
                key={source.label}
                swatch={source.colour}
                name={sourceName(source)}
                share={source.share}
                colour={source.colour}
                figures={`${compact(source.tokens)} · ${percent(source.share)}`}
                hint={source.names?.join(', ')}
              />
            ))}
          </ul>
        </div>
      )}
      {models.length > 0 && (
        <div className="au-breakdown">
          <h3>By model</h3>
          <ul className="au-rows">
            {models.map(model => (
              <Row
                key={model.label}
                name={
                  <>
                    <code>{model.label}</code>
                    {scopeOf[model.label] && <span className="au-tag">{scopeOf[model.label]} limit</span>}
                  </>
                }
                share={model.share}
                colour="var(--ui-accent)"
                figures={`${compact(model.calls)} calls · ${compact(model.tokens)}`}
              />
            ))}
          </ul>
        </div>
      )}
      {card.surfaces?.length > 0 && (
        <p className="au-faint">
          Anthropic's own split this week:{' '}
          {card.surfaces.map(surface => `${surface.label} ${surface.share_percent}%`).join(' · ')}. Hermes signed in
          with a Claude plan counts as Claude Code there.
        </p>
      )}
      {card.tabs.note && <p className="au-faint">{card.tabs.note}</p>}
    </Card>
  )
}
