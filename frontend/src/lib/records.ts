import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { toast } from 'sonner'

import type { Choice } from '@/components/shared/picker'
import { api } from '@/lib/api'
import { can } from '@/lib/me'
import type { Bath, GreyInward, LabRecipe, ListKind, Me, Named, Order, Recipe } from '@/lib/types'

type Tables = { orders: Order; inwards: GreyInward; labs: LabRecipe; recipes: Recipe }

export const useRecords = <K extends keyof Tables>(kind: K, enabled = true) =>
  useQuery({ queryKey: [kind], queryFn: () => api.get<Tables[K][]>(`/api/${kind}`), refetchInterval: 30_000, enabled })

/** Fetch the office pages' lists in the background after sign-in, so those pages open with their data ready. */
export function usePreload(me: Me | null | undefined) {
  const qc = useQueryClient()
  useEffect(() => {
    if (!me) return
    for (const kind of ['orders', 'inwards', 'labs', 'recipes'] as const)
      if (can(me, `${kind}.view`)) qc.prefetchQuery({ queryKey: [kind], queryFn: () => api.get(`/api/${kind}`), staleTime: 30_000 })
  }, [me, qc])
}

export const useNames = (kind: ListKind, enabled = true) =>
  useQuery({ queryKey: ['masters', kind], queryFn: () => api.get<Named[]>(`/api/masters/${kind}`), enabled })

/** Save to a record's address: a new one, or the one with this id; then refresh every list and close. */
export function useSave(url: string, id: number | undefined, message: string, onDone: () => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: unknown) => (id ? api.put(`${url}/${id}`, body) : api.post(url, body)),
    onSuccess: () => { toast.success(message); qc.invalidateQueries(); onDone() },
    onError: (e: Error) => toast.error(e.message),
  })
}

/** Add a name to a list from inside another form and hand back its id. */
export function useAddName(kind: ListKind, onAdded: (id: string) => void) {
  const qc = useQueryClient()
  const add = useMutation({
    mutationFn: (name: string) => api.post<{ id: number }>(`/api/masters/${kind}`, { name }),
    onSuccess: async ({ id }, name) => {
      await qc.invalidateQueries({ queryKey: ['masters', kind] })
      onAdded(String(id))
      toast.success(`${name} added to ${kind}`)
    },
    onError: (e: Error) => toast.error(e.message),
  })
  return add.mutate
}

export const choicesOf = (list: Named[] | undefined, keep?: string): Choice[] =>
  (list ?? []).filter((n) => n.active || String(n.id) === keep).map((n) => ({ value: String(n.id), label: n.name }))

export const textValues = (record: object | undefined): Record<string, string> =>
  Object.fromEntries(Object.entries(record ?? {}).filter(([, v]) => v !== null && typeof v !== 'object')
    .map(([k, v]) => [k, typeof v === 'boolean' ? (v ? 'yes' : '') : String(v)]))

export const kgText = (n: number) => `${Number(n.toFixed(2)).toLocaleString('en-IN')} kg`
export const dayText = (iso: string | null | undefined) =>
  iso ? new Date(`${iso.slice(0, 10)}T00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '—'
export const fullDay = (iso: string | null | undefined) =>
  iso ? new Date(iso.length > 10 ? iso : `${iso}T00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : ''
export const rollsText = (n: number) => `${n} ${n === 1 ? 'roll' : 'rolls'}`
export const todayIso = () => new Date().toLocaleDateString('en-CA')
export const matches = (text: string, ...values: unknown[]) =>
  text.trim().toLowerCase().split(/\s+/).every((word) => values.join(' ').toLowerCase().includes(word))

export const splitGrams = (grams: number) => {
  const tenths = Math.round(grams * 10)
  return { kg: Math.floor(tenths / 10_000), g: (tenths % 10_000) / 10 }
}

/** Grams for a batch: % of the fabric weight, GPL times the litres of water. */
export const weighed = (baths: Bath[], kg: number, litres: number): Bath[] => baths.map((bath) => ({
  ...bath, lines: bath.lines.map((line) => ({ ...line, grams: (line.unit === '%' ? kg * 10 : litres) * line.amount || null })),
}))
