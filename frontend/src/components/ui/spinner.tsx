import { LoaderIcon } from 'lucide-react'

import { cn } from '@/lib/utils'

function Spinner({ className, ...props }: React.ComponentProps<'svg'>) {
  return <LoaderIcon role="status" aria-label="Loading" className={cn('size-4 animate-spin', className)} {...props} />
}

/** A centred spinner for a page or panel that is still loading. */
function Loading({ className, label }: { className?: string; label?: string }) {
  return (
    <div className={cn('flex min-h-40 items-center justify-center gap-2.5 text-sm text-muted-foreground', className)}>
      <Spinner className="size-5" />{label}
    </div>
  )
}

export { Loading, Spinner }
