import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

export type StatTone = 'default' | 'danger' | 'warning' | 'success'

const VALUE: Record<StatTone, string> = {
  default: 'text-foreground', danger: 'text-destructive', warning: 'text-warning-foreground', success: 'text-success',
}
const EDGE: Record<StatTone, string> = {
  default: 'border-l-foreground', danger: 'border-l-destructive', warning: 'border-l-warning', success: 'border-l-success',
}

/** A number tile; with onClick it filters the page and shows as pressed while active. */
export function Stat({ label, value, tone = 'default', hint, active, onClick }: {
  label: string; value: ReactNode; tone?: StatTone; hint?: ReactNode; active?: boolean; onClick?: () => void
}) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} aria-pressed={onClick ? !!active : undefined}
      className={cn('flex min-w-0 flex-col gap-1.5 rounded-xl border border-l-4 border-l-transparent bg-card px-4 py-3 text-left shadow-xs transition duration-150 hover:-translate-y-0.5 hover:shadow-md',
        onClick && 'cursor-pointer focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none',
        active && cn('bg-muted/60', EDGE[tone]))}>
      <span className="truncate text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{label}</span>
      <span className={cn('text-2xl leading-none font-semibold tabular-nums', VALUE[tone])}>{value}</span>
      {hint && <span className="truncate text-xs text-muted-foreground">{hint}</span>}
    </Tag>
  )
}
