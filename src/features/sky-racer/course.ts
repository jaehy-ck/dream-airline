import { GOLD_MIN_GAP, sectionAt, STAR_MIN_GAP, type RingKind } from './rules.ts'

// Endless course generator. It has no Phaser dependency so it can be tested on its own.
// Positions are in world units: the plane moves between -PLAYER_LIMIT and PLAYER_LIMIT.

export const LANES = [-0.84, -0.42, 0, 0.42, 0.84]
export const PLAYER_LIMIT = 0.95
export const PLANE_HIT_HALF = 0.14

export const OBSTACLE_KINDS = ['storm', 'balloon', 'rock', 'drone'] as const
export type ObstacleKind = (typeof OBSTACLE_KINDS)[number]

// `half` is the drawn half width, `hit` is the part that counts as a collision.
export const OBSTACLES: Record<ObstacleKind, { half: number; hit: number }> = {
  storm: { half: 0.23, hit: 0.18 },
  balloon: { half: 0.18, hit: 0.15 },
  rock: { half: 0.21, hit: 0.17 },
  drone: { half: 0.21, hit: 0.17 },
}

export const RING_RADIUS: Record<RingKind, number> = { basic: 0.28, gold: 0.24, star: 0.2 }

type ItemBase = {
  id: number
  x: number
  // Course time at which the item reaches the plane.
  at: number
  // A position that is safe to fly through at that moment.
  safeX: number
}
export type RingItem = ItemBase & { type: 'ring'; kind: RingKind }
export type ObstacleItem = ItemBase & { type: 'obstacle'; kind: ObstacleKind; sway: number }
export type CourseItem = RingItem | ObstacleItem

const RING_STEP = 360

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

// What each section adds. Everything from earlier sections stays.
//  1 single obstacles          2 rows of two, guarded rings
//  3 gauntlets and swinging    4 rows of three
//  5 rows with one opening     6 ring canyons
// After that the speed, the spacing and the share of hard patterns keep rising.
export const SECTION_NOTICES: Record<number, string> = {
  2: '장애물이 늘어납니다',
  3: '연속 장애물과 흔들리는 장애물!',
  4: '빈틈이 더 좁아집니다',
  5: '통로가 하나뿐인 구간 등장!',
  6: '링 협곡 등장!',
}

export function sectionSpeed(section: number) {
  const speeds = [1.1, 1.35, 1.6, 1.85]
  return speeds[section - 1] ?? Math.min(2.9, 1.85 + (section - 4) * 0.12)
}

function rowGap(section: number) {
  const gaps = [2050, 1600, 1300, 1100]
  return gaps[section - 1] ?? Math.max(720, 1100 - (section - 4) * 50)
}

export class Course {
  private cursor = 2400
  private lane = 2
  private nextId = 1
  private lastGold = -Infinity
  private lastStar = -Infinity
  private ready: CourseItem[] = []
  private readonly random: () => number

  constructor(random: () => number = Math.random) {
    this.random = random
    this.ringRun('line', 4)
  }

  // Returns every item that arrives before `until`. Items are handed out once.
  take(until: number): CourseItem[] {
    while (this.cursor <= until) this.addSegment()
    const items = this.ready.filter((item) => item.at <= until)
    if (items.length > 0) this.ready = this.ready.filter((item) => item.at > until)
    return items
  }

  private chance(probability: number) {
    return this.random() < probability
  }

  private pick<T>(values: readonly T[]): T {
    return values[Math.min(values.length - 1, Math.floor(this.random() * values.length))]
  }

  private addSegment() {
    const section = sectionAt(this.cursor)
    const roll = this.random()
    const gauntlets = section < 3 ? 0 : Math.min(0.5, 0.25 + (section - 3) * 0.04)
    const canyons = section < 6 ? 0 : 0.14
    if (roll < gauntlets) this.gauntlet(section)
    else if (roll < gauntlets + canyons) this.canyon(section)
    else if (roll < 0.76) this.row(section, rowGap(section))
    else {
      const shapes = section === 1 ? (['line', 'slide'] as const) : (['line', 'slide', 'wave'] as const)
      this.ringRun(this.pick(shapes), 3 + Math.floor(this.random() * 3))
    }
  }

