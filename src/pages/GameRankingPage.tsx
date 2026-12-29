import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Icon } from '@/components/ui/Icon'
import { Wordmark } from '@/components/ui/Wordmark'
import { ROUTES } from '@/constants/routes'
import { fetchRanking, type Ranking, type RankingEntry } from '@/features/sky-racer/api'
import { RankStatus } from '@/features/sky-racer/RankStatus'
import { useRankingSignal } from '@/features/sky-racer/useRankingSignal'
import '@/styles/sky-racer.css'

const REFRESH_MS = 30_000

const achieved = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

function Row({ entry }: { entry: RankingEntry }) {
  return (
    <li className={`ranking-row${entry.isMe ? ' is-me' : ''}${entry.rank <= 3 ? ' is-top' : ''}`}>
      <span className="ranking-row__rank">{entry.rank}</span>
      <div>
        <strong>{entry.name}{entry.isMe && <em>나</em>}</strong>
        <small>구간 {entry.section} · {achieved.format(new Date(entry.achievedAt))}</small>
      </div>
      <b>{entry.score.toLocaleString('ko-KR')}</b>
    </li>
  )
}

export function GameRankingPage() {
  const [ranking, setRanking] = useState<Ranking | null>(null)
  const [error, setError] = useState('')
  const active = useRef(true)
  const latest = useRef(0)

  const load = useCallback(() => {
    const request = ++latest.current
    void fetchRanking().then((response) => {
      // Only the newest answer may change the list.
      if (!active.current || request !== latest.current) return
      if (response.ok) {
        setRanking(response.data)
        setError('')
      } else {
        setError(response.message)
      }
    })
  }, [])

  const live = useRankingSignal(load)

  // A slow refresh covers a lost realtime connection.
  useEffect(() => {
    active.current = true
    load()
    const timer = window.setInterval(load, REFRESH_MS)
    return () => {
      active.current = false
      window.clearInterval(timer)
    }
  }, [load])

  const outside = ranking?.me && !ranking.entries.some((entry) => entry.isMe) ? ranking.me : null

  return (
    <main className="screen ranking-screen">
      <header className="topbar">
        <Link aria-label="게임으로 돌아가기" className="ranking-back" to={ROUTES.game}><Icon name="back" /></Link>
        <Wordmark />
      </header>
      <section className="ranking-body">
        <div className="ranking-title">
          <div>
            <span className="overline">SKY RACER</span>
            <h1>전체 랭킹</h1>
          </div>
          <span className={`ranking-live${live ? ' is-live' : ''}`}>{live ? '실시간' : '30초마다 갱신'}</span>
        </div>
        {error && <p className="game-error" role="alert">{error}</p>}
        {ranking && <RankStatus ranking={ranking} />}
        {!ranking && !error && <p role="status">랭킹을 불러오는 중…</p>}
        {ranking && ranking.entries.length === 0 && <p>아직 기록이 없습니다. 첫 기록을 남겨 보세요.</p>}
        {ranking && ranking.entries.length > 0 && (
          <ol className="ranking-list">
            {ranking.entries.map((entry) => <Row entry={entry} key={entry.rank} />)}
          </ol>
        )}
        {outside && (
          <>
            <span className="overline">MY RANK</span>
            <ol className="ranking-list"><Row entry={outside} /></ol>
          </>
        )}
        <Link className="ranking-play" to={ROUTES.game}>게임하러 가기<Icon name="arrow" /></Link>
      </section>
    </main>
  )
}
