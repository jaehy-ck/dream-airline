// All flight times are shown and entered in Korean time, whatever the device time zone is.
const SEOUL = 'Asia/Seoul'

const parts = (iso: string) =>
  Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: SEOUL,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(iso))
      .map((part) => [part.type, part.value]),
  )

export const seoulDate = (iso: string) => {
  const p = parts(iso)
  return `${p.year}-${p.month}-${p.day}`
}

export const seoulTime = (iso: string) => {
  const p = parts(iso)
  return `${p.hour}:${p.minute}`
}

export const seoulDateTime = (iso: string) => `${seoulDate(iso)} ${seoulTime(iso)}`

/** Value for a datetime-local input. */
export const seoulInput = (iso: string) => `${seoulDate(iso)}T${seoulTime(iso)}`

/** datetime-local may include seconds. The API stores minutes only. */
export function normalizeSeoulInput(value: string) {
  const match = value.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/)
  return match ? match[1] : ''
}

/** Arrival after takeoff. Flight length follows the boarding window, at least 10 minutes. */
export function flightArrivalPreview(boardingStarts: string, boardingEnds: string) {
  const start = normalizeSeoulInput(boardingStarts)
  const end = normalizeSeoulInput(boardingEnds)
  const departs = shiftSeoulInput(end, 5)
  if (!start || !end || !departs || end <= start) return ''
  const windowMinutes = Math.round((Date.parse(`${end}:00+09:00`) - Date.parse(`${start}:00+09:00`)) / 60_000)
  return shiftSeoulInput(departs, Math.max(10, windowMinutes - 8))
}

/** Shift a Seoul datetime-local value by whole minutes. */
export function shiftSeoulInput(value: string, minutes: number) {
  value = normalizeSeoulInput(value)
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return ''
  const utc = Date.parse(`${value}:00+09:00`)
  if (Number.isNaN(utc)) return ''
  return seoulInput(new Date(utc + minutes * 60_000).toISOString())
}

export const todayInSeoul = () => seoulDate(new Date().toISOString())

export function flightDuration(departsAt: string, arrivesAt: string) {
  const minutes = Math.round((Date.parse(arrivesAt) - Date.parse(departsAt)) / 60_000)
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`
}

/** Seat count implied by a layout. Mirrors the database check. */
export function layoutSeatCount(layout: { firstRow: number; rows: number; blocks: string[]; missing: string[] }) {
  const letters = layout.blocks.join('')
  if (!Number.isInteger(layout.rows) || layout.rows < 1 || new Set(letters).size !== letters.length) return 0
  const labels = new Set<string>()
  for (let row = layout.firstRow; row < layout.firstRow + layout.rows; row += 1) {
    for (const letter of letters) labels.add(`${String(row).padStart(2, '0')}${letter}`)
  }
  for (const label of layout.missing) {
    if (!labels.delete(label)) return 0
  }
  return labels.size
}
