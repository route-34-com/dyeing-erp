import { useSyncExternalStore } from 'react'

import type { Person } from '@/lib/types'

const listeners = new Set<() => void>()
const read = () => localStorage.getItem('person')

export function setMe(p: Person | null) {
  if (p) localStorage.setItem('person', JSON.stringify(p))
  else localStorage.removeItem('person')
  listeners.forEach((l) => l())
}

export function useMe(): Person | null {
  const raw = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, read)
  return raw ? (JSON.parse(raw) as Person) : null
}
