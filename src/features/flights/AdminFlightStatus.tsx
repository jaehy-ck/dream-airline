import { useEffect, useState } from 'react'
import { fetchAdminBookings } from '@/features/bookings/api'
import { fetchAdminFlights, fetchAdminServerNow } from '@/features/flights/api'
import type { Flight } from '@/features/flights/types'

function remainingLabel(targetIso: string, nowMs: number, doneLabel: string) {
  const diff = Date.parse(targetIso) - nowMs
  if (diff <= 0) return doneLabel
  const minutes = Math.ceil(diff / 60_000)
  const days = Math.floor(minutes / (60 * 24))
  const hours = Math.floor((minutes % (60 * 24)) / 60)
  const rest = minutes % 60
  if (days > 0) return `${days}일 ${hours}시간 ${rest}분`
  if (hours > 0) return `${hours}시간 ${rest}분`
  return `${rest}분`
}

function upcomingFlights(flights: Flight[], nowMs: number) {
  return flights
    .filter((flight) => Date.parse(flight.arrivesAt) > nowMs)
    .sort((a, b) => Date.parse(a.departsAt) - Date.parse(b.departsAt))
}

export function AdminFlightStatus() {
  const [flights, setFlights] = useState<Flight[]>([])
  const [bookingCounts, setBookingCounts] = useState<Record<string, number>>({})
  const [clockOffset, setClockOffset] = useState(0)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const load = () => {
      void Promise.all([fetchAdminFlights(), fetchAdminBookings(), fetchAdminServerNow()]).then(
        ([flightResult, bookingResult, clockResult]) => {
          if (!active) return
          if (!flightResult.ok) {
            setError(flightResult.message)
            return
          }
          if (!bookingResult.ok) {
            setError(bookingResult.message)
            return
          }
          setFlights(flightResult.data)
          const counts: Record<string, number> = {}
          for (const booking of bookingResult.data) {
            if (booking.status !== 'confirmed') continue
            counts[booking.flightId] = (counts[booking.flightId] ?? 0) + 1
          }
          setBookingCounts(counts)
          if (clockResult.ok && clockResult.data) {
            setClockOffset(Date.parse(clockResult.data) - Date.now())
          }
          setError('')
        },
      )
    }
    load()
    const refresh = window.setInterval(load, 5000)
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => {
      active = false
      window.clearInterval(refresh)
      window.clearInterval(tick)
    }
  }, [])

  const serverNowMs = nowMs + clockOffset
  const upcoming = upcomingFlights(flights, serverNowMs)
  const closest = upcoming[0] ?? null
  const nextFlight = upcoming[1] ?? null
  const booked = closest ? bookingCounts[closest.id] ?? 0 : 0

  return (
    <section className="admin-flight-status" aria-label="항공편 남은 시간">
      <div className="section-label">
        <span>운항 현황</span>
        <span>{closest ? closest.flightNumber : '--'}</span>
      </div>
      {error && <p className="flight-message flight-message--error" role="alert">{error}</p>}
      {!error && !closest && <p className="flight-message">남은 항공편이 없습니다.</p>}
      {closest && (
        <>
          <p className="admin-flight-status__flight">
            {closest.flightNumber} · {closest.origin.code} → {closest.destination.code}
          </p>
          <div className="admin-flight-status__grid">
            <article>
              <small>이륙까지</small>
              <strong>{remainingLabel(closest.departsAt, serverNowMs, '이륙함')}</strong>
            </article>
            <article>
              <small>착륙까지</small>
              <strong>{remainingLabel(closest.arrivesAt, serverNowMs, '착륙함')}</strong>
            </article>
            <article>
              <small>다음 표까지</small>
              <strong>
                {nextFlight
                  ? remainingLabel(nextFlight.departsAt, serverNowMs, '이륙함')
                  : '다음 표 없음'}
              </strong>
            </article>
            <article>
              <small>가장 가까운 표 예약</small>
              <strong>{booked}명</strong>
            </article>
          </div>
        </>
      )}
    </section>
  )
}
