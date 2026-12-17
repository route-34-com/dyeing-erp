import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, FlaskConical, Pencil, Plus, Printer, Search, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'

import { FieldGrid, FormDialog, type FormField } from '@/components/shared/fields'
import { LoadingRow, Page } from '@/components/shared/page'
import { Spinner } from '@/components/ui/spinner'
import { Picker } from '@/components/shared/picker'
import { Stat } from '@/components/shared/stat'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Swatch } from '@/features/lot-card'
import { StatusPill } from '@/features/orders'
import { api } from '@/lib/api'
import { can, useMe } from '@/lib/me'
import { choicesOf, dayAfter, dayText, matches, textValues, todayIso, useNames, useRecords, useSave } from '@/lib/records'
import type { LabOption, LabOrder, LabRecipe, LabStatus } from '@/lib/types'
import { cn } from '@/lib/utils'

const STATUSES: LabStatus[] = ['Pending', 'In progress', 'Sent to buyer', 'Approved', 'Rejected']
const TONE: Record<LabStatus, string> = {
  Pending: 'bg-muted text-muted-foreground', 'In progress': 'bg-primary/10 text-primary', 'Sent to buyer': 'bg-warning/15 text-warning-foreground',
  Approved: 'bg-success/10 text-success', Rejected: 'bg-destructive/10 text-destructive',
}
const FABRICS = ['Single pile', 'Double pile', 'Waffle / honey comb', 'Gada / blanket', 'Double / four cloth']
const EXTRAS = [['salt_gpl', 'Salt', 'GPL'], ['soda_gpl', 'Soda ash', 'GPL'], ['caustic_pct', 'Caustic', '%'], ['hydrose_pct', 'Hydrose', '%']] as const

