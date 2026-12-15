import type { ReactNode } from 'react'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Loading } from '@/components/ui/spinner'
import { TableCell, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'

export function Page({ title, description, actions, tabs, children }: {
  title: ReactNode
  tabs?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          {description && <p className="mt-1 max-w-4xl text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2" data-print="hide">{actions}</div>}
      </div>
      {tabs}
      {children}
    </div>
  )
}

export function Section({ title, aside, children, className, padded = false }: {
  title?: ReactNode
  aside?: ReactNode
  children: ReactNode
  className?: string
  padded?: boolean
}) {
  return (
    <Card className={cn('min-w-0 gap-0 overflow-hidden py-0 shadow-xs transition-shadow duration-150 hover:shadow-md', className)}>
      {title && (
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b py-3">
          <CardTitle className="text-sm font-semibold">{title}</CardTitle>
          {aside && <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">{aside}</div>}
        </CardHeader>
      )}
      <CardContent className={cn('px-0', padded && 'px-4 py-4')}>{children}</CardContent>
    </Card>
  )
}

export function Note({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-primary/20 bg-accent/60 px-4 py-3 text-sm text-accent-foreground">{children}</div>
}

/** A spinner across a table whose rows are still loading. */
export function LoadingRow({ span }: { span: number }) {
  return <TableRow className="hover:bg-transparent"><TableCell colSpan={span}><Loading label="Loading…" /></TableCell></TableRow>
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="px-4 py-10 text-center text-sm text-muted-foreground">{children}</div>
}
