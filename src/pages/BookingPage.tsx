import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { DestinationStep } from '@/features/bookings/components/DestinationStep'
import { CompleteStep } from '@/features/bookings/components/CompleteStep'
import { Progress } from '@/features/bookings/components/Progress'
import { SeatStep } from '@/features/bookings/components/SeatStep'
import { confirmBooking, fetchFlightSeats, fetchMyBooking } from '@/features/bookings/api'
import type { Booking, BookingStep, FlightSeat } from '@/features/bookings/types'
import { fetchFlight, searchFlights } from '@/features/flights/api'
import { FlightDetail } from '@/features/flights/components/FlightDetail'
import { ORIGIN_CODE, type Flight, type FlightSearch } from '@/features/flights/types'
import { Icon } from '@/components/ui/Icon'
import { Wordmark } from '@/components/ui/Wordmark'
import { ROUTES } from '@/constants/routes'
import { useAuth, useMember } from '@/features/auth/useAuth'

const ALL_FLIGHTS: FlightSearch = { origin: ORIGIN_CODE, destination: '', date: '', band: '' }

export function BookingPage() {
  const navigate = useNavigate()
  const member = useMember()
  const { updateMember } = useAuth()
  const [flights, setFlights] = useState<Flight[]>([])
  const [flight, setFlight] = useState<Flight | null>(null)
  const [seats, setSeats] = useState<FlightSeat[]>([])
  const [selectedSeat, setSelectedSeat] = useState<string | null>(null)
  const [booking, setBooking] = useState<Booking | null>(null)
  const [step, setStep] = useState<'search' | 'detail' | 'seats' | 'complete'>('search')
  const [loading, setLoading] = useState(true)
  const [seatLoading, setSeatLoading] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const [seatError, setSeatError] = useState('')

  useEffect(() => {
    let cancelled = false
    const load = () => {
      void searchFlights(ALL_FLIGHTS).then((result) => {
        if (cancelled) return
        setLoading(false)
        if (result.ok) {
          setFlights(result.data)
          setError('')
        } else {
          setFlights([])
          setError(result.message)
        }
      })
    }
    load()
    const timer = window.setInterval(load, 5000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [])

  const progress: BookingStep = step === 'complete' ? 3 : step === 'search' ? 1 : 2
  const lightTopbar = step !== 'search'

  const goBack = () => {
    window.scrollTo(0, 0)
    if (step === 'complete') {
      void navigate(ROUTES.root)
      return
    }
    if (step === 'seats') {
      setStep('detail')
      setSelectedSeat(null)
      setSeatError('')
      return
    }
    if (step === 'detail') {
      setFlight(null)
      setStep('search')
      return
    }
    void navigate(ROUTES.root)
  }

  const openFlight = (selected: Flight) => {
    window.scrollTo(0, 0)
    setFlight(selected)
    setStep('detail')
    void fetchFlight(selected.id).then((result) => {
      if (result.ok) setFlight(result.data)
    })
  }

  const openSeats = () => {
    if (!flight) return
    window.scrollTo(0, 0)
    setStep('seats')
    setSeatLoading(true)
    setSeatError('')
    setSelectedSeat(null)
    void fetchFlightSeats(flight.id).then((result) => {
      setSeatLoading(false)
      if (!result.ok) {
        setSeatError(result.message)
        return
      }
      setFlight(result.data.flight)
      setSeats(result.data.seats)
      if (!result.data.flight.bookable) setSeatError('이 항공편은 예약이 마감되었습니다.')
    })
  }

  const submitSeat = () => {
    if (!flight || !selectedSeat || confirming) return
    setConfirming(true)
    setSeatError('')
    void confirmBooking(flight.id, selectedSeat).then((result) => {
      setConfirming(false)
      if (!result.ok) {
        setSeatError(result.message)
        void fetchFlightSeats(flight.id).then((fresh) => {
          if (fresh.ok) setSeats(fresh.data.seats)
        })
        if (result.code === 'seat_taken') setSelectedSeat(null)
        return
      }
      setBooking(result.data)
      void fetchMyBooking().then((mine) => {
        if (mine.ok) updateMember({ ...member, booking: mine.data, draft: null })
      })
      setStep('complete')
      window.scrollTo(0, 0)
    })
  }

  return (
    <main className={`screen booking-screen booking-screen--step-${progress}`}>
      <header className="booking-topbar">
        <button aria-label="뒤로 가기" className="back-button" onClick={goBack} type="button">
          <Icon name="back" />
        </button>
        <Wordmark light={!lightTopbar} />
        <Progress step={progress} />
      </header>

      {step === 'complete' && booking ? (
        <CompleteStep
          booking={booking}
          memberName={member.name}
          onHome={() => { void navigate(ROUTES.root) }}
          onIssued={() => undefined}
        />
      ) : step === 'seats' && flight ? (
        <SeatStep
          confirming={confirming}
          error={seatError}
          flight={flight}
          loading={seatLoading}
          onConfirm={submitSeat}
          onSeatChange={setSelectedSeat}
          seats={seats}
          selectedSeat={selectedSeat}
        />
      ) : step === 'detail' && flight ? (
        <FlightDetail blockedReason="" flight={flight} onBook={openSeats} />
      ) : (
        <DestinationStep
          error={error}
          flights={flights}
          loading={loading}
          onOpen={openFlight}
        />
      )}
    </main>
  )
}
