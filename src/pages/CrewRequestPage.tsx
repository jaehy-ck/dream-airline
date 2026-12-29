import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { ActionButton } from '@/components/ui/ActionButton'
import { Wordmark } from '@/components/ui/Wordmark'
import { ROUTES } from '@/constants/routes'
import {
  cancelCrewRequest,
  createCrewRequest,
  fetchCrewRequestBookings,
  fetchMyCrewRequests,
} from '@/features/cabin/api'
import type { CabinOrderBooking, CrewRequest, CrewRequestKind, CrewRequestStatus } from '@/features/cabin/types'
import { seoulDateTime } from '@/features/flights/time'

const KIND_LABEL: Record<CrewRequestKind, string> = {
  water: '물 요청',
  blanket: '담요 요청',
  extra: '추가 요청',
  other: '기타 요청',
}

const KIND_HELP: Record<CrewRequestKind, string> = {
  water: '물을 가져다 달라고 요청합니다.',
  blanket: '담요를 가져다 달라고 요청합니다.',
  extra: '추가 서비스를 요청합니다.',
  other: '필요한 내용을 직접 적어 주세요.',
}

const STATUS_LABEL: Record<CrewRequestStatus, string> = {
  received: '요청 접수',
  in_progress: '처리 중',
  completed: '완료',
  cancelled: '취소',
}

const KINDS = Object.keys(KIND_LABEL) as CrewRequestKind[]

function loadCrewData() {
  return Promise.all([fetchCrewRequestBookings(), fetchMyCrewRequests()])
}

