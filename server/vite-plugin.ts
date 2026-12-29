import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import { handleApi } from './api.ts'

// Runs server/api.ts inside `vite dev` and `vite preview`.
export function apiPlugin(env: Record<string, string>): Plugin {
  const apiEnv = {
    supabaseUrl: (env.VITE_SUPABASE_URL ?? '').trim().replace(/\/$/, ''),
    anonKey: (env.VITE_SUPABASE_ANON_KEY ?? '').trim(),
    serverSecret: (env.SESSION_SERVER_SECRET ?? '').trim(),
    serviceRoleKey: (env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim(),
  }

  async function run(req: IncomingMessage, res: ServerResponse) {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk as Buffer)
    const headers = new Headers()
    for (const name of ['cookie', 'origin', 'content-type']) {
      const value = req.headers[name]
      if (typeof value === 'string') headers.set(name, value)
    }
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD'
    const request = new Request(`http://${req.headers.host}${req.url}`, {
      method: req.method,
      headers,
      body: hasBody ? Buffer.concat(chunks) : undefined,
    })
    const response = await handleApi(request, apiEnv)
    res.statusCode = response.status
    response.headers.forEach((value, name) => res.setHeader(name, value))
    res.end(await response.text())
  }

  const middleware = (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => {
    if (!req.url?.startsWith('/api/')) return next()
    run(req, res).catch(next)
  }

  return {
    name: 'dream-airline-api',
    configureServer: (server) => void server.middlewares.use(middleware),
    configurePreviewServer: (server) => void server.middlewares.use(middleware),
  }
}
