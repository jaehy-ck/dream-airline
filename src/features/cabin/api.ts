import type {
  AdminCabinOrder,
  AdminCrewRequest,
  CabinMenu,
  CabinOrder,
  CabinOrderBooking,
  CabinOrderItem,
  CabinOrderStatus,
  CrewRequest,
  CrewRequestKind,
} from '@/features/cabin/types'

type ApiMenu = {
  id: string
  name: string
  description: string
  kind?: string
  price_won: number
  image_path: string | null
  image_url: string | null
  stock: number
  is_available: boolean
  orderable: boolean
}

type ApiOrderItem = {
  id: string
  menu_id: string
  menu_name: string
  unit_price_won: number
  quantity: number
  line_total_won: number
}

type ApiOrder = {
  id: string
  booking_id: string
  flight_id: string
  seat_label: string
  status: CabinOrderStatus
  total_won: number
  created_at: string
  flight_number: string
  items?: ApiOrderItem[]
  student_id?: string
  member_name?: string
}

type ApiOrderBooking = {
  id: string
  seat_label: string
  flight_number: string
  origin: string
  destination: string
  boarding_starts_at: string
  arrives_at: string
}

type ApiCrewRequest = {
  id: string
  booking_id: string
  flight_id: string
  seat_label: string
  kind: CrewRequestKind
  detail: string
  status: CrewRequest['status']
  created_at: string
  flight_number: string
  student_id?: string
  member_name?: string
}

type ApiPayload = {
  ok: boolean
  code: string
  menu?: ApiMenu
  menus?: ApiMenu[]
  order?: ApiOrder
  orders?: ApiOrder[]
  bookings?: ApiOrderBooking[]
  request?: ApiCrewRequest
  requests?: ApiCrewRequest[]
}

export type CabinResult<T> = { ok: true; data: T } | { ok: false; code: string; message: string }

const MESSAGES: Record<string, string> = {
  signed_out: '로그인이 만료되었습니다. 다시 로그인해 주세요.',
  forbidden: '관리자만 사용할 수 있습니다.',
  invalid_menu: '메뉴 이름, 설명, 가격, 재고를 다시 확인해 주세요.',
  invalid_price: '가격은 0 이상의 정수로 입력해 주세요.',
  invalid_stock: '재고 변경 수량을 다시 확인해 주세요.',
  stock_negative: '재고는 0보다 작아질 수 없습니다.',
  menu_not_found: '메뉴를 찾을 수 없습니다. 목록을 새로 불러와 주세요.',
  menu_has_orders: '주문 기록이 있는 메뉴는 삭제할 수 없습니다. 판매 중지를 사용해 주세요.',
  invalid_image: 'JPEG, PNG, WEBP 이미지만 올릴 수 있습니다.',
  image_too_large: '이미지는 2MB 이하여야 합니다.',
  image_upload_failed: '이미지를 저장하지 못했습니다. 기존 메뉴는 그대로입니다.',
  storage_not_configured: '이미지 저장소가 아직 설정되지 않았습니다.',
  booking_not_found: '예약을 찾을 수 없습니다.',
  order_closed: '탑승 시작 후부터 도착 전까지만 주문할 수 있습니다.',
  invalid_order: '주문 내용을 다시 확인해 주세요.',
  order_limit: '한 손님은 음식 하나와 음료 하나만 주문할 수 있습니다.',
  menu_unavailable: '판매가 중지된 메뉴가 있습니다.',
  stock_short: '재고가 부족한 메뉴가 있습니다. 수량을 다시 확인해 주세요.',
  order_not_found: '주문을 찾을 수 없습니다.',
  already_cancelled: '이미 취소되었습니다.',
  cancel_closed: '지금은 취소할 수 없습니다.',
  invalid_status: '이 상태로는 변경할 수 없습니다.',
  request_closed: '탑승 시작 후부터 도착 전까지만 승무원을 호출할 수 있습니다.',
  invalid_request: '요청 내용을 다시 확인해 주세요.',
  request_open: '이 예약에는 처리 중인 요청이 있습니다.',
  request_not_found: '요청을 찾을 수 없습니다.',
  network: '네트워크 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.',
}

