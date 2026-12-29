import { ActionButton } from '@/components/ui/ActionButton'
import { Icon } from '@/components/ui/Icon'
import type { FlightSeat } from '@/features/bookings/types'
import { layoutLetters, layoutRows, seatLabel } from '@/features/flights/layout'
import { flightDuration, seoulTime } from '@/features/flights/time'
import type { Flight } from '@/features/flights/types'

export function SeatStep({
  flight,
  seats,
  selectedSeat,
  loading,
  error,
  confirming,
  onSeatChange,
  onConfirm,
}: {
  flight: Flight
  seats: FlightSeat[]
  selectedSeat: string | null
  loading: boolean
  error: string
  confirming: boolean
  onSeatChange: (seat: string) => void
  onConfirm: () => void
}) {
  const letters = layoutLetters(flight.seatLayout)
  const rows = layoutRows(flight.seatLayout)
  const taken = new Set(seats.filter((seat) => seat.status === 'booked').map((seat) => seat.label))
  const present = new Set(seats.map((seat) => seat.label))
  const aisleBefore = new Set<string>()
  let seen = 0
  for (const block of flight.seatLayout.blocks) {
    if (seen > 0) aisleBefore.add(block[0])
    seen += block.length
  }

  return (
    <div className="seat-step step-enter">
      <div className="booking-heading seat-step__heading">
        <span className="overline">CHOOSE YOUR SEAT</span>
        <div className="section-title">나만의 자리를 선택하세요.</div>
        <div className="flight-route-mini">
          <strong>{flight.origin.code}</strong>
          <span>
            <Icon name="plane" size={16} />
          </span>
          <strong>{flight.destination.code}</strong>
          <small>{flightDuration(flight.departsAt, flight.arrivesAt)} · {seoulTime(flight.departsAt)} 출발</small>
        </div>
      </div>

      <div className="seat-layout">
        <div className="aircraft-nose">
          <Icon name="plane" size={23} />
          <span>{flight.flightNumber}</span>
        </div>
        <div className="seat-legend">
          <span>
            <i className="seat-swatch" /> 예약 가능
          </span>
          <span>
            <i className="seat-swatch seat-swatch--selected" /> 선택됨
          </span>
          <span>
            <i className="seat-swatch seat-swatch--occupied" /> 예약 완료
          </span>
        </div>
        {loading && <p className="flight-message">좌석을 불러오고 있습니다.</p>}
        {error && <p className="flight-message flight-message--error" role="alert">{error}</p>}
        {!loading && (
          <div className="cabin" style={{ ['--seat-cols' as string]: letters.length }}>
            <div className="cabin__labels">
              {letters.map((column) => (
                <span key={column} className={aisleBefore.has(column) ? 'has-aisle' : ''}>
                  {column}
                </span>
              ))}
            </div>
            {rows.map((row) => (
              <div className="seat-row" key={row}>
                <small>{String(row).padStart(2, '0')}</small>
                {letters.map((column) => {
                  const seat = seatLabel(row, column)
                  const missing = !present.has(seat)
                  const isOccupied = taken.has(seat)
                  const isSelected = selectedSeat === seat
                  return (
                    <button
                      aria-label={`${seat} 좌석 ${
                        missing ? '없음' : isOccupied ? '예약 완료' : isSelected ? '선택됨' : '예약 가능'
                      }`}
                      className={`seat ${missing ? 'is-missing' : ''} ${isOccupied ? 'is-occupied' : ''} ${
                        isSelected ? 'is-selected' : ''
                      } ${aisleBefore.has(column) ? 'has-aisle' : ''}`}
                      disabled={missing || isOccupied || confirming}
                      key={seat}
                      onClick={() => onSeatChange(seat)}
                      type="button"
                    >
                      <span>{missing ? '' : seat}</span>
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="seat-confirm">
        <div>
          <span>SELECTED SEAT</span>
          <strong>{selectedSeat ?? '—'}</strong>
        </div>
        <ActionButton disabled={!selectedSeat || confirming || loading} onClick={onConfirm}>
          {confirming ? '예약 확인 중' : '예약 확정'}
          <Icon name="arrow" />
        </ActionButton>
      </div>
    </div>
  )
}
