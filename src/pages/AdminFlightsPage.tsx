import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Icon } from '@/components/ui/Icon'
import { Wordmark } from '@/components/ui/Wordmark'
import { ROUTES } from '@/constants/routes'
import { useMember } from '@/features/auth/useAuth'
import { fetchAdminBookings, fetchAdminEndedFlightDetail, fetchAdminEndedFlights } from '@/features/bookings/api'
import type { AdminBooking, AdminEndedFlight, AdminEndedFlightDetail } from '@/features/bookings/types'
import {
  deleteFlight,
  fetchAdminFlightModes,
  fetchAdminFlights,
  fetchAirports,
  saveFlight,
  setFlightOpen,
} from '@/features/flights/api'
import { PHASE_LABEL } from '@/features/flights/flightMode'
import type { FlightPhase } from '@/features/flights/types'
import { DEFAULT_LAYOUT, describeLayout, parseBlocks, parseMissing } from '@/features/flights/layout'
import { flightArrivalPreview, normalizeSeoulInput, seoulDateTime, seoulInput, shiftSeoulInput } from '@/features/flights/time'
import type { Airport, Flight, FlightInput } from '@/features/flights/types'
import { layoutSeatCount } from '@/features/flights/time'

type FormState = Omit<FlightInput, 'seatLayout'> & {
  firstRow: string
  rows: string
  blocks: string
  missing: string
}

const EMPTY_FORM: FormState = {
  flightNumber: '',
  origin: 'ICN',
  destination: 'NRT',
  boardingStarts: '',
  boardingEnds: '',
  departs: '',
  arrives: '',
  bookingOpen: true,
  firstRow: String(DEFAULT_LAYOUT.firstRow),
  rows: String(DEFAULT_LAYOUT.rows),
  blocks: DEFAULT_LAYOUT.blocks.join(','),
  missing: '',
}

const TIME_FIELDS = [
  ['boardingStarts', '탑승 시작'],
  ['boardingEnds', '탑승 종료'],
] as const

function formFromFlight(flight: Flight): FormState {
  return {
    flightNumber: flight.flightNumber,
    origin: flight.origin.code,
    destination: flight.destination.code,
    boardingStarts: seoulInput(flight.boardingStartsAt),
    boardingEnds: seoulInput(flight.boardingEndsAt),
    departs: seoulInput(flight.departsAt),
    arrives: seoulInput(flight.arrivesAt),
    bookingOpen: flight.bookingOpen,
    firstRow: String(flight.seatLayout.firstRow),
    rows: String(flight.seatLayout.rows),
    blocks: flight.seatLayout.blocks.join(','),
    missing: flight.seatLayout.missing.join(', '),
  }
}

