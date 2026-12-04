import { RotateCcw } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'

import { TimeBar } from '@/components/shared/time-bar'
import { Badge } from '@/components/ui/badge'
import type { OpenLot } from '@/lib/types'
import { cn } from '@/lib/utils'

const COLOURS: Record<string, string> = {
  navy: '#1f2a52', ivory: '#efe6cf', maroon: '#6d1a2a', teal: '#0c5c5a', black: '#1b1b1b', 'sky blue': '#7fb7e6',
  sand: '#d4bc94', 'bottle green': '#0f4a2e', peach: '#f2b08f', 'grey melange': '#9a9a9a', white: '#f4f4f2',
  red: '#b3202a', yellow: '#e8c13a', pink: '#e79ab4', brown: '#6b4428', green: '#2f7d4a', blue: '#2a5bb8', grey: '#8a8a8a',
}
export const colourOf = (name: string) => COLOURS[name.trim().toLowerCase()] ?? '#c9c9cf'

/** The dyed colour as a fabric swatch. */
export function Swatch({ colour, className }: { colour: string; className?: string }) {
  return (
    <span title={colour} className={cn('inline-block size-5 shrink-0 rounded-md ring-1 ring-black/10 ring-inset', className)}
      style={{ background: `linear-gradient(135deg, rgb(255 255 255 / .18), transparent 55%), ${colourOf(colour)}` }} />
  )
}

/** One lot: the colour band on the left, what it is, and its time against the stage target. */
export function LotCard({ lot, children, compact = false }: { lot: OpenLot; children?: ReactNode; compact?: boolean }) {
  const badges = (
    <div className={cn('flex shrink-0 gap-1', compact ? 'flex-wrap' : 'flex-col items-end')}>
      {lot.late && <Badge variant="destructive">Late</Badge>}
      {lot.redyes > 0 && (
        <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800"><RotateCcw />Re-dye {lot.redyes}</Badge>
      )}
    </div>
  )
  return (
    <div className={cn('group relative min-w-0 overflow-hidden rounded-xl border bg-card shadow-xs transition hover:shadow-sm',
      lot.late && 'border-destructive/40')}>
      <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: colourOf(lot.colour) }} />
      <div className={cn('grid gap-2.5 py-3 pr-3 pl-4.5', compact && 'gap-2 py-2.5')}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <Link to={`/lots/${lot.id}`} className="font-semibold tracking-tight hover:text-primary hover:underline">{lot.lot_no}</Link>
            <div className="truncate text-sm text-muted-foreground">{lot.party}</div>
          </div>
          {!compact && badges}
        </div>
        {compact && (lot.late || lot.redyes > 0) && <div className="-mt-1">{badges}</div>}
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <Swatch colour={lot.colour} />
          <span className="truncate font-medium">{lot.colour}</span>
          <span className="shrink-0 whitespace-nowrap text-muted-foreground">· {lot.grey_kg} kg</span>
        </div>
        {!compact && <div className="-mt-1 truncate text-xs text-muted-foreground">{lot.fabric}</div>}
        <TimeBar hours={lot.hours} target={lot.target_hours} compact={compact} />
        {lot.started_at && compact && <div className="text-xs font-medium text-primary">In progress</div>}
        {children}
      </div>
    </div>
  )
}
