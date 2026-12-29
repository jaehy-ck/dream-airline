import type { BookingStep } from '@/features/bookings/types'

export function Progress({ step }: { step: BookingStep }) {
  return (
    <div className="progress">
      {[1, 2, 3].map((item) => (
        <span key={item} className={item <= step ? 'is-active' : ''} />
      ))}
      <small>0{step} / 03</small>
    </div>
  )
}
