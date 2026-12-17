import type { ReactNode } from 'react'

import { Dropdown } from '@/components/shared/dropdown'
import { type Choice, Picker } from '@/components/shared/picker'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { useNames } from '@/lib/records'
import type { Field } from '@/lib/types'
import { cn } from '@/lib/utils'

export type FormField = Omit<Field, 'type'> & {
  type?: Field['type'] | 'pick' | 'check'; choices?: Choice[]; onAdd?: (name: string) => void; wide?: boolean; placeholder?: string; blank?: string; disabled?: boolean
}
export type Values = Record<string, string>

export function FieldInput({ field, value, onChange }: { field: FormField; value: string; onChange: (v: string) => void }) {
  const id = `f-${field.key}`
  const { data: known } = useNames(field.list ?? 'operators', !!field.list)
  if (field.list === 'products') {
    const names = [...new Set([...(known ?? []).filter((n) => n.active).map((n) => n.name), ...(value ? [value] : [])])]
    field = { ...field, type: 'pick', choices: names.map((n) => ({ value: n, label: n })) }
  }
  if (field.type === 'check') {
    return (
      <label className="flex h-9 items-center gap-2.5 self-end text-sm font-medium">
        <Checkbox checked={value === 'yes'} onCheckedChange={(on) => onChange(on ? 'yes' : '')} />{field.label}
      </label>
    )
  }
  return (
    <div className="grid min-w-0 gap-1.5">
      <Label htmlFor={id}><span>{field.label}{field.required && <span className="text-destructive"> *</span>}</span></Label>
      {field.type === 'pick' ? (
        <Picker id={id} value={value} onChange={onChange} choices={field.choices ?? []} onAdd={field.onAdd} placeholder={field.placeholder} disabled={field.disabled} />
      ) : field.type === 'select' ? (
        <Dropdown id={id} value={value} onChange={onChange} options={(field.options ?? []).map((o) => [o, o])} blank={field.blank} disabled={field.disabled} />
      ) : field.type === 'textarea' ? (
        <Textarea id={id} value={value} onChange={(e) => onChange(e.target.value)} rows={2} />
      ) : (
        <Input id={id} className="h-9" disabled={field.disabled} type={field.type === 'date' ? 'date' : undefined} value={value} placeholder={field.placeholder}
          list={field.list ? `${id}-known` : undefined} autoComplete="off"
          inputMode={field.type === 'number' ? 'decimal' : undefined} onChange={(e) => onChange(e.target.value)} />
      )}
      {field.list && <datalist id={`${id}-known`}>{known?.filter((n) => n.active).map((n) => <option key={n.id} value={n.name}>{[n.code, n.job].filter(Boolean).join(' · ')}</option>)}</datalist>}
    </div>
  )
}

export function FieldGrid({ fields, values, onChange }: { fields: FormField[]; values: Values; onChange: (v: Values) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {fields.map((f) => (
        <div key={f.key} className={cn('grid min-w-0', f.wide && 'col-span-2')}>
          <FieldInput field={f} value={values[f.key] ?? ''} onChange={(v) => onChange({ ...values, [f.key]: v })} />
        </div>
      ))}
    </div>
  )
}

/** A dialog that holds a form: title on top, fields that scroll on small screens, Cancel and Save always in view. */
export function FormDialog({ title, sub, action = 'Save', busy, onSubmit, onClose, children, className }: {
  title: ReactNode; sub?: ReactNode; action?: string; busy: boolean; onSubmit: () => void; onClose: () => void; children: ReactNode; className?: string
}) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={cn('max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)] sm:max-w-lg', className)}>
        <DialogHeader><DialogTitle>{title}</DialogTitle>{sub && <p className="text-sm text-muted-foreground">{sub}</p>}</DialogHeader>
        <form className="grid min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-4" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); onSubmit() }}>
          <div className="-mx-4 grid content-start gap-4 overflow-y-auto px-4 pb-1">{children}</div>
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={onClose}>Cancel</Button>
            <Button type="submit" size="lg" disabled={busy}>{busy && <Spinner />}{action}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