  private pushRing(x: number, at: number, precise: boolean) {
    let kind: RingKind = 'basic'
    if (at - this.lastStar >= STAR_MIN_GAP && this.chance(precise ? 0.22 : 0.06)) kind = 'star'
    else if (at - this.lastGold >= GOLD_MIN_GAP && this.chance(0.3)) kind = 'gold'
    if (kind === 'star') this.lastStar = at
    if (kind === 'gold') this.lastGold = at
    this.ready.push({ id: this.nextId++, type: 'ring', kind, x, at, safeX: x })
  }

  private pushObstacle(lane: number, at: number, safeX: number, sway = 0) {
    this.ready.push({
      id: this.nextId++,
      type: 'obstacle',
      kind: this.pick(OBSTACLE_KINDS),
      x: LANES[lane],
      at,
      safeX,
      sway,
    })
  }

  private moveLane(maxShift: number) {
    const options = LANES.map((_, index) => index).filter((index) => Math.abs(index - this.lane) <= maxShift)
    this.lane = this.pick(options)
  }

  private ringRun(shape: 'line' | 'slide' | 'wave', count: number) {
    const from = LANES[this.lane]
    if (shape === 'slide') this.moveLane(2)
    const to = LANES[this.lane]
    const side = this.lane > 2 ? -1 : 1
    const section = sectionAt(this.cursor)
    const guarded = section >= 2 && this.chance(0.55) ? 1 + Math.floor(this.random() * (count - 1)) : -1

    for (let index = 0; index < count; index += 1) {
      const progress = count === 1 ? 1 : index / (count - 1)
      const x = shape === 'wave'
        ? clamp(from + side * Math.sin(progress * Math.PI) * 0.42, -0.84, 0.84)
        : from + (to - from) * progress
      this.pushRing(x, this.cursor, false)
      if (index === guarded) {
        // An obstacle beside the ring path, never on it.
        const lanes = LANES.map((_, lane) => lane).filter((lane) => Math.abs(LANES[lane] - x) >= 0.62)
        if (lanes.length > 0) this.pushObstacle(this.pick(lanes), this.cursor, x)
      }
      this.cursor += RING_STEP
    }
    this.cursor += rowGap(section) * 0.55
  }

  private row(section: number, gap: number, maxShift = 2) {
    this.moveLane(maxShift)
    const at = this.cursor
    const safeX = LANES[this.lane]
    const blocked = section === 1 ? 1 : section === 2 ? 2 : section === 3 ? 2 + Math.floor(this.random() * 2) : 3
    // From section 5 a row may close every lane except the safe one.
    const tight = section >= 5 && this.chance(Math.min(0.7, 0.3 + (section - 5) * 0.06))
    const keepOpen = tight ? this.lane : this.lane === 4 ? 3 : this.lane === 0 ? 1 : this.lane + (this.chance(0.5) ? 1 : -1)
    const lanes = LANES.map((_, index) => index).filter((index) => index !== this.lane && index !== keepOpen)
    while (lanes.length > (tight ? 4 : blocked)) lanes.splice(Math.floor(this.random() * lanes.length), 1)
    // One obstacle of the row swings and is back in its lane when it arrives.
    const swinging = section >= 3 && this.chance(0.45) ? this.pick(lanes) : -1
    const sway = Math.min(0.55, 0.3 + (section - 3) * 0.04)
    for (const lane of lanes) this.pushObstacle(lane, at, safeX, lane === swinging ? sway : 0)
    if (this.chance(section === 1 ? 0.45 : 0.6)) this.pushRing(safeX, at, true)
    this.cursor += gap
  }

  private gauntlet(section: number) {
    const rows = Math.min(6, 3 + Math.floor((section - 3) / 2))
    const gap = Math.max(600, 900 - (section - 3) * 40)
    for (let index = 0; index < rows; index += 1) this.row(section, gap, 1)
    this.cursor += rowGap(section) * 0.6
  }

  // A line of rings with obstacles close on both sides.
  private canyon(section: number) {
    const from = LANES[this.lane]
    this.moveLane(1)
    const to = LANES[this.lane]
    const count = 5
    for (let index = 0; index < count; index += 1) {
      const x = from + ((to - from) * index) / (count - 1)
      this.pushRing(x, this.cursor, false)
      if (index % 2 === 0) {
        const left = LANES.findLastIndex((lane) => x - lane >= 0.419)
        const right = LANES.findIndex((lane) => lane - x >= 0.419)
        if (left >= 0) this.pushObstacle(left, this.cursor, x)
        if (right >= 0) this.pushObstacle(right, this.cursor, x)
      }
      this.cursor += RING_STEP
    }
    this.cursor += rowGap(section) * 0.55
  }
}
