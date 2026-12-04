import { hoursText } from '@/lib/hooks'
import { cn } from '@/lib/utils'

/** Time spent at this stage against its target: calm, then amber near the target, red once late. */
export function TimeBar({ hours, target, className, compact = false }: { hours: number; target: number; className?: string; compact?: boolean }) {
  const ratio = hours / target
  const tone = ratio > 1 ? 'bg-destructive' : ratio > 0.8 ? 'bg-warning' : 'bg-primary'
  return (
    <div className={cn('grid gap-1', className)}>
      <div className="flex items-baseline justify-between gap-2 text-xs whitespace-nowrap tabular-nums">
        <span className={cn(ratio > 1 ? 'font-semibold text-destructive' : 'text-muted-foreground')}>
          {hoursText(hours)}{ratio > 1 && !compact && ` · ${hoursText(hours - target)} over`}
        </span>
        <span className="text-muted-foreground">{compact ? '/ ' : 'target '}{hoursText(target)}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className={cn('h-full rounded-full transition-[width]', tone)} style={{ width: `${Math.min(ratio, 1) * 100}%` }} />
      </div>
    </div>
  )
}
