export type Destination = {
  country: string
  city: string
  code: string
  duration: string
  distance: string
  date: string
  coordinates: string
}

export type Airport = {
  code: string
  city: string
  country: string
  role: 'origin' | 'destination'
}

/** The only departure airport. */
export const ORIGIN_CODE = 'ICN'

export type SeatLayout = {
  firstRow: number
  rows: number
  /** Seat letters grouped by aisle, e.g. ['AB', 'CD']. */
  blocks: string[]
  /** Positions without a seat, e.g. ['08A']. */
  missing: string[]
}

export type Flight = {
  id: string
  flightNumber: string
  origin: Airport
  destination: Airport
  departureDate: string
  boardingStartsAt: string
  boardingEndsAt: string
  departsAt: string
  arrivesAt: string
  seatLayout: SeatLayout
  seatCount: number
  bookingOpen: boolean
  bookable: boolean
}

export type FlightPhase = 'scheduled' | 'boarding' | 'takeoff' | 'in_flight' | 'landing' | 'arrived'

export type TimeBand = '' | 'morning' | 'afternoon' | 'evening'

export type FlightSearch = {
  origin: string
  destination: string
  date: string
  band: TimeBand
}

/** Admin form values. Times are Korean wall time, 'YYYY-MM-DDTHH:MM'. */
export type FlightInput = {
  flightNumber: string
  origin: string
  destination: string
  boardingStarts: string
  boardingEnds: string
  departs: string
  arrives: string
  seatLayout: SeatLayout
  bookingOpen: boolean
}
