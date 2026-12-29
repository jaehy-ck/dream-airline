import { useEffect, useRef } from 'react'
import { Link, Navigate, Outlet, useLocation } from 'react-router'
import { BottomNav } from '@/components/layout/BottomNav'
import { ROUTES } from '@/constants/routes'
import { useAuth } from '@/features/auth/useAuth'
import { AdminLiveOrders } from '@/features/cabin/AdminLiveOrders'
import { AdminFlightStatus } from '@/features/flights/AdminFlightStatus'
import { dismissShownArrival } from '@/features/flights/flightMode'

export function AppLayout() {
  const { member, storageError, logout } = useAuth()
  const appFrame = useRef<HTMLDivElement>(null)
  const location = useLocation()
  const previousPath = useRef(location.pathname)

  const signedIn = member !== null

  useEffect(() => {
    if (signedIn) appFrame.current?.focus()
  }, [signedIn])

  useEffect(() => {
    if (previousPath.current === ROUTES.root && location.pathname !== ROUTES.root) {
      dismissShownArrival()
    }
    previousPath.current = location.pathname
  }, [location.pathname])

  if (!member) {
    return <Navigate to={ROUTES.login} replace />
  }

  if (member.role === 'admin' && !location.pathname.startsWith('/admin')) {
    return <Navigate to={ROUTES.adminFlights} replace />
  }

  if (member.role === 'admin') {
    return (
      <div className="app-shell app-shell--admin">
        <div aria-label="DREAM AIRLINE" className="app-frame app-frame--admin" ref={appFrame} tabIndex={-1}>
          {storageError && <p className="bg-[#fff2ed] px-5 py-3 text-sm text-[#a02924]" role="alert">이 변경사항은 브라우저에 저장되지 않았습니다.</p>}
          <div className="admin-workspace">
            <div className="admin-workspace__main">
              <nav className="admin-workspace__nav" aria-label="관리자 메뉴">
                <Link className={location.pathname.startsWith(ROUTES.adminFlights) ? 'is-active' : ''} to={ROUTES.adminFlights}>항공편 관리</Link>
                <Link className={location.pathname.startsWith(ROUTES.adminCabin) ? 'is-active' : ''} to={ROUTES.adminCabin}>기내 관리</Link>
                <button onClick={logout} type="button">로그아웃</button>
              </nav>
              <Outlet />
            </div>
            <div className="admin-side">
              <AdminLiveOrders />
              <AdminFlightStatus />
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="app-shell">
      <div aria-label="DREAM AIRLINE" className="app-frame" ref={appFrame} tabIndex={-1}>
        {storageError && <p className="bg-[#fff2ed] px-5 py-3 text-sm text-[#a02924]" role="alert">이 변경사항은 브라우저에 저장되지 않았습니다.</p>}
        <Outlet />
        <BottomNav />
      </div>
    </div>
  )
}
