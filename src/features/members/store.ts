import type { Booking, BookingDraft } from '@/features/bookings/types'

const tripKey = (studentId: string) => `dream-airline:trip:v1:${studentId}`

type TripState = {
  booking: Booking | null
  draft: BookingDraft | null
}

/** Older prototype trips stay in the browser. Live bookings are read from the server. */
export const tripStore = {
  read(studentId: string): TripState {
    const raw = localStorage.getItem(tripKey(studentId))
    if (!raw) return { booking: null, draft: null }
    const parsed = JSON.parse(raw) as Partial<TripState>
    return {
      booking: parsed.booking ?? null,
      draft: parsed.draft ?? null,
    }
  },
  save(studentId: string, trip: TripState) {
    localStorage.setItem(tripKey(studentId), JSON.stringify(trip))
  },
}
