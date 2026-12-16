import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Check, Pipette, Plus, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { FormDialog } from '@/components/shared/fields'
import { Picker } from '@/components/shared/picker'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api } from '@/lib/api'
import { timeText } from '@/lib/hooks'
import { choicesOf, useNames } from '@/lib/records'
import type { LotDetail } from '@/lib/types'
import { cn } from '@/lib/utils'

type Draft = { chemical_id: string; percent: string; grams: string }

/** After salt and soda and a 45 minute run: does the cutting match, and what is added if not. */
export function ShadeCheckDialog({ lot, onClose }: { lot: { id: number; lot_no: string; colour: string; grey_kg: number }; onClose: () => void }) {
  const [matches, setMatches] = useState<boolean | null>(null)
  const [lines, setLines] = useState<Draft[]>([])
  const [note, setNote] = useState('')
  const { data: chemicals } = useNames('chemicals')
  const qc = useQueryClient()
  const choices = choicesOf(chemicals?.slice().sort((a, b) => Number(b.kind === 'Dye') - Number(a.kind === 'Dye')))
    .map((c) => ({ ...c, hint: chemicals?.find((x) => String(x.id) === c.value)?.kind ?? undefined }))
  const save = useMutation({
    mutationFn: () => api.post(`/api/lots/${lot.id}/shade-check`, { matches, note, additions: lines.filter((l) => l.chemical_id) }),
    onSuccess: () => { toast.success(matches ? `${lot.lot_no} · shade matches` : `${lot.lot_no} · addition recorded`); qc.invalidateQueries(); onClose() },
    onError: (e: Error) => toast.error(e.message),
  })
  const pick = (yes: boolean) => { setMatches(yes); setLines(yes ? [] : lines.length ? lines : [{ chemical_id: '', percent: '', grams: '' }]) }
  const put = (i: number, next: Partial<Draft>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...next } : l)))
  const setPercent = (i: number, percent: string) => put(i, { percent, grams: Number(percent) ? String(Number((Number(percent) * lot.grey_kg * 10).toFixed(1))) : '' })
  return (
    <FormDialog title={`Shade check · ${lot.lot_no}`} sub={`${lot.colour} · ${lot.grey_kg} kg. After salt and soda and a 45 minute run, compare the cutting with the original.`} action="Save check"
      busy={save.isPending || matches === null} onClose={onClose} onSubmit={() => save.mutate()}>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Does the shade match">
        <button type="button" role="radio" aria-checked={matches === true} onClick={() => pick(true)} className={cn('flex h-12 items-center justify-center gap-2 rounded-lg border font-medium', matches === true && 'border-success bg-success/10 text-success ring-1 ring-success')}><Check className="size-4" />Matches</button>
        <button type="button" role="radio" aria-checked={matches === false} onClick={() => pick(false)} className={cn('flex h-12 items-center justify-center gap-2 rounded-lg border font-medium', matches === false && 'border-destructive bg-destructive/5 text-destructive ring-1 ring-destructive')}><X className="size-4" />Does not match</button>
      </div>
      {matches === false && (
        <div className="grid gap-2">
          <p className="text-sm font-medium">Added</p>
          {lines.map((line, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_4.5rem_5.5rem_2rem] items-center gap-2">
              <Picker aria-label={`Addition ${i + 1}`} value={line.chemical_id} choices={choices} placeholder="Dye or chemical" onChange={(v) => put(i, { chemical_id: v })} />
              <Input aria-label="Percent" className="h-9 text-right" inputMode="decimal" placeholder="%" value={line.percent} onChange={(e) => setPercent(i, e.target.value)} />
              <Input aria-label="Grams" className="h-9 text-right" inputMode="decimal" placeholder="Grams" value={line.grams} onChange={(e) => put(i, { grams: e.target.value })} />
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove" onClick={() => setLines(lines.filter((_, j) => j !== i))}><Trash2 /></Button>
            </div>
          ))}
          <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={() => setLines([...lines, { chemical_id: '', percent: '', grams: '' }])}><Plus />Add another</Button>
        </div>
      )}
      <div className="grid gap-1.5"><Label htmlFor="check-note">Note (optional)</Label><Input id="check-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. slightly light" /></div>
    </FormDialog>
  )
}

export const additionText = (a: { name: string; percent: number | null; grams: number }) => `${a.name} ${[a.percent && `${a.percent} %`, `${a.grams} g`].filter(Boolean).join(' · ')}`

/** Every shade check of a batch with what was added, grouped by its dyeing. */
export function ShadeChecks({ lot, canAdd }: { lot: LotDetail; canAdd: boolean }) {
  const [adding, setAdding] = useState(false)
  return (
    <section className="overflow-hidden rounded-xl border bg-card shadow-xs transition-shadow duration-150 hover:shadow-md">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3"><h2 className="text-sm font-semibold">Shade checks and additions</h2>
        {canAdd && <Button variant="outline" size="sm" onClick={() => setAdding(true)}><Pipette />Shade check</Button>}</header>
      {lot.checks.length ? (
        <ul className="divide-y">
          {lot.checks.map((c) => (
            <li key={c.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 px-5 py-3 text-sm">
              <span className={cn('inline-flex w-32 items-center gap-1.5 font-medium', c.matches ? 'text-success' : 'text-destructive')}>{c.matches ? <Check className="size-4" /> : <X className="size-4" />}{c.matches ? 'Matches' : 'No match'}</span>
              <span className="min-w-0 flex-1">{c.additions.map((a, i) => <span key={i} className="block">Added {additionText(a)}</span>)}{c.note && <span className="block text-muted-foreground">{c.note}</span>}{!c.additions.length && !c.note && <span className="text-muted-foreground">Nothing added</span>}</span>
              <span className="text-xs text-muted-foreground">job card {lot.steps.find((s) => s.id === c.step_id)?.job_no ?? '—'} · {c.by_name ?? '—'} · {timeText(c.at)}</span>
            </li>
          ))}
        </ul>
      ) : <p className="px-5 py-6 text-sm text-muted-foreground">No check yet. Take a cutting 45 minutes after salt and soda and record it here.</p>}
      {adding && <ShadeCheckDialog lot={lot} onClose={() => setAdding(false)} />}
    </section>
  )
}
