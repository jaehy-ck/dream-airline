import type { Destination } from '@/features/flights/types'

export const destinations: Destination[] = [
  {
    country: 'JAPAN',
    city: 'Tokyo',
    code: 'NRT',
    duration: '2h 20m',
    distance: '1,258 km',
    date: '24 JUN 2025',
    coordinates: '35.6762° N',
  },
  {
    country: 'FRANCE',
    city: 'Paris',
    code: 'CDG',
    duration: '14h 10m',
    distance: '8,966 km',
    date: '28 JUN 2025',
    coordinates: '48.8566° N',
  },
  {
    country: 'FINLAND',
    city: 'Helsinki',
    code: 'HEL',
    duration: '13h 40m',
    distance: '7,069 km',
    date: '02 JUL 2025',
    coordinates: '60.1699° N',
  },
]
