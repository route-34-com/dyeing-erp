import { Plus, Search, Waves } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'

import { Dropdown } from '@/components/shared/dropdown'
import { FieldGrid, FormDialog, type FormField } from '@/components/shared/fields'
import { LoadingRow, Page } from '@/components/shared/page'
import { Stat } from '@/components/shared/stat'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Swatch } from '@/features/lot-card'
import { PlanDialog } from '@/features/plan'
import { ShadeField } from '@/features/shade-field'
import { can, useMe } from '@/lib/me'
import { choicesOf, dayAfter, dayText, kgText, matches, textValues, todayIso, useAddName, useNames, useRecords, useSave } from '@/lib/records'
import type { Finish, Order } from '@/lib/types'
import { cn } from '@/lib/utils'

const STATUSES = ['Open', 'In production', 'Delivered', 'Cancelled']
const TONE: Record<string, string> = {
  Open: 'bg-warning/15 text-warning-foreground', 'In production': 'bg-primary/10 text-primary',
  Delivered: 'bg-success/10 text-success', Cancelled: 'bg-muted text-muted-foreground',
}
const running = (o: Order) => o.status === 'Open' || o.status === 'In production'
const overdue = (o: Order) => running(o) && !!o.delivery_date && o.delivery_date < todayIso()
const toPlan = (o: Order) => (running(o) ? Math.max(o.qty_kg - o.planned_kg, 0) : 0)
const total = (list: Order[], of: (o: Order) => number) => list.reduce((sum, o) => sum + of(o), 0)

type Focus = 'running' | 'plan' | 'overdue' | ''
const KEEP: Record<Focus, (o: Order) => boolean> = { running, plan: (o) => toPlan(o) > 0, overdue, '': () => true }

export function StatusPill({ status, tone }: { status: string; tone?: string }) {
  return <span className={cn('rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap', tone ?? TONE[status])}>{status}</span>
}