/** Lab dips for each shade: options A, B, C, what the buyer picked, and the price shared. */
export function LabsPage() {
  const me = useMe()
  const { data: labs } = useRecords('labs')
  const [text, setText] = useState('')
  const [status, setStatus] = useState<LabStatus | ''>('')
  const [open, setOpen] = useState<number | null>(null)
  const [editing, setEditing] = useState<LabRecipe | 'new' | null>(null)
  const edit = can(me, 'labs.edit')
  const prices = can(me, 'labs.price')
  const all = labs ?? []
  const shown = all.filter((l) => (!status || l.status === status) && matches(text, l.lab_code, l.customer, l.shade, l.pantone_no, l.buyer_ref, l.order_no))
  const viewing = all.find((l) => l.id === open)
  return (
    <Page title="Lab recipes" description="Lab dips for each shade, with the dyes in every option and what the buyer said."
      actions={edit && <Button size="lg" onClick={() => setEditing('new')}><Plus />New lab recipe</Button>}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {STATUSES.map((s) => <Stat key={s} label={s} value={labs ? all.filter((l) => l.status === s).length : '–'} active={status === s} onClick={() => setStatus(status === s ? '' : s)}
          tone={s === 'Approved' ? 'success' : s === 'Rejected' ? 'danger' : s === 'Sent to buyer' ? 'warning' : 'default'} />)}
      </div>
      <span className="relative"><Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input aria-label="Search lab recipes" className="h-10 bg-card pl-8" placeholder="Lab code, customer, shade, pantone…" value={text} onChange={(e) => setText(e.target.value)} /></span>
      <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
        <Table>
          <TableHeader><TableRow className="bg-muted/50 hover:bg-muted/50">
            <TableHead className="pl-4">Lab code</TableHead><TableHead>Customer</TableHead><TableHead>Shade</TableHead><TableHead>Fabric</TableHead>
            <TableHead>Options</TableHead><TableHead>Needed by</TableHead>{prices && <TableHead className="text-right">Price / kg</TableHead>}<TableHead className="pr-4">Status</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {!labs && <LoadingRow span={8} />}
            {shown.map((l) => (
              <TableRow key={l.id} className="cursor-pointer" onClick={() => setOpen(l.id)}>
                <TableCell className="pl-4"><button type="button" className="font-semibold">{l.lab_code}</button><div className="text-xs text-muted-foreground">{dayText(l.lab_date)}</div></TableCell>
                <TableCell className="font-medium">{l.customer}{l.order_no && <div className="text-xs font-normal text-muted-foreground">{l.order_no}</div>}</TableCell>
                <TableCell><span className="flex items-center gap-2"><Swatch colour={l.shade} />{l.shade}</span>{l.pantone_no && <div className="text-xs text-muted-foreground">Pantone {l.pantone_no}</div>}</TableCell>
                <TableCell>{l.fabric_type}<div className="text-xs text-muted-foreground">{l.dye_type}</div></TableCell>
                <TableCell><span className="flex gap-1">{l.options.map((o) => <span key={o.letter} className={cn('grid size-6 place-items-center rounded-md text-xs font-semibold', o.letter === l.picked ? 'bg-success text-white' : 'bg-muted text-muted-foreground')}>{o.letter}</span>)}{!l.options.length && <span className="text-muted-foreground">—</span>}</span></TableCell>
                <TableCell>{dayText(l.delivery_date)}</TableCell>
                {prices && <TableCell className="num">{l.price_per_kg ? `₹${l.price_per_kg}` : '—'}</TableCell>}
                <TableCell className="pr-4"><StatusPill status={l.status} tone={TONE[l.status]} /></TableCell>
              </TableRow>
            ))}
            {labs && !shown.length && <TableRow><TableCell colSpan={8} className="py-12 text-center text-muted-foreground">No lab recipes here.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
      {viewing && !editing && <LabView lab={viewing} onClose={() => setOpen(null)} onEdit={edit && viewing.status !== 'Approved' ? () => setEditing(viewing) : undefined} />}
      {editing && <LabForm lab={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </Page>
  )
}

function LabView({ lab, onClose, onEdit }: { lab: LabRecipe; onClose: () => void; onEdit?: () => void }) {
  const me = useMe()
  const qc = useQueryClient()
  const [price, setPrice] = useState(String(lab.price_per_kg ?? ''))
  const refresh = { onSuccess: () => { toast.success('Saved'); qc.invalidateQueries() }, onError: (e: Error) => toast.error(e.message) }
  const move = useMutation({ mutationFn: (body: { status: LabStatus; picked?: string }) => api.post(`/api/labs/${lab.id}/status`, body), ...refresh })
  const share = useMutation({ mutationFn: () => api.post(`/api/labs/${lab.id}/price`, { price_per_kg: price }), ...refresh })
  const facts = [['Customer', lab.customer], ['Order', lab.order_no], ['Pantone', lab.pantone_no], ['Buyer reference', lab.buyer_ref], ['Fabric', lab.fabric_type], ['Dyes', lab.dye_type], ['Needed by', lab.delivery_date && dayText(lab.delivery_date)]].filter(([, v]) => v)
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] content-start overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle className="flex flex-wrap items-center gap-2 pr-8 text-lg"><Swatch colour={lab.shade} className="size-5" />{lab.shade} · {lab.lab_code}<StatusPill status={lab.status} tone={TONE[lab.status]} /></DialogTitle></DialogHeader>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">{facts.map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>
        <div className="grid gap-3 sm:grid-cols-2">
          {lab.options.map((o) => (
            <section key={o.letter} className={cn('rounded-xl border p-3', o.letter === lab.picked && 'border-success ring-1 ring-success')}>
              <header className="mb-2 flex items-center justify-between"><h3 className="font-semibold">Option {o.letter}</h3>
                {o.letter === lab.picked ? <span className="flex items-center gap-1 text-xs font-medium text-success"><Check className="size-4" />Buyer's choice</span>
                  : <Button variant="outline" size="sm" disabled={move.isPending} onClick={() => move.mutate({ status: 'Approved', picked: o.letter })}>{move.isPending && move.variables?.picked === o.letter && <Spinner />}Buyer picked this</Button>}</header>
              <ul className="grid gap-1">{o.dyes.map((d) => <li key={d.chemical_id} className="flex justify-between gap-3"><span className="min-w-0 truncate">{d.name}</span><span className="tabular-nums">{d.percent} %</span></li>)}</ul>
              <p className="mt-2 border-t pt-2 text-xs text-muted-foreground">{EXTRAS.filter(([key]) => o[key]).map(([key, name, unit]) => `${name} ${o[key]} ${unit}`).join(' · ') || 'No salt or alkali entered'}</p>
            </section>
          ))}
          {!lab.options.length && <p className="col-span-full rounded-xl border border-dashed px-4 py-8 text-center text-muted-foreground">No options entered yet. The lab adds dyes and percentages here.</p>}
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3 border-t pt-4">
          <div className="flex flex-wrap gap-2">
            {STATUSES.filter((s) => s !== lab.status && s !== 'Approved').map((s) => <Button key={s} variant="outline" disabled={move.isPending} onClick={() => move.mutate({ status: s })}>{move.isPending && move.variables?.status === s && <Spinner />}{s === 'In progress' ? 'Start lab work' : s === 'Pending' ? 'Back to pending' : s === 'Rejected' ? 'Buyer rejected' : 'Sent to buyer'}</Button>)}
          </div>
          <span className="flex gap-2"><Button variant="outline" nativeButton={false} render={<Link to={`/labs/${lab.id}/print`} />}><Printer />Shade card</Button>{onEdit && <Button onClick={onEdit}><Pencil />Edit</Button>}</span>
        </div>
        {can(me, 'labs.price') && (
          <form className="flex items-end gap-2 rounded-xl bg-muted/50 p-3" onSubmit={(e) => { e.preventDefault(); share.mutate() }}>
            <div className="grid flex-1 gap-1.5"><Label htmlFor="price">Approximate price per kg (₹)</Label><Input id="price" className="h-9 bg-card" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
            <Button type="submit" className="h-9" variant="outline" disabled={share.isPending || !price || price === String(lab.price_per_kg ?? '')}>{share.isPending && <Spinner />}Save price</Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

type DraftOption = Record<(typeof EXTRAS)[number][0], string> & { dyes: { chemical_id: string; percent: string }[] }
const blank = (): DraftOption => ({ dyes: [{ chemical_id: '', percent: '' }], salt_gpl: '', soda_gpl: '', caustic_pct: '', hydrose_pct: '' })
const draft = (o: LabOption): DraftOption => ({
  dyes: o.dyes.map((d) => ({ chemical_id: String(d.chemical_id), percent: String(d.percent) })),
  salt_gpl: String(o.salt_gpl ?? ''), soda_gpl: String(o.soda_gpl ?? ''), caustic_pct: String(o.caustic_pct ?? ''), hydrose_pct: String(o.hydrose_pct ?? ''),
})

function LabForm({ lab, onClose }: { lab?: LabRecipe; onClose: () => void }) {
  const [values, setValues] = useState<Record<string, string>>(lab ? textValues(lab) : { lab_date: todayIso(), delivery_date: dayAfter(todayIso(), 3), dye_type: 'Reactive' })
  const [options, setOptions] = useState<DraftOption[]>(lab ? lab.options.map(draft) : [])
  const { data: customers } = useNames('customers')
  const { data: chemicals } = useNames('chemicals')
  const { data: orders } = useQuery({ queryKey: ['labs', 'orders'], queryFn: () => api.get<LabOrder[]>('/api/labs/orders') })
  const save = useSave('/api/labs', lab?.id, lab ? 'Lab recipe saved' : 'Lab recipe added', onClose)
  const dyes = choicesOf(chemicals?.filter((c) => c.kind === 'Dye'))
  const put = (i: number, next: DraftOption) => setOptions(options.map((o, j) => (j === i ? next : o)))
  const change = (next: Record<string, string>) => {
    const order = next.order_id !== values.order_id && orders?.find((o) => String(o.id) === next.order_id)
    setValues(order ? { ...next, customer_id: String(order.customer_id), shade: order.shade, pantone_no: order.pantone_no || '', buyer_ref: order.customer_ref || '' } : next)
  }
  const fromOrder = !!values.order_id
  const fields: FormField[] = [
    { key: 'lab_code', label: 'Lab code', placeholder: 'Automatic', disabled: true }, { key: 'lab_date', label: 'Date', type: 'date' },
    { key: 'order_id', label: 'Sales order', type: 'pick', wide: true, placeholder: 'Optional. Fills and locks customer and shade',
      choices: (orders ?? []).map((o) => ({ value: String(o.id), label: `${o.order_no} · ${o.customer} · ${o.shade}` })) },
    { key: 'customer_id', label: 'Customer', type: 'pick', required: true, wide: true, choices: choicesOf(customers, values.customer_id), disabled: fromOrder },
    { key: 'shade', label: 'Shade', required: true, disabled: fromOrder }, { key: 'pantone_no', label: 'Pantone no.', disabled: fromOrder },
    { key: 'fabric_type', label: 'Fabric type', type: 'select', required: true, options: FABRICS }, { key: 'dye_type', label: 'Dyes', type: 'select', required: true, options: ['Reactive', 'Vat'] },
    { key: 'buyer_ref', label: 'Buyer reference', disabled: fromOrder }, { key: 'delivery_date', label: 'Needed by', type: 'date' },
  ]
  return (
    <FormDialog title={lab ? `Lab recipe ${lab.lab_code}` : 'New lab recipe'} action={lab ? 'Save' : 'Add lab recipe'} className="sm:max-w-2xl lg:max-w-5xl" busy={save.isPending} onClose={onClose} onSubmit={() => save.mutate({ ...values, options })}>
      <div className="grid content-start gap-5 lg:grid-cols-2">
        <FieldGrid fields={fields} values={values} onChange={change} />
        <div className="grid content-start gap-3">
          {options.map((o, i) => (
            <fieldset key={i} className="grid gap-2.5 rounded-xl border p-3">
              <div className="flex items-center justify-between"><legend className="float-left font-semibold">Option {'ABCDEFGHIJ'[i]}</legend>
                <Button type="button" variant="ghost" size="sm" onClick={() => setOptions(options.filter((_, j) => j !== i))}><Trash2 />Remove</Button></div>
              {o.dyes.map((d, n) => (
                <div key={n} className="grid grid-cols-[minmax(0,1fr)_6rem_2rem] items-center gap-2">
                  <Picker aria-label={`Dye ${n + 1}`} value={d.chemical_id} choices={dyes} placeholder="Dye" onChange={(v) => put(i, { ...o, dyes: o.dyes.map((x, j) => (j === n ? { ...x, chemical_id: v } : x)) })} />
                  <Input aria-label={`Dye ${n + 1} percent`} className="h-9 text-right" inputMode="decimal" placeholder="%" value={d.percent} onChange={(e) => put(i, { ...o, dyes: o.dyes.map((x, j) => (j === n ? { ...x, percent: e.target.value } : x)) })} />
                  <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove dye" disabled={o.dyes.length === 1} onClick={() => put(i, { ...o, dyes: o.dyes.filter((_, j) => j !== n) })}><Trash2 /></Button>
                </div>
              ))}
              <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={() => put(i, { ...o, dyes: [...o.dyes, { chemical_id: '', percent: '' }] })}><Plus />Add dye</Button>
              <div className="grid grid-cols-4 gap-2">
                {EXTRAS.map(([key, name, unit]) => <label key={key} className="grid gap-1 text-xs text-muted-foreground">{name} {unit}<Input className="h-9 text-foreground" inputMode="decimal" value={o[key]} onChange={(e) => put(i, { ...o, [key]: e.target.value })} /></label>)}
              </div>
            </fieldset>
          ))}
          <Button type="button" variant="outline" size="lg" disabled={options.length >= 10} onClick={() => setOptions([...options, options.length ? structuredClone(options[options.length - 1]) : blank()])}><FlaskConical />Add option {'ABCDEFGHIJ'[options.length]}</Button>
          <p className="text-xs text-muted-foreground">Options can wait. Save the request now and add dyes when the dip is done.</p>
        </div>
      </div>
    </FormDialog>
  )
}
