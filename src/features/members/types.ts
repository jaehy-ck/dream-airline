import type { MemberProfile } from '@/features/auth/types'
import type { Booking, BookingDraft } from '@/features/bookings/types'

export type Member = MemberProfile & {
  booking: Booking | null
  draft: BookingDraft | null
}
