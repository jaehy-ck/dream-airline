import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router'
import { TicketCard } from '@/components/common/TicketCard'
import { ActionButton } from '@/components/ui/ActionButton'
import { Icon } from '@/components/ui/Icon'
import { Wordmark } from '@/components/ui/Wordmark'
import { ROUTES } from '@/constants/routes'
import { useAuth, useMember } from '@/features/auth/useAuth'
import { cancelBooking, fetchFlightMode, fetchMyBooking, type FlightModeSnapshot } from '@/features/bookings/api'
import {
  isFlightPhase,
  isFlightScreenPhase,
  isOperatingPhase,
  markArrivalShowing,
  phaseMessage,
  PHASE_LABEL,
  readDismissedArrival,
  remainingArrivalLabel,
} from '@/features/flights/flightMode'
import { seoulDateTime } from '@/features/flights/time'

export function HomePage() {
  const member = useMember()
  const { updateMember } = useAuth()
  const navigate = useNavigate()
  const [showCancelConfirm, setShowCancelConfirm] = useState(false)
  const [cancelError, setCancelError] = useState('')
  const [cancelling, setCancelling] = useState(false)
  const [ticketOpen, setTicketOpen] = useState(false)
  const enteredFullscreenRef = useRef(false)
  const [mode, setMode] = useState<FlightModeSnapshot | null>(null)
  const [clockOffset, setClockOffset] = useState(0)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const activeRef = useRef(true)
  const memberRef = useRef(member)
  const updateMemberRef = useRef(updateMember)
  const initialLoadRef = useRef<ReturnType<typeof fetchFlightMode> | null>(null)

  useEffect(() => {
    memberRef.current = member
    updateMemberRef.current = updateMember
  }, [member, updateMember])

  const confirmCancel = () => {
    const booking = member.booking
    if (!booking || cancelling) return
    setCancelling(true)
    setCancelError('')
    void cancelBooking(booking.id).then((result) => {
      setCancelling(false)
      if (!result.ok) {
        setCancelError(result.message)
        return
      }
      void fetchMyBooking().then((mine) => {
        updateMember({ ...member, booking: mine.ok ? mine.data : null, draft: null })
      })
      setShowCancelConfirm(false)
    })
  }

  function refreshBooking() {
    void fetchMyBooking().then((result) => {
      if (activeRef.current && result.ok) {
        updateMemberRef.current({ ...memberRef.current, booking: result.data, draft: null })
      }
    })
  }

  function applyMode(result: Awaited<ReturnType<typeof fetchFlightMode>>) {
    if (!activeRef.current || !result.ok) return
    setMode(result.data)
    if (result.data) setClockOffset(Date.parse(result.data.serverNow) - Date.now())
    if (result.data?.status === 'arrived') refreshBooking()
  }

  useEffect(() => {
    activeRef.current = true
    initialLoadRef.current ??= fetchFlightMode()
    void initialLoadRef.current.then(applyMode)
    refreshBooking()
    const poll = window.setInterval(() => {
      void fetchFlightMode().then(applyMode)
      refreshBooking()
    }, 20_000)
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => {
      activeRef.current = false
      window.clearInterval(poll)
      window.clearInterval(tick)
    }
  }, [])

  useEffect(() => {
    if (!mode?.nextChangeAt) return
    const delay = Math.max(500, Date.parse(mode.nextChangeAt) - (Date.now() + clockOffset) + 400)
    const timer = window.setTimeout(() => {
      void fetchFlightMode().then(applyMode)
      refreshBooking()
    }, delay)
    return () => window.clearTimeout(timer)
  }, [mode?.nextChangeAt, clockOffset])

  const phase = mode && isFlightPhase(mode.status) ? mode.status : null
  const arrivedDismissed = phase === 'arrived' && mode ? readDismissedArrival() === mode.booking.id : false
  const bookedAgain = phase === 'arrived' && member.booking !== null && member.booking.id !== mode?.booking.id
  const showMode = Boolean(mode && phase && !(phase === 'arrived' && (arrivedDismissed || bookedAgain)))
  const booking = showMode && mode ? mode.booking : member.booking
  const arrived = showMode && phase === 'arrived'
  const serverNowMs = nowMs + clockOffset

  useEffect(() => {
    if (arrived && mode) markArrivalShowing(mode.booking.id)
  }, [arrived, mode])

  const operating = Boolean(phase && isOperatingPhase(phase) && showMode)
  const flightScreen = Boolean(phase && isFlightScreenPhase(phase) && showMode)

  const closeTicket = () => {
    setTicketOpen(false)
    enteredFullscreenRef.current = false
    try {
      screen.orientation?.unlock?.()
    } catch {
      // Orientation unlock is optional. Closing the overlay still restores the home ticket.
    }
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
  }

  const openTicket = () => {
    setTicketOpen(true)
    const root = document.documentElement
    void root.requestFullscreen?.().then(() => {
      enteredFullscreenRef.current = true
    }).catch(() => {})
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (orientation: 'landscape') => Promise<void>
    }
    void orientation.lock?.('landscape').catch(() => {})
  }

  useEffect(() => {
    if (!ticketOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeTicket()
    }
    const fitTicket = () => {
      const stage = document.querySelector('.ticket-expand__stage')
      const ticket = document.querySelector('.ticket-expand .ticket')
      if (!(stage instanceof HTMLElement) || !(ticket instanceof HTMLElement)) return
      ticket.style.transform = 'none'
      const scale = Math.min(stage.clientWidth / ticket.offsetWidth, stage.clientHeight / ticket.offsetHeight)
      ticket.style.transform = `scale(${scale})`
    }
    const onFullscreenChange = () => {
      if (document.fullscreenElement) enteredFullscreenRef.current = true
      fitTicket()
    }
    fitTicket()
    const frame = window.requestAnimationFrame(fitTicket)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', fitTicket)
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', fitTicket)
      document.removeEventListener('fullscreenchange', onFullscreenChange)
    }
  }, [ticketOpen])

  return (
    <main className={`screen home-screen screen-enter${flightScreen ? ' flight-mode-screen' : ''}`}>
      <section className="home-hero">
        <img
          alt="구름 위를 비행하는 여객기"
          src="https://images.unsplash.com/photo-1790771203297-99125193a73f?auto=format&fit=crop&w=1200&q=88"
        />
        <div className="home-hero__veil" />
        <header className="topbar home-hero__topbar">
          <div className="points-pill">
            <span>{Array.from(member.name)[0]}</span>
            <strong>0</strong>
            <small>POINTS</small>
          </div>
          <Wordmark initials light />
        </header>
        <div className="home-hero__welcome">
          <span className="overline">WELCOME BACK,</span>
          <div className="hero-name">Dream Airline</div>
        </div>
      </section>

      <section className="home-ticket-preview">
        <div className="section-label">
          <span>{booking ? (flightScreen ? 'IN FLIGHT' : arrived ? 'ARRIVED' : 'UPCOMING FLIGHT') : 'BOARDING PASS PREVIEW'}</span>
          <span>{booking ? '01' : '00'}</span>
        </div>
        <button
          aria-label="탑승권 크게 보기"
          className="home-ticket-open"
          onClick={openTicket}
          type="button"
        >
          <TicketCard booking={booking} compact />
        </button>
        {showMode && phase && booking && (
          <div className="flight-mode-panel">
            <span className="overline">{flightScreen ? 'FLIGHT MODE' : 'FLIGHT STATUS'}</span>
            <strong>{PHASE_LABEL[phase]}</strong>
            <p>{booking.flightNumber} · {booking.originCode} → {booking.destinationCode}</p>
            <div className="flight-mode-times">
              <div>
                <span>출발</span>
                <strong>{seoulDateTime(booking.departsAt)}</strong>
              </div>
              <div>
                <span>도착</span>
                <strong>{seoulDateTime(booking.arrivesAt)}</strong>
              </div>
            </div>
            <p>
              {phase === 'arrived'
                ? '도착'
                : `도착까지 ${remainingArrivalLabel(booking.arrivesAt, serverNowMs)}`}
            </p>
            <p>{phaseMessage(phase, booking, serverNowMs)}</p>
          </div>
        )}
        <div className="home-ticket-actions">
          {booking ? (
            !showCancelConfirm ? (
              <>
                {!operating && (
                  <ActionButton onClick={() => { window.scrollTo(0, 0); void navigate(ROUTES.booking) }}>
                    {arrived ? '항공편 예약하기' : '새로운 항공편 보기'}
                    <Icon name="arrow" />
                  </ActionButton>
                )}
                {operating && (
                  <>
                    <Link className="admin-link" to={ROUTES.cabinOrder}>기내 음식 주문</Link>
                    <Link className="admin-link" to={ROUTES.cabinCrew}>승무원 호출</Link>
                  </>
                )}
                {flightScreen && <Link className="admin-link" to={ROUTES.game}>게임하러 가기</Link>}
                {booking.cancellable ? (
                  <button
                    className="cancel-ticket-button"
                    onClick={() => setShowCancelConfirm(true)}
                    type="button"
                  >
                    티켓 취소하기
                  </button>
                ) : arrived ? null : (
                  <p className="flight-message">탑승이 시작되어 이 예약은 취소할 수 없습니다.</p>
                )}
              </>
            ) : (
              <div className="cancel-confirm">
                <div>
                  <span className="overline">CANCEL TICKET</span>
                  <strong>이 탑승권을 정말 취소할까요?</strong>
                  <p>취소하면 좌석은 다시 예약할 수 있고, 취소 기록은 남습니다.</p>
                  {cancelError && <p role="alert">{cancelError}</p>}
                </div>
                <div className="cancel-confirm__actions">
                  <button
                    onClick={() => setShowCancelConfirm(false)}
                    type="button"
                  >
                    유지하기
                  </button>
                  <button disabled={cancelling} onClick={confirmCancel} type="button">
                    예약 취소 확정
                  </button>
                </div>
              </div>
            )
          ) : (
            <ActionButton onClick={() => { window.scrollTo(0, 0); void navigate(ROUTES.booking) }}>
              항공편 예약하기
              <Icon name="arrow" />
            </ActionButton>
          )}
        </div>
      </section>
      <div className="photo-credit">
        Photo by Alexander Gluschenko on Unsplash
      </div>
      {ticketOpen && createPortal(
        <div
          aria-label="탑승권 가로 전체화면"
          aria-modal="true"
          className="ticket-expand"
          role="dialog"
        >
          <div className="ticket-expand__stage">
            <button
              className="ticket-expand__close"
              onClick={closeTicket}
              type="button"
            >
              닫기
            </button>
            <TicketCard booking={booking} compact />
          </div>
        </div>,
        document.body,
      )}
    </main>
  )
}
