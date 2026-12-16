import { Copy, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { FieldGrid, FormDialog, type FormField } from '@/components/shared/fields'
import { LoadingRow, Page } from '@/components/shared/page'
import { Picker } from '@/components/shared/picker'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { JobCard } from '@/features/job-card'
import { Swatch } from '@/features/lot-card'
import { StatusPill } from '@/features/orders'
import { can, useMe } from '@/lib/me'
import { bathLitres, choicesOf, dayText, litresText, matches, textValues, todayIso, useNames, useRecords, useSave, weighed } from '@/lib/records'
import type { Recipe } from '@/lib/types'
import { cn } from '@/lib/utils'

type Draft = { recipe?: Recipe; copy?: boolean }

/** The recipe master: baths with % and GPL for each customer's shade, and a calculator for kg and grams. */
export function RecipesPage() {
  const me = useMe()
  const { data: recipes } = useRecords('recipes')
  const [text, setText] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  const [editing, setEditing] = useState<Draft | null>(null)
  const edit = can(me, 'recipes.edit')
  const shown = (recipes ?? []).filter((r) => matches(text, r.recipe_code, r.customer, r.shade, r.lab_code, r.job_type))
  const viewing = recipes?.find((r) => r.id === open)
  return (
    <Page title="Recipe master" description="Baths, chemicals and dyes for each customer's shade. Open one and type a weight to see kg and grams."
      actions={edit && <Button size="lg" onClick={() => setEditing({})}><Plus />New recipe</Button>}>
      <span className="relative"><Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input aria-label="Search recipes" className="h-10 bg-card pl-8" placeholder="Recipe code, customer, shade, lab code…" value={text} onChange={(e) => setText(e.target.value)} /></span>
      <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
        <Table>
          <TableHeader><TableRow className="bg-muted/50 hover:bg-muted/50">
            <TableHead className="pl-4">Recipe</TableHead><TableHead>Customer</TableHead><TableHead>Shade</TableHead><TableHead>Type</TableHead><TableHead>Lab code</TableHead><TableHead className="pr-4 text-right">Baths</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {!recipes && <LoadingRow span={6} />}
            {shown.map((r) => (
              <TableRow key={r.id} className="cursor-pointer" onClick={() => setOpen(r.id)}>
                <TableCell className="pl-4"><button type="button" className="font-semibold">{r.recipe_code}</button><div className="text-xs text-muted-foreground">{dayText(r.recipe_date)}</div></TableCell>
                <TableCell className="font-medium">{r.customer}</TableCell>
                <TableCell><span className="flex items-center gap-2"><Swatch colour={r.shade} />{r.shade}</span></TableCell>
                <TableCell><StatusPill status={r.job_type} tone={r.card === 'White' ? 'bg-muted text-foreground' : 'bg-primary/10 text-primary'} /></TableCell>
                <TableCell>{r.lab_code ?? '—'}</TableCell><TableCell className="num pr-4">{r.baths.length}</TableCell>
              </TableRow>
            ))}
            {recipes && !shown.length && <TableRow><TableCell colSpan={6} className="py-12 text-center text-muted-foreground">{text ? 'No recipes match.' : 'No recipes yet.'}</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
      {viewing && !editing && <RecipeView recipe={viewing} onClose={() => setOpen(null)} onEdit={edit ? (copy) => setEditing({ recipe: viewing, copy }) : undefined} />}
      {editing && <RecipeForm {...editing} onClose={() => setEditing(null)} />}
    </Page>
  )
}

function RecipeView({ recipe, onClose, onEdit }: { recipe: Recipe; onClose: () => void; onEdit?: (copy: boolean) => void }) {
  const [kg, setKg] = useState('')
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] content-start overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle className="flex items-center gap-2 pr-8 text-lg"><Swatch colour={recipe.shade} className="size-5" />{recipe.recipe_code} · {recipe.shade}</DialogTitle>
          <p className="text-sm text-muted-foreground">{recipe.customer} · {recipe.job_type}{recipe.lab_code && ` · lab code ${recipe.lab_code}`}</p></DialogHeader>
        <div className="grid grid-cols-2 gap-3 rounded-xl bg-muted/50 p-3">
          <div className="grid gap-1.5"><Label htmlFor="calc-kg">Fabric weight (kg)</Label><Input id="calc-kg" autoFocus className="h-9 bg-card" inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value)} /></div>
          <p className="self-end pb-2 text-sm text-muted-foreground">{Number(kg) > 0 ? <>Water: {litresText(bathLitres(Number(kg)))} a bath, <b className="text-foreground">{litresText(bathLitres(Number(kg)) * recipe.baths.length)}</b> for {recipe.baths.length} baths</> : 'Water is 6 litres for each kg, in every bath.'}</p>
        </div>
        <JobCard className="rounded-xl border" baths={weighed(recipe.baths, Number(kg) || 0)} />
        {onEdit && <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => onEdit(true)}><Copy />Copy to new recipe</Button><Button onClick={() => onEdit(false)}><Pencil />Edit</Button></div>}
      </DialogContent>
    </Dialog>
  )
}

