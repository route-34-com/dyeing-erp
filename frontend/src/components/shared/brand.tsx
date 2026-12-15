import { cn } from '@/lib/utils'

export const COMPANY = 'Evergreen Fabric Process Pvt Ltd'
export const ADDRESS = 'S.F. No. 177/A, 177/1A, 2B Pachankattupalayam, Arulpuram Post, Tiruppur - 641 605'

/** The company's Eg mark on a white tile, so its blue and green stay true on any background. */
export function Mark({ className }: { className?: string }) {
  return <span className={cn('grid shrink-0 place-items-center rounded-lg bg-white p-1', className)}><img src="/brand/evergreen-mark.png" alt="Evergreen" className="w-full" /></span>
}

/** Mark and company name; tone 'light' on the green sidebar, 'dark' on the page. */
export function Brand({ tone = 'light', className }: { tone?: 'light' | 'dark'; className?: string }) {
  return (
    <span className={cn('flex w-fit items-center gap-3', className)}>
      <Mark className={cn('size-12', tone === 'dark' && 'p-0')} />
      <span className="grid text-left leading-tight">
        <span className={cn('text-lg font-bold tracking-wide', tone === 'light' ? 'text-white' : 'text-primary')}>EVERGREEN</span>
        <span className={cn('text-xs whitespace-nowrap', tone === 'light' ? 'text-white/70' : 'text-muted-foreground')}>Fabric Process Pvt Ltd</span>
      </span>
    </span>
  )
}
