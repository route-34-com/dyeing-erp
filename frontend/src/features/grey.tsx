import { useQueryClient } from '@tanstack/react-query'
import { PackagePlus, Plus, Search, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { FieldGrid, FormDialog, type FormField } from '@/components/shared/fields'
import { LoadingRow, Page } from '@/components/shared/page'
import { Stat } from '@/components/shared/stat'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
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
    <Page title={edit ? 'Grey inward' : 'Grey stock'} description="Fabric received from customers. The balance goes down by itself when a batch is planned."
      actions={edit && <Button size="lg" onClick={() => setEditing('new')}><PackagePlus />New grey inward</Button>}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Grey in stock" value={inwards ? kgText(stock.reduce((n, g) => n + g.balance_kg, 0)) : '–'} />
        <Stat label="Rolls in stock" value={inwards ? stock.reduce((n, g) => n + g.balance_rolls, 0) : '–'} />
        <Stat label="Grey lots in stock" value={inwards ? stock.length : '–'} />
        <Stat label="Received today" value={inwards ? kgText(today.reduce((n, g) => n + g.qty_kg, 0)) : '–'} tone="success" />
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
            {!inwards && <LoadingRow span={7} />}
            {shown.map((g) => (
              <TableRow key={g.id} className={cn(edit && 'cursor-pointer')} onClick={() => edit && setEditing(g)}>
                <TableCell className="pl-4"><span className="font-semibold">{g.grey_lot_no}</span><div className="text-xs text-muted-foreground">{dayText(g.inward_date)}</div></TableCell>
                <TableCell>{g.party_dc_no}{g.vehicle_no && <div className="text-xs text-muted-foreground">{g.vehicle_no}</div>}</TableCell>
                <TableCell className="font-medium">{g.customer}{g.supplier && <div className="text-xs font-normal text-muted-foreground">from {g.supplier}</div>}</TableCell>
                <TableCell>{g.items.map((i, n) => <div key={n}>{i.product}<span className="text-xs text-muted-foreground"> {[i.size, i.gsm && `${i.gsm} GSM`, i.kg && g.items.length > 1 && kgText(i.kg)].filter(Boolean).join(' · ')}</span></div>)}</TableCell>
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
  const [items, setItems] = useState<DraftItem[]>(() => (inward?.items ?? []).map((i) => ({ product: i.product, size: i.size ?? '', gsm: String(i.gsm ?? ''), kg: String(i.kg ?? '') })))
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
    { key: 'grey_lot_no', label: 'Grey lot no.', placeholder: 'Automatic', disabled: true }, { key: 'inward_date', label: 'Date', type: 'date' },
    { key: 'customer_id', label: 'Customer', type: 'pick', required: true, wide: true, choices: choicesOf(customers, values.customer_id), onAdd: addCustomer },
    { key: 'supplier_id', label: 'Weaving / supplier', type: 'pick', wide: true, choices: choicesOf(suppliers, values.supplier_id), onAdd: addSupplier },
    { key: 'party_dc_no', label: 'Party DC no.', required: true }, { key: 'vehicle_no', label: 'Vehicle no.' },
    { key: 'qty_kg', label: 'Total quantity (kg)', type: 'number', required: true }, { key: 'rolls', label: 'Total rolls', type: 'number', required: true },
    { key: 'location', label: 'Location', type: 'pick', wide: true, choices: placeNames.map((n) => ({ value: n, label: n })), onAdd: addPlace },
  ]
  return (
    <FormDialog title={inward ? `Grey lot ${inward.grey_lot_no}` : 'New grey inward'} action={inward ? 'Save' : 'Add to stock'} className="sm:max-w-2xl lg:max-w-5xl" busy={save.isPending} onClose={onClose} onSubmit={() => save.mutate({ ...values, items })}
      sub={inward && inward.taken_kg > 0 ? `${kgText(inward.taken_kg)} and ${inward.taken_rolls} rolls already went into batches.` : undefined}>
      <div className="grid content-start gap-5 lg:grid-cols-2">
        <FieldGrid fields={fields} values={values} onChange={setValues} />
        <Inside items={items} onChange={setItems} total={Number(values.qty_kg) || 0} />
      </div>
    </FormDialog>
  )
}

type DraftItem = { product: string; size: string; gsm: string; kg: string }

/** The products inside one inward: tick what came, then give each its size and GSM; one product may come in two sizes. */
function Inside({ items, onChange, total }: { items: DraftItem[]; onChange: (next: DraftItem[]) => void; total: number }) {
  const { data: products } = useNames('products')
  const names = [...new Set([...(products ?? []).filter((p) => p.active).map((p) => p.name), ...items.map((i) => i.product)])]
  const blank = (product: string): DraftItem => ({ product, size: '', gsm: '', kg: '' })
  const put = (item: DraftItem, next: Partial<DraftItem>) => onChange(items.map((i) => (i === item ? { ...i, ...next } : i)))
  const weighed = items.reduce((n, i) => n + (Number(i.kg) || 0), 0)
  return (
    <fieldset className="grid content-start overflow-hidden rounded-xl border">
      <legend className="sr-only">Products inside</legend>
      <header className="flex items-baseline justify-between gap-2 border-b bg-muted/50 px-3 py-2"><h3 className="text-sm font-semibold">What is inside<span className="text-destructive"> *</span></h3><span className="text-xs text-muted-foreground">Tick each product that came</span></header>
      <div className="divide-y">
        {names.map((name) => {
          const mine = items.filter((i) => i.product === name)
          return (
            <div key={name} className="grid gap-2 px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <label className="flex min-h-7 flex-1 items-center gap-2.5 text-sm font-medium"><Checkbox checked={mine.length > 0} onCheckedChange={(on) => onChange(on ? [...items, blank(name)] : items.filter((i) => i.product !== name))} />{name}</label>
                {mine.length > 0 && <Button type="button" variant="ghost" size="sm" onClick={() => onChange([...items, blank(name)])}><Plus />Another size</Button>}
              </div>
              {mine.map((item, n) => (
                <div key={n} className="grid grid-cols-[minmax(0,1fr)_4.5rem_5rem_2rem] items-center gap-2 pl-7">
                  <Input aria-label={`Size of ${name}`} className="h-9" placeholder="Size, e.g. 70 x 140" value={item.size} onChange={(e) => put(item, { size: e.target.value })} />
                  <Input aria-label={`GSM of ${name}`} className="h-9" inputMode="numeric" placeholder="GSM" value={item.gsm} onChange={(e) => put(item, { gsm: e.target.value })} />
                  <Input aria-label={`Kg of ${name}`} className="h-9" inputMode="decimal" placeholder="Kg" value={item.kg} onChange={(e) => put(item, { kg: e.target.value })} />
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${name}`} onClick={() => onChange(items.filter((i) => i !== item))}><Trash2 /></Button>
                </div>
              ))}
            </div>
          )
        })}
      </div>
      <footer className={cn('border-t px-3 py-2 text-xs text-muted-foreground', total > 0 && weighed > total + 0.001 && 'font-medium text-destructive')}>
        {weighed > 0 ? `${kgText(weighed)} of ${kgText(total)} split by product` : 'Kg by product is optional. The total on the left is what counts.'}</footer>
    </fieldset>
  )
}
