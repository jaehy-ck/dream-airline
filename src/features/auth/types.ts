export type Screen = 'home' | 'booking' | 'game' | 'profile'

export type MemberRole = 'user' | 'admin'

export type MemberProfile = {
  id: string
  studentId: string
  name: string
  role: MemberRole
  joinedAt: string
  lastLoginAt: string | null
}

export type AuthIdentity = {
  studentId: string
  name: string
}
