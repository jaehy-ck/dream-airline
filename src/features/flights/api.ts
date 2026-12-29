import type { Airport, Flight, FlightInput, FlightPhase, FlightSearch, SeatLayout } from '@/features/flights/types'
import { isFlightPhase } from '@/features/flights/flightMode'

type ApiAirport = Airport

type ApiFlight = {
  id: string
  flight_number: string
  origin: ApiAirport
  destination: ApiAirport
  departure_date: string
  boarding_starts_at: string
  boarding_ends_at: string
  departs_at: string
  arrives_at: string
  seat_layout: { firstRow: number; rows: number; blocks: string[]; missing?: string[] }
  seat_count: number
  booking_open: boolean
  bookable: boolean
  status?: string
  next_change_at?: string | null
}

type ApiPayload = {
  ok: boolean
  code: string
  airports?: ApiAirport[]
  flights?: ApiFlight[]
  flight?: ApiFlight
  server_now?: string
}

export type FlightResult<T> = { ok: true; data: T } | { ok: false; code: string; message: string }

const MESSAGES: Record<string, string> = {
  signed_out: '로그인이 만료되었습니다. 다시 로그인해 주세요.',
  forbidden: '관리자만 사용할 수 있습니다.',
  invalid_flight_number: '항공편 번호는 DA101처럼 영문·숫자 2자리와 숫자 1~4자리로 입력해 주세요.',
  invalid_route: '출발지와 도착지를 서로 다른 공항으로 선택해 주세요.',
  invalid_time: '날짜와 시간을 모두 입력해 주세요.',
  invalid_time_order: '탑승 시작과 종료를 입력해 주세요. 탑승 종료는 탑승 시작보다 뒤여야 합니다.',
  past_time: '이륙 시간은 현재보다 뒤여야 합니다.',
  invalid_layout: '좌석 배치를 다시 확인해 주세요. 열 수, 좌석 문자, 없는 좌석이 서로 맞아야 합니다.',
  seat_count_mismatch: '좌석 수가 배치와 맞지 않습니다.',
  duplicate_flight: '같은 날짜에 같은 항공편 번호가 이미 있습니다.',
  flight_not_found: '항공편을 찾을 수 없습니다. 목록을 새로 불러와 주세요.',
  flight_has_bookings: '예약 기록이 있는 항공편은 삭제하거나 좌석 배치를 바꿀 수 없습니다. 예약 마감을 사용해 주세요.',
  invalid_flight: '입력한 항공편 정보를 저장할 수 없습니다.',
  network: '네트워크 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.',
}

export const flightErrorMessage = (code: string) =>
  MESSAGES[code] ?? '데이터베이스에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.'

function toLayout(layout: ApiFlight['seat_layout']): SeatLayout {
  return { firstRow: layout.firstRow, rows: layout.rows, blocks: layout.blocks, missing: layout.missing ?? [] }
}

function toFlight(flight: ApiFlight): Flight {
  return {
    id: flight.id,
    flightNumber: flight.flight_number,
    origin: flight.origin,
    destination: flight.destination,
    departureDate: flight.departure_date,
    boardingStartsAt: flight.boarding_starts_at,
    boardingEndsAt: flight.boarding_ends_at,
    departsAt: flight.departs_at,
    arrivesAt: flight.arrives_at,
    seatLayout: toLayout(flight.seat_layout),
    seatCount: flight.seat_count,
    bookingOpen: flight.booking_open,
    bookable: flight.bookable,
  }
}

async function call<T>(path: string, body: unknown, pick: (payload: ApiPayload) => T): Promise<FlightResult<T>> {
  try {
    const response = await fetch(path, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const payload = (await response.json()) as ApiPayload
    if (payload.ok) return { ok: true, data: pick(payload) }
    return { ok: false, code: payload.code, message: flightErrorMessage(payload.code) }
  } catch {
    return { ok: false, code: 'network', message: flightErrorMessage('network') }
  }
}

export const fetchAirports = () =>
  call<Airport[]>('/api/flights/airports', {}, (payload) => payload.airports ?? [])

export const searchFlights = (search: FlightSearch) =>
  call<Flight[]>('/api/flights/search', search, (payload) => (payload.flights ?? []).map(toFlight))

export const fetchFlight = (id: string) =>
  call<Flight>('/api/flights/get', { id }, (payload) => toFlight(payload.flight as ApiFlight))

export const fetchAdminFlights = () =>
  call<Flight[]>('/api/admin/flights/list', {}, (payload) => (payload.flights ?? []).map(toFlight))

export const fetchAdminFlightModes = () =>
  call<Record<string, FlightPhase>>('/api/admin/flights/modes', {}, (payload) =>
    Object.fromEntries(
      (payload.flights ?? [])
        .filter((flight) => typeof flight.status === 'string' && isFlightPhase(flight.status))
        .map((flight) => [flight.id, flight.status as FlightPhase]),
    ),
  )

export const fetchAdminServerNow = () =>
  call<string>('/api/admin/flights/modes', {}, (payload) => payload.server_now ?? '')

export const saveFlight = (id: string | null, input: FlightInput, seatCount: number) =>
  call<Flight>(
    '/api/admin/flights/save',
    {
      id: id ?? '',
      flight: {
        flight_number: input.flightNumber,
        origin: input.origin,
        destination: input.destination,
        boarding_starts: input.boardingStarts.slice(0, 16),
        boarding_ends: input.boardingEnds.slice(0, 16),
        departs: input.departs.slice(0, 16),
        arrives: input.arrives.slice(0, 16),
        seat_layout: input.seatLayout,
        seat_count: seatCount,
        booking_open: input.bookingOpen,
      },
    },
    (payload) => toFlight(payload.flight as ApiFlight),
  )

export const setFlightOpen = (id: string, open: boolean) =>
  call<Flight>('/api/admin/flights/set-open', { id, open }, (payload) => toFlight(payload.flight as ApiFlight))

export const deleteFlight = (id: string) => call<true>('/api/admin/flights/delete', { id }, () => true)
