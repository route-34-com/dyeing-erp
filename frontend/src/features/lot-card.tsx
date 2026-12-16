import { RotateCcw, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'

import { TimeBar } from '@/components/shared/time-bar'
import { pantoneIn } from '@/lib/pantone'
import type { OpenLot } from '@/lib/types'
import { cn } from '@/lib/utils'

const COLOURS: Record<string, string> = {
  navy: '#1f2a52', ivory: '#efe6cf', maroon: '#6d1a2a', teal: '#0c5c5a', black: '#1b1b1b', 'sky blue': '#7fb7e6',
  sand: '#d4bc94', 'bottle green': '#0f4a2e', peach: '#f2b08f', 'grey melange': '#9a9a9a', white: '#f4f4f2',
  coral: '#f08070', lilac: '#b9a3d6', olive: '#6b6b35', rust: '#a4492a', orange: '#e07a2c', charcoal: '#3a3d42', beige: '#d9c8a9', cream: '#f3e9d2', turquoise: '#3fb5b0', violet: '#6a4aa0', 'royal blue': '#2347b5', 'dark grey': '#55585c', silver: '#c2c5c8', mustard: '#c99a2e', wine: '#5d1a30', 'sea green': '#3d8f72',
  red: '#b3202a', yellow: '#e8c13a', pink: '#e79ab4', brown: '#6b4428', green: '#2f7d4a', blue: '#2a5bb8', grey: '#8a8a8a',
}
export const colourOf = (name: string) => pantoneIn(name)?.hex ?? COLOURS[name.trim().toLowerCase()] ?? COLOURS[name.trim().toLowerCase().split(/\s+/).reverse().find((word) => word in COLOURS) ?? ''] ?? '#c9c9cf'

/** The dyed colour as a fabric swatch. */
export function Swatch({ colour, className }: { colour: string; className?: string }) {
  return <span title={colour} className={cn('inline-block size-4 shrink-0 rounded ring-1 ring-black/15 ring-inset', className)} style={{ background: colourOf(colour) }} />
}

const PILL = 'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap [&_svg]:size-3'

export function LatePill() {
  return <span className={cn(PILL, 'bg-destructive/10 text-destructive')}><TriangleAlert />Late</span>
}

export function RedyePill({ count }: { count: number }) {
  return <span className={cn(PILL, 'bg-warning/15 text-warning-foreground')}><RotateCcw />Re-dye {count > 1 ? `×${count}` : ''}</span>
}

export function StatePill({ started }: { started: boolean }) {
  return started
    ? <span className={cn(PILL, 'bg-card text-foreground ring-1 ring-foreground/25 ring-inset')}><span className="size-1.5 rounded-full bg-success" />In progress</span>
    : <span className={cn(PILL, 'bg-muted text-muted-foreground')}><span className="size-1.5 rounded-full border border-muted-foreground/60" />Waiting</span>
}

/** One batch: dye colour on the left edge, batch no. and customer, colour and weight, then time against the stage target. */
export function LotCard({ lot, children, compact = false }: { lot: OpenLot; children?: ReactNode; compact?: boolean }) {
  return (
    <div className={cn('relative min-w-0 overflow-hidden rounded-lg border bg-card shadow-xs transition duration-150 hover:-translate-y-0.5 hover:border-foreground/25 hover:shadow-md',
      lot.late && 'border-destructive/45')}>
      <span className="absolute inset-y-0 left-0 w-1" style={{ background: colourOf(lot.colour) }} />
      <div className={cn('grid gap-2.5 py-3 pr-3 pl-4', compact && 'gap-2 py-2.5')}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <Link to={`/lots/${lot.id}`} className={cn('font-semibold hover:underline', !compact && 'text-base')}>{lot.lot_no}</Link>
            <div className="truncate text-sm text-muted-foreground">{lot.party}</div>
          </div>
          {!compact && <StatePill started={!!lot.started_at} />}
        </div>
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <Swatch colour={lot.colour} />
          <span className="font-medium">{lot.colour}</span>
          <span className="shrink-0 whitespace-nowrap text-muted-foreground tabular-nums">{lot.grey_kg} kg</span>
        </div>
        {!compact && <div className="-mt-1.5 truncate text-xs text-muted-foreground">{[lot.fabric, lot.size, lot.rolls && `${lot.rolls} rolls`, lot.finish !== 'Packing' && lot.finish].filter(Boolean).join(' · ')}</div>}
        {(lot.late || lot.redyes > 0 || compact) && (
          <div className="flex flex-wrap gap-1">
            {compact && <StatePill started={!!lot.started_at} />}
            {lot.late && <LatePill />}
            {lot.redyes > 0 && <RedyePill count={lot.redyes} />}
          </div>
        )}
        <TimeBar hours={lot.hours} target={lot.target_hours} compact={compact} />
        {children}
      </div>
    </div>
  )
}
