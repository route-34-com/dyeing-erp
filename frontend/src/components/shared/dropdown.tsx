import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'

export type DropdownOption = [string | number, string]

const BLANK = '__blank__'

type DropdownProps = {
  value: unknown
  onChange: (value: string) => void
  options: DropdownOption[]
  blank?: string
  placeholder?: string
  id?: string
  className?: string
  disabled?: boolean
  size?: 'sm' | 'default'
  'aria-label'?: string
}

export function Dropdown({ value, onChange, options, blank, placeholder = 'Select…', id, className, disabled, size,
  'aria-label': ariaLabel }: DropdownProps) {
  const items = [...(blank !== undefined ? [{ value: BLANK, label: blank }] : []),
    ...options.map(([v, label]) => ({ value: String(v), label }))]
  const empty = value === null || value === undefined || value === ''
  const current = empty ? (blank !== undefined ? BLANK : null) : String(value)
  return (
    <Select items={items} value={current} disabled={disabled}
      onValueChange={(next) => onChange(next === null || next === undefined || next === BLANK ? '' : String(next))}>
      <SelectTrigger id={id} aria-label={ariaLabel} size={size} className={cn('w-full min-w-0 bg-card data-[size=default]:h-9', className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} className="max-h-72">
        {items.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}
