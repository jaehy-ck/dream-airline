import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { ActionButton } from '@/components/ui/ActionButton'
import { Icon } from '@/components/ui/Icon'
import { ROUTES } from '@/constants/routes'
import { fetchRanking, finishFlight, startFlight, type Ranking, type SavedFlight } from '@/features/sky-racer/api'
import { RankStatus } from '@/features/sky-racer/RankStatus'
import { SECTION_NOTICES } from '@/features/sky-racer/course'
import type { SkyRacerGame } from '@/features/sky-racer/engine/createSkyRacer'
import type { FlightResult, Hud } from '@/features/sky-racer/engine/SkyRacerScene'
import '@/styles/sky-racer.css'

type Phase = 'loading' | 'failed' | 'start' | 'starting' | 'playing' | 'paused' | 'crashed' | 'over'

type Save =
  | { status: 'practice' }
  | { status: 'saving' }
  | { status: 'saved'; flight: SavedFlight }
  | { status: 'error'; message: string; retry: boolean }

const EMPTY_HUD: Hud = { score: 0, section: 1, rings: 0, gauge: 0, boosting: false, dashing: false }
const FINAL_CODES = new Set(['signed_out', 'run_not_found', 'run_expired', 'score_rejected'])

const points = (value: number) => value.toLocaleString('ko-KR')

