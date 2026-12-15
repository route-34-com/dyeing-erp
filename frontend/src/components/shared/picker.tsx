import { Combobox } from '@base-ui/react/combobox'
import { Check, ChevronDown, Plus } from 'lucide-react'
import { useState } from 'react'

import { matches } from '@/lib/records'
import { cn } from '@/lib/utils'

export type Choice = { value: string; label: string; hint?: string }

/** A list you can type into to search; with onAdd, a name that is not there yet can be added on the spot. */
export function Picker({ id, value, onChange, choices, placeholder = 'Type to search…', onAdd, disabled, className, 'aria-label': ariaLabel }: {
  id?: string; value: string; onChange: (value: string) => void; choices: Choice[]; placeholder?: string
  onAdd?: (name: string) => void; disabled?: boolean; className?: string; 'aria-label'?: string
}) {
  const [typed, setTyped] = useState('')
  const [open, setOpen] = useState(false)
  const picked = choices.find((c) => c.value === value) ?? null
  const name = typed.trim()
  return (
    <Combobox.Root items={choices} value={picked} disabled={disabled} autoHighlight open={open} onOpenChange={setOpen}
      filter={(choice: Choice, query) => matches(query, choice.label, choice.hint)}
      isItemEqualToValue={(a: Choice, b: Choice) => a.value === b.value}
      onValueChange={(next: Choice | null) => onChange(next?.value ?? '')} onInputValueChange={setTyped}>
      <div className={cn('relative', className)}>
        <Combobox.Input id={id} aria-label={ariaLabel} placeholder={placeholder}
          className="h-9 w-full min-w-0 rounded-lg border border-input bg-card pr-8 pl-2.5 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 md:text-sm" />
        <Combobox.Trigger tabIndex={-1} aria-label="Open list" className="absolute inset-y-0 right-0 grid w-8 place-items-center text-muted-foreground"><ChevronDown className="size-4" /></Combobox.Trigger>
      </div>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={4} className="isolate z-50 outline-none">
          <Combobox.Popup className="max-h-72 w-(--anchor-width) min-w-56 overflow-y-auto rounded-lg bg-popover p-1 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10">
            <Combobox.Empty className="empty:hidden">
              {onAdd && name
                ? <button type="button" onClick={() => { onAdd(name); setOpen(false) }} className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left font-medium hover:bg-accent"><Plus className="size-4" />Add “{name}”</button>
                : <span className="block px-2 py-3 text-center text-muted-foreground">Nothing found</span>}
            </Combobox.Empty>
            <Combobox.List>
              {(choice: Choice) => (
                <Combobox.Item key={choice.value} value={choice} className="flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 outline-none data-highlighted:bg-accent">
                  <span className="min-w-0 flex-1"><span className="block truncate">{choice.label}</span>{choice.hint && <span className="block truncate text-xs text-muted-foreground">{choice.hint}</span>}</span>
                  <Combobox.ItemIndicator><Check className="size-4" /></Combobox.ItemIndicator>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  )
}
