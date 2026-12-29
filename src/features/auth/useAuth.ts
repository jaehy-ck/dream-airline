import { useContext } from 'react'
import { AuthContext } from '@/features/auth/session-context'

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return value
}

export function useMember() {
  const { member } = useAuth()
  if (!member) {
    throw new Error('useMember requires a signed-in member')
  }
  return member
}
