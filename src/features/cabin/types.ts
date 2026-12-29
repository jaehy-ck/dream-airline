export type CabinMenuKind = 'food' | 'drink'

export type CabinMenu = {
  id: string
  name: string
  description: string
  kind: CabinMenuKind
  priceWon: number
  imagePath: string | null
  imageUrl: string | null
  stock: number
  isAvailable: boolean
  orderable: boolean
}

export type CabinOrderStatus = 'received' | 'preparing' | 'completed' | 'cancelled'

export type CabinOrderItem = {
  id: string
  menuId: string
  menuName: string
  unitPriceWon: number
  quantity: number
  lineTotalWon: number
}

export type CabinOrder = {
  id: string
  bookingId: string
  flightId: string
  seat: string
  status: CabinOrderStatus
  totalWon: number
  createdAt: string
  flightNumber: string
  items: CabinOrderItem[]
}

export type AdminCabinOrder = CabinOrder & {
  studentId: string
  memberName: string
}

export type CabinOrderBooking = {
  id: string
  seat: string
  flightNumber: string
  origin: string
  destination: string
  boardingStartsAt: string
  arrivesAt: string
}

export type CrewRequestKind = 'water' | 'blanket' | 'extra' | 'other'
export type CrewRequestStatus = 'received' | 'in_progress' | 'completed' | 'cancelled'

export type CrewRequest = {
  id: string
  bookingId: string
  flightId: string
  seat: string
  kind: CrewRequestKind
  detail: string
  status: CrewRequestStatus
  createdAt: string
  flightNumber: string
}

export type AdminCrewRequest = CrewRequest & {
  studentId: string
  memberName: string
}
