// Same-origin API. Uses the standard Request/Response, so any host can run it.
// The browser only ever holds an HttpOnly cookie; the database decides who the caller is.

import {
  CABIN_IMAGE_MAX_BYTES,
  deleteCabinImage,
  detectCabinImage,
  newCabinImagePath,
  safeCabinImagePath,
  uploadCabinImage,
} from './cabin-image.ts'

const COOKIE = 'da_session'
const SESSION_MAX_AGE = 60 * 60 * 12
const MAX_BODY = 16_384
const MAX_IMAGE_BODY = CABIN_IMAGE_MAX_BYTES + 64_000
const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

export type ApiEnv = { supabaseUrl: string; anonKey: string; serverSecret: string; serviceRoleKey: string }

type Body = Record<string, unknown>
type Payload = Record<string, unknown> & { ok?: boolean; code?: string; session_token?: string }
type Route = { fn: string; args: (body: Body) => Record<string, unknown> }

const text = (value: unknown) => (typeof value === 'string' ? value : '')
const integer = (value: unknown) => (typeof value === 'number' && Number.isInteger(value) ? value : null)

const credentials = (body: Body) => ({
  p_student_id: text(body.studentId),
  p_name: text(body.name),
  p_password: text(body.password),
})

const authRoutes: Record<string, Route> = {
  '/api/auth/begin': {
    fn: 'auth_server_begin_login',
    args: (body) => ({ p_student_id: text(body.studentId), p_name: text(body.name) }),
  },
  '/api/auth/signup': {
    fn: 'auth_server_signup',
    args: (body) => ({ ...credentials(body), p_birth_date: text(body.birthDate) }),
  },
  '/api/auth/member-password': { fn: 'auth_server_verify_member', args: credentials },
  '/api/auth/admin-password': { fn: 'auth_server_verify_admin', args: credentials },
}

