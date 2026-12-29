import type { Booking } from '@/features/bookings/types'
import type { FlightPhase } from '@/features/flights/types'

const PHASES: FlightPhase[] = ['scheduled', 'boarding', 'takeoff', 'in_flight', 'landing', 'arrived']

export const PHASE_LABEL: Record<FlightPhase, string> = {
  scheduled: '운항 예정',
  boarding: '탑승 중',
  takeoff: '이륙',
  in_flight: '비행 중',
  landing: '착륙',
  arrived: '도착 완료',
}

export const PHASE_MESSAGE: Record<FlightPhase, string> = {
  scheduled: '운항 예정입니다. 탑승 시작 전까지 예약을 취소할 수 있습니다.',
  boarding: '탑승이 진행 중입니다.',
  takeoff: '이륙 중입니다. 좌석 벨트를 착용해 주세요.',
  in_flight: '비행 중입니다. 기내 서비스를 이용할 수 있습니다.',
  landing: '착륙 중입니다. 좌석 벨트를 착용해 주세요.',
  arrived: '도착했습니다. 이용해 주셔서 감사합니다.',
}

export const ARRIVED_SHOWING_KEY = 'da_arrived_showing'
export const ARRIVED_DISMISSED_KEY = 'da_arrived_dismissed'

export function isFlightPhase(value: string): value is FlightPhase {
  return PHASES.includes(value as FlightPhase)
}

export function isOperatingPhase(status: FlightPhase) {
  return status === 'boarding' || status === 'takeoff' || status === 'in_flight' || status === 'landing'
}

export function isFlightScreenPhase(status: FlightPhase) {
  return status === 'takeoff' || status === 'in_flight' || status === 'landing'
}

export function phaseMessage(status: FlightPhase, booking: Booking, serverNowMs: number) {
  if (status === 'boarding' && serverNowMs >= Date.parse(booking.boardingEndsAt)) {
    return '탑승이 마감되었습니다. 곧 이륙합니다.'
  }
  return PHASE_MESSAGE[status]
}

export function remainingArrivalLabel(arrivesAt: string, serverNowMs: number) {
  const minutes = Math.max(0, Math.ceil((Date.parse(arrivesAt) - serverNowMs) / 60_000))
  if (minutes <= 0) return '도착'
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest}분`
  return `${hours}시간 ${rest}분`
}

export function readDismissedArrival() {
  try {
    return sessionStorage.getItem(ARRIVED_DISMISSED_KEY) ?? ''
  } catch {
    return ''
  }
}

export function markArrivalShowing(bookingId: string) {
  try {
    sessionStorage.setItem(ARRIVED_SHOWING_KEY, bookingId)
  } catch {
    // Ignore storage failures. The arrived screen can still render for this visit.
  }
}

export function dismissShownArrival() {
  try {
    const showing = sessionStorage.getItem(ARRIVED_SHOWING_KEY)
    if (showing) sessionStorage.setItem(ARRIVED_DISMISSED_KEY, showing)
  } catch {
    // Ignore storage failures.
  }
}
