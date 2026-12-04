import { cn } from '@/lib/utils'

/** The Emsworth wordmark, painted in the current text colour. */
export function EmsworthLogo({ className }: { className?: string }) {
  return (
    <span role="img" aria-label="Emsworth" className={cn('block aspect-[948/198] bg-current', className)}
      style={{ mask: 'url(/brand/emsworth-logo.svg) center / contain no-repeat', WebkitMask: 'url(/brand/emsworth-logo.svg) center / contain no-repeat' }} />
  )
}

/** Wordmark with the product line beneath; tone 'light' on the green sidebar, 'dark' on the page. */
export function Brand({ tone = 'light', className }: { tone?: 'light' | 'dark'; className?: string }) {
  return (
    <span className={cn('flex w-fit flex-col items-center gap-2', className)}>
      <EmsworthLogo className={cn('w-40', tone === 'light' ? 'text-sand' : 'text-primary')} />
      <span className={cn('text-center text-[11px] font-medium tracking-[0.18em] uppercase', tone === 'light' ? 'text-sidebar-foreground/60' : 'text-muted-foreground')}>Dye House ERP</span>
    </span>
  )
}
