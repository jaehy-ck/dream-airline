import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { ActionButton } from '@/components/ui/ActionButton'
import { Wordmark } from '@/components/ui/Wordmark'
import { ROUTES } from '@/constants/routes'
import {
  cancelCabinOrder,
  confirmCabinOrder,
  fetchCabinMenus,
  fetchCabinOrderBookings,
  fetchMyCabinOrders,
} from '@/features/cabin/api'
import type { CabinMenu, CabinOrder, CabinOrderBooking, CabinOrderStatus } from '@/features/cabin/types'
import { seoulDateTime } from '@/features/flights/time'

const STATUS_LABEL: Record<CabinOrderStatus, string> = {
  received: '주문 접수',
  preparing: '준비 중',
  completed: '완료',
  cancelled: '취소',
}

function loadCabinOrderData() {
  return Promise.all([
    fetchCabinOrderBookings(),
    fetchCabinMenus(),
    fetchMyCabinOrders(),
  ])
}

export function CabinOrderPage() {
  const [bookings, setBookings] = useState<CabinOrderBooking[]>([])
  const [bookingId, setBookingId] = useState('')
  const [menus, setMenus] = useState<CabinMenu[]>([])
  const [cart, setCart] = useState<Record<string, number>>({})
  const [orders, setOrders] = useState<CabinOrder[]>([])
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)
  const activeRef = useRef(true)
  const initialLoadRef = useRef<ReturnType<typeof loadCabinOrderData> | null>(null)

  const selected = bookings.find((booking) => booking.id === bookingId) ?? null
  const cartCount = useMemo(
    () => Object.values(cart).reduce((sum, quantity) => sum + quantity, 0),
    [cart],
  )
  const orderedKinds = useMemo(() => {
    const kinds = new Set<CabinMenu['kind']>()
    for (const order of orders) {
      if (order.bookingId !== bookingId || order.status === 'cancelled') continue
      for (const item of order.items) {
        const menu = menus.find((entry) => entry.id === item.menuId)
        if (menu) kinds.add(menu.kind)
      }
    }
    return kinds
  }, [orders, bookingId, menus])

  function applyLoad(
    bookingResult: Awaited<ReturnType<typeof fetchCabinOrderBookings>>,
    menuResult: Awaited<ReturnType<typeof fetchCabinMenus>>,
    orderResult: Awaited<ReturnType<typeof fetchMyCabinOrders>>,
  ) {
    if (!activeRef.current) return
    if (bookingResult.ok) {
      setBookings(bookingResult.data)
      setBookingId((current) => current || bookingResult.data[0]?.id || '')
    } else setError(bookingResult.message)
    if (menuResult.ok) setMenus(menuResult.data)
    else setError(menuResult.message)
    if (orderResult.ok) setOrders(orderResult.data)
    else setError(orderResult.message)
  }

  async function reload() {
    const [bookingResult, menuResult, orderResult] = await loadCabinOrderData()
    applyLoad(bookingResult, menuResult, orderResult)
  }

  useEffect(() => {
    activeRef.current = true
    initialLoadRef.current ??= loadCabinOrderData()
    void initialLoadRef.current.then(([bookingResult, menuResult, orderResult]) => {
      applyLoad(bookingResult, menuResult, orderResult)
    })
    return () => {
      activeRef.current = false
    }
  }, [])

  function changeQty(menu: CabinMenu, next: number) {
    if (orderedKinds.has(menu.kind)) return
    const quantity = next > 0 ? 1 : 0
    setCart((current) => {
      const copy = { ...current }
      for (const other of menus) {
        if (other.kind === menu.kind) delete copy[other.id]
      }
      if (quantity === 1 && menu.orderable) copy[menu.id] = 1
      return copy
    })
  }

  async function submit() {
    if (!bookingId || pending) return
    const items = Object.entries(cart).map(([menuId, quantity]) => ({ menuId, quantity }))
    if (items.length === 0) {
      setError('장바구니에 메뉴를 담아 주세요.')
      return
    }
    setPending(true)
    setError('')
    const result = await confirmCabinOrder(bookingId, items)
    setPending(false)
    if (!result.ok) {
      setError(result.message)
      await reload()
      return
    }
    setCart({})
    setMessage('주문이 접수되었습니다.')
    await reload()
  }

  async function cancel(order: CabinOrder) {
    setPending(true)
    setError('')
    const result = await cancelCabinOrder(order.id)
    setPending(false)
    if (!result.ok) setError(result.message)
    else {
      setMessage('주문을 취소했습니다.')
      await reload()
    }
  }

  return (
    <main className="screen profile-screen cabin-order-screen screen-enter">
      <header className="topbar">
        <Wordmark />
        <span className="profile-screen__index">CABIN</span>
      </header>

      <section className="admin-heading">
        <span className="overline">IN-FLIGHT ORDER</span>
        <h1 className="section-title">기내 음식 주문</h1>
        <p>한 손님은 음식 하나와 음료 하나만 주문할 수 있습니다. 주문할 예약을 확인한 뒤 메뉴를 담아 주세요.</p>
      </section>

      <section className="admin-list">
        <div className="section-label">
          <span>ORDER BOOKING</span>
          <span>{String(bookings.length).padStart(2, '0')}</span>
        </div>
        {bookings.length === 0 && (
          <p className="flight-message">지금은 주문할 수 있는 예약이 없습니다. 탑승이 시작된 확정 예약에서만 주문할 수 있습니다.</p>
        )}
        {bookings.map((booking) => (
          <button
            className={booking.id === bookingId ? 'cabin-booking is-selected' : 'cabin-booking'}
            key={booking.id}
            onClick={() => setBookingId(booking.id)}
            type="button"
          >
            <strong>{booking.flightNumber} · {booking.origin} → {booking.destination}</strong>
            <span>좌석 {booking.seat}</span>
            <span>탑승 {seoulDateTime(booking.boardingStartsAt)} · 도착 {seoulDateTime(booking.arrivesAt)}</span>
          </button>
        ))}
        {selected && <p className="flight-message">선택한 예약: {selected.flightNumber} · 좌석 {selected.seat}</p>}
      </section>

      <section className="admin-list">
        <div className="section-label">
          <span>MENU</span>
          <span>{String(menus.length).padStart(2, '0')}</span>
        </div>
        {menus.length === 0 && (
          <p className="flight-message">판매 중인 메뉴가 없습니다.</p>
        )}
        {menus.map((menu) => {
          const quantity = cart[menu.id] ?? 0
          return (
            <article className="admin-flight cabin-menu" key={menu.id}>
              <div className="cabin-menu__main">
                {menu.imageUrl ? (
                  <img alt="" className="cabin-menu__image" src={menu.imageUrl} />
                ) : (
                  <div className="cabin-menu__image cabin-menu__image--empty">이미지 없음</div>
                )}
                <div>
                  <div className="admin-flight__head">
                    <strong>{menu.name}</strong>
                    <span>{menu.kind === 'drink' ? '음료' : '음식'}</span>
                  </div>
                  <p>{menu.description || '설명 없음'}</p>
                  <p>{menu.stock > 0 ? `남은 수량 ${menu.stock}` : '품절'}</p>
                  {orderedKinds.has(menu.kind) && <p>{menu.kind === 'drink' ? '음료는 이미 주문했습니다.' : '음식은 이미 주문했습니다.'}</p>}
                </div>
              </div>
              <div className="cabin-qty">
                <button disabled={!menu.orderable || quantity === 0 || orderedKinds.has(menu.kind)} onClick={() => changeQty(menu, 0)} type="button">빼기</button>
                <strong>{quantity}</strong>
                <button disabled={!menu.orderable || quantity === 1 || orderedKinds.has(menu.kind)} onClick={() => changeQty(menu, 1)} type="button">담기</button>
              </div>
            </article>
          )
        })}
      </section>

      <section className="cabin-cart">
        <div className="section-label">
          <span>CART</span>
          <span>{String(cartCount).padStart(2, '0')}</span>
        </div>
        {error && <p className="flight-message flight-message--error" role="alert">{error}</p>}
        {message && !error && <p className="flight-message" role="status">{message}</p>}
        <ActionButton disabled={pending || !selected || cartCount === 0} onClick={() => void submit()}>
          주문 확정
        </ActionButton>
      </section>

      <section className="admin-list">
        <div className="section-label">
          <span>MY ORDERS</span>
          <span>{String(orders.length).padStart(2, '0')}</span>
        </div>
        {orders.length === 0 && <p className="flight-message">주문 내역이 없습니다.</p>}
        {orders.map((order) => (
          <article className="admin-flight" key={order.id}>
            <div className="admin-flight__head">
              <strong>{order.flightNumber}</strong>
              <span>좌석 {order.seat}</span>
              <span>{STATUS_LABEL[order.status]}</span>
            </div>
            <p>{order.items.map((item) => `${item.menuName} ${item.quantity}`).join(', ')}</p>
            <p>{seoulDateTime(order.createdAt)}</p>
            {order.status === 'received' && (
              <button className="cancel-ticket-button" disabled={pending} onClick={() => void cancel(order)} type="button">
                주문 취소
              </button>
            )}
          </article>
        ))}
      </section>

      <Link className="admin-link" to={ROUTES.root}>홈으로 돌아가기</Link>
    </main>
  )
}
