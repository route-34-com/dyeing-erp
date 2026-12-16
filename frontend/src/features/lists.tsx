import { Plus, Search } from 'lucide-react'
import { useState } from 'react'

import { FieldGrid, FormDialog, type FormField } from '@/components/shared/fields'
import { LoadingRow, Page } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { kgText, matches, textValues, useNames, useSave } from '@/lib/records'
import type { ListKind, Named } from '@/lib/types'
import { cn } from '@/lib/utils'

const CONTACT: FormField[] = [
  { key: 'address', label: 'Address', type: 'textarea', wide: true }, { key: 'gst_no', label: 'GST no.', placeholder: '15 letters and digits', wide: true },
  { key: 'contact', label: 'Contact person' }, { key: 'phone', label: 'Phone' },
]
const CONTACT_COLUMNS: [string, (n: Named) => string][] = [['Address', (n) => n.address ?? '—'], ['GST no.', (n) => n.gst_no ?? '—'], ['Phone', (n) => [n.contact, n.phone].filter(Boolean).join(' · ') || '—']]
const LISTS: Record<ListKind, { title: string; one: string; fields: FormField[]; columns: [string, (n: Named) => string][] }> = {
  customers: { title: 'Customers', one: 'customer', fields: CONTACT, columns: CONTACT_COLUMNS },
  suppliers: {
    title: 'Suppliers', one: 'supplier', fields: [{ key: 'kind', label: 'Supplies', type: 'select', options: ['Weaving', 'Chemical'], wide: true }, ...CONTACT],
    columns: [['Supplies', (n) => n.kind ?? '—'], ...CONTACT_COLUMNS],
  },
  products: { title: 'Products', one: 'product', fields: [], columns: [] },
  chemicals: { title: 'Chemicals & dyes', one: 'chemical or dye', fields: [{ key: 'kind', label: 'Type', type: 'select', options: ['Chemical', 'Dye'], wide: true }], columns: [['Type', (n) => n.kind ?? '—']] },
  machines: {
    title: 'Machines', one: 'machine',
    fields: [{ key: 'unit', label: 'Unit', type: 'select', options: ['Colour', 'White'] }, { key: 'capacity_kg', label: 'Capacity (kg)', type: 'number' }],
    columns: [['Unit', (n) => n.unit ?? '—'], ['Holds', (n) => (n.capacity_kg ? kgText(n.capacity_kg) : '—')]],
  },
  locations: { title: 'Warehouses', one: 'warehouse', fields: [], columns: [] },
  operators: {
    title: 'Employees', one: 'employee', fields: [{ key: 'code', label: 'Employee code', placeholder: 'Automatic' }, { key: 'job', label: 'Work', placeholder: 'e.g. Machine operator' }],
    columns: [['Code', (n) => n.code ?? '—'], ['Work', (n) => n.job ?? '—']],
  },
}

/** The names every form picks from. Switched-off names stay in history but can't be picked. */
export function ListsPage() {
  const [kind, setKind] = useState<ListKind>('customers')
  const [text, setText] = useState('')
  const [editing, setEditing] = useState<Named | 'new' | null>(null)
  const { data } = useNames(kind)
  const list = LISTS[kind]
  const shown = (data ?? []).filter((n) => matches(text, n.name, n.kind, n.code, n.job, n.address, n.gst_no))
  return (
    <Page title="Lists" description="The names used in every form. Add new ones here or straight from a form."
      actions={<Button size="lg" onClick={() => setEditing('new')}><Plus />Add {list.one}</Button>}>
      <Tabs value={kind} onValueChange={(v) => { setKind(v as ListKind); setText('') }} className="overflow-x-auto overflow-y-hidden">
        <TabsList>{(Object.keys(LISTS) as ListKind[]).map((k) => <TabsTrigger key={k} value={k}>{LISTS[k].title}</TabsTrigger>)}</TabsList>
      </Tabs>
      <span className="relative"><Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input aria-label={`Search ${list.title}`} className="h-10 bg-card pl-8" placeholder={`Search ${data?.length ?? ''} names…`} value={text} onChange={(e) => setText(e.target.value)} /></span>
      <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
        <Table>
          <TableHeader><TableRow className="bg-muted/50 hover:bg-muted/50"><TableHead className="pl-4">Name</TableHead>{list.columns.map(([name]) => <TableHead key={name}>{name}</TableHead>)}<TableHead className="pr-4 text-right">In use</TableHead></TableRow></TableHeader>
          <TableBody>
            {!data && <LoadingRow span={6} />}
            {shown.map((n) => (
              <TableRow key={n.id} className={cn('cursor-pointer', !n.active && 'text-muted-foreground')} onClick={() => setEditing(n)}>
                <TableCell className="pl-4"><button type="button" className="font-medium">{n.name}</button></TableCell>{list.columns.map(([name, of]) => <TableCell key={name} className="max-w-72 whitespace-normal">{of(n)}</TableCell>)}
                <TableCell className="pr-4 text-right">{n.active ? 'Yes' : 'Switched off'}</TableCell>
              </TableRow>
            ))}
            {data && !shown.length && <TableRow><TableCell colSpan={6} className="py-12 text-center text-muted-foreground">{text ? 'Nothing matches.' : 'This list is empty.'}</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
      {editing && <NameDialog kind={kind} entry={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </Page>
  )
}

function NameDialog({ kind, entry, onClose }: { kind: ListKind; entry?: Named; onClose: () => void }) {
  const list = LISTS[kind]
  const [values, setValues] = useState<Record<string, string>>(entry ? textValues(entry) : kind === 'chemicals' ? { kind: 'Chemical' } : kind === 'suppliers' ? { kind: 'Weaving' } : kind === 'machines' ? { unit: 'Colour' } : {})
  const save = useSave(`/api/masters/${kind}`, entry?.id, 'Saved', onClose)
  const fields: FormField[] = [{ key: 'name', label: 'Name', required: true, wide: true }, ...list.fields, ...(entry ? [{ key: 'active', label: 'In use', type: 'check' as const, wide: true }] : [])]
  return (
    <FormDialog title={entry ? entry.name : `Add ${list.one}`} busy={save.isPending} className="sm:max-w-md" onClose={onClose}
      onSubmit={() => save.mutate({ ...values, ...(entry && { active: values.active === 'yes' }) })}>
      <FieldGrid fields={fields} values={values} onChange={setValues} />
    </FormDialog>
  )
}
