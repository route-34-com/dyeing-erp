import { useQueryClient } from '@tanstack/react-query'
import { PackagePlus, Search } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { FieldGrid, FormDialog, type FormField } from '@/components/shared/fields'
import { Page } from '@/components/shared/page'
import { Stat } from '@/components/shared/stat'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { api } from '@/lib/api'
import { can, useMe } from '@/lib/me'
import { choicesOf, dayText, kgText, matches, rollsText, textValues, todayIso, useAddName, useNames, useRecords, useSave } from '@/lib/records'
import type { GreyInward } from '@/lib/types'
import { cn } from '@/lib/utils'

const left = (g: GreyInward) => g.balance_kg > 0.001

/** Grey fabric received, and what is left of each lot after batches took their share. */
export function GreyPage() {
  const me = useMe()
  const { data: inwards } = useRecords('inwards')
  const [text, setText] = useState('')
  const [tab, setTab] = useState('stock')
  const [editing, setEditing] = useState<GreyInward | 'new' | null>(null)
  const edit = can(me, 'inwards.edit')
  const all = inwards ?? []
  const stock = all.filter(left)
  const shown = (tab === 'stock' ? stock : all).filter((g) => matches(text, g.grey_lot_no, g.party_dc_no, g.customer, g.supplier, g.product, g.location))
  const today = all.filter((g) => g.inward_date === todayIso())
  return (
    <Page title="Grey inward" description="Fabric received from customers. The balance goes down by itself when a batch is planned."
      actions={edit && <Button size="lg" onClick={() => setEditing('new')}><PackagePlus />New grey inward</Button>}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Grey in stock" value={inwards ? kgText(stock.reduce((n, g) => n + g.balance_kg, 0)) : '–'} />
        <Stat label="Rolls in stock" value={stock.reduce((n, g) => n + g.balance_rolls, 0)} />
        <Stat label="Grey lots in stock" value={stock.length} />
        <Stat label="Received today" value={kgText(today.reduce((n, g) => n + g.qty_kg, 0))} tone="success" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="relative min-w-56 flex-1"><Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search grey inward" className="h-10 bg-card pl-8" placeholder="Grey lot, party DC, customer, weaving…" value={text} onChange={(e) => setText(e.target.value)} /></span>
        <Tabs value={tab} onValueChange={(v) => setTab(String(v))}><TabsList><TabsTrigger value="stock">In stock</TabsTrigger><TabsTrigger value="all">All inwards</TabsTrigger></TabsList></Tabs>
      </div>
      <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
        <Table>
          <TableHeader><TableRow className="bg-muted/50 hover:bg-muted/50">
            <TableHead className="pl-4">Grey lot</TableHead><TableHead>Party DC</TableHead><TableHead>Customer</TableHead><TableHead>Product</TableHead>
            <TableHead className="text-right">Received</TableHead><TableHead className="text-right">Balance</TableHead><TableHead className="pr-4">Location</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {!inwards && <TableRow><TableCell colSpan={7}><Skeleton className="h-32" /></TableCell></TableRow>}
            {shown.map((g) => (
              <TableRow key={g.id} className={cn(edit && 'cursor-pointer')} onClick={() => edit && setEditing(g)}>
                <TableCell className="pl-4"><span className="font-semibold">{g.grey_lot_no}</span><div className="text-xs text-muted-foreground">{dayText(g.inward_date)}</div></TableCell>
                <TableCell>{g.party_dc_no}{g.vehicle_no && <div className="text-xs text-muted-foreground">{g.vehicle_no}</div>}</TableCell>
                <TableCell className="font-medium">{g.customer}{g.supplier && <div className="text-xs font-normal text-muted-foreground">from {g.supplier}</div>}</TableCell>
                <TableCell>{g.product}<div className="text-xs text-muted-foreground">{[g.size, g.gsm && `${g.gsm} GSM`].filter(Boolean).join(' · ') || '—'}</div></TableCell>
                <TableCell className="num">{kgText(g.qty_kg)}<div className="text-xs text-muted-foreground">{rollsText(g.rolls)}</div></TableCell>
                <TableCell className={cn('num', left(g) ? 'font-semibold' : 'text-muted-foreground')}>{left(g) ? kgText(g.balance_kg) : 'Used up'}<div className="text-xs font-normal text-muted-foreground">{left(g) ? rollsText(g.balance_rolls) : ''}</div></TableCell>
                <TableCell className="pr-4">{g.location ?? '—'}</TableCell>
              </TableRow>
            ))}
            {inwards && !shown.length && <TableRow><TableCell colSpan={7} className="py-12 text-center text-muted-foreground">{text ? 'Nothing matches.' : 'No grey fabric here.'}</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
      {editing && <InwardDialog inward={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </Page>
  )
}

function InwardDialog({ inward, onClose }: { inward?: GreyInward; onClose: () => void }) {
  const [values, setValues] = useState<Record<string, string>>(inward ? textValues(inward) : { inward_date: todayIso() })
  const { data: customers } = useNames('customers')
  const { data: suppliers } = useNames('suppliers')
  const { data: places } = useNames('locations')
  const qc = useQueryClient()
  const addPlace = (name: string) => api.post('/api/masters/locations', { name }).then(() => { qc.invalidateQueries({ queryKey: ['masters'] }); setValues((v) => ({ ...v, location: name })) }, (e: Error) => toast.error(e.message))
  const placeNames = [...new Set([...(places ?? []).filter((p) => p.active).map((p) => p.name), ...(values.location ? [values.location] : [])])]
  const addCustomer = useAddName('customers', (id) => setValues((v) => ({ ...v, customer_id: id })))
  const addSupplier = useAddName('suppliers', (id) => setValues((v) => ({ ...v, supplier_id: id })))
  const save = useSave('/api/inwards', inward?.id, inward ? 'Grey inward saved' : 'Grey inward added', onClose)
  const fields: FormField[] = [
    { key: 'party_dc_no', label: 'Party DC no.', required: true }, { key: 'inward_date', label: 'Date', type: 'date' },
    { key: 'customer_id', label: 'Customer', type: 'pick', required: true, wide: true, choices: choicesOf(customers, values.customer_id), onAdd: addCustomer },
    { key: 'supplier_id', label: 'Weaving / supplier', type: 'pick', wide: true, choices: choicesOf(suppliers, values.supplier_id), onAdd: addSupplier },
    { key: 'product', label: 'Product', required: true }, { key: 'grey_lot_no', label: 'Grey lot no.', placeholder: 'Automatic' },
    { key: 'size', label: 'Size' }, { key: 'gsm', label: 'GSM', type: 'number' },
    { key: 'qty_kg', label: 'Quantity (kg)', type: 'number', required: true }, { key: 'rolls', label: 'Rolls', type: 'number', required: true },
    { key: 'location', label: 'Location', type: 'pick', choices: placeNames.map((n) => ({ value: n, label: n })), onAdd: addPlace }, { key: 'vehicle_no', label: 'Vehicle no.' },
  ]
  return (
    <FormDialog title={inward ? `Grey lot ${inward.grey_lot_no}` : 'New grey inward'} action={inward ? 'Save' : 'Add to stock'} busy={save.isPending} onClose={onClose} onSubmit={() => save.mutate(values)}
      sub={inward && inward.taken_kg > 0 ? `${kgText(inward.taken_kg)} and ${inward.taken_rolls} rolls already went into batches.` : undefined}>
      <FieldGrid fields={fields} values={values} onChange={setValues} />
    </FormDialog>
  )
}
