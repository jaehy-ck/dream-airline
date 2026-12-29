import { createContext } from 'react'
import type { MemberProfile } from '@/features/auth/types'
import type { Member } from '@/features/members/types'

export type AuthContextValue = {
  member: Member | null
  hasLoggedOut: boolean
  storageError: boolean
  completeLogin: (profile: MemberProfile) => void
  logout: () => void
  updateMember: (nextMember: Member) => void
  refreshBooking: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
