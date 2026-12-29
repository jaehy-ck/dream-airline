import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Icon } from '@/components/ui/Icon'
import { Wordmark } from '@/components/ui/Wordmark'
import { ROUTES } from '@/constants/routes'
import { useMember } from '@/features/auth/useAuth'
import {
  adjustCabinMenuStock,
  deleteCabinMenu,
  fetchAdminCabinMenus,
  saveCabinMenu,
  setCabinMenuAvailable,
  uploadCabinMenuImage,
  cancelAdminCabinOrder,
  fetchAdminCabinOrders,
  setAdminCabinOrderStatus,
  cancelAdminCrewRequest,
  fetchAdminCrewRequests,
  setAdminCrewRequestStatus,
} from '@/features/cabin/api'
import type { AdminCabinOrder, AdminCrewRequest, CabinMenu, CabinOrderStatus, CrewRequestKind, CrewRequestStatus } from '@/features/cabin/types'
import { seoulDateTime } from '@/features/flights/time'

const ORDER_STATUS: Record<CabinOrderStatus, string> = {
  received: '주문 접수',
  preparing: '준비 중',
  completed: '완료',
  cancelled: '취소',
}

const CREW_KIND: Record<CrewRequestKind, string> = {
  water: '물 요청',
  blanket: '담요 요청',
  extra: '추가 요청',
  other: '기타 요청',
}

const CREW_STATUS: Record<CrewRequestStatus, string> = {
  received: '요청 접수',
  in_progress: '처리 중',
  completed: '완료',
  cancelled: '취소',
}

type FormState = {
  name: string
  description: string
  kind: 'food' | 'drink'
  stock: string
  isAvailable: boolean
}

const EMPTY_FORM: FormState = {
  name: '',
  description: '',
  kind: 'food',
  stock: '0',
  isAvailable: true,
}