export function GamePage() {
  const navigate = useNavigate()
  const holder = useRef<HTMLDivElement>(null)
  const game = useRef<SkyRacerGame | null>(null)
  const runId = useRef<string | null>(null)
  const bestRef = useRef<number | null>(null)
  const mounted = useRef(true)

  const [phase, setPhase] = useState<Phase>('loading')
  const [hud, setHud] = useState<Hud>(EMPTY_HUD)
  const [best, setBest] = useState<number | null>(null)
  const [ranking, setRanking] = useState<Ranking | null>(null)
  const [bestError, setBestError] = useState('')
  const [startError, setStartError] = useState('')
  const [countdown, setCountdown] = useState<number | null>(null)
  const [notice, setNotice] = useState<number | null>(null)
  const [result, setResult] = useState<FlightResult | null>(null)
  const [previousBest, setPreviousBest] = useState<number | null>(null)
  const [save, setSave] = useState<Save>({ status: 'practice' })

  const rememberBest = useCallback((value: number | null) => {
    bestRef.current = value
    setBest(value)
  }, [])

  const saveFlight = useCallback((id: string, flight: FlightResult) => {
    setSave({ status: 'saving' })
    void finishFlight(id, flight.stats, flight.score).then((response) => {
      if (!mounted.current || runId.current !== id) return
      if (response.ok) {
        setSave({ status: 'saved', flight: response.data })
        setPreviousBest(response.data.previousBest)
        rememberBest(response.data.bestScore)
        // Read the places again: this flight or another member may have changed them.
        setRanking(null)
        void fetchRanking().then((latest) => {
          if (mounted.current && latest.ok) setRanking(latest.data)
        })
      } else {
        setSave({ status: 'error', message: response.message, retry: !FINAL_CODES.has(response.code) })
      }
    })
  }, [rememberBest])

  useEffect(() => {
    mounted.current = true
    void fetchRanking().then((response) => {
      if (!mounted.current) return
      if (response.ok) {
        rememberBest(response.data.me?.score ?? null)
        setRanking(response.data)
      } else setBestError(response.message)
    })
    return () => {
      mounted.current = false
    }
  }, [rememberBest])

  // The engine is a separate download that only this page asks for.
  useEffect(() => {
    let cancelled = false
    let created: SkyRacerGame | null = null
    void import('@/features/sky-racer/engine/createSkyRacer').then(({ createSkyRacer }) => {
      if (cancelled || !holder.current) return
      created = createSkyRacer(holder.current, {
        onReady: () => setPhase('start'),
        onCountdown: setCountdown,
        onHud: setHud,
        onSection: setNotice,
        onCrash: () => setPhase('crashed'),
        onOver: (flight) => {
          setResult(flight)
          setPreviousBest(bestRef.current)
          setPhase('over')
          if (runId.current) saveFlight(runId.current, flight)
          else setSave({ status: 'practice' })
        },
      })
      game.current = created
    }).catch(() => {
      if (!cancelled) setPhase('failed')
    })
    return () => {
      cancelled = true
      game.current = null
      created?.destroy()
    }
  }, [saveFlight])

  // Stop the page behind the game from scrolling, and give it back on leave.
  useEffect(() => {
    window.scrollTo(0, 0)
    document.documentElement.classList.add('sky-racer-open')
    return () => document.documentElement.classList.remove('sky-racer-open')
  }, [])

  const pause = useCallback(() => {
    if (game.current?.pause()) setPhase('paused')
  }, [])

  useEffect(() => {
    const onHide = () => {
      if (document.hidden) pause()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === 'p' || event.key === 'P') pause()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [pause])

  useEffect(() => {
    if (countdown !== 0) return
    const timer = window.setTimeout(() => setCountdown(null), 650)
    return () => window.clearTimeout(timer)
  }, [countdown])

  useEffect(() => {
    if (notice === null) return
    const timer = window.setTimeout(() => setNotice(null), 1900)
    return () => window.clearTimeout(timer)
  }, [notice])

  function fly(id: string | null) {
    runId.current = id
    setHud(EMPTY_HUD)
    setResult(null)
    setNotice(null)
    setStartError('')
    setPhase('playing')
    game.current?.begin()
  }

  function start() {
    if (phase === 'starting') return
    setPhase('starting')
    setStartError('')
    // The server starts the clock before the plane moves.
    void startFlight().then((response) => {
      if (!mounted.current) return
      if (response.ok && response.data) fly(response.data)
      else {
        game.current?.idle()
        setStartError(response.ok ? '비행을 시작하지 못했습니다.' : response.message)
        setPhase('start')
      }
    })
  }

  function resume() {
    setPhase('playing')
    game.current?.unpause()
  }

  function quit() {
    runId.current = null
    game.current?.idle()
    setCountdown(null)
    setPhase('start')
  }

  // Moves for as long as it is held, also when the finger slides off the button.
  const steerButton = (direction: 'left' | 'right') => {
    const release = () => game.current?.steer(direction, false)
    return (
      <button
        aria-label={direction === 'left' ? '왼쪽으로 이동' : '오른쪽으로 이동'}
        className={`game-steer is-${direction}`}
        onContextMenu={(event) => event.preventDefault()}
        onLostPointerCapture={release}
        onPointerCancel={release}
        onPointerDown={(event) => {
          game.current?.steer(direction, true)
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerUp={release}
        type="button"
      >
        <Icon name="back" size={48} />
      </button>
    )
  }

  const inFlight = phase === 'playing' || phase === 'paused' || phase === 'crashed'
  const saved = save.status === 'saved' ? save.flight : null
  const record = saved?.isRecord === true
  const gap = result && previousBest !== null ? result.score - previousBest : null

  return (
    <main className="screen game-screen">
      <div className={`game-stage${inFlight ? ' is-flying' : ''}`}>
        <div className="game-canvas" ref={holder} />

        {inFlight && (
          <div className="game-hud">
            <div className="game-hud__top">
              <div className="game-hud__score">
                <span>SCORE</span>
                <strong>{points(hud.score)}</strong>
                <small>BEST {points(Math.max(best ?? 0, hud.score))}</small>
              </div>
              <div className="game-hud__side">
                <span className="game-pill">구간 {hud.section}</span>
                <button
                  aria-label="일시정지"
                  className="game-pause"
                  disabled={phase !== 'playing'}
                  onClick={pause}
                  type="button"
                >
                  <i /><i />
                </button>
              </div>
            </div>
            <div className="game-hud__bottom">
              {hud.dashing && <span className="game-dash">SPEED UP!</span>}
              {steerButton('left')}
              <div className={`game-gauge${hud.boosting ? ' is-boosting' : ''}`}>
                <span>{hud.boosting ? 'BOOST x2' : 'BOOST'}</span>
                <div><i style={{ transform: `scaleX(${hud.gauge})` }} /></div>
              </div>
              {steerButton('right')}
            </div>
          </div>
        )}

        {phase === 'playing' && countdown !== null && (
          <div aria-live="assertive" className="game-countdown" key={countdown}>{countdown === 0 ? 'GO!' : countdown}</div>
        )}
        {phase === 'playing' && notice !== null && (
          <div aria-live="polite" className="game-notice" key={`section-${notice}`}>
            <span>SECTION {notice}</span>
            <strong>{SECTION_NOTICES[notice] ?? '더 빠르고 촘촘해집니다'}</strong>
          </div>
        )}

        {phase === 'loading' && <p className="game-loading" role="status">SKY RACER 불러오는 중…</p>}
        {phase === 'failed' && (
          <div className="game-panel">
            <h1>게임을 불러오지 못했습니다</h1>
            <p>네트워크를 확인한 뒤 다시 시도해 주세요.</p>
            <ActionButton onClick={() => window.location.reload()}>다시 불러오기</ActionButton>
          </div>
        )}

        {(phase === 'start' || phase === 'starting') && (
          <div className="game-menu">
            <h1 className="game-logo"><span>SKY</span><span>RACER</span></h1>
            <div className="game-panel">
              <div className="game-best">
                <span>내 최고 기록</span>
                <strong>{best === null ? (bestError ? '–' : '기록 없음') : points(best)}</strong>
              </div>
              {ranking && <RankStatus ranking={ranking} />}
              {bestError && !startError && <p className="game-error" role="alert">{bestError}</p>}
              <ul className="game-guide">
                <li><b>이동</b>좌우 버튼, 드래그 또는 ← → 키</li>
                <li><b>링</b>100 · 200 · 300점, 분홍 300점 링은 2.5초 가속</li>
                <li><b>부스터</b>링 10개를 모으면 자동 발동, 5초 동안 링 점수 2배</li>
                <li><b>충돌</b>장애물에 닿으면 바로 종료</li>
              </ul>
              {startError && <p className="game-error" role="alert">{startError}</p>}
              <ActionButton disabled={phase === 'starting'} onClick={start}>
                {phase === 'starting' ? '이륙 준비 중…' : '게임 시작'}
                <Icon name="plane" />
              </ActionButton>
              {startError && (
                <button className="game-text-button" onClick={() => fly(null)} type="button">기록 저장 없이 연습하기</button>
              )}
              <button className="game-text-button" onClick={() => void navigate(ROUTES.gameRanking)} type="button">랭킹 보기</button>
            </div>
          </div>
        )}

        {phase === 'paused' && (
          <div className="game-cover">
            <div className="game-panel">
              <h1>일시정지</h1>
              <p>현재 점수 {points(hud.score)}점</p>
              <ActionButton onClick={resume}>계속하기</ActionButton>
              <button className="game-text-button" onClick={quit} type="button">그만하기 (기록 저장 안 됨)</button>
            </div>
          </div>
        )}

        {phase === 'over' && result && (
          <div className="game-cover game-cover--over">
            <div className={`game-panel${record ? ' is-record' : ''}`}>
              {record && (
                <div aria-hidden="true" className="game-confetti">
                  {Array.from({ length: 14 }, (_, index) => <i key={index} />)}
                </div>
              )}
              <span className="overline">GAME OVER</span>
              {record && <div className="game-record" role="status">NEW RECORD!</div>}
              <div className="game-final">
                <strong>{points(result.score)}</strong>
                <span>점</span>
              </div>
              <p className="game-compare">
                {gap === null
                  ? save.status === 'practice' ? '연습 비행 점수입니다' : '첫 기록입니다'
                  : gap > 0
                    ? `이전 최고 ${points(previousBest ?? 0)}점보다 ${points(gap)}점 높습니다`
                    : gap === 0
                      ? '이전 최고 점수와 같습니다'
                      : `최고 기록까지 ${points(-gap)}점 남았습니다`}
              </p>
              <dl className="game-stats">
                <div><dt>최고 점수</dt><dd>{best === null ? '–' : points(best)}</dd></div>
                <div><dt>도달 구간</dt><dd>{result.section}</dd></div>
                <div><dt>획득한 링</dt><dd>{result.rings}</dd></div>
              </dl>
              <p className={`game-save is-${save.status}`} role="status">
                {save.status === 'saving' && '기록 저장 중…'}
                {save.status === 'saved' && `${save.flight.isRecord ? '기록 저장 완료' : '확인 완료 · 최고 기록 유지'}${ranking ? '' : ` · 전체 ${save.flight.rank}등`}`}
                {save.status === 'practice' && '연습 비행이라 기록이 저장되지 않습니다.'}
                {save.status === 'error' && `저장 실패: ${save.message}`}
              </p>
              {save.status === 'saved' && ranking && <RankStatus ranking={ranking} />}
              {save.status === 'error' && save.retry && (
                <button
                  className="game-text-button"
                  onClick={() => runId.current && saveFlight(runId.current, result)}
                  type="button"
                >
                  다시 저장하기
                </button>
              )}
              <ActionButton disabled={save.status === 'saving'} onClick={start}>다시 도전하기</ActionButton>
              <button className="game-text-button" onClick={() => void navigate(ROUTES.gameRanking)} type="button">랭킹 보기</button>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}