export const cabinErrorMessage = (code: string) =>
  MESSAGES[code] ?? '데이터베이스에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.'

function toMenu(menu: ApiMenu): CabinMenu {
  return {
    id: menu.id,
    name: menu.name,
    description: menu.description,
    kind: menu.kind === 'drink' ? 'drink' : 'food',
    priceWon: menu.price_won,
    imagePath: menu.image_path,
    imageUrl: menu.image_url,
    stock: menu.stock,
    isAvailable: menu.is_available,
    orderable: menu.orderable,
  }
}

async function call<T>(path: string, body: unknown, pick: (payload: ApiPayload) => T): Promise<CabinResult<T>> {
  try {
    const response = await fetch(path, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const payload = (await response.json()) as ApiPayload
    if (payload.ok) return { ok: true, data: pick(payload) }
    return { ok: false, code: payload.code, message: cabinErrorMessage(payload.code) }
  } catch {
    return { ok: false, code: 'network', message: cabinErrorMessage('network') }
  }
}

export const fetchCabinMenus = () =>
  call<CabinMenu[]>('/api/cabin/menus', {}, (payload) => (payload.menus ?? []).map(toMenu))

export const fetchAdminCabinMenus = () =>
  call<CabinMenu[]>('/api/admin/cabin/menus/list', {}, (payload) => (payload.menus ?? []).map(toMenu))

export const saveCabinMenu = (id: string | null, menu: { name: string; description: string; kind: string; stock: string; isAvailable: boolean }) =>
  call<CabinMenu>('/api/admin/cabin/menus/save', {
    id: id ?? '',
    menu: {
      name: menu.name,
      description: menu.description,
      kind: menu.kind,
      stock: menu.stock,
      isAvailable: menu.isAvailable,
    },
  }, (payload) => toMenu(payload.menu as ApiMenu))

export const setCabinMenuPrice = (id: string, priceWon: number) =>
  call<CabinMenu>('/api/admin/cabin/menus/price', { id, priceWon }, (payload) => toMenu(payload.menu as ApiMenu))

export const adjustCabinMenuStock = (id: string, delta: number) =>
  call<CabinMenu>('/api/admin/cabin/menus/stock', { id, delta }, (payload) => toMenu(payload.menu as ApiMenu))

export const setCabinMenuAvailable = (id: string, available: boolean) =>
  call<CabinMenu>('/api/admin/cabin/menus/available', { id, available }, (payload) => toMenu(payload.menu as ApiMenu))

export const deleteCabinMenu = (id: string) =>
  call<CabinMenu>('/api/admin/cabin/menus/delete', { id }, (payload) => toMenu(payload.menu as ApiMenu))

function toOrderItem(item: ApiOrderItem): CabinOrderItem {
  return {
    id: item.id,
    menuId: item.menu_id,
    menuName: item.menu_name,
    unitPriceWon: item.unit_price_won,
    quantity: item.quantity,
    lineTotalWon: item.line_total_won,
  }
}

function toCrewRequest(request: ApiCrewRequest): CrewRequest {
  return {
    id: request.id,
    bookingId: request.booking_id,
    flightId: request.flight_id,
    seat: request.seat_label,
    kind: request.kind,
    detail: request.detail,
    status: request.status,
    createdAt: request.created_at,
    flightNumber: request.flight_number,
  }
}

function toOrder(order: ApiOrder): CabinOrder {
  return {
    id: order.id,
    bookingId: order.booking_id,
    flightId: order.flight_id,
    seat: order.seat_label,
    status: order.status,
    totalWon: order.total_won,
    createdAt: order.created_at,
    flightNumber: order.flight_number,
    items: (order.items ?? []).map(toOrderItem),
  }
}

export const fetchCabinOrderBookings = () =>
  call<CabinOrderBooking[]>('/api/cabin/orders/bookings', {}, (payload) =>
    (payload.bookings ?? []).map((booking) => ({
      id: booking.id,
      seat: booking.seat_label,
      flightNumber: booking.flight_number,
      origin: booking.origin,
      destination: booking.destination,
      boardingStartsAt: booking.boarding_starts_at,
      arrivesAt: booking.arrives_at,
    })),
  )

export const confirmCabinOrder = (bookingId: string, items: { menuId: string; quantity: number }[]) =>
  call<CabinOrder>('/api/cabin/orders/confirm', { bookingId, items }, (payload) => toOrder(payload.order as ApiOrder))

export const fetchMyCabinOrders = () =>
  call<CabinOrder[]>('/api/cabin/orders/mine', {}, (payload) => (payload.orders ?? []).map(toOrder))

export const cancelCabinOrder = (id: string) =>
  call<CabinOrder>('/api/cabin/orders/cancel', { id }, (payload) => toOrder(payload.order as ApiOrder))

export const fetchAdminCabinOrders = (scope: 'open' | 'completed' | 'cancelled') =>
  call<AdminCabinOrder[]>('/api/admin/cabin/orders/list', { scope }, (payload) =>
    (payload.orders ?? []).map((order) => ({
      ...toOrder(order),
      studentId: order.student_id ?? '',
      memberName: order.member_name ?? '',
    })),
  )

export const setAdminCabinOrderStatus = (id: string, status: 'preparing' | 'completed') =>
  call<CabinOrder>('/api/admin/cabin/orders/status', { id, status }, (payload) => toOrder(payload.order as ApiOrder))

export const cancelAdminCabinOrder = (id: string) =>
  call<CabinOrder>('/api/admin/cabin/orders/cancel', { id }, (payload) => toOrder(payload.order as ApiOrder))

export const fetchCrewRequestBookings = () =>
  call<CabinOrderBooking[]>('/api/cabin/crew/bookings', {}, (payload) =>
    (payload.bookings ?? []).map((booking) => ({
      id: booking.id,
      seat: booking.seat_label,
      flightNumber: booking.flight_number,
      origin: booking.origin,
      destination: booking.destination,
      boardingStartsAt: booking.boarding_starts_at,
      arrivesAt: booking.arrives_at,
    })),
  )

export const createCrewRequest = (bookingId: string, kind: CrewRequestKind, detail: string) =>
  call<CrewRequest>('/api/cabin/crew/create', { bookingId, kind, detail }, (payload) =>
    toCrewRequest(payload.request as ApiCrewRequest),
  )

export const fetchMyCrewRequests = () =>
  call<CrewRequest[]>('/api/cabin/crew/mine', {}, (payload) => (payload.requests ?? []).map(toCrewRequest))

export const cancelCrewRequest = (id: string) =>
  call<CrewRequest>('/api/cabin/crew/cancel', { id }, (payload) => toCrewRequest(payload.request as ApiCrewRequest))

export const fetchAdminCrewRequests = (scope: 'open' | 'completed' | 'cancelled') =>
  call<AdminCrewRequest[]>('/api/admin/cabin/crew/list', { scope }, (payload) =>
    (payload.requests ?? []).map((request) => ({
      ...toCrewRequest(request),
      studentId: request.student_id ?? '',
      memberName: request.member_name ?? '',
    })),
  )

export const setAdminCrewRequestStatus = (id: string, status: 'in_progress' | 'completed') =>
  call<CrewRequest>('/api/admin/cabin/crew/status', { id, status }, (payload) =>
    toCrewRequest(payload.request as ApiCrewRequest),
  )

export const cancelAdminCrewRequest = (id: string) =>
  call<CrewRequest>('/api/admin/cabin/crew/cancel', { id }, (payload) =>
    toCrewRequest(payload.request as ApiCrewRequest),
  )

export async function uploadCabinMenuImage(id: string, image: File): Promise<CabinResult<CabinMenu>> {
  try {
    const body = new FormData()
    body.set('id', id)
    body.set('image', image)
    const response = await fetch('/api/admin/cabin/menus/image', {
      method: 'POST',
      credentials: 'include',
      body,
    })
    const payload = (await response.json()) as ApiPayload
    if (payload.ok && payload.menu) return { ok: true, data: toMenu(payload.menu) }
    return { ok: false, code: payload.code, message: cabinErrorMessage(payload.code) }
  } catch {
    return { ok: false, code: 'network', message: cabinErrorMessage('network') }
  }
}
