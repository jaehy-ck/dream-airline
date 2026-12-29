import { Icon } from '@/components/ui/Icon'
import { flightDuration, seoulTime } from '@/features/flights/time'
import { ORIGIN_CODE, type Flight } from '@/features/flights/types'

export function DestinationStep({
  flights,
  loading,
  error,
  onOpen,
}: {
  flights: Flight[]
  loading: boolean
  error: string
  onOpen: (flight: Flight) => void
}) {
  return (
    <div className="destination-step step-enter">
      <div className="earth-stage">
        <img
          alt="밤의 지구를 우주에서 바라본 모습"
          src="https://images.unsplash.com/photo-1634176866089-b633f4aec882?auto=format&fit=crop&w=1200&q=88"
        />
        <div className="earth-stage__shade" />
        <div className="map-origin">
          <span />
          <small>SEOUL · {ORIGIN_CODE}</small>
        </div>
        <div className="earth-credit">Photo by Anirudh on Unsplash</div>
      </div>

      <div className="destination-panel">
        <div className="booking-heading">
          <span className="overline">SELECT FLIGHT</span>
          <div className="title-row">
            <div className="section-title">항공편을 선택해 주세요.</div>
            <span>{flights.length} FLIGHTS</span>
          </div>
        </div>

        {error && <p className="flight-message" role="alert">{error}</p>}
        {loading && <p className="flight-message">항공편을 불러오고 있습니다.</p>}
        {!loading && !error && flights.length === 0 && (
          <p className="flight-message">지금 선택할 수 있는 항공편이 없습니다.</p>
        )}

        <div className="destination-list">
          {flights.map((flight, index) => (
            <div className="destination-card" key={flight.id}>
              <button className="destination-card__choice" onClick={() => onOpen(flight)} type="button">
                <span className="destination-card__index">{String(index + 1).padStart(2, '0')}</span>
                <span className="destination-card__place">
                  <small>{flight.flightNumber} · {flight.departureDate}</small>
                  <strong>{flight.origin.code} → {flight.destination.code}</strong>
                </span>
                <span className="destination-card__meta">
                  <small className={flight.bookable ? '' : 'flight-closed'}>{flight.bookable ? '예약 가능' : '예약 마감'}</small>
                  <strong>{seoulTime(flight.departsAt)} · {flightDuration(flight.departsAt, flight.arrivesAt)}</strong>
                </span>
              </button>
              <button className="destination-card__book" onClick={() => onOpen(flight)} type="button">
                선택
                <Icon name="arrow" size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
