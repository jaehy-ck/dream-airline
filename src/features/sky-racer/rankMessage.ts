import type { Ranking } from './api.ts'

const points = (value: number) => value.toLocaleString('ko-KR')

// The earlier record wins a tie, so passing someone takes one point more than they have.
export function rankMessage({ entries, me }: Ranking) {
  if (!me) {
    const last = entries.at(-1)
    return {
      title: '아직 순위가 없습니다',
      detail: last ? `첫 기록을 남기고 ${last.rank}등 추격을 시작해 보세요` : '첫 기록을 남기면 1등입니다',
    }
  }
  const title = `현재 ${me.rank}등입니다`
  if (me.rank === 1) {
    const second = entries.find((entry) => entry.rank === 2)
    return {
      title,
      detail: second ? `2등보다 ${points(me.score - second.score)}점 앞서 있습니다` : '가장 높은 기록입니다',
    }
  }
  // Only the top 50 are sent. Someone further down chases the last visible place.
  const target = entries.findLast((entry) => entry.rank < me.rank)
  if (!target) return { title, detail: '' }
  return {
    title,
    detail: `${target.rank === me.rank - 1 ? `다음 등수(${target.rank}등)` : `${target.rank}등`} 추격까지 ${points(target.score - me.score + 1)}점이 필요합니다`,
  }
}
