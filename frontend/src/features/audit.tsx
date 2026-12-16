import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Download, Search, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'

import { Dropdown } from '@/components/shared/dropdown'
import { Page } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api, qs } from '@/lib/api'
import type { AuditEntry, UserRow } from '@/lib/types'
import { cn } from '@/lib/utils'
import { Loading, Spinner } from '@/components/ui/spinner'

const ACTIONS: Record<string, string> = {
  'auth.login': 'signed in', 'auth.login_failed': 'failed to sign in', 'auth.logout': 'signed out',
  'user.invite': 'invited', 'user.invite_resent': 'resent the invitation to', 'user.invite_opened': 'opened the invitation for',
  'user.invite_link_invalid': 'opened an expired invitation link', 'user.joined': 'joined as',
  'user.reset_link': 'sent a password reset link to', 'user.reset_requested': 'asked to reset the password for',
  'user.reset_done': 'set a new password for', 'user.change': 'changed', 'user.remove': 'removed',
  'user.admin_created': 'created the admin account', 'lot.create': 'planned batch', 'lot.start': 'started',
  'lot.done': 'finished', 'lot.fail_qc': 'failed', 'lot.move': 'moved', 'lot.job': 'corrected the job card of', 'lot.shade': 'checked the shade of', 'stage.target': 'changed the target time of',
  'email.test': 'sent a test email to', 'access.denied': 'was refused at',
  'order.create': 'added order', 'order.change': 'changed order', 'inward.create': 'received grey lot', 'inward.change': 'changed grey lot',
  'lab.create': 'added lab recipe', 'lab.change': 'changed lab recipe', 'lab.status': 'updated lab recipe', 'lab.price': 'priced lab recipe',
  'recipe.create': 'added recipe', 'recipe.change': 'changed recipe', 'list.add': 'added to the lists:', 'list.change': 'changed in the lists:',
}
const GROUPS: [string, string][] = [['lot', 'Batch work'], ['office', 'Orders & recipes'], ['user', 'People & access'], ['auth', 'Sign-ins'], ['setting', 'Settings'], ['access', 'Blocked attempts']]

export const actionText = (e: AuditEntry) => ACTIONS[e.action] ?? e.action

const label = (key: string) => key.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())

function value(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (typeof v === 'object') return Object.entries(v as Record<string, unknown>).map(([k, x]) => `${k}: ${value(x)}`).join(' · ')
  return String(v)
}

function Chip({ k, v }: { k: string; v: unknown }) {
  const change = v && typeof v === 'object' && 'from' in (v as object) && 'to' in (v as object)
  return (
    <span className="inline-flex items-center gap-1 rounded-md border bg-background px-2 py-0.5 text-xs">
      <span className="text-muted-foreground">{label(k)}</span>
      {change ? <><span className="text-muted-foreground line-through">{value((v as { from: unknown }).from)}</span><span>→</span><b className="font-medium">{value((v as { to: unknown }).to)}</b></>
        : <b className="font-medium">{value(v)}</b>}
    </span>
  )
}

