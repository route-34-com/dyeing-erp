import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Download, Search, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'

import { Dropdown } from '@/components/shared/dropdown'
import { Page } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { api, qs } from '@/lib/api'
import type { AuditEntry, UserRow } from '@/lib/types'
import { cn } from '@/lib/utils'
import { Spinner } from '@/components/ui/spinner'

const ACTIONS: Record<string, string> = {
  'auth.login': 'signed in', 'auth.login_failed': 'failed to sign in', 'auth.logout': 'signed out',
  'user.invite': 'invited', 'user.invite_resent': 'resent the invitation to', 'user.invite_opened': 'opened the invitation for',
  'user.invite_link_invalid': 'opened an expired invitation link', 'user.joined': 'joined as',
  'user.reset_link': 'sent a password reset link to', 'user.reset_requested': 'asked to reset the password for',
  'user.reset_done': 'set a new password for', 'user.change': 'changed', 'user.remove': 'removed',
  'user.admin_created': 'created the admin account', 'lot.create': 'registered lot', 'lot.start': 'started',
  'lot.done': 'finished', 'lot.fail_qc': 'failed QC on', 'lot.move': 'moved', 'stage.target': 'changed the target time of',
  'email.test': 'sent a test email to', 'access.denied': 'was refused at',
}
const GROUPS: [string, string][] = [['lot', 'Lot work'], ['user', 'People & access'], ['auth', 'Sign-ins'], ['setting', 'Settings'], ['access', 'Blocked attempts']]
const TONE: Record<string, string> = {
  lot: 'bg-primary/10 text-primary', user: 'bg-muted text-foreground', auth: 'bg-muted text-muted-foreground',
  stage: 'bg-warning/15 text-warning-foreground', email: 'bg-warning/15 text-warning-foreground', access: 'bg-destructive/10 text-destructive',
}

export const actionText = (e: AuditEntry) => ACTIONS[e.action] ?? e.action

const label = (key: string) => key.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())

function value(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (typeof v === 'object') return Object.entries(v as Record<string, unknown>).map(([k, x]) => `${k}: ${value(x)}`).join(' · ')
  return String(v)
}

/** Every recorded detail: from → to changes, fields entered, notes. */
function Details({ details }: { details: Record<string, unknown> }) {
  const entries = Object.entries(details).filter(([, v]) => v !== '' && v !== null && v !== undefined)
  if (!entries.length) return <span className="text-muted-foreground">—</span>
  return (
    <dl className="grid gap-0.5 text-xs">
      {entries.map(([k, v]) => {
        const change = v && typeof v === 'object' && 'from' in (v as object) && 'to' in (v as object)
        return (
          <div key={k} className="flex flex-wrap gap-x-1.5">
            <dt className="text-muted-foreground">{label(k)}:</dt>
            <dd className="font-medium">{change ? <><span className="text-muted-foreground line-through">{value((v as { from: unknown }).from)}</span> → {value((v as { to: unknown }).to)}</> : value(v)}</dd>
          </div>
        )
      })}
    </dl>
  )
}

const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' })

/** Who did what, when, to which lot or person, with every value; newest first. */
export function AuditPage() {
  const [filter, setFilter] = useState({ q: '', person: '', group: '', from: '', to: '' })
  const set = (k: keyof typeof filter) => (v: string) => setFilter({ ...filter, [k]: v })
  const { data: people } = useQuery({ queryKey: ['users'], queryFn: () => api.get<UserRow[]>('/api/users') })
  const list = useInfiniteQuery({
    queryKey: ['audit', filter],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api.get<{ entries: AuditEntry[]; next: number | null }>('/api/audit', { ...filter, before: pageParam || undefined, limit: 50 }),
    getNextPageParam: (last) => last.next ?? undefined,
    refetchInterval: 20_000,
  })
  const entries = list.data?.pages.flatMap((p) => p.entries) ?? []
  const active = Object.values(filter).some(Boolean)
  return (
    <Page title="Audit Trail" description="Every sign-in, change and lot movement, with who did it, when, the values and where from."
      actions={<Button variant="outline" nativeButton={false} render={<a href={`/api/audit/export${qs(filter)}`} download />}><Download />Export CSV</Button>}>
      <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3 shadow-xs transition-shadow duration-150 hover:shadow-md">
        <label className="grid min-w-56 flex-1 gap-1 text-xs font-medium text-muted-foreground">Search
          <span className="relative"><Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
            <Input className="h-10 pl-8" placeholder="Lot no., person, value…" value={filter.q} onChange={(e) => set('q')(e.target.value)} /></span>
        </label>
        <label className="grid w-48 gap-1 text-xs font-medium text-muted-foreground">Person
          <Dropdown className="h-10" value={filter.person} onChange={set('person')} blank="Everyone" options={(people ?? []).map((p) => [p.id, p.name])} /></label>
        <label className="grid w-48 gap-1 text-xs font-medium text-muted-foreground">Type
          <Dropdown className="h-10" value={filter.group} onChange={set('group')} blank="Everything" options={GROUPS} /></label>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">From<Input type="date" className="h-10 w-40" value={filter.from} onChange={(e) => set('from')(e.target.value)} /></label>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">To<Input type="date" className="h-10 w-40" value={filter.to} onChange={(e) => set('to')(e.target.value)} /></label>
        {active && <Button variant="ghost" className="h-10" onClick={() => setFilter({ q: '', person: '', group: '', from: '', to: '' })}><X />Clear</Button>}
      </div>
      <div className="overflow-hidden rounded-xl border bg-card shadow-xs transition-shadow duration-150 hover:shadow-md">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead className="w-48 pl-4">When</TableHead><TableHead>What happened</TableHead>
              <TableHead>Details</TableHead><TableHead className="pr-4 text-right">From</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.map((e) => {
              const kind = e.action.split('.')[0]
              return (
                <TableRow key={e.id} className={cn('align-top', e.action === 'access.denied' && 'bg-destructive/[0.03]')}>
                  <TableCell className="pl-4 text-xs whitespace-nowrap text-muted-foreground tabular-nums">{when(e.at)}</TableCell>
                  <TableCell className="whitespace-normal">
                    <span className={cn('mr-2 inline-block rounded px-1.5 py-0.5 text-[11px] font-medium', TONE[kind] ?? 'bg-muted')}>{e.action}</span>
                    <b className="font-medium">{e.person_name || 'Someone'}</b> {actionText(e)}{' '}
                    {e.entity === 'lot' && e.entity_id ? <Link to={`/lots/${e.entity_id}`} className="font-semibold hover:underline">{e.label}</Link> : e.label !== e.person_name && <b className="font-medium">{e.label}</b>}
                  </TableCell>
                  <TableCell className="whitespace-normal"><Details details={e.details} /></TableCell>
                  <TableCell className="pr-4 text-right text-xs text-muted-foreground tabular-nums">{e.ip || '—'}</TableCell>
                </TableRow>
              )
            })}
            {!list.isLoading && !entries.length && <TableRow><TableCell colSpan={4} className="py-12 text-center text-muted-foreground">Nothing recorded{active ? ' for these filters' : ' yet'}.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
      {list.hasNextPage && <Button variant="outline" className="justify-self-center" disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>{list.isFetchingNextPage && <Spinner />}Load older entries</Button>}
    </Page>
  )
}
