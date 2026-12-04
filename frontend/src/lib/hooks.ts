import { useQuery } from '@tanstack/react-query'

import { api } from '@/lib/api'
import type { StagesResponse } from '@/lib/types'

export const useStages = () => useQuery({ queryKey: ['stages'], queryFn: () => api.get<StagesResponse>('/api/stages') })

export const hoursText = (h: number) => (h < 1 ? `${Math.round(h * 60)} min` : `${Number(h.toFixed(1))} h`)

export const timeText = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—'