/** Recorded values as small chips; what a team entered is spread out so each field reads on its own. */
function Details({ details }: { details: Record<string, unknown> }) {
  const flat = Object.entries(details).flatMap(([k, v]): [string, unknown][] =>
    k === 'entered' && v && typeof v === 'object' ? Object.entries(v as Record<string, unknown>) : [[k, v]])
    .filter(([k, v]) => v !== '' && v !== null && v !== undefined && !['typed', 'checks', 'method', 'path'].includes(k))
  if (!flat.length) return null
  return <div className="mt-1.5 flex flex-wrap gap-1.5">{flat.map(([k, v]) => <Chip key={k} k={k} v={v} />)}</div>
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
const dayKey = (iso: string) => new Date(iso).toDateString()
function dayTitle(iso: string) {
  const d = new Date(iso)
  if (d.toDateString() === new Date().toDateString()) return 'Today'
  if (d.toDateString() === new Date(Date.now() - 86_400_000).toDateString()) return 'Yesterday'
  return d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}
const KIND: Record<string, [string, string]> = {
  lot: ['Batch work', 'bg-primary/10 text-primary'],
  order: ['Order', 'bg-success/10 text-success'], inward: ['Grey', 'bg-success/10 text-success'], lab: ['Lab', 'bg-success/10 text-success'],
  recipe: ['Recipe', 'bg-success/10 text-success'], list: ['List', 'bg-muted text-foreground'], user: ['People', 'bg-muted text-foreground'],
  auth: ['Sign-in', 'bg-muted text-muted-foreground'], stage: ['Setting', 'bg-warning/15 text-warning-foreground'],
  email: ['Setting', 'bg-warning/15 text-warning-foreground'], access: ['Blocked', 'bg-destructive/10 text-destructive'],
}

/** Who did what, when, to which batch or person, with every value; newest first. */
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
  const groups = [...entries.reduce((m, e) => m.set(dayKey(e.at), [...(m.get(dayKey(e.at)) ?? []), e]), new Map<string, AuditEntry[]>())]
  return (
    <Page title="Audit Trail" description="Every sign-in, change and batch movement, with who did it, when, the values and where from."
      actions={<Button variant="outline" nativeButton={false} render={<a href={`/api/audit/export${qs(filter)}`} download />}><Download />Export CSV</Button>}>
      <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3 shadow-xs transition-shadow duration-150 hover:shadow-md">
        <label className="grid min-w-56 flex-1 gap-1 text-xs font-medium text-muted-foreground">Search
          <span className="relative"><Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
            <Input className="h-10 pl-8" placeholder="Batch, order, person, value…" value={filter.q} onChange={(e) => set('q')(e.target.value)} /></span>
        </label>
        <label className="grid w-48 gap-1 text-xs font-medium text-muted-foreground">Person
          <Dropdown className="data-[size=default]:h-10" value={filter.person} onChange={set('person')} blank="Everyone" options={(people ?? []).map((p) => [p.id, p.name])} /></label>
        <label className="grid w-48 gap-1 text-xs font-medium text-muted-foreground">Type
          <Dropdown className="data-[size=default]:h-10" value={filter.group} onChange={set('group')} blank="Everything" options={GROUPS} /></label>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">From<Input type="date" className="h-10 w-40" value={filter.from} onChange={(e) => set('from')(e.target.value)} /></label>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">To<Input type="date" className="h-10 w-40" value={filter.to} onChange={(e) => set('to')(e.target.value)} /></label>
        {active && <Button variant="ghost" className="h-10" onClick={() => setFilter({ q: '', person: '', group: '', from: '', to: '' })}><X />Clear</Button>}
      </div>
      <div className="grid gap-5">
        {groups.map(([key, items]) => (
          <section key={key} className="overflow-hidden rounded-xl border bg-card shadow-xs">
            <header className="flex items-baseline justify-between border-b bg-muted/40 px-5 py-2.5">
              <h2 className="text-sm font-semibold">{dayTitle(items[0].at)}</h2>
              <span className="text-xs text-muted-foreground">{items.length} {items.length === 1 ? 'entry' : 'entries'}</span>
            </header>
            <ol className="divide-y">
              {items.map((e) => {
                const [kind, tone] = KIND[e.action.split('.')[0]] ?? ['Other', 'bg-muted']
                const denied = e.action === 'access.denied'
                const lotWork = e.action.startsWith('lot.')
                const rest = Object.fromEntries(Object.entries(e.details).filter(([k]) => !(k === 'stage' && lotWork) && !(denied && k === 'reason')))
                return (
                  <li key={e.id} className={cn('flex gap-4 px-5 py-3.5 transition-colors hover:bg-muted/30', denied && 'bg-destructive/[0.03]')}>
                    <span className={cn('grid size-9 shrink-0 place-items-center rounded-full text-sm font-semibold', denied ? 'bg-destructive/10 text-destructive' : 'bg-muted')}>
                      {(e.person_name || 'S').charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm leading-snug">
                        <b className="font-semibold">{e.person_name || (e.action.startsWith('user.invite_') || e.action === 'user.reset_requested' ? 'Someone' : 'System')}</b> {actionText(e)}{' '}
                        {e.entity === 'lot' && e.entity_id ? <Link to={`/lots/${e.entity_id}`} className="font-semibold whitespace-nowrap underline-offset-4 hover:underline">{e.label}</Link>
                          : e.label !== e.person_name && <b className="font-semibold">{e.label}</b>}
                        {lotWork && typeof e.details.stage === 'string' && <span className="text-muted-foreground"> at {e.details.stage}</span>}
                        {denied && typeof e.details.reason === 'string' && <span className="text-muted-foreground"> · {e.details.reason}</span>}
                      </p>
                      <Details details={rest} />
                      <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">{clock(e.at)}{e.ip && ` · ${e.ip}`}</p>
                    </div>
                    <span className={cn('h-fit shrink-0 rounded-md px-2 py-0.5 text-xs font-medium', tone)}>{kind}</span>
                  </li>
                )
              })}
            </ol>
          </section>
        ))}
        {list.isLoading && <Loading />}
        {!list.isLoading && !entries.length && <p className="rounded-xl border bg-card py-12 text-center text-sm text-muted-foreground">Nothing recorded{active ? ' for these filters' : ' yet'}.</p>}
      </div>
      {list.hasNextPage && <Button variant="outline" className="justify-self-center" disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>{list.isFetchingNextPage && <Spinner />}Load older entries</Button>}
    </Page>
  )
}
