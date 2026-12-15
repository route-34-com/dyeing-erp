import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'

import { Dropdown } from '@/components/shared/dropdown'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/api'
import { useStages } from '@/lib/hooks'
import type { Field, OpenLot } from '@/lib/types'
import { Spinner } from '@/components/ui/spinner'

function FieldInput({ field, value, onChange }: { field: Field; value: string; onChange: (v: string) => void }) {
  const id = `f-${field.key}`
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{field.label}{field.required && <span className="text-destructive"> *</span>}</Label>
      {field.type === 'select' ? (
        <Dropdown id={id} value={value} onChange={onChange} options={(field.options ?? []).map((o) => [o, o])} />
      ) : field.type === 'textarea' ? (
        <Textarea id={id} value={value} onChange={(e) => onChange(e.target.value)} rows={2} />
      ) : (
        <Input id={id} type={field.type === 'date' ? 'date' : undefined} value={value} inputMode={field.type === 'number' ? 'decimal' : undefined}
          onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  )
}

const NEXT_TEXT: Record<string, string> = {
  lab: 'Sent to Lab', dyeing: 'Sent to Dyeing', finishing: 'Sent to Finishing', qc: 'Sent to Quality check',
  dispatch: 'Sent to Dispatch', dispatched: 'Lot dispatched',
}

/** The Done form: only this stage's own fields, then the lot moves to the next person. */
export function DoneDialog({ lot, onClose }: { lot: OpenLot; onClose: () => void }) {
  const { data } = useStages()
  const stage = data?.stages.find((s) => s.key === lot.stage)
  const [values, setValues] = useState<Record<string, string>>(
    lot.stage === 'inward' ? { weighed_kg: String(lot.grey_kg), rolls: lot.rolls ? String(lot.rolls) : '' } : {})
  const [note, setNote] = useState('')
  const qc = useQueryClient()
  const done = useMutation({
    mutationFn: () => api.post<{ next: string }>(`/api/lots/${lot.id}/done`, { data: values, note }),
    onSuccess: ({ next }) => {
      toast.success(values.result === 'Fail' ? `${lot.lot_no} failed QC · back to Dyeing` : `${lot.lot_no} · ${NEXT_TEXT[next] ?? 'Done'}`)
      qc.invalidateQueries()
      onClose()
    },
    onError: (e: Error) => toast.error(e.message),
  })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{lot.lot_no} · {stage?.name}</DialogTitle></DialogHeader>
        <p className="-mt-2 text-sm text-muted-foreground">{lot.party} · {lot.colour} · {lot.grey_kg} kg</p>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); done.mutate() }}>
          {stage?.fields.map((f) => (
            (f.key !== 'reason' || values.result === 'Fail') &&
            <FieldInput key={f.key} field={f} value={values[f.key] ?? ''} onChange={(v) => setValues({ ...values, [f.key]: v })} />
          ))}
          <div className="grid gap-1.5">
            <Label htmlFor="note">Note (optional)</Label>
            <Input id="note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" size="lg" disabled={done.isPending}
              variant={values.result === 'Fail' ? 'destructive' : 'default'}>
              {done.isPending && <Spinner />}
              {values.result === 'Fail' ? 'Fail · send back to Dyeing' : 'Done · send on'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const LOT_FIELDS: Field[] = [
  { key: 'party', label: 'Party', required: true },
  { key: 'fabric', label: 'Fabric', required: true },
  { key: 'colour', label: 'Colour', required: true },
  { key: 'grey_kg', label: 'Grey weight (kg)', type: 'number', required: true },
  { key: 'rolls', label: 'Rolls', type: 'number' },
  { key: 'due_date', label: 'Due date', type: 'date' },
]

/** Stores registers fabric that has come in; it lands in their own to-do to weigh and place. */
export function NewLotDialog({ onClose }: { onClose: () => void }) {
  const [values, setValues] = useState<Record<string, string>>({})
  const qc = useQueryClient()
  const save = useMutation({
    mutationFn: () => api.post('/api/lots', values),
    onSuccess: () => { toast.success('Lot registered'); qc.invalidateQueries(); onClose() },
    onError: (e: Error) => toast.error(e.message),
  })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>New lot · grey fabric in</DialogTitle></DialogHeader>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
          <div className="grid grid-cols-2 gap-3">
            {LOT_FIELDS.map((f) => (
              <div key={f.key} className={f.key === 'party' || f.key === 'fabric' ? 'col-span-2' : ''}>
                <FieldInput field={f} value={values[f.key] ?? ''} onChange={(v) => setValues({ ...values, [f.key]: v })} />
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Lot number is given automatically.</p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" size="lg" disabled={save.isPending}>{save.isPending && <Spinner />}Register lot</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}


/** Manager confirms a drag on the board: move the lot to another stage, with an optional reason. */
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
            <Button type="submit" size="lg" disabled={move.isPending}>{move.isPending && <Spinner />}Move lot</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
