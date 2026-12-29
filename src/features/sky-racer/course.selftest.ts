// Run: node src/features/sky-racer/course.selftest.ts
import assert from 'node:assert/strict'
import { Course, OBSTACLES, PLANE_HIT_HALF, type CourseItem } from './course.ts'
import {
  BOOST_FACTOR, DASH_FACTOR, emptyRings, GOLD_MIN_GAP, RING_MIN_GAP, scoreOf, sectionAt, STAR_MIN_GAP,
} from './rules.ts'

function seeded(seed: number) {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}

assert.deepEqual([0, 19_999, 20_000, 45_000, 75_000, 110_000, 149_999, 150_000].map(sectionAt), [1, 1, 2, 3, 4, 5, 5, 6])
assert.equal(scoreOf({ playMs: 10_000, boostMs: 0, dashMs: 0, boosters: 0, rings: emptyRings(), boostedRings: emptyRings() }), 100)
assert.equal(scoreOf({
  playMs: 20_000, boostMs: 5000, dashMs: 2500, boosters: 1,
  rings: { basic: 11, gold: 2, star: 1 }, boostedRings: { basic: 1, gold: 1, star: 0 },
}), 240 + 1100 + 400 + 300 + 100 + 200 + 500)

const COURSE_MS = 400_000
// Arrow keys move 3.2 units per second. Booster and star ring together are the fastest case.
const REACH_PER_COURSE_MS = 3.2 / 1000 / (BOOST_FACTOR + DASH_FACTOR - 1)

for (let seed = 1; seed <= 300; seed += 1) {
  const course = new Course(seeded(seed))
  const items: CourseItem[] = []
  for (let until = 0; until <= COURSE_MS; until += 500) items.push(...course.take(until))
  items.sort((a, b) => a.at - b.at)

  const rings = items.filter((item) => item.type === 'ring')
  const gapOk = (list: CourseItem[], gap: number) =>
    list.every((item, index) => index === 0 || item.at - list[index - 1].at >= gap - 0.001)
  assert.ok(gapOk(rings, RING_MIN_GAP), `ring gap, seed ${seed}`)
  assert.ok(gapOk(rings.filter((item) => item.kind === 'gold'), GOLD_MIN_GAP), `gold gap, seed ${seed}`)
  assert.ok(gapOk(rings.filter((item) => item.kind === 'star'), STAR_MIN_GAP), `star gap, seed ${seed}`)

  // A pilot who follows the safe path must always survive, even at top speed.
  let x = 0
  let now = 0
  for (const at of [...new Set(items.map((item) => item.at))]) {
    const group = items.filter((item) => item.at === at)
    const target = group[0].safeX
    assert.ok(group.every((item) => item.safeX === target), `one safe path, seed ${seed}`)
    const reach = Math.max(0, at - now - 100) * REACH_PER_COURSE_MS
    x += Math.max(-reach, Math.min(reach, target - x))
    for (const item of group) {
      if (item.type !== 'obstacle') continue
      const distance = Math.abs(item.x - x)
      assert.ok(distance > OBSTACLES[item.kind].hit + PLANE_HIT_HALF, `blocked at ${at}, seed ${seed}, distance ${distance}`)
    }
    now = at
  }
}

console.log('sky racer course and score rules: ok')
