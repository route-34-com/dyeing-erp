import { TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'

import { FieldGrid, FormDialog, type FormField } from '@/components/shared/fields'
import { JobCard } from '@/features/job-card'
import { useMe } from '@/lib/me'
import { bathLitres, kgText, litresText, rollsText, useNames, useRecords, useSave, weighed } from '@/lib/records'

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Plan a batch: order, then that customer's grey, recipe and machine; the job card shows before saving. */
export function PlanDialog({ orderId, onClose }: { orderId?: number; onClose: () => void }) {
  const { data: orders } = useRecords('orders')
  const { data: inwards } = useRecords('inwards')
  const { data: recipes } = useRecords('recipes')
  const { data: machines } = useNames('machines')
  const [typed, setTyped] = useState<Record<string, string>>(orderId ? { order_id: String(orderId) } : {})
  const me = useMe()
  const navigate = useNavigate()
  const save = useSave('/api/lots', undefined, 'Batch planned · waiting at its machine', () => { onClose(); if (me?.role === 'dyeing') navigate('/my') })

  const order = orders?.find((o) => String(o.id) === typed.order_id)
  const greys = (inwards ?? []).filter((g) => order && g.customer_id === order.customer_id && g.balance_kg > 0.001)
  const own = (recipes ?? []).filter((r) => order && r.customer_id === order.customer_id)
    .sort((a, b) => Number(same(b.shade, order!.shade)) - Number(same(a.shade, order!.shade)))
  const exact = own.filter((r) => same(r.shade, order?.shade ?? ''))
  const values = {
    ...typed,
    inward_id: typed.inward_id ?? (greys.length === 1 ? String(greys[0].id) : ''),
    recipe_id: typed.recipe_id ?? (exact.length === 1 ? String(exact[0].id) : ''),
  } as Record<string, string>
  const grey = greys.find((g) => String(g.id) === values.inward_id)
  const recipe = own.find((r) => String(r.id) === values.recipe_id)
  const machine = machines?.find((m) => String(m.id) === values.machine_id)
  const kg = Number(values.grey_kg) || 0
  const toPlan = order ? Math.max(order.qty_kg - order.planned_kg, 0) : 0
  const warnings = [
    machine?.capacity_kg && kg > machine.capacity_kg && `${machine.name} holds ${kgText(machine.capacity_kg)}. This batch is heavier.`,
    grey && kg > grey.balance_kg && `Only ${kgText(grey.balance_kg)} of ${grey.grey_lot_no} is left.`,
    order && kg > toPlan && `This is more than the ${kgText(toPlan)} still to plan on ${order.order_no}.`,
    recipe && order && !same(recipe.shade, order.shade) && `The recipe is for ${recipe.shade}, the order is ${order.shade}.`,
    order && recipes && !own.length && `${order.customer} has no recipe yet. Ask the manager to add one in the recipe master.`,
    order && inwards && !greys.length && `No grey fabric in stock for ${order.customer}.`,
  ].filter(Boolean)

  const change = (next: Record<string, string>) => {
    const changed = Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== values[k]))
    setTyped('order_id' in changed ? { order_id: changed.order_id } : { ...typed, ...changed })
  }
  const fields: FormField[] = [
    { key: 'order_id', label: 'Sales order', type: 'pick', required: true, wide: true, placeholder: 'Order no., customer or shade…',
      choices: (orders ?? []).filter((o) => o.status === 'Open' || o.status === 'In production').map((o) => ({ value: String(o.id), label: `${o.order_no} · ${o.customer} · ${o.shade}`, hint: `${o.product} · ${kgText(Math.max(o.qty_kg - o.planned_kg, 0))} to plan` })) },
    { key: 'inward_id', label: 'Grey lot', type: 'pick', required: true, wide: true, choices: greys.map((g) => ({ value: String(g.id), label: `${g.grey_lot_no} · ${g.product}`, hint: `${kgText(g.balance_kg)} · ${rollsText(g.balance_rolls)} left · ${g.location ?? 'no location'}` })) },
    { key: 'recipe_id', label: 'Recipe', type: 'pick', required: true, wide: true, choices: own.map((r) => ({ value: String(r.id), label: `${r.recipe_code} · ${r.shade}`, hint: `${r.job_type} · ${r.baths.length} baths` })) },
    { key: 'grey_kg', label: 'Batch weight (kg)', type: 'number', required: true, placeholder: grey && order ? `up to ${Math.min(grey.balance_kg, toPlan || grey.balance_kg)}` : undefined },
    { key: 'rolls', label: 'Rolls taken', type: 'number', required: true, placeholder: grey ? `up to ${grey.balance_rolls}` : undefined },
    { key: 'machine_id', label: 'Machine', type: 'pick', required: true, wide: true, choices: (machines ?? []).filter((m) => m.active).map((m) => ({ value: String(m.id), label: m.name, hint: [m.unit, m.capacity_kg && `holds ${kgText(m.capacity_kg)}`].filter(Boolean).join(' · ') })) },
  ]
  return (
    <FormDialog title="Plan a batch" action="Plan batch" busy={save.isPending} onClose={onClose} onSubmit={() => save.mutate(values)} className="sm:max-w-2xl lg:max-w-5xl"
      sub={order ? `${order.order_no} · ${order.customer} · ${order.product} · ${kgText(toPlan)} to plan${order.finish === 'Packing' ? '' : ` · ${order.finish}`}` : 'Pick an order first. Grey and recipes of that customer follow.'}>
      <div className="grid content-start gap-5 lg:grid-cols-2">
        <div className="grid content-start gap-3">
          <FieldGrid fields={fields} values={values} onChange={change} />
          {recipe && kg > 0 && <p className="flex justify-between gap-3 rounded-lg bg-muted/60 px-3 py-2 text-sm"><span className="text-muted-foreground">Water: {kgText(kg)} × 6 litres × {recipe.baths.length} baths</span><b className="tabular-nums">{litresText(bathLitres(kg) * recipe.baths.length)}</b></p>}
          {warnings.map((w) => <p key={String(w)} className="flex gap-2 rounded-lg bg-warning/15 px-3 py-2 text-sm text-warning-foreground"><TriangleAlert className="mt-0.5 size-4 shrink-0" />{w}</p>)}
        </div>
        <section className="overflow-hidden rounded-xl border">
          <header className="flex items-baseline justify-between gap-2 border-b px-3 py-2"><h3 className="text-sm font-semibold">Job card</h3><span className="text-xs text-muted-foreground">{recipe ? `${recipe.recipe_code} · ${recipe.shade}` : ''}</span></header>
          {recipe ? <JobCard baths={weighed(recipe.baths, kg)} />
            : <p className="px-4 py-12 text-center text-sm text-muted-foreground">Pick a recipe and weight. Kg and grams to weigh show here.</p>}
        </section>
      </div>
    </FormDialog>
  )
}
