import type {
  AdminBooking,
  AdminEndedBooking,
  AdminEndedFlight,
  AdminEndedFlightDetail,
  Booking,
  BookingEndReason,
  EndedBooking,
  EndedCrewRequest,
  EndedOrder,
  FlightSeat,
} from '@/features/bookings/types'
import type { Flight } from '@/features/flights/types'

type ApiFlight = {
  id: string
  flight_number: string
  origin: { code: string; city: string }
  destination: { code: string; city: string }
  departure_date: string
  boarding_starts_at: string
  boarding_ends_at: string
  departs_at: string
  arrives_at: string
  seat_layout: Flight['seatLayout']
  seat_count: number
  booking_open: boolean
  bookable: boolean
}

type ApiBooking = {
  id: string
  status: Booking['status']
  seat_label: string
  cancellable: boolean
  flight: ApiFlight
  student_id?: string
  member_name?: string
  end_reason?: BookingEndReason
  orders?: ApiEndedOrder[]
  crew_requests?: ApiEndedCrewRequest[]
}

type ApiEndedOrder = {
  id: string
  booking_id: string
  flight_id: string
  seat_label: string
  status: EndedOrder['status']
  total_won: number
  created_at: string
  flight_number: string
  items?: { menu_name: string; quantity: number; line_total_won: number }[]
}

type ApiEndedCrewRequest = {
  id: string
  booking_id: string
  flight_id: string
  seat_label: string
  kind: EndedCrewRequest['kind']
  detail: string
  status: EndedCrewRequest['status']
  created_at: string
  flight_number: string
}

type ApiEndedFlight = ApiFlight & {
  booking_count?: number
  arrived_count?: number
  cancelled_count?: number
  order_count?: number
  crew_request_count?: number
}

type ApiSeat = {
  label: string
  row_number: number
  column_letter: string
  status: FlightSeat['status']
}

type ApiPayload = {
  ok: boolean
  code: string
  booking?: ApiBooking | null
  bookings?: ApiBooking[]
  flight?: ApiFlight | ApiEndedFlight
  flights?: ApiEndedFlight[]
  seats?: ApiSeat[]
  server_now?: string
  flight_mode?: {
    status: string
    next_change_at: string | null
    booking: ApiBooking
  } | null
}

export type BookingResult<T> = { ok: true; data: T } | { ok: false; code: string; message: string }

const MESSAGES: Record<string, string> = {
  signed_out: '로그인이 만료되었습니다. 다시 로그인해 주세요.',
  forbidden: '이 예약 정보를 볼 수 없습니다.',
  flight_not_found: '항공편을 찾을 수 없습니다. 목록을 새로 불러와 주세요.',
  booking_closed: '이 항공편은 예약이 마감되었습니다.',
  already_booked: '이미 예약된 항공편이 있습니다. 기존 예약을 취소한 뒤 다시 시도해 주세요.',
  seat_not_found: '선택할 수 없는 좌석입니다.',
  seat_taken: '이미 예약된 좌석입니다. 다른 좌석을 선택해 주세요.',
  booking_not_found: '예약을 찾을 수 없습니다.',
  cancel_closed: '탑승이 시작되었거나 운항이 끝난 항공편은 취소할 수 없습니다.',
  flight_not_ended: '아직 도착하지 않은 항공편입니다.',
  network: '네트워크 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.',
}

export const bookingErrorMessage = (code: string) =>
  MESSAGES[code] ?? '데이터베이스에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.'

function toFlight(flight: ApiFlight): Flight {
  return {
    id: flight.id,
    flightNumber: flight.flight_number,
    origin: { code: flight.origin.code, city: flight.origin.city, country: '', role: 'origin' },
    destination: { code: flight.destination.code, city: flight.destination.city, country: '', role: 'destination' },
    departureDate: flight.departure_date,
    boardingStartsAt: flight.boarding_starts_at,
    boardingEndsAt: flight.boarding_ends_at,
    departsAt: flight.departs_at,
    arrivesAt: flight.arrives_at,
    seatLayout: {
      firstRow: flight.seat_layout.firstRow,
      rows: flight.seat_layout.rows,
      blocks: flight.seat_layout.blocks,
      missing: flight.seat_layout.missing ?? [],
    },
    seatCount: flight.seat_count,
    bookingOpen: flight.booking_open,
    bookable: flight.bookable,
  }
}

function toEndedOrder(order: ApiEndedOrder): EndedOrder {
  return {
    id: order.id,
    bookingId: order.booking_id,
    flightId: order.flight_id,
    seat: order.seat_label,
    status: order.status,
    totalWon: order.total_won,
    createdAt: order.created_at,
    flightNumber: order.flight_number,
    items: (order.items ?? []).map((item) => ({
      menuName: item.menu_name,
      quantity: item.quantity,
      lineTotalWon: item.line_total_won,
    })),
  }
}

function toEndedCrewRequest(request: ApiEndedCrewRequest): EndedCrewRequest {
  return {
    id: request.id,
    bookingId: request.booking_id,
    flightId: request.flight_id,
    seat: request.seat_label,
    kind: request.kind,
    detail: request.detail,
    status: request.status,
    createdAt: request.created_at,
    flightNumber: request.flight_number,
  }
}