// These need a session. Admin rights are checked in the database function.
const memberRoutes: Record<string, Route> = {
  '/api/flights/airports': { fn: 'flight_airports', args: () => ({}) },
  '/api/flights/search': {
    fn: 'flight_search',
    args: (body) => ({
      p_origin: text(body.origin),
      p_destination: text(body.destination),
      p_date: text(body.date),
      p_band: text(body.band),
    }),
  },
  '/api/flights/get': { fn: 'flight_get', args: (body) => ({ p_id: text(body.id) }) },
  '/api/admin/flights/list': { fn: 'flight_admin_list', args: () => ({}) },
  '/api/admin/flights/save': {
    fn: 'flight_admin_save',
    args: (body) => ({ p_id: text(body.id), p_flight: body.flight ?? {} }),
  },
  '/api/admin/flights/set-open': {
    fn: 'flight_admin_set_open',
    args: (body) => ({ p_id: text(body.id), p_open: body.open === true }),
  },
  '/api/admin/flights/delete': { fn: 'flight_admin_delete', args: (body) => ({ p_id: text(body.id) }) },
  '/api/flights/seats': { fn: 'flight_seats_list', args: (body) => ({ p_id: text(body.id) }) },
  '/api/flights/mode': { fn: 'flight_mode_mine', args: () => ({}) },
  '/api/admin/flights/modes': { fn: 'flight_mode_admin_list', args: () => ({}) },
  '/api/bookings/confirm': {
    fn: 'booking_confirm',
    args: (body) => ({ p_flight_id: text(body.flightId), p_seat: text(body.seat) }),
  },
  '/api/bookings/mine': { fn: 'booking_mine', args: () => ({}) },
  '/api/bookings/list': { fn: 'booking_mine_list', args: () => ({}) },
  '/api/bookings/ended': { fn: 'booking_ended_mine', args: () => ({}) },
  '/api/bookings/cancel': { fn: 'booking_cancel', args: (body) => ({ p_id: text(body.id) }) },
  '/api/admin/bookings/list': { fn: 'booking_admin_list', args: () => ({}) },
  '/api/admin/flights/ended': { fn: 'flight_admin_ended_list', args: () => ({}) },
  '/api/admin/flights/ended-detail': {
    fn: 'flight_admin_ended_detail',
    args: (body) => ({ p_id: text(body.id) }),
  },
  '/api/cabin/menus': { fn: 'cabin_menus_list', args: () => ({}) },
  '/api/admin/cabin/menus/list': { fn: 'cabin_menu_admin_list', args: () => ({}) },
  '/api/admin/cabin/menus/save': {
    fn: 'cabin_menu_admin_save',
    args: (body) => ({ p_id: text(body.id), p_menu: body.menu ?? {} }),
  },
  '/api/admin/cabin/menus/price': {
    fn: 'cabin_menu_admin_set_price',
    args: (body) => ({ p_id: text(body.id), p_price: integer(body.priceWon) }),
  },
  '/api/admin/cabin/menus/stock': {
    fn: 'cabin_menu_admin_adjust_stock',
    args: (body) => ({ p_id: text(body.id), p_delta: integer(body.delta) }),
  },
  '/api/admin/cabin/menus/available': {
    fn: 'cabin_menu_admin_set_available',
    args: (body) => ({ p_id: text(body.id), p_available: body.available === true }),
  },
  '/api/admin/cabin/menus/delete': { fn: 'cabin_menu_admin_delete', args: (body) => ({ p_id: text(body.id) }) },
  '/api/cabin/orders/bookings': { fn: 'cabin_order_bookings', args: () => ({}) },
  '/api/cabin/orders/confirm': {
    fn: 'cabin_order_confirm',
    args: (body) => ({
      p_booking_id: text(body.bookingId),
      p_items: Array.isArray(body.items) ? body.items : [],
    }),
  },
  '/api/cabin/orders/mine': { fn: 'cabin_orders_mine', args: () => ({}) },
  '/api/cabin/orders/cancel': { fn: 'cabin_order_cancel', args: (body) => ({ p_id: text(body.id) }) },
  '/api/admin/cabin/orders/list': {
    fn: 'cabin_order_admin_list',
    args: (body) => ({ p_scope: text(body.scope) }),
  },
  '/api/admin/cabin/orders/status': {
    fn: 'cabin_order_admin_set_status',
    args: (body) => ({ p_id: text(body.id), p_status: text(body.status) }),
  },
  '/api/admin/cabin/orders/cancel': { fn: 'cabin_order_admin_cancel', args: (body) => ({ p_id: text(body.id) }) },
  '/api/cabin/crew/bookings': { fn: 'crew_request_bookings', args: () => ({}) },
  '/api/cabin/crew/create': {
    fn: 'crew_request_create',
    args: (body) => ({
      p_booking_id: text(body.bookingId),
      p_kind: text(body.kind),
      p_detail: text(body.detail),
    }),
  },
  '/api/cabin/crew/mine': { fn: 'crew_requests_mine', args: () => ({}) },
  '/api/cabin/crew/cancel': { fn: 'crew_request_cancel', args: (body) => ({ p_id: text(body.id) }) },
  '/api/admin/cabin/crew/list': {
    fn: 'crew_request_admin_list',
    args: (body) => ({ p_scope: text(body.scope) }),
  },
  '/api/admin/cabin/crew/status': {
    fn: 'crew_request_admin_set_status',
    args: (body) => ({ p_id: text(body.id), p_status: text(body.status) }),
  },
  '/api/admin/cabin/crew/cancel': { fn: 'crew_request_admin_cancel', args: (body) => ({ p_id: text(body.id) }) },
  '/api/game/start': { fn: 'sky_racer_start', args: () => ({}) },
  '/api/game/finish': {
    fn: 'sky_racer_finish',
    args: (body) => ({ p_run_id: text(body.runId), p_stats: gameStats(body) }),
  },
  '/api/game/ranking': { fn: 'sky_racer_ranking', args: () => ({}) },
}

// Only whole numbers go on. The database checks the flight and calculates the score itself.
function gameStats(body: Body) {
  const group = (value: unknown) => (value && typeof value === 'object' && !Array.isArray(value) ? value as Body : {})
  const rings = group(body.rings)
  const boosted = group(body.boostedRings)
  return {
    score: integer(body.score),
    play_ms: integer(body.playMs),
    boost_ms: integer(body.boostMs),
    dash_ms: integer(body.dashMs),
    boosters: integer(body.boosters),
    basic: integer(rings.basic),
    gold: integer(rings.gold),
    star: integer(rings.star),
    boosted_basic: integer(boosted.basic),
    boosted_gold: integer(boosted.gold),
    boosted_star: integer(boosted.star),
  }
}

const CREW_KINDS = new Set(['water', 'blanket', 'extra', 'other'])

