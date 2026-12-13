const counts = new Intl.NumberFormat('en-GB')
const times = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })
const days = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const shortDays = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })

const MINUTE_MS = 60_000
const DAY_MS = 86_400_000
const SIZES = [
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'k']
]

export const formatCount = value => counts.format(Math.round(value ?? 0))

/** 1,234,567 as "1.2M". */
export function compact(value) {
  const number = Number(value) || 0
  const size = SIZES.find(([threshold]) => Math.abs(number) >= threshold)
  return size ? `${(number / size[0]).toFixed(1)}${size[1]}` : String(Math.round(number))
}

/** Dollars: cents below a hundred, whole dollars above. */
export function money(value) {
  const amount = Number(value) || 0
  return amount >= 100 ? `$${formatCount(amount)}` : `$${amount.toFixed(2)}`
}

/** A share from 0 to 100. A share too small to round to 1% still reads as something. */
export function percent(share) {
  if (share == null) return '–'
  return share > 0 && share < 1 ? '<1%' : `${Math.round(share)}%`
}

export const clamp = (value, low = 0, high = 100) => Math.max(low, Math.min(high, value ?? 0))

export const clock = date => times.format(date)

const sameDay = (one, other) => one.toDateString() === other.toDateString()

/** "14:05" today, "tomorrow 14:05", otherwise "Wed 16 Dec, 14:05". */
export function when(date, now = new Date()) {
  if (!date || Number.isNaN(date.getTime())) return ''
  if (sameDay(date, now)) return clock(date)
  if (sameDay(date, new Date(now.getTime() + DAY_MS))) return `tomorrow ${clock(date)}`
  return `${days.format(date)}, ${clock(date)}`
}

/** "12 Dec" for an ISO date such as 2026-12-12, read as a local day. */
export const dayLabel = isoDate => shortDays.format(new Date(`${isoDate}T12:00:00`))

/** Minutes as "45m", "3h 05m" or "2d 4h". */
export function countdown(minutes) {
  if (minutes == null) return ''
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  return hours < 48
    ? `${hours}h ${String(minutes % 60).padStart(2, '0')}m`
    : `${Math.floor(hours / 24)}d ${hours % 24}h`
}

/** The minutes left until an ISO instant, counted now and not when the reading was taken. */
export function minutesUntil(iso, now = Date.now()) {
  const at = iso ? new Date(iso).getTime() : NaN
  return Number.isNaN(at) ? null : Math.max(0, Math.floor((at - now) / MINUTE_MS))
}