export function AdminFlightsPage() {
  const member = useMember()
  const [destinations, setDestinations] = useState<Airport[]>([])
  const [flights, setFlights] = useState<Flight[]>([])
  const [flightModes, setFlightModes] = useState<Record<string, FlightPhase>>({})
  const [bookings, setBookings] = useState<AdminBooking[]>([])
  const [endedFlights, setEndedFlights] = useState<AdminEndedFlight[]>([])
  const [endedDetail, setEndedDetail] = useState<AdminEndedFlightDetail | null>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [listError, setListError] = useState('')
  const [deleteErrorId, setDeleteErrorId] = useState<string | null>(null)
  const [highlightId, setHighlightId] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const blocks = parseBlocks(form.blocks)
  const layout = {
    firstRow: Number(form.firstRow),
    rows: Number(form.rows),
    blocks: blocks ?? [],
    missing: parseMissing(form.missing),
  }
  const seatCount = blocks ? layoutSeatCount(layout) : 0

  async function load() {
    const result = await fetchAdminFlights()
    if (result.ok) setFlights(result.data)
    else setError(result.message)
    const modes = await fetchAdminFlightModes()
    if (modes.ok) setFlightModes(modes.data)
    const bookingResult = await fetchAdminBookings()
    if (bookingResult.ok) setBookings(bookingResult.data)
    const endedResult = await fetchAdminEndedFlights()
    if (endedResult.ok) setEndedFlights(endedResult.data)
  }

  useEffect(() => {
    if (member.role !== 'admin') return
    let cancelled = false
    void fetchAirports().then((result) => {
      if (!cancelled && result.ok) {
        setDestinations(result.data.filter((airport) => airport.role === 'destination'))
      }
    })
    void fetchAdminFlights().then((result) => {
      if (cancelled) return
      if (result.ok) setFlights(result.data)
      else setError(result.message)
    })
    void fetchAdminFlightModes().then((result) => {
      if (!cancelled && result.ok) setFlightModes(result.data)
    })
    void fetchAdminBookings().then((result) => {
      if (!cancelled && result.ok) setBookings(result.data)
    })
    void fetchAdminEndedFlights().then((result) => {
      if (!cancelled && result.ok) setEndedFlights(result.data)
    })
    return () => {
      cancelled = true
    }
  }, [member.role])

  if (member.role !== 'admin') {
    return (
      <main className="screen profile-screen admin-screen">
        <header className="topbar">
          <Wordmark />
          <span className="profile-screen__index">ADMIN</span>
        </header>
        <p className="flight-message" role="alert">관리자만 들어올 수 있습니다.</p>
        <Link className="admin-link" to={ROUTES.profile}>프로필로 돌아가기</Link>
      </main>
    )
  }

  const update = (patch: Partial<FormState>) => {
    setForm((current) => ({ ...current, ...patch }))
    setError('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    if (!blocks || seatCount === 0) {
      setError('좌석 배치를 다시 확인해 주세요. 예: 시작 열 8, 열 수 7, 좌석 AB,CD')
      return
    }
    const boardingStarts = normalizeSeoulInput(form.boardingStarts)
    const boardingEnds = normalizeSeoulInput(form.boardingEnds)
    const departs = shiftSeoulInput(boardingEnds, 5)
    const arrives = flightArrivalPreview(boardingStarts, boardingEnds)
    if (!boardingStarts || !boardingEnds || boardingEnds <= boardingStarts || !departs || !arrives || arrives <= departs) {
      setError('탑승 시작과 종료를 입력해 주세요. 탑승 종료는 탑승 시작보다 뒤여야 합니다.')
      return
    }
    setPending(true)
    setListError('')
    const result = await saveFlight(
      editingId,
      { ...form, origin: 'ICN', boardingStarts, boardingEnds, departs, arrives, seatLayout: layout },
      seatCount,
    )
    setPending(false)
    if (!result.ok) {
      setError(result.message)
      return
    }
    setMessage(`${result.data.flightNumber} 항공편을 ${editingId ? '수정' : '등록'}했습니다.`)
    setEditingId(null)
    setForm(EMPTY_FORM)
    setHighlightId(result.data.id)
    await load()
    window.requestAnimationFrame(() => {
      document.getElementById(`admin-flight-${result.data.id}`)?.scrollIntoView({ block: 'center' })
    })
  }

  async function toggleOpen(flight: Flight) {
    setPending(true)
    const result = await setFlightOpen(flight.id, !flight.bookingOpen)
    setPending(false)
    if (!result.ok) setError(result.message)
    else {
      setMessage(`${flight.flightNumber} 예약을 ${flight.bookingOpen ? '마감' : '재개'}했습니다.`)
      await load()
    }
  }

  async function remove(flight: { id: string; flightNumber: string }) {
    setPending(true)
    setListError('')
    setDeleteErrorId(null)
    const result = await deleteFlight(flight.id)
    setPending(false)
    setConfirmDelete(null)
    if (!result.ok) {
      setListError(result.message)
      setDeleteErrorId(flight.id)
      return
    }
    setMessage(`${flight.flightNumber} 항공편을 삭제했습니다.`)
    setError('')
    if (editingId === flight.id) {
      setEditingId(null)
      setForm(EMPTY_FORM)
    }
    if (endedDetail?.flight.id === flight.id) setEndedDetail(null)
    if (highlightId === flight.id) setHighlightId(null)
    await load()
  }

  return (
    <main className="screen profile-screen admin-screen screen-enter">
      <header className="topbar">
        <Wordmark />
        <span className="profile-screen__index">ADMIN</span>
      </header>

      <section className="admin-heading">
        <span className="overline">FLIGHT MANAGEMENT</span>
        <h1 className="section-title">항공편 관리</h1>
        <p>모든 시간은 한국 시간으로 입력하고 표시합니다. 이륙은 탑승 종료 5분 뒤, 도착은 이륙 뒤로 자동 저장됩니다.</p>
      </section>

      <form className="admin-form" onSubmit={(event) => void submit(event)}>
        <h2>{editingId ? '항공편 수정' : '항공편 등록'}</h2>
        <label>
          항공편 번호
          <input
            maxLength={6}
            onChange={(event) => update({ flightNumber: event.target.value.toUpperCase() })}
            placeholder="DA101"
            required
            value={form.flightNumber}
          />
        </label>
        <div className="admin-form__pair">
          <label>
            출발지
            <input readOnly value="Seoul · ICN" />
          </label>
          <label>
            도착지
            <select onChange={(event) => update({ destination: event.target.value })} value={form.destination}>
              {destinations.map((airport) => (
                <option key={airport.code} value={airport.code}>{airport.city} · {airport.code}</option>
              ))}
            </select>
          </label>
        </div>
        {TIME_FIELDS.map(([key, label]) => (
          <label key={key}>
            {label}
            <input
              onChange={(event) => update({ [key]: event.target.value })}
              required
              type="datetime-local"
              value={form[key]}
            />
          </label>
        ))}
        <p className="admin-form__seats">
          이륙 {shiftSeoulInput(normalizeSeoulInput(form.boardingEnds), 5) || '탑승 종료 후 자동'}
          {' · '}
          도착 {flightArrivalPreview(form.boardingStarts, form.boardingEnds) || '이륙 후 자동'}
        </p>
        <div className="admin-form__pair">
          <label>
            시작 열
            <input inputMode="numeric" max={99} min={1} onChange={(event) => update({ firstRow: event.target.value })} required type="number" value={form.firstRow} />
          </label>
          <label>
            열 수
            <input inputMode="numeric" max={60} min={1} onChange={(event) => update({ rows: event.target.value })} required type="number" value={form.rows} />
          </label>
        </div>
        <label>
          좌석 배치 (통로는 쉼표)
          <input onChange={(event) => update({ blocks: event.target.value })} placeholder="AB,CD" required value={form.blocks} />
        </label>
        <label>
          없는 좌석 (선택)
          <input onChange={(event) => update({ missing: event.target.value })} placeholder="08A, 14D" value={form.missing} />
        </label>
        <p className="admin-form__seats">좌석 수 <strong>{seatCount}</strong>석</p>
        <label className="admin-form__check">
          <input checked={form.bookingOpen} onChange={(event) => update({ bookingOpen: event.target.checked })} type="checkbox" />
          예약 가능
        </label>

        {error && <p className="flight-message flight-message--error" role="alert">{error}</p>}
        {message && !error && <p className="flight-message" role="status">{message}</p>}

        <div className="admin-form__actions">
          <button className="action-button action-button--dark" disabled={pending} type="submit">
            {editingId ? '수정 저장' : '항공편 등록'}
            <Icon name="arrow" />
          </button>
          {editingId && (
            <button className="admin-secondary" onClick={() => { setEditingId(null); setForm(EMPTY_FORM); setError('') }} type="button">
              수정 취소
            </button>
          )}
        </div>
      </form>

      <section className="admin-list">
        <div className="section-label">
          <span>REGISTERED FLIGHTS</span>
          <span>{String(flights.length).padStart(2, '0')}</span>
        </div>
        {message && !error && <p className="flight-message" role="status">{message}</p>}
        {listError && <p className="flight-message flight-message--error" role="alert">{listError}</p>}
        {flights.length === 0 && <p className="flight-message">등록된 항공편이 없습니다.</p>}
        {[...flights].sort((a, b) => Date.parse(a.departsAt) - Date.parse(b.departsAt)).map((flight) => (
          <article className={`admin-flight${highlightId === flight.id ? ' admin-flight--new' : ''}`} id={`admin-flight-${flight.id}`} key={flight.id}>
            <div className="admin-flight__head">
              <strong>{flight.flightNumber}</strong>
              <span>{flight.origin.code} → {flight.destination.code}</span>
              <span className={flight.bookable ? '' : 'flight-closed'}>
                {flight.bookable ? '예약 가능' : flight.bookingOpen ? '탑승 시작' : '예약 마감'}
              </span>
            </div>
            <p>운항 상태 {flightModes[flight.id] ? PHASE_LABEL[flightModes[flight.id]] : '확인 중'}</p>
            <p>이륙 {seoulDateTime(flight.departsAt)} · 도착 {seoulDateTime(flight.arrivesAt)}</p>
            <p>탑승 {seoulDateTime(flight.boardingStartsAt)} ~ {seoulDateTime(flight.boardingEndsAt)}</p>
            <p>{flight.seatCount}석 · {describeLayout(flight.seatLayout)}</p>
            {deleteErrorId === flight.id && listError && <p className="flight-message flight-message--error" role="alert">{listError}</p>}
            {confirmDelete === flight.id ? (
              <div className="cancel-confirm">
                <div>
                  <strong>{flight.flightNumber} 항공편을 삭제할까요?</strong>
                  <p>이 항공편의 예약, 주문, 호출 기록도 함께 삭제됩니다.</p>
                </div>
                <div className="cancel-confirm__actions">
                  <button onClick={() => setConfirmDelete(null)} type="button">유지하기</button>
                  <button disabled={pending} onClick={() => void remove(flight)} type="button">삭제 확정</button>
                </div>
              </div>
            ) : (
              <div className="admin-flight__actions">
                <button onClick={() => { setEditingId(flight.id); setForm(formFromFlight(flight)); setError(''); setMessage(''); window.scrollTo(0, 0) }} type="button">수정</button>
                <button disabled={pending} onClick={() => void toggleOpen(flight)} type="button">{flight.bookingOpen ? '예약 마감' : '예약 재개'}</button>
                <button onClick={() => { setConfirmDelete(flight.id); setListError(''); setDeleteErrorId(null) }} type="button">삭제</button>
              </div>
            )}
          </article>
        ))}
      </section>

      <section className="admin-list">
        <div className="section-label">
          <span>BOOKINGS</span>
          <span>{String(bookings.length).padStart(2, '0')}</span>
        </div>
        {bookings.length === 0 && <p className="flight-message">예약 기록이 없습니다.</p>}
        {bookings.map((booking) => (
          <article className="admin-flight" key={booking.id}>
            <div className="admin-flight__head">
              <strong>{booking.flightNumber}</strong>
              <span>{booking.seat}</span>
              <span className={booking.status === 'confirmed' ? '' : 'flight-closed'}>
                {booking.status === 'confirmed' ? '예약 완료' : '취소됨'}
              </span>
            </div>
            <p>{booking.memberName} · 학번 {booking.studentId}</p>
            <p>{booking.originCode} → {booking.destinationCode} · 탑승 {seoulDateTime(booking.boardingStartsAt)}</p>
          </article>
        ))}
      </section>

      <section className="admin-list">
        <div className="section-label">
          <span>ENDED FLIGHTS</span>
          <span>{String(endedFlights.length).padStart(2, '0')}</span>
        </div>
        {listError && <p className="flight-message flight-message--error" role="alert">{listError}</p>}
        {endedFlights.length === 0 && <p className="flight-message">종료된 항공편이 없습니다.</p>}
        {endedFlights.map((flight) => (
          <article className="admin-flight" key={flight.id}>
            <div className="admin-flight__head">
              <strong>{flight.flightNumber}</strong>
              <span>{flight.originCode} → {flight.destinationCode}</span>
              <span>도착 완료</span>
            </div>
            <p>이륙 {seoulDateTime(flight.departsAt)} · 도착 {seoulDateTime(flight.arrivesAt)}</p>
            <p>예약 {flight.bookingCount} · 도착 {flight.arrivedCount} · 취소 {flight.cancelledCount}</p>
            <p>주문 {flight.orderCount} · 호출 {flight.crewRequestCount}</p>
            {deleteErrorId === flight.id && listError && <p className="flight-message flight-message--error" role="alert">{listError}</p>}
            {confirmDelete === flight.id ? (
              <div className="cancel-confirm">
                <div>
                  <strong>{flight.flightNumber} 항공편 기록을 삭제할까요?</strong>
                  <p>이 항공편의 예약, 주문, 호출 기록도 함께 삭제됩니다.</p>
                </div>
                <div className="cancel-confirm__actions">
                  <button onClick={() => setConfirmDelete(null)} type="button">유지하기</button>
                  <button disabled={pending} onClick={() => void remove(flight)} type="button">삭제 확정</button>
                </div>
              </div>
            ) : (
              <div className="admin-flight__actions">
                <button
                  onClick={() => {
                    void fetchAdminEndedFlightDetail(flight.id).then((result) => {
                      if (result.ok) setEndedDetail(result.data)
                      else setListError(result.message)
                    })
                  }}
                  type="button"
                >
                  상세 보기
                </button>
                <button onClick={() => { setConfirmDelete(flight.id); setListError(''); setDeleteErrorId(null) }} type="button">삭제</button>
              </div>
            )}
          </article>
        ))}
      </section>

      {endedDetail && (
        <section className="admin-list">
          <div className="section-label">
            <span>{endedDetail.flight.flightNumber} DETAIL</span>
            <span>{String(endedDetail.bookings.length).padStart(2, '0')}</span>
          </div>
          {endedDetail.bookings.length === 0 && <p className="flight-message">이 항공편의 예약 기록이 없습니다.</p>}
          {endedDetail.bookings.map((booking) => (
            <article className="admin-flight" key={booking.id}>
              <div className="admin-flight__head">
                <strong>{booking.memberName}</strong>
                <span>{booking.seat}</span>
                <span className={booking.endReason === 'arrived' ? '' : 'flight-closed'}>
                  {booking.endReason === 'arrived' ? '도착 완료' : '취소됨'}
                </span>
              </div>
              <p>학번 {booking.studentId} · 예약 상태 {booking.status === 'confirmed' ? '예약 완료' : '취소됨'}</p>
              <p>음식 주문 {booking.orders.length}건</p>
              {booking.orders.map((order) => (
                <p key={order.id}>
                  {{ received: '주문 접수', preparing: '준비 중', completed: '완료', cancelled: '취소' }[order.status]} · {order.items.map((item) => `${item.menuName} ${item.quantity}`).join(', ') || '메뉴 없음'} · {order.totalWon.toLocaleString('ko-KR')}원
                </p>
              ))}
              <p>승무원 호출 {booking.crewRequests.length}건</p>
              {booking.crewRequests.map((request) => (
                <p key={request.id}>
                  {{ received: '요청 접수', in_progress: '처리 중', completed: '완료', cancelled: '취소' }[request.status]} · {{ water: '물 요청', blanket: '담요 요청', extra: '추가 요청', other: '기타 요청' }[request.kind]}{request.detail ? ` · ${request.detail}` : ''}
                </p>
              ))}
            </article>
          ))}
        </section>
      )}
    </main>
  )
}
