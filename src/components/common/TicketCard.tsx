import { Icon } from '@/components/ui/Icon'
import { Wordmark } from '@/components/ui/Wordmark'
import type { Booking } from '@/features/bookings/types'
import { seoulDate, seoulTime } from '@/features/flights/time'

function DotMap() {
  const dots = [
    [24, 24],
    [31, 21],
    [38, 27],
    [46, 24],
    [55, 30],
    [65, 25],
    [72, 31],
    [18, 37],
    [26, 35],
    [34, 41],
    [42, 37],
    [51, 43],
    [60, 38],
    [69, 44],
    [78, 39],
    [83, 48],
    [27, 50],
    [36, 47],
    [45, 53],
    [55, 51],
    [64, 56],
    [72, 52],
    [35, 61],
    [45, 64],
    [55, 60],
    [65, 66],
    [76, 62],
    [49, 74],
    [60, 72],
    [72, 76],
  ]

  return (
    <svg className="dot-map" viewBox="0 0 100 100" aria-hidden="true">
      {dots.map(([x, y], index) => (
        <circle cx={x} cy={y} key={`${x}-${y}`} r={index % 4 === 0 ? 1.5 : 1} />
      ))}
      <path d="M22 58 Q50 18 78 50" />
      <circle className="dot-map__origin" cx="22" cy="58" r="2.5" />
      <circle className="dot-map__destination" cx="78" cy="50" r="3.5" />
    </svg>
  )
}

function Barcode() {
  return (
    <div className="barcode" aria-hidden="true">
      {Array.from({ length: 34 }, (_, index) => (
        <span key={index} className={index % 5 === 0 ? 'barcode__wide' : ''} />
      ))}
    </div>
  )
}

export function TicketCard({
  booking,
  compact = false,
}: {
  booking: Booking | null
  compact?: boolean
}) {
  return (
    <div className={`ticket ${compact ? 'ticket--compact' : ''}`}>
      <div className="ticket__main">
        <div className="ticket__topline">
          <Wordmark light />
          <span>{booking ? booking.flightNumber : 'BOARDING PASS'}</span>
        </div>

        <div className="ticket__route">
          <div>
            <span className="ticket__eyebrow">FROM</span>
            <strong>{booking?.originCode ?? '—'}</strong>
            <span>{booking?.originCity ?? '출발지 없음'}</span>
          </div>
          <div className="ticket__flight-path">
            <span />
            <Icon name="plane" size={19} />
            <span />
          </div>
          <div className="ticket__route-end">
            <span className="ticket__eyebrow">TO</span>
            <strong>{booking?.destinationCode ?? '—'}</strong>
            <span>{booking?.destinationCity ?? '목적지 없음'}</span>
          </div>
        </div>

        <div className="ticket__map-wrap">
          <DotMap />
          <span className="ticket__map-label ticket__map-label--from">
            {booking?.originCity.toUpperCase() ?? 'SEOUL'}
          </span>
          <span className="ticket__map-label ticket__map-label--to">
            {booking?.destinationCity.toUpperCase() ?? 'NO DESTINATION'}
          </span>
        </div>

        <div className="ticket__times">
          <div>
            <span>탑승</span>
            <strong>
              {booking
                ? `${seoulTime(booking.boardingStartsAt)}–${seoulTime(booking.boardingEndsAt)}`
                : '—'}
            </strong>
          </div>
          <div>
            <span>이륙</span>
            <strong>{booking ? seoulTime(booking.departsAt) : '—'}</strong>
          </div>
          <div>
            <span>착륙</span>
            <strong>{booking ? seoulTime(booking.arrivesAt) : '—'}</strong>
          </div>
        </div>

        <div className="ticket__details">
          <div>
            <span>SEAT</span>
            <strong>{booking?.seat ?? '—'}</strong>
          </div>
          <div>
            <span>BOARDING</span>
            <strong>{booking ? seoulTime(booking.boardingStartsAt) : '—'}</strong>
          </div>
          <div>
            <span>DEPARTS</span>
            <strong>{booking ? seoulTime(booking.departsAt) : '—'}</strong>
          </div>
        </div>
        <div className="ticket__details ticket__details--extra">
          <div>
            <span>ARRIVES</span>
            <strong>{booking ? seoulTime(booking.arrivesAt) : '—'}</strong>
          </div>
          <div>
            <span>STATUS</span>
            <strong>{booking ? (booking.status === 'confirmed' ? '예약 완료' : '취소됨') : '—'}</strong>
          </div>
        </div>
      </div>

      <div className="ticket__tear">
        <span />
        <span />
      </div>

      <div className="ticket__stub">
        <div>
          <span className="ticket__eyebrow">DATE</span>
          <strong>{booking ? seoulDate(booking.boardingStartsAt) : '— — —'}</strong>
          <small>{booking ? `SEAT ${booking.seat} · ${booking.flightNumber}` : 'SEAT — · GATE —'}</small>
        </div>
        <Barcode />
      </div>
    </div>
  )
}
