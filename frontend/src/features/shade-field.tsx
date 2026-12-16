import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { Values } from '@/components/shared/fields'
import { pantoneOf } from '@/lib/pantone'
import { cn } from '@/lib/utils'

const KINDS = ['Shade', 'Pantone', 'Customer reference'] as const
const star = <span className="text-destructive"> *</span>

/** How the customer gave the colour: a shade name, a Pantone code whose colour shows at once, or their own fabric to match. */
export function ShadeField({ values, onChange }: { values: Values; onChange: (v: Values) => void }) {
  const kind = values.shade_kind || 'Shade'
  const found = kind === 'Pantone' ? pantoneOf(values.pantone_no ?? '') : undefined
  const typed = (values.pantone_no ?? '').trim()
  const setCode = (pantone_no: string) => {
    const next = pantoneOf(pantone_no)
    onChange({ ...values, pantone_no, shade: next ? `${next.name ? `${next.name} ` : 'Pantone '}${next.code}` : pantone_no.trim() && `Pantone ${pantone_no.trim()}` })
  }
  return (
    <fieldset className="grid gap-3 rounded-xl border p-3">
      <legend className="px-1 text-sm font-medium">Colour{star}</legend>
      <div className="grid grid-cols-3 rounded-lg bg-muted p-0.5" role="radiogroup" aria-label="Colour given as">
        {KINDS.map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => onChange({ ...values, shade_kind: k, ...(k !== kind && k !== 'Shade' && { shade: '' }) })}
            className={cn('min-h-8 rounded-md px-1 text-xs font-medium sm:text-sm', kind === k ? 'bg-card shadow-xs' : 'text-muted-foreground')}>{k}</button>
        ))}
      </div>
      {kind === 'Pantone' && (
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
          <div className="grid gap-1.5"><Label htmlFor="pantone">Pantone code</Label><Input id="pantone" className="h-9" autoComplete="off" placeholder="e.g. 18-4017 TCX or 213 C" value={values.pantone_no ?? ''} onChange={(e) => setCode(e.target.value)} /></div>
          <span aria-label={found ? `Colour ${found.hex}` : 'No colour yet'} className={cn('h-9 w-24 rounded-lg ring-1 ring-black/15 ring-inset', !found && 'bg-muted')} style={{ background: found?.hex }} />
          <p className="col-span-2 text-xs text-muted-foreground">{found ? `${found.name ?? 'Pantone'} · ${found.code}. Screen colour is a guide; match to the Pantone book.`
            : typed.length > 5 ? 'This code is not in our list. Check it, or save it without a colour.' : 'Type the code and its colour shows here.'}</p>
        </div>
      )}
      {kind === 'Customer reference' && (
        <div className="grid gap-1.5"><Label htmlFor="customer-ref">What to match</Label><Input id="customer-ref" className="h-9" placeholder="e.g. Match last order's navy towel" value={values.customer_ref ?? ''} onChange={(e) => onChange({ ...values, customer_ref: e.target.value })} /></div>
      )}
      <div className="grid gap-1.5"><Label htmlFor="shade"><span>Shade name{kind === 'Shade' && star}</span></Label>
        <Input id="shade" className="h-9" placeholder={kind === 'Shade' ? 'e.g. Navy' : 'Optional'} value={values.shade ?? ''} onChange={(e) => onChange({ ...values, shade: e.target.value })} /></div>
    </fieldset>
  )
}
