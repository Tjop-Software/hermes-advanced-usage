import { useState } from 'react'
import { clamp, clock, percent, when } from '../format.js'
import { runsOf } from '../limits.js'
import { HISTORY_RANGES, useHistory } from '../model.js'
import { Card, Segments } from './primitives.jsx'

const WIDTH = 600
const HEIGHT = 140
const GAP_SECONDS = 20 * 60
const DAY_HOURS = 24
const TICKS = [0, 0.25, 0.5, 0.75, 1]
/** How near the pointer must be to a reading, as a share of the chart's width, to show it. */
const REACH = 0.03
const SERIES_COLOURS = ['accent', 'purple', 'green', 'orange', 'cyan', 'yellow'].map(name => `var(--ui-${name})`)

const weekdays = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric' })

const x = (time, start, end) => ((time - start) / (end - start)) * WIDTH
const y = value => HEIGHT - (clamp(value) / 100) * HEIGHT
const path = (run, start, end) => run.map(([time, value]) => `${x(time, start, end).toFixed(1)},${y(value).toFixed(1)}`)

/** One run of readings. `faint` thins it; `marked` puts a dot on its latest reading. */
function Line({ run, colour, faint, marked, start, end }) {
  const stroke = { stroke: colour, vectorEffect: 'non-scaling-stroke', strokeLinecap: 'round', strokeLinejoin: 'round' }
  const [time, value] = run.at(-1)
  const tip = `${x(time, start, end)},${y(value)}`
  return (
    <g opacity={faint ? 0.5 : 1}>
      {run.length > 1 && (
        <polyline points={path(run, start, end).join(' ')} fill="none" strokeWidth={faint ? 1 : 2} {...stroke} />
      )}
      {(marked || run.length === 1) && <polyline points={`${tip} ${tip}`} strokeWidth={faint ? 3 : 5} {...stroke} />}
    </g>
  )
}

function Reading({ point, series, start, end, now }) {
  const left = ((point.t - start) / (end - start)) * 100
  return (
    <>
      <i className="au-chart-guide" style={{ left: `${left}%` }} />
      <div className={`au-chart-reading${left > 60 ? ' is-left' : ''}`} style={{ left: `${left}%` }}>
        <b>{when(new Date(point.t * 1000), now)}</b>
        {series.map(
          ({ key, label, colour }) =>
            typeof point.l?.[key] === 'number' && (
              <span key={key}>
                <i style={{ background: colour }} />
                {label}
                <em>{percent(point.l[key])}</em>
              </span>
            )
        )}
      </div>
    </>
  )
}

/** Every limit of the plan over time, with the user's thresholds. Hovering shows one reading. */
export function HistoryChart({ ctx, meters, settings, now, onRange }) {
  const hours = settings.historyHours
  const points = useHistory(ctx, hours).data?.points ?? []
  const [hovered, setHovered] = useState(null)
  const end = now.getTime() / 1000
  const start = end - hours * 3600
  const series = meters
    .map((meter, index) => ({
      key: meter.key,
      label: meter.label,
      colour: SERIES_COLOURS[index % SERIES_COLOURS.length],
      // Over days, a limit that resets every few hours is a comb of teeth: drawn faint, behind the rest.
      faint: hours > DAY_HOURS && meter.window_minutes < DAY_HOURS * 60,
      runs: runsOf(points, meter.key, start, GAP_SECONDS)
    }))
    .filter(({ runs }) => runs.length > 0)

  function hover(event) {
    const box = event.currentTarget.getBoundingClientRect()
    const time = start + ((event.clientX - box.left) / box.width) * (end - start)
    const distance = point => Math.abs(point.t - time)
    const nearest = points.reduce((best, point) => (best && distance(best) <= distance(point) ? best : point), null)
    setHovered(nearest && nearest.t >= start && distance(nearest) <= (end - start) * REACH ? nearest : null)
  }

  const tickLabel = share => {
    if (share === 1) return 'now'
    const at = new Date((start + share * (end - start)) * 1000)
    return hours <= DAY_HOURS ? clock(at) : weekdays.format(at)
  }

  return (
    <Card
      title="Limits over time"
      aside={<Segments label="Range" options={HISTORY_RANGES} value={hours} onChange={onRange} />}
      className="au-history"
    >
      {series.length === 0 ? (
        <p className="au-faint">
          Nothing recorded in this range yet. A reading is kept every five minutes while Hermes runs.
        </p>
      ) : (
        <>
          <div className="au-chart" onPointerMove={hover} onPointerLeave={() => setHovered(null)}>
            <svg
              viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
              preserveAspectRatio="none"
              role="img"
              aria-label="Plan limits over time"
            >
              {[0, 50, 100].map(level => (
                <line key={level} className="au-chart-grid" x1={0} x2={WIDTH} y1={y(level)} y2={y(level)} />
              ))}
              <line
                className="au-chart-threshold is-warning"
                x1={0}
                x2={WIDTH}
                y1={y(settings.warn)}
                y2={y(settings.warn)}
              />
              <line
                className="au-chart-threshold is-critical"
                x1={0}
                x2={WIDTH}
                y1={y(settings.critical)}
                y2={y(settings.critical)}
              />
              {series.flatMap(({ key, colour, faint, runs }) =>
                runs.map(run => (
                  <Line
                    key={`${key}${run[0][0]}`}
                    run={run}
                    colour={colour}
                    faint={faint}
                    marked={run === runs.at(-1)}
                    start={start}
                    end={end}
                  />
                ))
              )}
            </svg>
            <span className="au-chart-scale is-top">100%</span>
            <span className="au-chart-scale is-middle">50%</span>
            {hovered && <Reading point={hovered} series={series} start={start} end={end} now={now} />}
          </div>
          <div className="au-chart-axis">
            {TICKS.map(share => (
              <span key={share}>{tickLabel(share)}</span>
            ))}
          </div>
          <ul className="au-legend">
            {series.map(({ key, label, colour }) => (
              <li key={key}>
                <i style={{ background: colour }} />
                {label}
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  )
}
