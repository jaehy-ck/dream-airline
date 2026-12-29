export type BookingStep = 1 | 2 | 3

export type BookingStatus = 'confirmed' | 'cancelled'

export type Booking = {
  id: string
  seat: string
  status: BookingStatus
  cancellable: boolean
  flightId: string
  flightNumber: string
  originCode: string
  originCity: string
  destinationCode: string
  destinationCity: string
  departureDate: string
  boardingStartsAt: string
  boardingEndsAt: string
  departsAt: string
  arrivesAt: string
}

export type AdminBooking = Booking & {
  studentId: string
  memberName: string
}

export type BookingEndReason = 'arrived' | 'cancelled'

export type EndedOrder = {
  id: string
  bookingId: string
  flightId: string
  seat: string
  status: 'received' | 'preparing' | 'completed' | 'cancelled'
  totalWon: number
  createdAt: string
  flightNumber: string
  items: { menuName: string; quantity: number; lineTotalWon: number }[]
}

export type EndedCrewRequest = {
  id: string
  bookingId: string
  flightId: string
  seat: string
  kind: 'water' | 'blanket' | 'extra' | 'other'
  detail: string
  status: 'received' | 'in_progress' | 'completed' | 'cancelled'
  createdAt: string
  flightNumber: string
}

export type EndedBooking = Booking & {
  endReason: BookingEndReason
  orders: EndedOrder[]
  crewRequests: EndedCrewRequest[]
}

export type AdminEndedBooking = EndedBooking & {
  studentId: string
  memberName: string
}

export type AdminEndedFlight = {
  id: string
  flightNumber: string
  originCode: string
  destinationCode: string
  departsAt: string
  arrivesAt: string
  bookingCount: number
  arrivedCount: number
  cancelledCount: number
  orderCount: number
  crewRequestCount: number
}

export type AdminEndedFlightDetail = {
  flight: AdminEndedFlight
  bookings: AdminEndedBooking[]
}

export type SeatState = 'available' | 'booked'

export type FlightSeat = {
  label: string
  rowNumber: number
  columnLetter: string
  status: SeatState
}

/** Kept so older local trip data can still be read without becoming the booking source. */
export type BookingDraft = {
  step: BookingStep
  destinationCode: string
  seat: string | null
}
