import type { SeatLayout } from '@/features/flights/types'

/** Same layout as the original seat screen: rows 08-14, seats A B | C D. */
export const DEFAULT_LAYOUT: SeatLayout = { firstRow: 8, rows: 7, blocks: ['AB', 'CD'], missing: [] }

export const layoutLetters = (layout: SeatLayout) => layout.blocks.join('').split('')

export const layoutRows = (layout: SeatLayout) =>
  Array.from({ length: layout.rows }, (_, index) => layout.firstRow + index)

export const seatLabel = (row: number, letter: string) => `${String(row).padStart(2, '0')}${letter}`

/** "AB,CD" -> ['AB', 'CD']. Returns null when the text is not a valid block list. */
export function parseBlocks(text: string) {
  const blocks = text.toUpperCase().split(/[\s,/|]+/).filter(Boolean)
  if (blocks.length < 1 || blocks.length > 4 || blocks.some((block) => !/^[A-Z]{1,4}$/.test(block))) return null
  const letters = blocks.join('')
  return new Set(letters).size === letters.length ? blocks : null
}

/** "08A, 14D" -> ['08A', '14D']. */
export const parseMissing = (text: string) =>
  text.toUpperCase().split(/[\s,]+/).filter(Boolean).map((label) => label.replace(/^(\d)([A-Z])$/, '0$1$2'))

export const describeLayout = (layout: SeatLayout) =>
  `${layout.blocks.join(' | ')} · ${layout.firstRow}~${layout.firstRow + layout.rows - 1}열` +
  (layout.missing.length ? ` · 제외 ${layout.missing.join(', ')}` : '')
