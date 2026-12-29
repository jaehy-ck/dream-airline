export const ROUTES = {
  root: '/',
  login: '/login',
  booking: '/booking',
  profile: '/profile',
  adminFlights: '/admin/flights',
  adminCabin: '/admin/cabin',
  cabinOrder: '/cabin/order',
  cabinCrew: '/cabin/crew',
  game: '/game',
  gameRanking: '/game/ranking',
} as const

export type AppRoute = (typeof ROUTES)[keyof typeof ROUTES]
