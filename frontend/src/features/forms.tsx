import { useMutation, useQueryClient } from '@tanstack/react-query'
import { TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'

import { FieldInput } from '@/components/shared/fields'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api } from '@/lib/api'
import { useStages } from '@/lib/hooks'
import type { OpenLot } from '@/lib/types'
import { Spinner } from '@/components/ui/spinner'

const SUPERVISOR = 'dye.supervisor'
const DYED = ['Reactive', 'Vat']

/** What a stage's form starts with, so the team only corrects it. */
function firstValues(lot: OpenLot): Record<string, string> {
  if (lot.stage === 'dyeing') return { loading_kg: String(lot.grey_kg), supervisor: localStorage.getItem(SUPERVISOR) ?? '' }
  if (lot.stage === 'cropping') return { result: 'Pass' }
  if (lot.stage === 'packing') return { result: 'Pass', product: lot.fabric, size: lot.size ?? '', rolls: String(lot.rolls ?? '') }
  return {}
}

/** The Done form: only this stage's own fields, then the batch moves to the next person. */
export function DoneDialog({ lot, onClose }: { lot: OpenLot; onClose: () => void }) {
  const { data } = useStages()
  const stage = data?.stages.find((s) => s.key === lot.stage)
  const [values, setValues] = useState<Record<string, string>>(() => firstValues(lot))
  const navigate = useNavigate()
  const [note, setNote] = useState('')
  const sentTo = (next: string) => (next === 'dispatched' ? 'Delivered' : `Sent to ${data?.stages.find((s) => s.key === next)?.name ?? next}`)
  const qc = useQueryClient()
  const done = useMutation({
    mutationFn: () => api.post<{ next: string }>(`/api/lots/${lot.id}/done`, { data: values, note }),
    onSuccess: ({ next }) => {
      toast.success(values.result === 'Fail' ? `${lot.lot_no} failed the check · back to Dyeing` : `${lot.lot_no} · ${sentTo(next)}`)
      if (values.supervisor) localStorage.setItem(SUPERVISOR, values.supervisor)
      qc.invalidateQueries()
      onClose()
      if (next === 'dispatched') navigate(`/lots/${lot.id}/challan`)
    },
    onError: (e: Error) => toast.error(e.message),
  })
  const failed = values.result === 'Fail'
  const fields = stage?.fields.filter((f) => (failed ? f.key === 'result' || f.key === 'reason' : f.key !== 'reason' && (f.key !== 'extra_pay' || values.extra_operator))) ?? []
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader><DialogTitle>{lot.lot_no} · {stage?.name}</DialogTitle></DialogHeader>
        <p className="-mt-2 text-sm text-muted-foreground">{lot.party} · {lot.colour} · total {lot.grey_kg} kg{lot.loaded_kg && ` · loaded ${lot.loaded_kg} kg`}{lot.rolls ? ` · ${lot.rolls} rolls` : ''}</p>
        {lot.stage === 'dyeing' && DYED.includes(lot.job_type) && lot.shade_ok !== true && <p className="flex gap-2 rounded-lg bg-warning/15 px-3 py-2 text-sm text-warning-foreground"><TriangleAlert className="mt-0.5 size-4 shrink-0" />{lot.shade_ok === false ? 'The last shade check did not match.' : 'No shade check is recorded for this dyeing.'}</p>}
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); done.mutate() }}>
          {fields.map((f) => (
            <FieldInput key={f.key} field={{ ...f, ...(f.key === 'extra_operator' && { placeholder: 'Only if someone ran an extra machine' }) }} value={values[f.key] ?? ''} onChange={(v) => setValues({ ...values, [f.key]: v })} />
          ))}
          <div className="grid gap-1.5">
            <Label htmlFor="note">Note (optional)</Label>
            <Input id="note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" size="lg" disabled={done.isPending}
              variant={failed ? 'destructive' : 'default'}>
              {done.isPending && <Spinner />}
              {failed ? 'Fail · send back to Dyeing' : lot.stage === 'packing' ? 'Done · print delivery challan' : 'Done · send on'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Manager confirms a drag on the board: move the batch to another stage, with an optional reason. */
export function MoveDialog({ lot, to, toName, fromName, onClose }: { lot: OpenLot; to: string; toName: string; fromName: string; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const qc = useQueryClient()
  const move = useMutation({
    mutationFn: () => api.post(`/api/lots/${lot.id}/move`, { stage: to, reason }),
    onSuccess: () => { toast.success(`${lot.lot_no} moved to ${toName}`); qc.invalidateQueries(); onClose() },
    onError: (e: Error) => toast.error(e.message),
  })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>Move {lot.lot_no}?</DialogTitle></DialogHeader>
        <p className="-mt-1 text-sm text-muted-foreground">
          From <b className="text-foreground">{fromName}</b> to <b className="text-foreground">{toName}</b>. It leaves {fromName}'s list and
          shows up in {toName}'s list. The timeline will say the manager moved it.
        </p>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); move.mutate() }}>
          <div className="grid gap-1.5">
            <Label htmlFor="reason">Reason (optional)</Label>
            <Input id="reason" autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. urgent order, sent back for re-dye" />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" size="lg" disabled={move.isPending}>{move.isPending && <Spinner />}Move batch</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
