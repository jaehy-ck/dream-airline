import type { Config } from '@netlify/functions'
import { handleApi } from '../../server/api.ts'

function apiEnv() {
  return {
    supabaseUrl: (process.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/$/, ''),
    anonKey: (process.env.VITE_SUPABASE_ANON_KEY ?? '').trim(),
    serverSecret: (process.env.SESSION_SERVER_SECRET ?? '').trim(),
    serviceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim(),
  }
}

// Same handler as vite dev middleware; Netlify runs it for /api/* in production.
export default async (request: Request) => handleApi(request, apiEnv())

export const config: Config = {
  path: '/api/*',
}