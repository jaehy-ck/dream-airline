import { useEffect, useState } from 'react'
import { fetchAdminCabinOrders, setAdminCabinOrderStatus } from '@/features/cabin/api'
import type { AdminCabinOrder } from '@/features/cabin/types'

function orderSummary(order: AdminCabinOrder) {
  const names = order.items.map((item) => `${item.menuName} ${item.quantity}`)
  if (names.length === 0) return `${order.seat}자리에서 주문`
  if (names.length === 1) return `${order.seat}자리에서 ${names[0]} 주문`
  return `${order.seat}자리에서 ${names.slice(0, -1).join(', ')}와 ${names[names.length - 1]} 주문`
}

export function AdminLiveOrders() {
  const [orders, setOrders] = useState<AdminCabinOrder[]>([])
  const [error, setError] = useState('')
  const [pendingId, setPendingId] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    const load = () => {
      void fetchAdminCabinOrders('open').then((result) => {
        if (!active) return
        if (result.ok) {
          setOrders(result.data)
          setError('')
        } else {
          setError(result.message)
        }
      })
    }
    load()
    const timer = window.setInterval(load, 4000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [])

  async function completeOrder(order: AdminCabinOrder) {
    if (pendingId) return
    setPendingId(order.id)
    setError('')
    const result = await setAdminCabinOrderStatus(order.id, 'completed')
    setPendingId(null)
    if (!result.ok) {
      setError(result.message)
      return
    }
    setOrders((current) => current.filter((item) => item.id !== order.id))
  }

  return (
    <aside className="admin-live-orders" aria-label="실시간 주문">
      <div className="section-label">
        <span>실시간 주문</span>
        <span>{String(orders.length).padStart(2, '0')}</span>
      </div>
      <p className="admin-live-orders__note">주문이 들어오면 재고는 주문 수량만큼 이미 줄어 있습니다. 주문 완료를 누르면 이 목록에서 사라집니다.</p>
      {error && <p className="flight-message flight-message--error" role="alert">{error}</p>}
      {orders.length === 0 && <p className="flight-message">들어온 주문이 없습니다.</p>}
      <ul className="admin-live-orders__list">
        {orders.map((order) => (
          <li key={order.id}>
            <strong>{orderSummary(order)}</strong>
            <span>{order.flightNumber} · {order.memberName}</span>
            <button disabled={pendingId === order.id} onClick={() => void completeOrder(order)} type="button">
              주문 완료
            </button>
          </li>
        ))}
      </ul>
    </aside>
  )
}
