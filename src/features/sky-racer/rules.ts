// SKY RACER scoring rules. supabase/migrations/20261230110000_sky_racer_dash.sql recalculates
// the score with the same numbers, so both files must change together.

export const RING_KINDS = ['basic', 'gold', 'star'] as const
export type RingKind = (typeof RING_KINDS)[number]
export type RingCounts = Record<RingKind, number>

export const RING_POINTS: RingCounts = { basic: 100, gold: 200, star: 300 }
export const SECTION_BONUS = 500
export const RINGS_PER_BOOST = 10
export const BOOST_MS = 5000
export const BOOST_FACTOR = 1.6
// A star ring speeds the plane up for a moment. It adds to a running booster.
export const DASH_MS = 2500
export const DASH_FACTOR = 1.4

// Shortest distance between rings, in course milliseconds. The server uses these as upper limits.
export const RING_MIN_GAP = 300
export const GOLD_MIN_GAP = 900
export const STAR_MIN_GAP = 3000

const SECTION_STARTS = [0, 20_000, 45_000, 75_000, 110_000]
const LATER_SECTION_MS = 40_000

export type RunStats = {
  playMs: number
  boostMs: number
  dashMs: number
  boosters: number
  rings: RingCounts
  boostedRings: RingCounts
}

export const emptyRings = (): RingCounts => ({ basic: 0, gold: 0, star: 0 })
export const ringTotal = (rings: RingCounts) => rings.basic + rings.gold + rings.star

// Course time is how far along the course the plane is. A booster adds 0.6x and a star ring 0.4x.
// Whole tenths of a millisecond keep this identical to the integer math in SQL.
type FlightTime = Pick<RunStats, 'playMs' | 'boostMs' | 'dashMs'>

const courseTenths = (stats: FlightTime) =>
  Math.floor(stats.playMs) * 10 + Math.floor(stats.boostMs) * 6 + Math.floor(stats.dashMs) * 4

export const courseMsOf = (stats: FlightTime) => courseTenths(stats) / 10

export function sectionAt(courseMs: number) {
  const last = SECTION_STARTS[SECTION_STARTS.length - 1]
  if (courseMs >= last) return SECTION_STARTS.length + Math.floor((courseMs - last) / LATER_SECTION_MS)
  let section = 1
  while (courseMs >= SECTION_STARTS[section]) section += 1
  return section
}

export function scoreOf(stats: RunStats) {
  const distance = Math.floor(courseTenths(stats) / 1000)
  const rings = RING_KINDS.reduce(
    (sum, kind) => sum + RING_POINTS[kind] * (stats.rings[kind] + stats.boostedRings[kind]),
    0,
  )
  return distance + rings + SECTION_BONUS * (sectionAt(courseMsOf(stats)) - 1)
}