function crewInputError(path: string, body: Body) {
  if (path === '/api/cabin/crew/create') {
    const kind = text(body.kind)
    const detail = text(body.detail).trim()
    if (!UUID_RE.test(text(body.bookingId)) || !CREW_KINDS.has(kind) || detail.length > 200) return 'invalid_request'
    if (kind !== 'other' && detail !== '') return 'invalid_request'
  }
  if ((path === '/api/cabin/crew/cancel' || path === '/api/admin/cabin/crew/cancel' || path === '/api/admin/cabin/crew/status')
    && !UUID_RE.test(text(body.id))) {
    return 'request_not_found'
  }
  if (path === '/api/admin/cabin/crew/list' && !['open', 'completed', 'cancelled'].includes(text(body.scope))) {
    return 'invalid_request'
  }
  if (path === '/api/admin/cabin/crew/status' && !['in_progress', 'completed'].includes(text(body.status))) {
    return 'invalid_status'
  }
  return ''
}

function readToken(request: Request) {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [key, value = ''] = part.trim().split('=')
    if (key === COOKIE && /^[0-9a-f]{64}$/.test(value)) return value
  }
  return ''
}

export async function handleApi(request: Request, env: ApiEnv): Promise<Response> {
  const url = new URL(request.url)

  const reply = (status: number, body: unknown, cookie?: { token: string; maxAge: number }) => {
    const headers = new Headers({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    })
    if (cookie) {
      const secure = url.protocol === 'https:' ? '; Secure' : ''
      headers.set(
        'Set-Cookie',
        `${COOKIE}=${cookie.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${cookie.maxAge}${secure}`,
      )
    }
    return new Response(JSON.stringify(body), { status, headers })
  }
  const clearCookie = { token: '', maxAge: 0 }

  if (!env.supabaseUrl || !env.anonKey || !env.serverSecret) {
    return reply(503, { ok: false, code: 'not_configured' })
  }

  async function rpc(fn: string, args: Record<string, unknown>): Promise<Payload> {
    const response = await fetch(`${env.supabaseUrl}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: env.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_secret: env.serverSecret, ...args }),
      signal: AbortSignal.timeout(15_000),
    })
    const payload = (await response.json()) as Payload
    if (!response.ok) {
      console.error(`[api] ${fn} failed: ${response.status} ${payload.code ?? ''}`)
      return { ok: false, code: 'db' }
    }
    return withMenuImages(payload)
  }

  function imageUrl(path: unknown) {
    if (typeof path !== 'string' || !safeCabinImagePath(path)) return null
    return `${env.supabaseUrl}/storage/v1/object/public/cabin-menu-images/${path}`
  }

  function decorateMenu(menu: unknown) {
    if (!menu || typeof menu !== 'object' || Array.isArray(menu)) return menu
    const row = menu as Record<string, unknown>
    return { ...row, image_url: imageUrl(row.image_path) }
  }

  function withMenuImages(payload: Payload): Payload {
    if (Array.isArray(payload.menus)) {
      return { ...payload, menus: payload.menus.map(decorateMenu) }
    }
    if (payload.menu) return { ...payload, menu: decorateMenu(payload.menu) }
    return payload
  }

  async function removeStoredImage(path: unknown) {
    if (!env.serviceRoleKey || typeof path !== 'string' || !safeCabinImagePath(path)) return
    await deleteCabinImage(env.supabaseUrl, env.serviceRoleKey, path)
  }

  try {
    const token = readToken(request)

    if (request.method === 'GET' && url.pathname === '/api/auth/session') {
      if (!token) return reply(200, { ok: false, code: 'signed_out' })
      const payload = await rpc('auth_server_session', { p_token: token })
      // Drop the cookie only when the session is really over, not on a temporary failure.
      return reply(200, payload, payload.code === 'signed_out' ? clearCookie : undefined)
    }

    if (request.method !== 'POST') return reply(405, { ok: false, code: 'forbidden' })
    // Block requests sent by other sites.
    if (request.headers.get('origin') !== url.origin) return reply(403, { ok: false, code: 'forbidden' })

    if (url.pathname === '/api/admin/cabin/menus/image') {
      if (!token) return reply(401, { ok: false, code: 'signed_out' })
      if (!env.serviceRoleKey) return reply(503, { ok: false, code: 'storage_not_configured' })

      const rawImage = await request.arrayBuffer()
      if (rawImage.byteLength > MAX_IMAGE_BODY) return reply(413, { ok: false, code: 'image_too_large' })

      const form = await new Response(rawImage, {
        headers: { 'Content-Type': request.headers.get('content-type') ?? '' },
      }).formData()
      const menuId = text(form.get('id'))
      const file = form.get('image')
      if (!UUID_RE.test(menuId) || !(file instanceof File)) {
        return reply(400, { ok: false, code: 'invalid_image' })
      }
      if (file.size <= 0 || file.size > CABIN_IMAGE_MAX_BYTES) {
        return reply(413, { ok: false, code: 'image_too_large' })
      }

      const current = await rpc('cabin_menu_admin_get', { p_token: token, p_id: menuId })
      if (!current.ok) {
        const status = current.code === 'signed_out' ? 401 : current.code === 'forbidden' ? 403 : 200
        return reply(status, current)
      }

      const bytes = new Uint8Array(await file.arrayBuffer())
      const kind = detectCabinImage(bytes)
      const declared = file.type
      if (!kind || (declared !== '' && declared !== kind.mime)) {
        return reply(400, { ok: false, code: 'invalid_image' })
      }

      const path = newCabinImagePath(menuId, kind.ext)
      const uploaded = await uploadCabinImage(env.supabaseUrl, env.serviceRoleKey, path, bytes, kind.mime)
      if (!uploaded) return reply(502, { ok: false, code: 'image_upload_failed' })

      const saved = await rpc('cabin_menu_admin_set_image', { p_token: token, p_id: menuId, p_path: path })
      if (!saved.ok) {
        await removeStoredImage(path)
        const status = saved.code === 'signed_out' ? 401 : saved.code === 'forbidden' ? 403 : 200
        return reply(status, saved)
      }
      if (saved.previous_image_path && saved.previous_image_path !== path) {
        await removeStoredImage(saved.previous_image_path)
      }
      return reply(200, saved)
    }

    const raw = await request.text()
    if (raw.length > MAX_BODY) return reply(413, { ok: false, code: 'forbidden' })
    let body: Body = {}
    if (raw) {
      try {
        const parsed: unknown = JSON.parse(raw)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) body = parsed as Body
      } catch {
        return reply(400, { ok: false, code: 'forbidden' })
      }
    }

    if (url.pathname === '/api/auth/logout') {
      if (token) await rpc('auth_server_logout', { p_token: token })
      return reply(200, { ok: true, code: 'signed_out' }, clearCookie)
    }

    const authRoute = authRoutes[url.pathname]
    if (authRoute) {
      const { session_token, ...payload } = await rpc(authRoute.fn, authRoute.args(body))
      return reply(
        200,
        payload,
        payload.ok && session_token ? { token: session_token, maxAge: SESSION_MAX_AGE } : undefined,
      )
    }

    const memberRoute = memberRoutes[url.pathname]
    if (memberRoute) {
      if (!token) return reply(401, { ok: false, code: 'signed_out' })
      const crewError = crewInputError(url.pathname, body)
      if (crewError) return reply(400, { ok: false, code: crewError })
      if (
        url.pathname.startsWith('/api/admin/cabin/crew/')
        || url.pathname === '/api/admin/flights/ended'
        || url.pathname === '/api/admin/flights/ended-detail'
      ) {
        const session = await rpc('auth_server_session', { p_token: token })
        const role = session.member && typeof session.member === 'object'
          ? (session.member as { role?: unknown }).role
          : undefined
        if (!session.ok) return reply(session.code === 'signed_out' ? 401 : 200, session)
        if (role !== 'admin') return reply(403, { ok: false, code: 'forbidden' })
      }
      if (url.pathname === '/api/admin/flights/ended-detail' && !UUID_RE.test(text(body.id))) {
        return reply(200, { ok: false, code: 'flight_not_found' })
      }
      const payload = await rpc(memberRoute.fn, { p_token: token, ...memberRoute.args(body) })
      if (url.pathname === '/api/admin/cabin/menus/delete' && payload.ok) {
        const menu = payload.menu
        if (menu && typeof menu === 'object' && !Array.isArray(menu)) {
          await removeStoredImage((menu as Record<string, unknown>).image_path)
        }
      }
      const status = payload.code === 'signed_out' ? 401 : payload.code === 'forbidden' ? 403 : 200
      return reply(status, payload)
    }

    return reply(404, { ok: false, code: 'forbidden' })
  } catch {
    return reply(502, { ok: false, code: 'network' })
  }
}