export function AdminCabinPage() {
  const member = useMember()
  const [menus, setMenus] = useState<CabinMenu[]>([])
  const [openOrders, setOpenOrders] = useState<AdminCabinOrder[]>([])
  const [completedOrders, setCompletedOrders] = useState<AdminCabinOrder[]>([])
  const [cancelledOrders, setCancelledOrders] = useState<AdminCabinOrder[]>([])
  const [openRequests, setOpenRequests] = useState<AdminCrewRequest[]>([])
  const [completedRequests, setCompletedRequests] = useState<AdminCrewRequest[]>([])
  const [cancelledRequests, setCancelledRequests] = useState<AdminCrewRequest[]>([])
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({})
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function load() {
    const result = await fetchAdminCabinMenus()
    if (result.ok) {
      setMenus(result.data)
      setStockDrafts(Object.fromEntries(result.data.map((menu) => [menu.id, '1'])))
    } else {
      setError(result.message)
    }
    const [openResult, completedResult, cancelledResult] = await Promise.all([
      fetchAdminCabinOrders('open'),
      fetchAdminCabinOrders('completed'),
      fetchAdminCabinOrders('cancelled'),
    ])
    if (openResult.ok) setOpenOrders(openResult.data)
    if (completedResult.ok) setCompletedOrders(completedResult.data)
    if (cancelledResult.ok) setCancelledOrders(cancelledResult.data)
    const [openCrew, completedCrew, cancelledCrew] = await Promise.all([
      fetchAdminCrewRequests('open'),
      fetchAdminCrewRequests('completed'),
      fetchAdminCrewRequests('cancelled'),
    ])
    if (openCrew.ok) setOpenRequests(openCrew.data)
    if (completedCrew.ok) setCompletedRequests(completedCrew.data)
    if (cancelledCrew.ok) setCancelledRequests(cancelledCrew.data)
  }

  useEffect(() => {
    if (member.role !== 'admin') return
    let cancelled = false
    void fetchAdminCabinMenus().then((result) => {
      if (cancelled) return
      if (result.ok) {
        setMenus(result.data)
        setStockDrafts(Object.fromEntries(result.data.map((menu) => [menu.id, '1'])))
      } else {
        setError(result.message)
      }
    })
    void Promise.all([
      fetchAdminCabinOrders('open'),
      fetchAdminCabinOrders('completed'),
      fetchAdminCabinOrders('cancelled'),
    ]).then(([openResult, completedResult, cancelledResult]) => {
      if (cancelled) return
      if (openResult.ok) setOpenOrders(openResult.data)
      if (completedResult.ok) setCompletedOrders(completedResult.data)
      if (cancelledResult.ok) setCancelledOrders(cancelledResult.data)
    })
    void Promise.all([
      fetchAdminCrewRequests('open'),
      fetchAdminCrewRequests('completed'),
      fetchAdminCrewRequests('cancelled'),
    ]).then(([openCrew, completedCrew, cancelledCrew]) => {
      if (cancelled) return
      if (openCrew.ok) setOpenRequests(openCrew.data)
      if (completedCrew.ok) setCompletedRequests(completedCrew.data)
      if (cancelledCrew.ok) setCancelledRequests(cancelledCrew.data)
    })
    return () => {
      cancelled = true
    }
  }, [member.role])

  if (member.role !== 'admin') {
    return (
      <main className="screen profile-screen admin-screen">
        <header className="topbar">
          <Wordmark />
          <span className="profile-screen__index">ADMIN</span>
        </header>
        <p className="flight-message" role="alert">관리자만 들어올 수 있습니다.</p>
        <Link className="admin-link" to={ROUTES.profile}>프로필로 돌아가기</Link>
      </main>
    )
  }

  const update = (patch: Partial<FormState>) => {
    setForm((current) => ({ ...current, ...patch }))
    setError('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    const result = await saveCabinMenu(editingId, form)
    setPending(false)
    if (!result.ok) {
      setError(result.message)
      return
    }
    setMessage(`${result.data.name} 메뉴를 ${editingId ? '수정' : '등록'}했습니다.`)
    setEditingId(null)
    setForm(EMPTY_FORM)
    await load()
  }

  async function changeStock(menu: CabinMenu, direction: 1 | -1) {
    const amount = Number(stockDrafts[menu.id])
    if (!Number.isInteger(amount) || amount <= 0) {
      setError('재고 변경 수량은 1 이상의 정수로 입력해 주세요.')
      return
    }
    setPending(true)
    const result = await adjustCabinMenuStock(menu.id, amount * direction)
    setPending(false)
    if (!result.ok) setError(result.message)
    else {
      setMessage(`${menu.name} 재고를 ${direction > 0 ? '늘렸' : '줄였'}습니다.`)
      await load()
    }
  }

  async function toggleAvailable(menu: CabinMenu) {
    setPending(true)
    const result = await setCabinMenuAvailable(menu.id, !menu.isAvailable)
    setPending(false)
    if (!result.ok) setError(result.message)
    else {
      setMessage(`${menu.name} 판매를 ${menu.isAvailable ? '중지' : '재개'}했습니다.`)
      await load()
    }
  }

  async function changeImage(menu: CabinMenu, file: File | undefined) {
    if (!file) return
    setPending(true)
    const result = await uploadCabinMenuImage(menu.id, file)
    setPending(false)
    if (!result.ok) setError(result.message)
    else {
      setMessage(`${menu.name} 이미지를 저장했습니다.`)
      await load()
    }
  }

  async function changeOrder(id: string, status: 'preparing' | 'completed') {
    setPending(true)
    const result = await setAdminCabinOrderStatus(id, status)
    setPending(false)
    if (!result.ok) setError(result.message)
    else {
      setMessage(status === 'completed' ? '주문을 완료했습니다.' : '주문을 준비 중으로 바꿨습니다.')
      await load()
    }
  }

  async function cancelOrder(id: string) {
    setPending(true)
    const result = await cancelAdminCabinOrder(id)
    setPending(false)
    if (!result.ok) setError(result.message)
    else {
      setMessage('주문을 취소했습니다.')
      await load()
    }
  }

  async function changeCrew(id: string, status: 'in_progress' | 'completed') {
    setPending(true)
    const result = await setAdminCrewRequestStatus(id, status)
    setPending(false)
    if (!result.ok) setError(result.message)
    else {
      setMessage(status === 'completed' ? '요청을 완료했습니다.' : '요청을 처리 중으로 바꿨습니다.')
      await load()
    }
  }

  async function cancelCrew(id: string) {
    setPending(true)
    const result = await cancelAdminCrewRequest(id)
    setPending(false)
    if (!result.ok) setError(result.message)
    else {
      setMessage('요청을 취소했습니다.')
      await load()
    }
  }

  async function remove(menu: CabinMenu) {
    setPending(true)
    const result = await deleteCabinMenu(menu.id)
    setPending(false)
    setConfirmDelete(null)
    if (!result.ok) setError(result.message)
    else {
      setMessage(`${menu.name} 메뉴를 삭제했습니다.`)
      if (editingId === menu.id) {
        setEditingId(null)
        setForm(EMPTY_FORM)
      }
      await load()
    }
  }

  return (
    <main className="screen profile-screen admin-screen screen-enter">
      <header className="topbar">
        <Wordmark />
        <span className="profile-screen__index">ADMIN</span>
      </header>

      <section className="admin-heading">
        <span className="overline">CABIN MANAGEMENT</span>
        <h1 className="section-title">기내 관리</h1>
        <p>메뉴와 재고를 관리합니다. 승객이 주문하면 재고는 주문 수량만큼 자동으로 줄고, 이 화면에서는 재고를 직접 빼지 않습니다.</p>
      </section>

      <form className="admin-form" onSubmit={(event) => void submit(event)}>
        <h2>{editingId ? '메뉴 수정' : '메뉴 등록'}</h2>
        <label>
          메뉴 이름
          <input
            maxLength={40}
            onChange={(event) => update({ name: event.target.value })}
            required
            value={form.name}
          />
        </label>
        <label>
          설명
          <input
            maxLength={200}
            onChange={(event) => update({ description: event.target.value })}
            value={form.description}
          />
        </label>
        <label>
          구분
          <select onChange={(event) => update({ kind: event.target.value === 'drink' ? 'drink' : 'food' })} value={form.kind}>
            <option value="food">음식</option>
            <option value="drink">음료</option>
          </select>
        </label>
        {!editingId && (
          <label>
            처음 재고
            <input
              inputMode="numeric"
              min={0}
              onChange={(event) => update({ stock: event.target.value })}
              required
              type="number"
              value={form.stock}
            />
          </label>
        )}
        {!editingId && (
          <label className="admin-form__check">
            <input
              checked={form.isAvailable}
              onChange={(event) => update({ isAvailable: event.target.checked })}
              type="checkbox"
            />
            판매 가능
          </label>
        )}

        {error && <p className="flight-message flight-message--error" role="alert">{error}</p>}
        {message && !error && <p className="flight-message" role="status">{message}</p>}

        <div className="admin-form__actions">
          <button className="action-button action-button--dark" disabled={pending} type="submit">
            {editingId ? '수정 저장' : '메뉴 등록'}
            <Icon name="arrow" />
          </button>
          {editingId && (
            <button className="admin-secondary" onClick={() => { setEditingId(null); setForm(EMPTY_FORM); setError('') }} type="button">
              수정 취소
            </button>
          )}
        </div>
      </form>

      <section className="admin-list">
        <div className="section-label">
          <span>CABIN MENUS</span>
          <span>{String(menus.length).padStart(2, '0')}</span>
        </div>
        {menus.length === 0 && <p className="flight-message">등록된 메뉴가 없습니다.</p>}
        {menus.map((menu) => (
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
                  <span className={menu.isAvailable ? '' : 'flight-closed'}>
                    {menu.isAvailable ? '판매 중' : '판매 중지'}
                  </span>
                </div>
                <p>{menu.description || '설명 없음'}</p>
                <p>{menu.kind === 'drink' ? '음료' : '음식'} · 재고 {menu.stock}</p>
              </div>
            </div>

            <div className="cabin-menu__controls">
              <label>
                재고 변경 수량
                <input
                  inputMode="numeric"
                  min={1}
                  onChange={(event) => setStockDrafts((current) => ({ ...current, [menu.id]: event.target.value }))}
                  type="number"
                  value={stockDrafts[menu.id] ?? '1'}
                />
              </label>
              <div className="admin-flight__actions">
                <button disabled={pending} onClick={() => void changeStock(menu, 1)} type="button">재고 증가</button>
              </div>
              <label className="cabin-menu__file">
                이미지 등록 및 변경
                <input
                  accept="image/jpeg,image/png,image/webp"
                  disabled={pending}
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    void changeImage(menu, file)
                  }}
                  type="file"
                />
              </label>
            </div>

            {confirmDelete === menu.id ? (
              <div className="cancel-confirm">
                <div>
                  <strong>{menu.name} 메뉴를 삭제할까요?</strong>
                  <p>주문 기록이 있으면 삭제되지 않습니다. 그때는 판매 중지를 사용해 주세요.</p>
                </div>
                <div className="cancel-confirm__actions">
                  <button onClick={() => setConfirmDelete(null)} type="button">유지하기</button>
                  <button disabled={pending} onClick={() => void remove(menu)} type="button">삭제 확정</button>
                </div>
              </div>
            ) : (
              <div className="admin-flight__actions">
                <button
                  onClick={() => {
                    setEditingId(menu.id)
                    setForm({
                      name: menu.name,
                      description: menu.description,
                      kind: menu.kind,
                      stock: String(menu.stock),
                      isAvailable: menu.isAvailable,
                    })
                    setError('')
                    setMessage('')
                    window.scrollTo(0, 0)
                  }}
                  type="button"
                >
                  수정
                </button>
                <button disabled={pending} onClick={() => void toggleAvailable(menu)} type="button">
                  {menu.isAvailable ? '판매 중지' : '판매 재개'}
                </button>
                <button onClick={() => setConfirmDelete(menu.id)} type="button">삭제</button>
              </div>
            )}
          </article>
        ))}
      </section>

      {([
        ['진행 중 주문', openOrders],
        ['완료 주문', completedOrders],
        ['취소 주문', cancelledOrders],
      ] as const).map(([title, rows]) => (
        <section className="admin-list" key={title}>
          <div className="section-label">
            <span>{title}</span>
            <span>{String(rows.length).padStart(2, '0')}</span>
          </div>
          {rows.length === 0 && <p className="flight-message">해당하는 주문이 없습니다.</p>}
          {rows.map((order) => (
            <article className="admin-flight" key={order.id}>
              <div className="admin-flight__head">
                <strong>{order.flightNumber}</strong>
                <span>좌석 {order.seat}</span>
                <span>{ORDER_STATUS[order.status]}</span>
              </div>
              <p>주문 {order.id.slice(0, 8)} · {order.memberName} · 학번 {order.studentId}</p>
              <p>{order.items.map((item) => `${item.menuName} ${item.quantity}`).join(', ')}</p>
              <p>{seoulDateTime(order.createdAt)}</p>
              {title === '진행 중 주문' && (
                <div className="admin-flight__actions">
                  {order.status === 'received' && (
                    <button disabled={pending} onClick={() => void changeOrder(order.id, 'preparing')} type="button">준비 중</button>
                  )}
                  <button disabled={pending} onClick={() => void changeOrder(order.id, 'completed')} type="button">주문 완료</button>
                  <button disabled={pending} onClick={() => void cancelOrder(order.id)} type="button">주문 취소</button>
                </div>
              )}
            </article>
          ))}
        </section>
      ))}

      {([
        ['진행 중 호출', openRequests],
        ['완료 호출', completedRequests],
        ['취소 호출', cancelledRequests],
      ] as const).map(([title, rows]) => (
        <section className="admin-list" key={title}>
          <div className="section-label">
            <span>{title}</span>
            <span>{String(rows.length).padStart(2, '0')}</span>
          </div>
          {rows.length === 0 && <p className="flight-message">해당하는 호출이 없습니다.</p>}
          {rows.map((request) => (
            <article className="admin-flight" key={request.id}>
              <div className="admin-flight__head">
                <strong>{request.flightNumber}</strong>
                <span>좌석 {request.seat}</span>
                <span>{CREW_STATUS[request.status]}</span>
              </div>
              <p>요청 {request.id.slice(0, 8)} · {request.memberName} · 학번 {request.studentId}</p>
              <p>{CREW_KIND[request.kind]}{request.detail ? ` · ${request.detail}` : ''}</p>
              <p>{seoulDateTime(request.createdAt)}</p>
              {title === '진행 중 호출' && (
                <div className="admin-flight__actions">
                  {request.status === 'received' && (
                    <button disabled={pending} onClick={() => void changeCrew(request.id, 'in_progress')} type="button">처리 중</button>
                  )}
                  <button disabled={pending} onClick={() => void changeCrew(request.id, 'completed')} type="button">요청 완료</button>
                  <button disabled={pending} onClick={() => void cancelCrew(request.id)} type="button">요청 취소</button>
                </div>
              )}
            </article>
          ))}
        </section>
      ))}

      <Link className="admin-link" to={ROUTES.adminFlights}>항공편 관리</Link>
    </main>
  )
}
