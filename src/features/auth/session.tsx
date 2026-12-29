import { useEffect, useState, type ReactNode } from 'react'
import type { MemberProfile } from '@/features/auth/types'
import { AuthContext } from '@/features/auth/session-context'
import { endSession, readSession } from '@/features/auth/api'
import { fetchMyBooking } from '@/features/bookings/api'
import type { Member } from '@/features/members/types'

async function withBooking(profile: MemberProfile): Promise<Member> {
  const result = await fetchMyBooking()
  return { ...profile, booking: result.ok ? result.data : null, draft: null }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [member, setMember] = useState<Member | null>(null)
  const [ready, setReady] = useState(false)
  const [hasLoggedOut, setHasLoggedOut] = useState(false)

  useEffect(() => {
    let cancelled = false
    void readSession().then(async (profile) => {
      if (cancelled) return
      if (profile) setMember(await withBooking(profile))
      if (!cancelled) setReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [])

  function completeLogin(profile: MemberProfile) {
    setMember({ ...profile, booking: null, draft: null })
    void withBooking(profile).then(setMember)
  }

  function logout() {
    setHasLoggedOut(true)
    setMember(null)
    void endSession()
  }

  function updateMember(nextMember: Member) {
    setMember(nextMember)
  }

  async function refreshBooking() {
    if (!member) return
    const result = await fetchMyBooking()
    if (result.ok) setMember({ ...member, booking: result.data, draft: null })
  }

  if (!ready) {
    return (
      <main className="grid min-h-svh place-items-center bg-[#f4f3ef] text-sm text-[#4f5667]">
        로그인 상태를 확인하고 있습니다.
      </main>
    )
  }

  return (
    <AuthContext.Provider
      value={{ member, hasLoggedOut, storageError: false, completeLogin, logout, updateMember, refreshBooking }}
    >
      {children}
    </AuthContext.Provider>
  )
}
