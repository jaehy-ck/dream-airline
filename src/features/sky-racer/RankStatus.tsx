import type { Ranking } from '@/features/sky-racer/api'
import { rankMessage } from '@/features/sky-racer/rankMessage'

export function RankStatus({ ranking }: { ranking: Ranking }) {
  const { title, detail } = rankMessage(ranking)
  return (
    <div className="rank-status">
      <strong>{title}</strong>
      {detail && <span>{detail}</span>}
    </div>
  )
}
