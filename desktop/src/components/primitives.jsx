import { Codicon, Tip } from '@hermes/plugin-sdk'
import { clamp } from '../format.js'

export function IconButton({ icon, label, pressed, spinning, onClick }) {
  return (
    <Tip label={label}>
      <button type="button" className="au-icon-button" aria-label={label} aria-pressed={pressed} onClick={onClick}>
        <Codicon name={icon} spinning={spinning} />
      </button>
    </Tip>
  )
}

/** A row of mutually exclusive choices: `options` is a list of [value, label]. */
export function Segments({ label, options, value, onChange }) {
  return (
    <div className="au-segments" role="group" aria-label={label}>
      {options.map(([option, text]) => (
        <button key={option} type="button" aria-pressed={option === value} onClick={() => onChange(option)}>
          {text}
        </button>
      ))}
    </div>
  )
}

/** A thin bar filled to `share` of 100. Any share above zero shows at least a sliver. */
export function ShareBar({ share, colour }) {
  const width = share > 0 ? Math.max(1.5, clamp(share)) : 0
  return (
    <span className="au-share" aria-hidden="true">
      <i style={{ width: `${width}%`, background: colour }} />
    </span>
  )
}

export function Banner({ tone = 'warning', children }) {
  return (
    <p className={`au-banner is-${tone}`} role="status">
      <Codicon name={tone === 'error' ? 'error' : 'warning'} />
      <span>{children}</span>
    </p>
  )
}

/** A figure over its label. A hint, where there is one, shows on hover. */
export function Stat({ value, label, hint }) {
  const stat = (
    <div className="au-stat">
      <b>{value}</b>
      <span>{label}</span>
    </div>
  )
  return hint ? <Tip label={hint}>{stat}</Tip> : stat
}

export function Card({ title, aside, className = '', children }) {
  return (
    <section className={`au-card ${className}`}>
      {title && (
        <header className="au-card-head">
          <h2>{title}</h2>
          {aside}
        </header>
      )}
      {children}
    </section>
  )
}
