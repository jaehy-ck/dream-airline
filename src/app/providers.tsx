import type { ReactNode } from 'react'
import { AuthProvider } from '@/features/auth/session'

type AppProvidersProps = {
  children: ReactNode
}

export function AppProviders({ children }: AppProvidersProps) {
  return <AuthProvider>{children}</AuthProvider>
}
