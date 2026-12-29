import type { Handler, HandlerEvent } from '@netlify/functions'
import { handleApi } from '../../server/api.ts'

function apiEnv() {
  return {
    supabaseUrl: (process.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/$/, ''),
    anonKey: (process.env.VITE_SUPABASE_ANON_KEY ?? '').trim(),
    serverSecret: (process.env.SESSION_SERVER_SECRET ?? '').trim(),
    serviceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim(),
  }
}

// Rewrites send `/.netlify/functions/api` here; keep the browser path for routing and origin checks.
function requestUrl(event: HandlerEvent): string {
  const header = (name: string) => {
    const key = Object.keys(event.headers).find((h) => h.toLowerCase() === name)
    return key ? (event.headers[key] ?? '') : ''
  }
  const original = header('x-nf-request-url') || header('x-netlify-original-url')
  if (original.startsWith('http://') || original.startsWith('https://')) return original
  if (original.startsWith('/')) {
    const host = header('host') || header('x-forwarded-host') || 'localhost'
    const proto = header('x-forwarded-proto') || 'https'
    return `${proto}://${host}${original}`
  }
  if (event.rawUrl) return event.rawUrl
  const host = header('host') || 'localhost'
  const proto = header('x-forwarded-proto') || 'https'
  const path = event.path.includes('/.netlify/functions/') ? '/api' : event.path
  return `${proto}://${host}${path}`
}

function headersForFetch(event: HandlerEvent): Headers {
  const headers = new Headers()
  for (const [key, value] of Object.entries(event.headers)) {
    if (value) headers.set(key, value)
  }
  return headers
}

export const handler: Handler = async (event) => {
  const url = requestUrl(event)
  const hasBody = event.httpMethod !== 'GET' && event.httpMethod !== 'HEAD'
  const body = hasBody && event.body
    ? event.isBase64Encoded ? Buffer.from(event.body, 'base64') : event.body
    : undefined
  const request = new Request(url, { method: event.httpMethod, headers: headersForFetch(event), body })
  const response = await handleApi(request, apiEnv())
  const headers = Object.fromEntries(response.headers.entries())
  return { statusCode: response.status, headers, body: await response.text() }
}