/** Every sales order with how much of it is planned into batches and how much has left. */
export function OrdersPage() {
  const me = useMe()
  const [params] = useSearchParams()
  const { data: orders } = useRecords('orders')
  const [text, setText] = useState('')
  const [status, setStatus] = useState('')
  const [focus, setFocus] = useState<Focus>((params.get('show') as Focus) ?? (can(me, 'orders.edit') ? 'running' : 'plan'))
  const [editing, setEditing] = useState<Order | 'new' | null>(null)
  const [planning, setPlanning] = useState<Order | null>(null)
  const edit = can(me, 'orders.edit')
  const plan = can(me, 'lots.create')
  const all = orders ?? []
  const shown = all.filter((o) => (status ? o.status === status : KEEP[focus](o)) && matches(text, o.order_no, o.order_name, o.finish, o.customer, o.product, o.shade, o.size))
  const pick = (f: Focus) => { setStatus(''); setFocus(focus === f ? '' : f) }
  return (
    <Page title={edit ? 'Sales orders' : 'Batch plan'} description={edit ? 'What each customer ordered, how much is planned into batches, and how much has been delivered.' : 'Orders still to plan. Press Plan batch to take grey, pick a recipe and put the batch on a machine.'}
      actions={edit && <Button size="lg" onClick={() => setEditing('new')}><Plus />New order</Button>}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Running orders" value={orders ? all.filter(running).length : '–'} active={!status && focus === 'running'} onClick={() => pick('running')} />
        <Stat label="Still to plan" value={orders ? kgText(total(all, toPlan)) : '–'} active={!status && focus === 'plan'} onClick={() => pick('plan')} />
        <Stat label="Past delivery date" value={orders ? all.filter(overdue).length : '–'} tone={all.some(overdue) ? 'danger' : 'default'} active={!status && focus === 'overdue'} onClick={() => pick('overdue')} />
        <Stat label="Delivered" value={orders ? kgText(total(all, (o) => o.delivered_kg)) : '–'} tone="success" active={status === 'Delivered'} onClick={() => setStatus(status === 'Delivered' ? '' : 'Delivered')} />
      </div>
      <div className="flex flex-wrap gap-3">
        <span className="relative min-w-56 flex-1"><Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search orders" className="h-10 bg-card pl-8" placeholder="Order no., customer, product, shade…" value={text} onChange={(e) => setText(e.target.value)} /></span>
        <Dropdown aria-label="Status" className="bg-card data-[size=default]:h-10 sm:w-44" value={status} onChange={setStatus} blank="Any status" options={STATUSES.map((s) => [s, s])} />
      </div>
      <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
        <Table>
          <TableHeader><TableRow className="bg-muted/50 hover:bg-muted/50">
            <TableHead className="pl-4">Order</TableHead><TableHead>Customer</TableHead><TableHead>Product</TableHead><TableHead>Shade</TableHead>
            <TableHead className="w-52">Progress</TableHead><TableHead>Delivery</TableHead><TableHead>Status</TableHead>{plan && <TableHead className="pr-4" />}
          </TableRow></TableHeader>
          <TableBody>
            {!orders && <LoadingRow span={8} />}
            {shown.map((o) => (
              <TableRow key={o.id} className={cn(edit && 'cursor-pointer')} onClick={() => edit && setEditing(o)}>
                <TableCell className="pl-4"><span className="font-semibold">{o.order_no}</span><div className="text-xs text-muted-foreground">{dayText(o.order_date)}</div></TableCell>
                <TableCell className="font-medium">{o.customer}{o.order_name && <div className="text-xs font-normal text-muted-foreground">{o.order_name}</div>}</TableCell>
                <TableCell>{o.product}<div className="text-xs text-muted-foreground">{[o.size, o.gsm && `${o.gsm} GSM`, o.finish !== 'Packing' && o.finish].filter(Boolean).join(' · ') || '—'}</div></TableCell>
                <TableCell><span className="flex items-center gap-2"><Swatch colour={o.shade} />{o.shade}</span>{o.customer_ref && <div className="text-xs text-muted-foreground">{o.customer_ref}</div>}</TableCell>
                <TableCell><Progress order={o} /></TableCell>
                <TableCell className={cn('whitespace-nowrap', overdue(o) && 'font-semibold text-destructive')}>{dayText(o.delivery_date)}{overdue(o) && <div className="text-xs font-normal">Past date</div>}</TableCell>
                <TableCell><StatusPill status={o.status} /></TableCell>
                {plan && <TableCell className="pr-4 text-right">{running(o) && toPlan(o) > 0 && <Button variant="outline" onClick={(e) => { e.stopPropagation(); setPlanning(o) }}><Waves />Plan batch</Button>}</TableCell>}
              </TableRow>
            ))}
            {orders && !shown.length && <TableRow><TableCell colSpan={8} className="py-12 text-center text-muted-foreground">{all.length ? 'No orders match.' : 'No orders yet. Add the first one with New order.'}</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
      {editing && <OrderDialog order={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      {planning && <PlanDialog orderId={planning.id} onClose={() => setPlanning(null)} />}
    </Page>
  )
}

/** Delivered kg (solid) and planned kg (pale) against what was ordered. */
function Progress({ order: o }: { order: Order }) {
  const share = (kg: number) => `${Math.min(100, (kg / o.qty_kg) * 100)}%`
  return (
    <div className="grid min-w-44 gap-1">
      <div className="flex justify-between gap-2 text-xs whitespace-nowrap tabular-nums"><span className="font-medium">{kgText(o.qty_kg)}</span><span className="text-muted-foreground">{o.delivered_kg ? `${kgText(o.delivered_kg)} out` : o.planned_kg ? `${kgText(o.planned_kg)} planned` : 'not planned'}</span></div>
      <div className="relative h-1.5 overflow-hidden rounded-full bg-muted">
        <span className="absolute inset-y-0 left-0 bg-primary/35" style={{ width: share(o.planned_kg) }} /><span className="absolute inset-y-0 left-0 bg-success" style={{ width: share(o.delivered_kg) }} />
      </div>
    </div>
  )
}

const FINISHES: [Finish, string][] = [['Packing', 'No extra charge'], ['Cropping', 'Extra charge per kg'], ['Shearing', 'Extra charge per kg']]
const rupees = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`

function OrderDialog({ order, onClose }: { order?: Order; onClose: () => void }) {
  const [values, setValues] = useState<Record<string, string>>(order ? textValues(order)
    : { order_date: todayIso(), delivery_date: dayAfter(todayIso(), 5), status: 'Open', shade_kind: 'Shade', finish: 'Packing' })
  const { data: customers } = useNames('customers')
  const { data: products } = useNames('products')
  const { data: orders } = useRecords('orders')
  const addCustomer = useAddName('customers', (id) => setValues((v) => ({ ...v, customer_id: id })))
  const addProduct = useAddName('products', (_, name) => setValues((v) => ({ ...v, product: name })))
  const save = useSave('/api/orders', order?.id, order ? 'Order saved' : 'Order added', onClose)
  const names = [...new Set([...(products ?? []).filter((p) => p.active).map((p) => p.name), ...(values.product ? [values.product] : [])])]
  const change = (next: Record<string, string>) => {
    const moved = !order && next.order_date !== values.order_date && next.order_date
    setValues(moved ? { ...next, delivery_date: dayAfter(next.order_date, 5) } : next)
  }
  const setFinish = (finish: Finish) => {
    const last = orders?.find((o) => o.finish === finish && o.extra_per_kg)?.extra_per_kg
    setValues({ ...values, finish, extra_per_kg: finish === 'Packing' ? '' : values.extra_per_kg || String(last ?? '') })
  }
  const top: FormField[] = [
    { key: 'order_no', label: 'Order no.', placeholder: 'Automatic', disabled: true }, { key: 'order_date', label: 'Order date', type: 'date' },
    { key: 'customer_id', label: 'Customer', type: 'pick', required: true, wide: true, choices: choicesOf(customers, values.customer_id), onAdd: addCustomer },
    { key: 'order_name', label: 'Order name', wide: true, placeholder: "The customer's name for this order" },
    { key: 'product', label: 'Product', type: 'pick', required: true, wide: true, placeholder: 'Face, hand, bath towel…', choices: names.map((n) => ({ value: n, label: n })), onAdd: addProduct },
    { key: 'size', label: 'Size', placeholder: 'e.g. 70 x 140' }, { key: 'gsm', label: 'GSM', type: 'number' },
  ]
  const bottom: FormField[] = [
    { key: 'qty_kg', label: 'Quantity (kg)', type: 'number', required: true }, { key: 'delivery_date', label: 'Delivery date', type: 'date' },
  ]
  const money: FormField[] = [
    { key: 'price_per_kg', label: 'Price per kg (₹)', type: 'number' },
    ...(values.finish !== 'Packing' ? [{ key: 'extra_per_kg', label: `${values.finish} charge per kg (₹)`, type: 'number' as const }] : []),
    { key: 'packing', label: 'Packing note', wide: true, placeholder: 'e.g. Bundles of 25' },
    ...(order ? [{ key: 'status', label: 'Status', type: 'select' as const, options: STATUSES, wide: true }] : []),
  ]
  const rate = (Number(values.price_per_kg) || 0) + (values.finish === 'Packing' ? 0 : Number(values.extra_per_kg) || 0)
  const qty = Number(values.qty_kg) || 0
  return (
    <FormDialog title={order ? `Order ${order.order_no}` : 'New sales order'} action={order ? 'Save' : 'Add order'} className="sm:max-w-2xl lg:max-w-5xl" busy={save.isPending} onClose={onClose} onSubmit={() => save.mutate(values)}>
      <div className="grid content-start gap-5 lg:grid-cols-2">
        <div className="grid content-start gap-3">
          <FieldGrid fields={top} values={values} onChange={change} />
          <FieldGrid fields={bottom} values={values} onChange={change} />
        </div>
        <div className="grid content-start gap-4">
          <ShadeField values={values} onChange={setValues} />
          <fieldset className="grid gap-2"><legend className="mb-2 text-sm font-medium">Finishing</legend>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Finishing">
              {FINISHES.map(([f, hint]) => (
                <button key={f} type="button" role="radio" aria-checked={values.finish === f} onClick={() => setFinish(f)}
                  className={cn('grid gap-0.5 rounded-lg border px-3 py-2 text-left transition hover:border-foreground/30', values.finish === f && 'border-primary bg-primary/5 ring-1 ring-primary')}>
                  <span className="text-sm font-medium">{f}</span><span className="text-xs text-muted-foreground">{hint}</span></button>
              ))}
            </div>
          </fieldset>
          <FieldGrid fields={money} values={values} onChange={change} />
          {rate > 0 && qty > 0 && <p className="flex justify-between rounded-lg bg-muted/60 px-3 py-2 text-sm"><span className="text-muted-foreground">{kgText(qty)} × {rupees(rate)}</span><b className="tabular-nums">{rupees(qty * rate)}</b></p>}
        </div>
      </div>
    </FormDialog>
  )
}