type DraftLine = { chemical_id: string; amount: string; unit: string }
const STEPS = ['RFD', 'Neutralising', 'Dyeing', 'Soaping', 'Hot wash', 'Cold wash', 'Fixing', 'Softening']
type DraftBath = { name: string; temp: string; minutes: string; lines: DraftLine[] }
const emptyLine = (unit = '%'): DraftLine => ({ chemical_id: '', amount: '', unit })
const emptyBath = (): DraftBath => ({ name: '', temp: '', minutes: '', lines: [emptyLine()] })

function RecipeForm({ recipe, copy, onClose }: Draft & { onClose: () => void }) {
  const id = copy ? undefined : recipe?.id
  const [values, setValues] = useState<Record<string, string>>((): Record<string, string> => recipe ? { ...textValues(recipe), ...(copy && { recipe_code: '', recipe_date: todayIso(), lab_id: '' }) } : { recipe_date: todayIso(), job_type: 'Reactive' })
  const [baths, setBaths] = useState<DraftBath[]>(() => recipe?.baths.map((b) => ({
    name: b.name ?? '', temp: String(b.temp ?? ''), minutes: String(b.minutes ?? ''), lines: b.lines.map((l) => ({ chemical_id: String(l.chemical_id), amount: String(l.amount), unit: l.unit })),
  })) ?? [emptyBath()])
  const { data: customers } = useNames('customers')
  const { data: chemicals } = useNames('chemicals')
  const { data: labs } = useRecords('labs')
  const save = useSave('/api/recipes', id, id ? 'Recipe saved' : 'Recipe added', onClose)
  const choices = choicesOf(chemicals).map((c) => ({ ...c, hint: chemicals?.find((x) => String(x.id) === c.value)?.kind ?? undefined }))
  const lab = labs?.find((l) => String(l.id) === values.lab_id)
  const option = lab?.options.find((o) => o.letter === lab.picked)
  const putBath = (b: number, next: DraftBath) => setBaths(baths.map((old, i) => (i === b ? next : old)))
  const putLine = (b: number, l: number, next: Partial<DraftLine>) => putBath(b, { ...baths[b], lines: baths[b].lines.map((old, i) => (i === l ? { ...old, ...next } : old)) })
  const change = (next: Record<string, string>) => {
    const chosen = next.lab_id !== values.lab_id && labs?.find((l) => String(l.id) === next.lab_id)
    setValues(chosen ? { ...next, customer_id: String(chosen.customer_id), shade: chosen.shade, job_type: chosen.dye_type } : next)
  }
  const addDyes = () => {
    const lines = option!.dyes.map((d) => ({ chemical_id: String(d.chemical_id), amount: String(d.percent), unit: '%' }))
    const last = baths[baths.length - 1]
    const free = last.lines.every((l) => !l.chemical_id)
    setBaths(free ? [...baths.slice(0, -1), { ...last, lines }] : [...baths, { ...emptyBath(), lines }])
  }
  const fields: FormField[] = [
    { key: 'recipe_code', label: 'Recipe code', placeholder: 'Automatic' }, { key: 'recipe_date', label: 'Date', type: 'date' },
    { key: 'lab_id', label: 'Approved lab code', type: 'pick', wide: true, placeholder: 'Not needed for white',
      choices: (labs ?? []).filter((l) => l.status === 'Approved' || String(l.id) === values.lab_id).map((l) => ({ value: String(l.id), label: `${l.lab_code} · ${l.shade}`, hint: `${l.customer} · option ${l.picked}` })) },
    { key: 'customer_id', label: 'Customer', type: 'pick', required: true, wide: true, choices: choicesOf(customers, values.customer_id) },
    { key: 'shade', label: 'Shade', required: true }, { key: 'job_type', label: 'Type', type: 'select', required: true, options: ['Reactive', 'Vat', 'White', 'Washing', 'Bio wash'] },
  ]
  return (
    <FormDialog title={id ? `Recipe ${recipe!.recipe_code}` : 'New recipe'} sub={copy ? `Copied from ${recipe!.recipe_code}` : undefined} action={id ? 'Save' : 'Add recipe'} className="sm:max-w-2xl lg:max-w-5xl" busy={save.isPending}
      onClose={onClose} onSubmit={() => save.mutate({ ...values, baths })}>
      <div className="grid content-start gap-5 lg:grid-cols-[2fr_3fr]">
        <div className="grid content-start gap-3">
          <FieldGrid fields={fields} values={values} onChange={change} />
          {option && <Button type="button" variant="outline" onClick={addDyes}><Plus />Add dyes from option {option.letter}</Button>}
          <p className="text-xs text-muted-foreground">% is of the fabric weight. GPL is grams for each litre in that bath, at 6 litres for each kg. For a hot or cold wash, remove the item and keep the name.</p>
        </div>
        <div className="grid content-start gap-3">
          {baths.map((bath, b) => (
            <fieldset key={b} className="grid gap-2 rounded-xl border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <legend className="float-left font-semibold">Bath {b + 1}</legend>
                <Input aria-label={`Name of bath ${b + 1}`} list="bath-steps" autoComplete="off" className="mr-auto h-8 w-36" placeholder="e.g. Dyeing" value={bath.name} onChange={(e) => putBath(b, { ...bath, name: e.target.value })} />
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground"><Input className="h-8 w-16 text-right text-foreground" inputMode="decimal" value={bath.temp} onChange={(e) => putBath(b, { ...bath, temp: e.target.value })} />°C</label>
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground"><Input className="h-8 w-16 text-right text-foreground" inputMode="decimal" value={bath.minutes} onChange={(e) => putBath(b, { ...bath, minutes: e.target.value })} />min</label>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove bath ${b + 1}`} disabled={baths.length === 1} onClick={() => setBaths(baths.filter((_, i) => i !== b))}><Trash2 /></Button>
              </div>
              {bath.lines.map((line, l) => (
                <div key={l} className="grid grid-cols-[minmax(0,1fr)_5.5rem_2rem] items-center gap-1.5 sm:grid-cols-[minmax(0,1fr)_5rem_5.5rem_2rem]">
                  <div className="col-span-full sm:col-span-1"><Picker aria-label={`Bath ${b + 1} item ${l + 1}`} value={line.chemical_id} choices={choices} placeholder="Chemical or dye" onChange={(v) => putLine(b, l, { chemical_id: v })} /></div>
                  <Input aria-label="Amount" className="h-9 text-right" inputMode="decimal" value={line.amount} onChange={(e) => putLine(b, l, { amount: e.target.value })} />
                  <span className="grid grid-cols-2 rounded-lg bg-muted p-0.5" role="group" aria-label="Unit">{['%', 'GPL'].map((u) => <button key={u} type="button" aria-pressed={line.unit === u} onClick={() => putLine(b, l, { unit: u })} className={cn('h-8 rounded-md text-xs font-medium', line.unit === u ? 'bg-card shadow-xs' : 'text-muted-foreground')}>{u}</button>)}</span>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove item" onClick={() => putBath(b, { ...bath, lines: bath.lines.filter((_, i) => i !== l) })}><Trash2 /></Button>
                </div>
              ))}
              <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={() => putBath(b, { ...bath, lines: [...bath.lines, emptyLine(bath.lines[bath.lines.length - 1]?.unit)] })}><Plus />Add item</Button>
            </fieldset>
          ))}
          <datalist id="bath-steps">{STEPS.map((s) => <option key={s} value={s} />)}</datalist>
          <Button type="button" variant="outline" size="lg" onClick={() => setBaths([...baths, emptyBath()])}><Plus />Add bath {baths.length + 1}</Button>
        </div>
      </div>
    </FormDialog>
  )
}
