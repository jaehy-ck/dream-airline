import { useEffect, useRef, useState } from 'react'
import { TicketCard } from '@/components/common/TicketCard'
import { ActionButton } from '@/components/ui/ActionButton'
import { Icon } from '@/components/ui/Icon'
import type { Booking } from '@/features/bookings/types'
import { flightDuration } from '@/features/flights/time'

export function CompleteStep({
  booking,
  onHome,
  onIssued,
  memberName,
}: {
  booking: Booking
  onHome: () => void
  onIssued: (booking: Booking) => void
  memberName: string
}) {
  const [issuePhase, setIssuePhase] =
    useState<'printing' | 'ready' | 'tearing' | 'issued'>('printing')
  const tearTimer = useRef<number | undefined>(undefined)

  useEffect(() => {
    const timer = window.setTimeout(() => setIssuePhase('ready'), 1500)
    return () => {
      window.clearTimeout(timer)
      window.clearTimeout(tearTimer.current)
    }
  }, [])

  const tearTicket = () => {
    if (issuePhase !== 'ready') return
    setIssuePhase('tearing')
    tearTimer.current = window.setTimeout(() => {
      onIssued(booking)
      setIssuePhase('issued')
    }, 750)
  }

  const isIssued = issuePhase === 'issued'

  return (
    <div className={`complete-step complete-step--${issuePhase} step-enter`}>
      {isIssued ? (
        <div className="complete-step__halo">
          <span>
            <Icon name="check" size={26} />
          </span>
        </div>
      ) : (
        <div className="ticket-printer">
          <span className="ticket-printer__light" />
          <span className="ticket-printer__slot" />
        </div>
      )}
      <span className="overline">
        {isIssued ? 'BOARDING PASS ISSUED' : 'TICKET ISSUING'}
      </span>
      <div className="section-title">
        {issuePhase === 'printing' && '탑승권을 인쇄하고 있어요.'}
        {issuePhase === 'ready' && '점선을 따라 뜯어주세요.'}
        {issuePhase === 'tearing' && '탑승권을 분리하고 있어요.'}
        {isIssued && '탑승권이 발급됐어요.'}
      </div>
      <p>
        {isIssued
          ? '새로운 여정이 곧 시작됩니다.'
          : issuePhase === 'printing'
            ? '예약 정보를 확인하고 티켓을 준비하고 있습니다.'
            : '점선 영역을 눌러 티켓 발급을 완료해 주세요.'}
        <br />
        {isIssued
          ? `공항에서 만나요, ${memberName}님.`
          : '아직 발급이 완료되지 않았습니다.'}
      </p>

      <div className={`issued-ticket issued-ticket--${issuePhase}`}>
        <TicketCard booking={booking} compact />
        {!isIssued && issuePhase !== 'printing' && (
          <button
            className="tear-control"
            disabled={issuePhase === 'tearing'}
            onClick={tearTicket}
            type="button"
          >
            <span className="tear-control__notch" />
            <span className="tear-control__line" />
            <span className="tear-control__label">
              {issuePhase === 'tearing' ? '발급 중' : '점선을 눌러 뜯기'}
              <Icon name="arrow" size={15} />
            </span>
            <span className="tear-control__line" />
            <span className="tear-control__notch" />
          </button>
        )}
      </div>

      <div className={`flight-summary ${isIssued ? '' : 'is-locked'}`}>
        <div>
          <span>
            <Icon name="calendar" size={17} /> DATE
          </span>
          <strong>{booking.departureDate}</strong>
        </div>
        <div>
          <span>
            <Icon name="clock" size={17} /> FLIGHT TIME
          </span>
          <strong>{flightDuration(booking.departsAt, booking.arrivesAt)}</strong>
        </div>
      </div>

      {isIssued && (
        <ActionButton
          className="booking-cta issue-complete-cta"
          onClick={onHome}
        >
          홈에서 탑승권 보기
          <Icon name="arrow" />
        </ActionButton>
      )}
    </div>
  )
}
