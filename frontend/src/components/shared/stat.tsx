import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import { type Tone, TONES } from '@/lib/tones'
import { cn } from '@/lib/utils'

/** A number tile. With onClick it becomes a filter: active = coloured, others dimmed by the page. */
export function Stat({ label, value, icon: Icon, tone = 'indigo', hint, active, onClick }: {
  label: string; value: ReactNode; icon: LucideIcon; tone?: Tone; hint?: ReactNode; active?: boolean; onClick?: () => void
}) {
  const t = TONES[tone]
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} aria-pressed={onClick ? !!active : undefined}
      className={cn('group relative flex items-center gap-3 overflow-hidden rounded-xl border bg-card px-4 py-3 text-left shadow-xs transition',
        onClick && 'cursor-pointer hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none',
        active && cn('ring-2', t.ring, t.soft, t.border))}>
      <span className={cn('absolute inset-x-0 top-0 h-1 bg-gradient-to-r opacity-0 transition', t.bar, (active || !onClick) && 'opacity-100', onClick && 'group-hover:opacity-100')} />
      <span className={cn('grid size-10 shrink-0 place-items-center rounded-lg transition', active ? t.solid : t.chip)}><Icon className="size-5" /></span>
      <span className="min-w-0">
        <span className={cn('block text-2xl leading-none font-semibold tabular-nums', t.text)}>{value}</span>
        <span className="mt-1 block truncate text-xs text-muted-foreground">{label}{hint && <> · {hint}</>}</span>
      </span>
      {active && <span className={cn('ml-auto shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide', t.chip)}>Showing</span>}
    </Tag>
  )
}
