import type { ReactNode } from 'react'

const iconPaths = {
  home: (
    <>
      <path d="M3 10.8 12 3l9 7.8" />
      <path d="M5.5 9.5V21h13V9.5M9 21v-7h6v7" />
    </>
  ),
  ticket: (
    <>
      <path d="M4 5h16v4a3 3 0 0 0 0 6v4H4v-4a3 3 0 0 0 0-6V5Z" />
      <path d="M9 8v8M15 8v8" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 21a7.5 7.5 0 0 1 15 0" />
    </>
  ),
  game: (
    <>
      <path d="M7 7h10a5 5 0 0 1 5 5.5c-.3 3-1.300 5.500-3.200 5.500-1.900 0-2.300-2.500-4.300-2.500h-5C7.500 15.500 7.100 18 5.200 18 3.300 18 2.300 15.500 2 12.500A5 5 0 0 1 7 7Z" />
      <path d="M8 9.500v4M6 11.500h4M15.500 10.500h.01M17.500 12.500h.01" />
    </>
  ),
  arrow: (
    <>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </>
  ),
  back: (
    <>
      <path d="m15 18-6-6 6-6" />
    </>
  ),
  plane: (
    <>
      <path d="m21 16-8.5-3.5V7.2c0-1.2-.5-4.2-1.5-4.2s-1.5 3-1.5 4.2v5.3L3 16v2l6.5-1.5V20l-2 1.5V23l3.5-1 3.5 1v-1.5l-2-1.5v-3.5L21 18v-2Z" />
    </>
  ),
  check: (
    <>
      <path d="m5 12 4 4L19 6" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M8 3v4M16 3v4M3 10h18" />
    </>
  ),
} as const

export type IconName = keyof typeof iconPaths

export function Icon({
  name,
  size = 20,
}: {
  name: IconName
  size?: number
}) {
  return (
    <svg
      aria-hidden="true"
      className="icon"
      fill="none"
      height={size}
      viewBox="0 0 24 24"
      width={size}
    >
      {iconPaths[name] as ReactNode}
    </svg>
  )
}
