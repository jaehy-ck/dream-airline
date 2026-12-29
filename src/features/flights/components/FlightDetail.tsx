import { ActionButton } from '@/components/ui/ActionButton'
import { Icon } from '@/components/ui/Icon'
import { describeLayout } from '@/features/flights/layout'
import { flightDuration, seoulDateTime, seoulTime } from '@/features/flights/time'
import type { Flight } from '@/features/flights/types'

export function FlightDetail({
  flight,
  blockedReason,
  onBook,
}: {
  flight: Flight
  blockedReason: string
  onBook: () => void
}) {
  const rows: Array<[string, string]> = [
    ['출발 날짜', flight.departureDate],
    ['탑승 시작', seoulDateTime(flight.boardingStartsAt)],
    ['탑승 종료', seoulDateTime(flight.boardingEndsAt)],
    ['이륙', seoulDateTime(flight.departsAt)],
    ['도착', seoulDateTime(flight.arrivesAt)],
    ['좌석', `${flight.seatCount}석 · ${describeLayout(flight.seatLayout)}`],
  ]

  return (
    <div className="seat-step step-enter flight-detail">
      <div className="booking-heading seat-step__heading">
        <span className="overline">FLIGHT {flight.flightNumber}</span>
        <div className="section-title">
          {flight.origin.city}에서 {flight.destination.city}까지.
        </div>
        <div className="flight-route-mini">
          <strong>{flight.origin.code}</strong>
          <span>
            <Icon name="plane" size={16} />
          </span>
          <strong>{flight.destination.code}</strong>
          <small>{flightDuration(flight.departsAt, flight.arrivesAt)} · {seoulTime(flight.departsAt)} 출발</small>
        </div>
      </div>

      <dl className="flight-detail__list">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      <p className={`flight-status ${flight.bookable ? '' : 'flight-status--closed'}`} role="status">
        {flight.bookable ? '예약 가능' : flight.bookingOpen ? '탑승이 시작되어 예약이 마감되었습니다.' : '예약 마감'}
      </p>
      <p className="flight-detail__note">모든 시간은 한국 시간입니다.</p>
      {blockedReason && <p className="flight-message flight-message--error" role="alert">{blockedReason}</p>}
      {flight.bookable && !blockedReason && (
        <ActionButton className="booking-cta" onClick={onBook}>
          예약하기
          <Icon name="arrow" />
        </ActionButton>
      )}
    </div>
  )
}