function toEndedBooking(booking: ApiBooking): EndedBooking {
  return {
    ...toBooking(booking),
    endReason: booking.end_reason === 'cancelled' ? 'cancelled' : 'arrived',
    orders: (booking.orders ?? []).map(toEndedOrder),
    crewRequests: (booking.crew_requests ?? []).map(toEndedCrewRequest),
  }
}

function toAdminEndedBooking(booking: ApiBooking): AdminEndedBooking {
  return {
    ...toEndedBooking(booking),
    studentId: booking.student_id ?? '',
    memberName: booking.member_name ?? '',
  }
}

function toAdminEndedFlight(flight: ApiEndedFlight): AdminEndedFlight {
  return {
    id: flight.id,
    flightNumber: flight.flight_number,
    originCode: flight.origin.code,
    destinationCode: flight.destination.code,
    departsAt: flight.departs_at,
    arrivesAt: flight.arrives_at,
    bookingCount: flight.booking_count ?? 0,
    arrivedCount: flight.arrived_count ?? 0,
    cancelledCount: flight.cancelled_count ?? 0,
    orderCount: flight.order_count ?? 0,
    crewRequestCount: flight.crew_request_count ?? 0,
  }
}

function toBooking(booking: ApiBooking): Booking {
  return {
    id: booking.id,
    seat: booking.seat_label,
    status: booking.status,
    cancellable: booking.cancellable,
    flightId: booking.flight.id,
    flightNumber: booking.flight.flight_number,
    originCode: booking.flight.origin.code,
    originCity: booking.flight.origin.city,
    destinationCode: booking.flight.destination.code,
    destinationCity: booking.flight.destination.city,
    departureDate: booking.flight.departure_date,
    boardingStartsAt: booking.flight.boarding_starts_at,
    boardingEndsAt: booking.flight.boarding_ends_at,
    departsAt: booking.flight.departs_at,
    arrivesAt: booking.flight.arrives_at,
  }
}

async function call<T>(path: string, body: unknown, pick: (payload: ApiPayload) => T): Promise<BookingResult<T>> {
  try {
    const response = await fetch(path, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const payload = (await response.json()) as ApiPayload
    if (payload.ok) return { ok: true, data: pick(payload) }
    return { ok: false, code: payload.code, message: bookingErrorMessage(payload.code) }
  } catch {
    return { ok: false, code: 'network', message: bookingErrorMessage('network') }
  }
}

export const fetchFlightSeats = (id: string) =>
  call<{ flight: Flight; seats: FlightSeat[] }>('/api/flights/seats', { id }, (payload) => ({
    flight: toFlight(payload.flight as ApiFlight),
    seats: (payload.seats ?? []).map((seat) => ({
      label: seat.label,
      rowNumber: seat.row_number,
      columnLetter: seat.column_letter,
      status: seat.status,
    })),
  }))

export const confirmBooking = (flightId: string, seat: string) =>
  call<Booking>('/api/bookings/confirm', { flightId, seat }, (payload) => toBooking(payload.booking as ApiBooking))

export const fetchMyBooking = () =>
  call<Booking | null>('/api/bookings/mine', {}, (payload) => (payload.booking ? toBooking(payload.booking) : null))

export type FlightModeSnapshot = {
  serverNow: string
  status: string
  nextChangeAt: string | null
  booking: Booking
}

export const fetchFlightMode = () =>
  call<FlightModeSnapshot | null>('/api/flights/mode', {}, (payload) => {
    if (!payload.flight_mode || !payload.server_now) return null
    return {
      serverNow: payload.server_now,
      status: payload.flight_mode.status,
      nextChangeAt: payload.flight_mode.next_change_at,
      booking: toBooking(payload.flight_mode.booking),
    }
  })

export const fetchFlightServerNow = () =>
  call<string>('/api/flights/mode', {}, (payload) => payload.server_now ?? '')

export const fetchMyBookings = () =>
  call<Booking[]>('/api/bookings/list', {}, (payload) => (payload.bookings ?? []).map(toBooking))

export const fetchEndedBookings = () =>
  call<EndedBooking[]>('/api/bookings/ended', {}, (payload) => (payload.bookings ?? []).map(toEndedBooking))

export const fetchAdminEndedFlights = () =>
  call<AdminEndedFlight[]>('/api/admin/flights/ended', {}, (payload) =>
    (payload.flights ?? []).map(toAdminEndedFlight),
  )

export const fetchAdminEndedFlightDetail = (id: string) =>
  call<AdminEndedFlightDetail>('/api/admin/flights/ended-detail', { id }, (payload) => ({
    flight: toAdminEndedFlight(payload.flight as ApiEndedFlight),
    bookings: (payload.bookings ?? []).map(toAdminEndedBooking),
  }))

export const cancelBooking = (id: string) =>
  call<Booking>('/api/bookings/cancel', { id }, (payload) => toBooking(payload.booking as ApiBooking))

export const fetchAdminBookings = () =>
  call<AdminBooking[]>('/api/admin/bookings/list', {}, (payload) =>
    (payload.bookings ?? []).map((booking) => ({
      ...toBooking(booking),
      studentId: booking.student_id ?? '',
      memberName: booking.member_name ?? '',
    })),
  )
