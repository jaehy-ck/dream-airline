// Run: node src/features/sky-racer/rankMessage.selftest.ts
import assert from 'node:assert/strict'
import type { RankingEntry } from './api.ts'
import { rankMessage } from './rankMessage.ts'

const entry = (rank: number, score: number, isMe = false): RankingEntry =>
  ({ rank, score, isMe, name: '가*다', section: 1, achievedAt: '' })
const line = (entries: RankingEntry[], me: RankingEntry | null) => {
  const { title, detail } = rankMessage({ entries, me })
  return `${title} / ${detail}`
}

const me3 = entry(3, 7935, true)
assert.equal(line([entry(1, 12000), entry(2, 9000), me3], me3), '현재 3등입니다 / 다음 등수(2등) 추격까지 1,066점이 필요합니다')
const tied = entry(2, 5000, true)
assert.equal(line([entry(1, 5000), tied], tied), '현재 2등입니다 / 다음 등수(1등) 추격까지 1점이 필요합니다')
const first = entry(1, 7935, true)
assert.equal(line([first, entry(2, 7000)], first), '현재 1등입니다 / 2등보다 935점 앞서 있습니다')
assert.equal(line([first], first), '현재 1등입니다 / 가장 높은 기록입니다')
const top = Array.from({ length: 50 }, (_, index) => entry(index + 1, 10000 - index * 100))
assert.equal(line(top, entry(51, 5000, true)), '현재 51등입니다 / 다음 등수(50등) 추격까지 101점이 필요합니다')
assert.equal(line(top, entry(60, 4000, true)), '현재 60등입니다 / 50등 추격까지 1,101점이 필요합니다')
assert.equal(line([], null), '아직 순위가 없습니다 / 첫 기록을 남기면 1등입니다')
assert.equal(line(top, null), '아직 순위가 없습니다 / 첫 기록을 남기고 50등 추격을 시작해 보세요')
console.log('sky racer rank status: ok')
