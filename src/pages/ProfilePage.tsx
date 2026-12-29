import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Wordmark } from '@/components/ui/Wordmark'
import { ROUTES } from '@/constants/routes'
import { useAuth, useMember } from '@/features/auth/useAuth'
import { fetchFlightServerNow, fetchMyBooking } from '@/features/bookings/api'
import type { Booking } from '@/features/bookings/types'
import { seoulDateTime } from '@/features/flights/time'

function remainingLabel(remainMs: number) {
  const totalSeconds = Math.max(0, Math.ceil(remainMs / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) return `${hours}시간 ${minutes}분 ${seconds}초`
  if (minutes > 0) return `${minutes}분 ${seconds}초`
  return `${seconds}초`
}

export function ProfilePage() {
  const member = useMember()
  const { logout, updateMember } = useAuth()
  const [booking, setBooking] = useState<Booking | null>(member.booking)
  const [clockOffset, setClockOffset] = useState(0)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const memberRef = useRef(member)

  useEffect(() => {
    memberRef.current = member
  }, [member])

  useEffect(() => {
    let active = true
    const load = () => {
      void Promise.all([fetchMyBooking(), fetchFlightServerNow()]).then(([bookingResult, clockResult]) => {
        if (!active) return
        if (bookingResult.ok) {
          setBooking(bookingResult.data)
          updateMember({ ...memberRef.current, booking: bookingResult.data, draft: null })
        }
        if (clockResult.ok && clockResult.data) {
          setClockOffset(Date.parse(clockResult.data) - Date.now())
        }
      })
    }
    load()
    const refresh = window.setInterval(load, 20_000)
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => {
      active = false
      window.clearInterval(refresh)
      window.clearInterval(tick)
    }
  }, [updateMember])

  const serverNowMs = nowMs + clockOffset
  const boardingMs = booking ? Date.parse(booking.boardingStartsAt) : 0
  const remainMs = boardingMs - serverNowMs
  const boardingSoon = Boolean(booking && remainMs > 0 && remainMs <= 5 * 60_000)
  const boardingStarted = Boolean(booking && remainMs <= 0)

  return (
    <main className="screen profile-screen screen-enter">
      <header className="topbar">
        <Wordmark />
        <span className="profile-screen__index">MEMBER</span>
      </header>
      <section className="profile-hero">
        <span className="profile-avatar">{Array.from(member.name)[0]}</span>
        <span className="overline">DREAM AIRLINE MEMBER</span>
        <h1 className="display-title wrap-anywhere">안녕하세요, {member.name}님.</h1>
        <p>{member.role === 'admin' ? '관리자 권한으로 로그인했습니다.' : '데이터베이스에 등록된 동아리 프로필입니다.'}</p>
      </section>
      <section className="profile-stats">
        <div>
          <span>POINTS</span>
          <strong>0</strong>
        </div>
        <div>
          <span>SEAT</span>
          <strong>{booking?.seat ?? '—'}</strong>
        </div>
      </section>
      {booking && (
        <section className={`profile-countdown${boardingSoon || boardingStarted ? ' profile-countdown--warn' : ''}`} aria-live="polite">
          <span className="profile-countdown__light" aria-hidden="true" />
          <div>
            <span className="overline">{booking.flightNumber} · 좌석 {booking.seat}</span>
            <strong>
              {boardingStarted ? '탑승이 시작되었습니다.' : `예약까지 ${remainingLabel(remainMs)}`}
            </strong>
            <p>탑승 {seoulDateTime(booking.boardingStartsAt)}</p>
            {boardingSoon && <p role="alert">탑승 5분 전입니다. 탑승을 준비해 주세요.</p>}
            {boardingStarted && <p role="alert">탑승 시간이 지났습니다. 탑승을 확인해 주세요.</p>}
          </div>
        </section>
      )}
      <section className="profile-card">
        <Wordmark light />
        <span>MEMBER SINCE {new Date(member.joinedAt).getFullYear()}</span>
        <strong className="wrap-anywhere">{member.name}</strong>
        <p className="mt-1 mb-3 text-sm">학번 {member.studentId}</p>
        <small>DREAM / EXPLORER</small>
      </section>
      {member.role === 'admin' && (
        <>
          <Link className="admin-link" to={ROUTES.adminFlights}>항공편 관리</Link>
          <Link className="admin-link" to={ROUTES.adminCabin}>기내 관리</Link>
        </>
      )}
      <button className="mt-4 min-h-12 w-full rounded-sm border border-[#8a91a1] text-sm font-semibold hover:bg-white" onClick={logout} type="button">
        로그아웃
      </button>
    </main>
  )
}
