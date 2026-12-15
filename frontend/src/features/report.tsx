import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { AlertTriangle, Download, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

import { Page } from '@/components/shared/page'
import { Loading } from '@/components/ui/spinner'
import { Stat } from '@/components/shared/stat'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { downloadCsv } from '@/lib/csv'
import { hoursText, timeText } from '@/lib/hooks'
import type { Report } from '@/lib/types'
import { cn } from '@/lib/utils'

function Panel({ title, sub, children, className }: { title: string; sub?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('min-w-0 overflow-hidden rounded-xl border bg-card shadow-xs transition-shadow duration-150 hover:shadow-md', className)}>
      <header className="border-b px-5 py-3"><h2 className="text-sm font-semibold">{title}</h2>{sub && <p className="text-xs text-muted-foreground">{sub}</p>}</header>
      {children}
    </section>
  )
}

/** Which stage is slow, which batches ran late, and which needed a re-dye. */
export function ReportPage() {
  const [days, setDays] = useState('7')
  const { data, isPlaceholderData } = useQuery({ queryKey: ['report', days], queryFn: () => api.get<Report>('/api/report', { days }), placeholderData: keepPreviousData })
  const stages = data?.by_stage ?? []
  const done = stages.reduce((a, s) => a + s.done, 0)
  const late = stages.reduce((a, s) => a + s.late, 0)
  const lateNow = stages.reduce((a, s) => a + s.late_now, 0)
  const SHORT: Record<string, string> = { dyeing: 'Dyeing', qc: 'Check', cropping: 'Crop' }
  const chart = stages.map((s) => ({ name: SHORT[s.key] ?? s.name, avg: s.avg_hours ?? 0, target: s.target_hours }))
  return (
    <Page title="Late report" description="Time counts from when a batch reaches a stage until that team presses Done."
      actions={<>
        <Button variant="outline" disabled={!data} onClick={() => data && downloadCsv(`late-report-${days}d`, [
          ['By stage'], ['Stage', 'Target hours', 'Done', 'Average hours', 'Finished late', 'Open now', 'Late now'],
          ...data.by_stage.map((s) => [s.name, s.target_hours, s.done, s.avg_hours, s.late, s.open_now, s.late_now]),
          [], ['Late batches'], ['Batch', 'Customer', 'Stage', 'Hours', 'Target hours', 'Started', 'Finished'],
          ...data.late_steps.map((s) => [s.lot_no, s.party, s.stage_name, s.hours, s.target_hours, s.started_at, s.finished_at]),
          [], ['Re-dyes'], ['Batch', 'Customer', 'Colour', 'Reason', 'Failed at'],
          ...data.redyes.map((r) => [r.lot_no, r.party, r.colour, r.reason, r.finished_at]),
        ])}><Download />Export CSV</Button>
        <Tabs value={days} onValueChange={(v) => setDays(String(v))}>
          <TabsList><TabsTrigger value="1">24 hours</TabsTrigger><TabsTrigger value="7">7 days</TabsTrigger><TabsTrigger value="30">30 days</TabsTrigger></TabsList>
        </Tabs>
      </>}>
      {!data ? <Loading className="min-h-[60vh]" label="Loading report…" /> : <>
      <div className={cn('grid grid-cols-2 gap-3 transition-opacity lg:grid-cols-4', isPlaceholderData && 'opacity-50')}>
        <Stat label="Stages finished" value={done} />
        <Stat label="Finished late" value={late} tone={late ? 'danger' : 'default'} hint={done ? `${Math.round((late / done) * 100)}%` : undefined} />
        <Stat label="Late right now" value={lateNow} tone={lateNow ? 'danger' : 'default'} />
        <Stat label="Re-dyes" value={data?.redyes.length ?? 0} tone={data?.redyes.length ? 'warning' : 'default'} />
      </div>
      <div className={cn('grid gap-4 transition-opacity xl:grid-cols-5', isPlaceholderData && 'opacity-50')}>
        <Panel title="Average time vs target" sub="Hours per stage" className="xl:col-span-2">
          <div className="h-72 px-2 py-4">
            <ResponsiveContainer>
              <BarChart data={chart} margin={{ left: -18, right: 8 }}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={11} interval={0} />
                <YAxis tickLine={false} axisLine={false} fontSize={11} />
                <Tooltip cursor={{ fill: 'var(--muted)' }} formatter={(v, n) => [`${v} h`, n === 'avg' ? 'Average' : 'Target']}
                  contentStyle={{ borderRadius: 10, border: '1px solid var(--border)', fontSize: 12 }} />
                <Bar isAnimationActive={false} dataKey="target" fill="var(--muted-foreground)" fillOpacity={0.18} radius={[4, 4, 0, 0]} />
                <Bar isAnimationActive={false} dataKey="avg" radius={[4, 4, 0, 0]}>
                  {chart.map((c) => <Cell key={c.name} fill={c.avg > c.target ? 'var(--destructive)' : 'var(--primary)'} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="By stage" className="xl:col-span-3">
          <Table>
            <TableHeader><TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead className="pl-5">Stage</TableHead><TableHead className="text-right">Done</TableHead>
              <TableHead className="text-right">Average</TableHead><TableHead className="text-right">Late</TableHead>
              <TableHead className="pr-5 text-right">Late now</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {stages.map((s) => (
                <TableRow key={s.key}>
                  <TableCell className="pl-5"><div className="font-medium">{s.name}</div><div className="text-xs text-muted-foreground">target {s.target_hours} h</div></TableCell>
                  <TableCell className="text-right tabular-nums">{s.done}</TableCell>
                  <TableCell className={cn('text-right tabular-nums', s.avg_hours != null && s.avg_hours > s.target_hours && 'font-medium text-destructive')}>{s.avg_hours != null ? hoursText(s.avg_hours) : '—'}</TableCell>
                  <TableCell className={cn('text-right tabular-nums', s.late > 0 && 'font-semibold text-destructive')}>{s.late}</TableCell>
                  <TableCell className="pr-5 text-right tabular-nums"><span className={cn(s.late_now > 0 && 'font-semibold text-destructive')}>{s.late_now}</span><span className="text-muted-foreground"> / {s.open_now}</span></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Panel>
        <Panel title="Late batches" sub="Newest first" className="xl:col-span-3">
          <ul className="divide-y">
            {data?.late_steps.map((s, i) => (
              <li key={i} className="flex items-center gap-3 px-5 py-3 text-sm">
                <AlertTriangle className="size-4 shrink-0 text-destructive" />
                <span className="min-w-0 flex-1">
                  <Link className="font-medium hover:underline" to={`/lots/${s.lot_id}`}>{s.lot_no}</Link> <span className="text-muted-foreground">· {s.stage_name} · {s.party}</span>
                  <span className="block text-xs text-muted-foreground">{s.finished_at ? `Done ${timeText(s.finished_at)}` : s.started_at ? 'In progress now' : 'Not started yet'}</span>
                </span>
                <span className="shrink-0 text-right tabular-nums"><span className="font-semibold text-destructive">{hoursText(s.hours)}</span><span className="block text-xs text-muted-foreground">target {hoursText(s.target_hours)}</span></span>
              </li>
            ))}
          </ul>
          {data && !data.late_steps.length && <div className="px-5 py-10 text-center text-sm text-muted-foreground">Nothing late in this period.</div>}
        </Panel>
        <Panel title="Re-dyes" sub="Batches that failed checking" className="xl:col-span-2">
          <ul className="divide-y">
            {data?.redyes.map((r, i) => (
              <li key={i} className="flex gap-3 px-5 py-3 text-sm">
                <RotateCcw className="mt-0.5 size-4 shrink-0 text-warning-foreground" />
                <span className="min-w-0">
                  <Link className="font-medium hover:underline" to={`/lots/${r.lot_id}`}>{r.lot_no}</Link> <span className="text-muted-foreground">· {r.party} · {r.colour}</span>
                  <span className="block text-xs text-muted-foreground">{r.reason} · {timeText(r.finished_at)}</span>
                </span>
              </li>
            ))}
          </ul>
          {data && !data.redyes.length && <div className="px-5 py-10 text-center text-sm text-muted-foreground">No re-dyes in this period.</div>}
        </Panel>
      </div>
      </>}
    </Page>
  )
}
