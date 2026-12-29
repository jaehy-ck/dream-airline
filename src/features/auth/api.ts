import { authErrorMessage, isNetworkError } from '@/features/auth/errors'
import type { MemberProfile } from '@/features/auth/types'

type RpcCode =
  | 'logged_in'
  | 'not_found'
  | 'admin_required'
  | 'invalid_student'
  | 'invalid_name'
  | 'invalid_birth'
  | 'name_mismatch'
  | 'duplicate'
  | 'password_required'
  | 'weak_password'
  | 'invalid_password'
  | 'password_mismatch'
  | 'rate_limited'
  | 'signed_out'
  | 'forbidden'

type RpcMember = {
  id: string
  student_id: string
  name: string
  role: 'user' | 'admin'
  created_at: string
  last_login_at: string | null
}

type RpcPayload = {
  ok: boolean
  code: RpcCode
  member?: RpcMember
}

export type AuthRequestResult =
  | { ok: true; code: 'logged_in'; member: MemberProfile }
  | { ok: true; code: 'not_found' }
  | { ok: true; code: 'admin_required' }
  | { ok: true; code: 'password_required' }
  | { ok: false; message: string }

function toProfile(member: RpcMember): MemberProfile {
  return {
    id: member.id,
    studentId: member.student_id,
    name: member.name,
    role: member.role,
    joinedAt: member.created_at,
    lastLoginAt: member.last_login_at,
  }
}

async function callAuthApi(
  path: string,
  body?: Record<string, string>,
): Promise<AuthRequestResult> {
  try {
    const response = await fetch(path, {
      method: body ? 'POST' : 'GET',
      credentials: 'include',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
    const payload = (await response.json()) as RpcPayload | null
    if (!payload || typeof payload !== 'object' || !payload.code) {
      return { ok: false, message: authErrorMessage('db') }
    }

    if (payload.ok && payload.code === 'logged_in' && payload.member) {
      return { ok: true, code: 'logged_in', member: toProfile(payload.member) }
    }
    if (payload.ok && payload.code === 'not_found') return { ok: true, code: 'not_found' }
    if (payload.ok && payload.code === 'admin_required') return { ok: true, code: 'admin_required' }
    if (payload.ok && payload.code === 'password_required') return { ok: true, code: 'password_required' }

    return { ok: false, message: authErrorMessage(payload.code) }
  } catch (error) {
    return { ok: false, message: authErrorMessage(isNetworkError(error) ? 'network' : 'db') }
  }
}

export function beginLogin(studentId: string, name: string) {
  return callAuthApi('/api/auth/begin', { studentId, name })
}

export function signupMember(studentId: string, name: string, birthYear: string, password: string) {
  return callAuthApi('/api/auth/signup', {
    studentId,
    name,
    // Only the year is collected; the RPC expects a full date.
    birthDate: `${birthYear}-01-01`,
    password,
  })
}

export function verifyAdmin(studentId: string, name: string, password: string) {
  return callAuthApi('/api/auth/admin-password', { studentId, name, password })
}

export function verifyMember(studentId: string, name: string, password: string) {
  return callAuthApi('/api/auth/member-password', { studentId, name, password })
}

export async function readSession(): Promise<MemberProfile | null> {
  const result = await callAuthApi('/api/auth/session')
  return result.ok && result.code === 'logged_in' ? result.member : null
}

export async function endSession() {
  try {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' })
  } catch {
    // The local session is cleared even if the server request fails.
  }
}