export function CrewRequestPage() {
  const [bookings, setBookings] = useState<CabinOrderBooking[]>([])
  const [bookingId, setBookingId] = useState('')
  const [kind, setKind] = useState<CrewRequestKind | ''>('')
  const [detail, setDetail] = useState('')
  const [requests, setRequests] = useState<CrewRequest[]>([])
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)
  const activeRef = useRef(true)
  const initialLoadRef = useRef<ReturnType<typeof loadCrewData> | null>(null)

  const selected = bookings.find((booking) => booking.id === bookingId) ?? null
  const openRequest = requests.find((request) =>
    request.bookingId === bookingId && (request.status === 'received' || request.status === 'in_progress'),
  ) ?? null

  function applyLoad(
    bookingResult: Awaited<ReturnType<typeof fetchCrewRequestBookings>>,
    requestResult: Awaited<ReturnType<typeof fetchMyCrewRequests>>,
  ) {
    if (!activeRef.current) return
    if (bookingResult.ok) {
      setBookings(bookingResult.data)
      setBookingId((current) => current || bookingResult.data[0]?.id || '')
    } else setError(bookingResult.message)
    if (requestResult.ok) setRequests(requestResult.data)
    else setError(requestResult.message)
  }

  async function reload() {
    const [bookingResult, requestResult] = await loadCrewData()
    applyLoad(bookingResult, requestResult)
  }

  useEffect(() => {
    activeRef.current = true
    initialLoadRef.current ??= loadCrewData()
    void initialLoadRef.current.then(([bookingResult, requestResult]) => {
      applyLoad(bookingResult, requestResult)
    })
    return () => {
      activeRef.current = false
    }
  }, [])

  async function submit() {
    if (!bookingId || !kind || pending || openRequest) return
    setPending(true)
    setError('')
    setMessage('')
    const result = await createCrewRequest(bookingId, kind, kind === 'other' ? detail.trim() : '')
    setPending(false)
    if (!result.ok) {
      setError(result.message)
      await reload()
      return
    }
    setKind('')
    setDetail('')
    setMessage('요청이 접수되었습니다.')
    await reload()
  }

  async function cancel(request: CrewRequest) {
    setPending(true)
    setError('')
    setMessage('')
    const result = await cancelCrewRequest(request.id)
    setPending(false)
    if (!result.ok) setError(result.message)
    else {
      setMessage('요청을 취소했습니다.')
      await reload()
    }
  }

  return (
    <main className="screen profile-screen crew-request-screen screen-enter">
      <header className="topbar">
        <Wordmark />
        <span className="profile-screen__index">CABIN</span>
      </header>

      <section className="admin-heading">
        <span className="overline">CREW CALL</span>
        <h1 className="section-title">승무원 호출</h1>
        <p>요청할 예약을 고른 뒤 필요한 서비스를 보내 주세요. 음식 주문과는 별도로 처리됩니다.</p>
      </section>

      <section className="admin-list">
        <div className="section-label">
          <span>REQUEST BOOKING</span>
          <span>{String(bookings.length).padStart(2, '0')}</span>
        </div>
        {bookings.length === 0 && (
          <p className="flight-message">지금은 호출할 수 있는 예약이 없습니다. 탑승이 시작된 확정 예약에서만 요청할 수 있습니다.</p>
        )}
        {bookings.map((booking) => (
          <button
            className={booking.id === bookingId ? 'cabin-booking is-selected' : 'cabin-booking'}
            key={booking.id}
            onClick={() => setBookingId(booking.id)}
            type="button"
          >
            <strong>{booking.flightNumber} · {booking.origin} → {booking.destination}</strong>
            <span>좌석 {booking.seat}</span>
            <span>탑승 {seoulDateTime(booking.boardingStartsAt)} · 도착 {seoulDateTime(booking.arrivesAt)}</span>
          </button>
        ))}
        {selected && <p className="flight-message">선택한 예약: {selected.flightNumber} · 좌석 {selected.seat}</p>}
      </section>

      <section className="admin-list">
        <div className="section-label">
          <span>REQUEST</span>
          <span>{kind ? '01' : '00'}</span>
        </div>
        <div className="crew-kinds">
          {KINDS.map((item) => (
            <button
              className={kind === item ? 'crew-kind is-selected' : 'crew-kind'}
              key={item}
              onClick={() => {
                setKind(item)
                if (item !== 'other') setDetail('')
              }}
              type="button"
            >
              <strong>{KIND_LABEL[item]}</strong>
              <span>{KIND_HELP[item]}</span>
            </button>
          ))}
        </div>
        {kind === 'other' && (
          <label className="crew-detail">
            상세 내용
            <textarea
              maxLength={200}
              onChange={(event) => setDetail(event.target.value)}
              placeholder="필요한 내용을 적어 주세요."
              value={detail}
            />
          </label>
        )}
        {kind && selected && (
          <p className="flight-message">
            선택한 요청: {KIND_LABEL[kind]} · {selected.flightNumber} · 좌석 {selected.seat}
            {kind === 'other' && detail.trim() ? ` · ${detail.trim()}` : ''}
          </p>
        )}
        {openRequest && (
          <p className="flight-message">현재 요청 상태: {STATUS_LABEL[openRequest.status]} · {KIND_LABEL[openRequest.kind]}</p>
        )}
        {error && <p className="flight-message flight-message--error" role="alert">{error}</p>}
        {message && !error && <p className="flight-message" role="status">{message}</p>}
        <ActionButton disabled={pending || !selected || !kind || Boolean(openRequest)} onClick={() => void submit()}>
          요청 전송
        </ActionButton>
      </section>

      <section className="admin-list">
        <div className="section-label">
          <span>MY REQUESTS</span>
          <span>{String(requests.length).padStart(2, '0')}</span>
        </div>
        {requests.length === 0 && <p className="flight-message">요청 내역이 없습니다.</p>}
        {requests.map((request) => (
          <article className="admin-flight" key={request.id}>
            <div className="admin-flight__head">
              <strong>{request.flightNumber}</strong>
              <span>좌석 {request.seat}</span>
              <span>{STATUS_LABEL[request.status]}</span>
            </div>
            <p>{KIND_LABEL[request.kind]}{request.detail ? ` · ${request.detail}` : ''}</p>
            <p>요청 {request.id.slice(0, 8)} · {seoulDateTime(request.createdAt)}</p>
            {request.status === 'received' && (
              <button className="cancel-ticket-button" disabled={pending} onClick={() => void cancel(request)} type="button">
                요청 취소
              </button>
            )}
          </article>
        ))}
      </section>

      <Link className="admin-link" to={ROUTES.root}>홈으로 돌아가기</Link>
    </main>
  )
}
