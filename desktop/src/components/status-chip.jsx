import { Tip, host, useValue } from '@hermes/plugin-sdk'
import { levelOf } from '../limits.js'
import { $settings, ROUTE, useOverview } from '../model.js'

const LEVEL_COLOURS = {
  critical: 'var(--ui-red)',
  warning: 'var(--ui-status-warning, var(--ui-yellow))',
  normal: 'var(--ui-accent)'
}

/* The chip renders in the app's status bar, outside the page, so it carries its own styles. */
const CHIP = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  height: '100%',
  padding: '0 6px',
  border: 0,
  background: 'none',
  font: 'inherit',
  fontSize: 11,
  fontVariantNumeric: 'tabular-nums',
  color: 'var(--ui-text-tertiary)',
  cursor: 'pointer'
}
const dot = level => ({ width: 7, height: 7, borderRadius: '50%', background: LEVEL_COLOURS[level] })

/** "Usage 78%": the fullest meter of all. Hovering lists every meter; clicking opens the page. */
export function StatusChip({ ctx }) {
  const settings = useValue($settings)
  const { data } = useOverview(ctx)
  const hottest = data?.hottest
  const meters = (data?.cards ?? [])
    .filter(card => card.status !== 'unavailable')
    .flatMap(card =>
      (card.meters ?? [])
        .filter(meter => meter.percent != null)
        .map(meter => `${card.title} · ${meter.label}: ${meter.percent}%`)
    )
  return (
    <Tip label={meters.length ? meters.join('\n') : 'Advanced Usage'}>
      <button type="button" style={CHIP} onClick={() => host.navigate(ROUTE)}>
        <span style={dot(levelOf(hottest?.percent_precise, settings))} />
        {hottest ? `Usage ${hottest.percent}%` : 'Usage'}
      </button>
    </Tip>
  )
}
