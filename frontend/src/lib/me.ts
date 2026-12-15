import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'

import { api, ApiError } from '@/lib/api'
import type { Me } from '@/lib/types'

export function useMeQuery() {
  return useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try { return await api.get<Me>('/api/me') } catch (e) { if (e instanceof ApiError && e.status === 401) return null; throw e }
    },
    staleTime: 60_000,
  })
}

export function useMe(): Me | null {
  return useMeQuery().data ?? null
}

export function can(me: Me | null, permission: string) {
  return !!me?.permissions[permission]
}

export const homeFor = ({ permissions: p }: Me) => (p['dashboard.view'] ? '/dashboard' : p['lists.view_own'] ? '/my' : p['labs.edit'] ? '/labs' : '/orders')

export function useSignOut() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  return async () => {
    await api.post('/api/logout').catch(() => undefined)
    qc.clear()
    navigate('/', { replace: true })
  }
}
