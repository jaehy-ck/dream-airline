import type { ReactNode } from 'react'

export function ActionButton({
  children,
  onClick,
  disabled = false,
  variant = 'dark',
  className = '',
}: {
  children: ReactNode
  onClick: () => void
  disabled?: boolean
  variant?: 'dark' | 'light'
  className?: string
}) {
  return (
    <button
      className={`action-button action-button--${variant} ${className}`}
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  )
}
