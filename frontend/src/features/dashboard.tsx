import { useQuery } from '@tanstack/react-query'
import { ArrowRight, ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

import { Page } from '@/components/shared/page'
import { Stat } from '@/components/shared/stat'
import { Skeleton } from '@/components/ui/skeleton'
import { actionText } from '@/features/audit'
import { Swatch } from '@/features/lot-card'
import { api } from '@/lib/api'
import { hoursText, timeText } from '@/lib/hooks'
import { useMe } from '@/lib/me'
import type { Dashboard } from '@/lib/types'
import { cn } from '@/lib/utils'

const kg = (n: number) => `${Math.round(n).toLocaleString('en-IN')} kg`
const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' })

/** The manager's first page: the whole floor end to end, where it is stuck, and what just happened. */
export function DashboardPage() {
  const me = useMe()
  const { data: d } = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<Dashboard>('/api/dashboard'), refetchInterval: 15_000 })
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  if (!d) return <div className="grid gap-4"><Skeleton className="h-10 w-72" /><Skeleton className="h-28" /><Skeleton className="h-48" /><Skeleton className="h-72" /></div>
  const worst = [...d.by_stage].sort((a, b) => b.late - a.late || b.lots - a.lots)[0]
  const bottleneck = worst && (worst.late > 0 || worst.lots > 1) ? worst.key : null
  const b = d.before_floor
  const before: [string, string, string | number, string, boolean][] = [
    ['/orders', 'Running orders', b.orders_open, b.orders_overdue ? `${b.orders_overdue} past delivery date` : 'none past date', b.orders_overdue > 0],
    ['/orders?show=plan', 'Still to plan', kg(b.kg_to_plan), 'not in a batch yet', false],
    ['/grey', 'Grey in stock', kg(b.grey_kg), 'ready for batches', false],
    ['/labs', 'Lab dips open', b.labs_open, `${b.labs_with_buyer} with the buyer`, false],
  ]
  return (
    <Page title={`${greeting}, ${me?.name.split(' ')[0] ?? ''}`} description="Orders to delivery on one page. Updates every 15 seconds.">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Stat label="On the floor" value={d.on_floor} hint={kg(d.kg_on_floor)} />
        <Stat label="Past target" value={d.late} tone={d.late ? 'danger' : 'default'} hint={d.on_floor ? `${Math.round((d.late / d.on_floor) * 100)}% of batches` : undefined} />
        <Stat label="Re-dyeing" value={d.redyes} tone={d.redyes ? 'warning' : 'default'} />
        <Stat label="Done today" hint="steps" value={d.done_today} />
        <Stat label="Delivered"  value={d.dispatched_week} tone="success" hint={`${kg(d.kg_dispatched_week)} · 7 days`} />
        <Stat label="Lead time" value={d.lead_time_hours != null ? hoursText(d.lead_time_hours) : '—'} hint="Plan to delivery" />
        <Stat label="First-time pass" value={d.qc_first_pass != null ? `${d.qc_first_pass}%` : '—'} tone={d.qc_first_pass != null && d.qc_first_pass < 90 ? 'warning' : 'success'} hint="Last 30 days" />
      </div>

      <nav aria-label="Before the floor" className="grid overflow-hidden rounded-xl border bg-border shadow-xs sm:grid-cols-2 sm:gap-px xl:grid-cols-4">
        {before.map(([to, name, value, hint, bad]) => (
          <Link key={name} to={to} className="group flex items-center gap-3 border-b bg-card px-5 py-3.5 transition last:border-b-0 hover:bg-muted/50 sm:border-b-0">
            <span className="min-w-0 flex-1"><span className="block text-sm text-muted-foreground">{name}</span><span className="text-lg font-semibold tabular-nums">{value}</span>
              <span className={cn('ml-2 text-xs', bad ? 'font-medium text-destructive' : 'text-muted-foreground')}>{hint}</span></span>
            <ChevronRight className="size-4 text-muted-foreground transition group-hover:translate-x-0.5" />
          </Link>
        ))}
      </nav>

      <section className="rounded-xl border bg-card p-5 shadow-xs transition-shadow duration-150 hover:shadow-md">
        <div className="mb-4 flex items-baseline justify-between gap-3">
          <h2 className="text-base font-semibold">Pipeline</h2>
          <Link to="/board" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">Open floor board<ChevronRight className="size-4" /></Link>
        </div>
        <ol className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7">
          {d.by_stage.map((s, i) => (
            <li key={s.key} className="relative">
              <Link to={`/people/${s.role}`} className={cn('flex h-full flex-col gap-2 rounded-lg border p-3 transition hover:-translate-y-0.5 hover:shadow-md',
                s.key === bottleneck ? 'border-destructive/50 bg-destructive/[0.04]' : 'bg-background')}>
                <span className="flex items-center gap-2 text-xs text-muted-foreground"><span className="grid size-5 place-items-center rounded bg-primary text-[11px] font-semibold text-primary-foreground">{i + 1}</span>Target {s.target_hours} h</span>
                <span className="truncate font-medium">{s.name}</span>
                <span className="text-3xl leading-none font-semibold tabular-nums">{s.lots}</span>
                <span className="text-xs text-muted-foreground">{kg(s.kg)}</span>
                <span className={cn('mt-auto text-xs font-medium', s.late ? 'text-destructive' : 'text-success')}>{s.late ? `${s.late} late` : 'On time'}{s.key === bottleneck && ' · bottleneck'}</span>
              </Link>
              {i < d.by_stage.length - 1 && <ArrowRight className="absolute top-1/2 -right-2.5 z-10 hidden size-4 -translate-y-1/2 rounded-full bg-card text-muted-foreground xl:block" />}
            </li>
          ))}
        </ol>
      </section>

      <div className="grid gap-4 xl:grid-cols-5">
        <section className="rounded-xl border bg-card shadow-xs transition-shadow duration-150 hover:shadow-md xl:col-span-3">
          <header className="border-b px-5 py-3"><h2 className="text-base font-semibold">Batches in and out</h2><p className="text-xs text-muted-foreground">Planned vs delivered, last 7 days</p></header>
          <div className="h-64 px-2 py-4">
            <ResponsiveContainer>
              <BarChart data={d.throughput.map((t) => ({ ...t, label: day(t.day) }))} margin={{ left: -20, right: 8 }}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} />
                <Tooltip cursor={{ fill: 'var(--muted)' }} contentStyle={{ borderRadius: 10, border: '1px solid var(--border)', fontSize: 12 }} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                <Bar isAnimationActive={false} dataKey="in" name="Planned" fill="var(--chart-3)" radius={[4, 4, 0, 0]} />
                <Bar isAnimationActive={false} dataKey="out" name="Delivered" fill="var(--primary)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="rounded-xl border bg-card shadow-xs transition-shadow duration-150 hover:shadow-md xl:col-span-2">
          <header className="flex items-baseline justify-between border-b px-5 py-3">
            <h2 className="text-base font-semibold">Most late</h2>
            <Link to="/report" className="text-sm text-muted-foreground hover:text-foreground">Late report</Link>
          </header>
          <ul className="divide-y">
            {d.late_lots.map((l) => (
              <li key={l.id}>
                <Link to={`/lots/${l.id}`} className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-muted/50">
                  <Swatch colour={l.colour} />
                  <span className="min-w-0 flex-1"><span className="font-semibold">{l.lot_no}</span> <span className="text-muted-foreground">· {l.party}</span>
                    <span className="block text-xs text-muted-foreground">at {d.by_stage.find((s) => s.key === l.stage)?.name}</span></span>
                  <span className="text-right tabular-nums"><span className="font-semibold text-destructive">+{hoursText(l.hours - l.target_hours)}</span><span className="block text-xs text-muted-foreground">{hoursText(l.hours)} / {hoursText(l.target_hours)}</span></span>
                </Link>
              </li>
            ))}
          </ul>
          {!d.late_lots.length && <p className="px-5 py-10 text-center text-sm text-muted-foreground">Nothing is late right now.</p>}
        </section>
      </div>

      <section className="rounded-xl border bg-card shadow-xs transition-shadow duration-150 hover:shadow-md">
        <header className="flex items-baseline justify-between border-b px-5 py-3">
          <h2 className="text-base font-semibold">Live activity</h2>
          <Link to="/audit" className="text-sm text-muted-foreground hover:text-foreground">Audit trail</Link>
        </header>
        <ul className="divide-y">
          {d.recent.map((e) => (
            <li key={e.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold">{(e.person_name || '·').charAt(0)}</span>
              <span className="min-w-0 flex-1"><b className="font-medium">{e.person_name || 'System'}</b> {actionText(e)}
                {e.entity === 'lot' && e.entity_id ? <> <Link to={`/lots/${e.entity_id}`} className="font-semibold whitespace-nowrap hover:underline">{e.label}</Link></> : null}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{timeText(e.at)}</span>
            </li>
          ))}
        </ul>
        {!d.recent.length && <p className="px-5 py-8 text-center text-sm text-muted-foreground">No activity yet.</p>}
      </section>
    </Page>
  )
}
