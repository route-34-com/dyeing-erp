import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Download, Printer } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { Link } from 'react-router'

import { Page } from '@/components/shared/page'
import { Stat } from '@/components/shared/stat'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Loading } from '@/components/ui/spinner'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Swatch } from '@/features/lot-card'
import { api } from '@/lib/api'
import { downloadCsv } from '@/lib/csv'
import { dayAfter, fullDay, kgText } from '@/lib/records'
import type { JobType, ProductionDay, ProductionJob, ProductionMonth, Unit } from '@/lib/types'
import { cn } from '@/lib/utils'

const TYPES: JobType[] = ['Reactive', 'Vat', 'White', 'Washing', 'Bio wash']
const clock = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '')
const kg = (n: number) => (n ? n.toLocaleString('en-IN', { maximumFractionDigits: 1 }) : '–')
const span = (hours: number | null) => (hours === null ? '' : `${Math.floor(hours)}:${String(Math.round((hours % 1) * 60)).padStart(2, '0')}`)
const remark = (j: ProductionJob) => [j.unloaded_at ? 'Completed' : 'Running', j.reprocess && 're-process', j.remarks].filter(Boolean).join(' · ')
const completed = (n: number) => `${n} ${n === 1 ? 'batch' : 'batches'} completed`
const num = 'text-right tabular-nums'

/** The factory's day: dyeing counts on the production day it was unloaded, from 9 am to 9 am. */
const productionToday = () => new Date(Date.now() - 9 * 3600_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

/** The company's daily colour and white production sheets, and the same for a month. */
export function ProductionPage() {
  const [view, setView] = useState<'day' | 'month'>('day')
  const [unit, setUnit] = useState<Unit>('Colour')
  const [day, setDay] = useState(productionToday)
  const month = day.slice(0, 7)
  const setMonth = (by: number) => { const at = new Date(`${month}-15T00:00`); at.setMonth(at.getMonth() + by); setDay(at.toLocaleDateString('en-CA').slice(0, 7) === productionToday().slice(0, 7) ? productionToday() : `${at.toLocaleDateString('en-CA').slice(0, 7)}-01`) }
  const step = (by: number) => (view === 'day' ? setDay(dayAfter(day, by)) : setMonth(by))
  const atEnd = view === 'day' ? day >= productionToday() : month >= productionToday().slice(0, 7)
  const daily = useQuery({ queryKey: ['production', day, unit], queryFn: () => api.get<ProductionDay>('/api/production', { day, unit }), enabled: view === 'day', placeholderData: keepPreviousData, refetchInterval: 30_000 })
  const monthly = useQuery({ queryKey: ['production', 'month', month, unit], queryFn: () => api.get<ProductionMonth>('/api/production/month', { month, unit }), enabled: view === 'month', placeholderData: keepPreviousData })
  const data = view === 'day' ? daily.data : monthly.data
  const failed = view === 'day' ? daily.error : monthly.error
  return (
    <div data-print="wide"><Page title={`${unit} production report`} description="A batch counts on the day it is unloaded. The day runs from 9 am to 9 am: day shift until 9 pm, then night shift."
      actions={<>
        <Button variant="outline" disabled={!data} onClick={() => (view === 'day' ? daily.data && saveDay(daily.data) : monthly.data && saveMonth(monthly.data))}><Download />Export CSV</Button>
        <Button variant="outline" onClick={() => window.print()}><Printer />Print</Button>
      </>}>
      <div className="flex flex-wrap items-center gap-3" data-print="hide">
        <Tabs value={unit} onValueChange={(v) => setUnit(v as Unit)}><TabsList><TabsTrigger value="Colour">Colour unit</TabsTrigger><TabsTrigger value="White">White unit</TabsTrigger></TabsList></Tabs>
        <Tabs value={view} onValueChange={(v) => setView(v as 'day' | 'month')}><TabsList><TabsTrigger value="day">Day</TabsTrigger><TabsTrigger value="month">Month</TabsTrigger></TabsList></Tabs>
        <span className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label="Earlier" onClick={() => step(-1)}><ChevronLeft /></Button>
          {view === 'day' ? <Input aria-label="Day" type="date" className="h-9 w-40 bg-card" max={productionToday()} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
            : <span className="w-40 text-center text-sm font-medium">{new Date(`${month}-01T00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</span>}
          <Button variant="outline" size="icon" aria-label="Later" disabled={atEnd} onClick={() => step(1)}><ChevronRight /></Button>
        </span>
      </div>
      <p className="hidden text-sm font-semibold print:block">{view === 'day' ? fullDay(day) : month}</p>
      {failed ? <p className="rounded-xl border px-4 py-10 text-center text-sm text-destructive">{failed.message}</p>
        : view === 'day' ? (daily.data ? <DaySheet data={daily.data} /> : <Loading label="Loading report…" />)
          : monthly.data ? <MonthSheet data={monthly.data} onDay={(d) => { setDay(d); setView('day') }} /> : <Loading label="Loading report…" />}
    </Page></div>
  )
}

function Box({ title, sub, children, className }: { title: string; sub?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn('min-w-0 overflow-hidden rounded-xl border bg-card shadow-xs print:break-inside-avoid print:shadow-none', className)}>
      <header className="flex flex-wrap items-baseline gap-x-2 border-b px-4 py-2.5"><h2 className="text-sm font-semibold">{title}</h2>{sub && <p className="text-xs text-muted-foreground">{sub}</p>}</header>
      {children}
    </section>
  )
}

function DaySheet({ data }: { data: ProductionDay }) {
  const [today] = data.summary
  const dryer = data.shifts.reduce((n, s) => n + s.dryer_kg, 0)
  const groups = [...data.machines.map((m) => ({ id: m.id as number | null, name: m.name, kg: m.kg })), ...(data.jobs.some((j) => j.machine_id === null) ? [{ id: null, name: 'No machine', kg: 0 }] : [])]
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4">
        <Stat label="Dyed" value={kgText(today.total)} hint={completed(data.jobs.filter((j) => j.unloaded_at && !j.reprocess).length)} />
        <Stat label="Re-process" value={kgText(today.reprocess)} tone={today.reprocess ? 'warning' : 'default'} hint="Not in the total" />
        <Stat label="Through the dryer" value={kgText(dryer)} />
        <Stat label="Idle machines" value={data.machines.filter((m) => !m.batches && !data.jobs.some((j) => j.machine_id === m.id)).length} hint={`of ${data.machines.length}`} />
      </div>
      <Box title="Jobs by machine">
        <Table className="print:text-[10px] [&_td]:px-1.5 [&_th]:px-1.5 print:[&_td]:py-1">
          <TableHeader><TableRow className="bg-muted/50 hover:bg-muted/50">
            <TableHead className="pl-4!">Customer</TableHead><TableHead>Job no.</TableHead><TableHead>Lot no.</TableHead><TableHead>Type</TableHead><TableHead>Shade</TableHead><TableHead className={num}>Rolls</TableHead><TableHead className={num}>Weight</TableHead>
            <TableHead>Loaded</TableHead><TableHead>Unloaded</TableHead><TableHead className={num}>Total hrs</TableHead><TableHead>Operator</TableHead><TableHead className="pr-4">Remarks</TableHead>
          </TableRow></TableHeader>
          {groups.map((m) => {
            const jobs = data.jobs.filter((j) => j.machine_id === m.id)
            return (
              <TableBody key={m.id ?? 'none'} className="border-b last:border-b-0">
                <TableRow className="bg-muted/25 hover:bg-muted/25"><TableCell colSpan={12} className="py-1.5 pl-4! print:text-xs"><b className="font-semibold">{m.name}</b><span className="ml-2 text-xs text-muted-foreground">{m.kg ? kgText(m.kg) : jobs.length ? 'Running' : 'Idle'}</span></TableCell></TableRow>
                {jobs.map((j) => (
                  <TableRow key={`${j.lot_id}-${j.job_no}`}>
                    <TableCell className="min-w-28 pl-4! font-medium whitespace-normal">{j.party}</TableCell><TableCell className="tabular-nums">{j.job_no}</TableCell><TableCell><Link to={`/lots/${j.lot_id}`} className="font-semibold hover:underline">{j.lot_no}</Link></TableCell><TableCell>{j.job_type}</TableCell>
                    <TableCell className="min-w-28 whitespace-normal"><span className="flex items-center gap-2"><Swatch colour={j.shade} />{j.shade}</span></TableCell><TableCell className={num}>{j.rolls}</TableCell><TableCell className={num}>{kg(j.kg)}</TableCell>
                    <TableCell className="whitespace-nowrap">{clock(j.loaded_at)}</TableCell><TableCell className="whitespace-nowrap">{clock(j.unloaded_at)}</TableCell><TableCell className={num}>{span(j.hours)}</TableCell><TableCell>{j.operator}</TableCell>
                    <TableCell className={cn('min-w-28 pr-4! whitespace-normal', !j.unloaded_at && 'text-muted-foreground', j.reprocess && 'text-warning-foreground')}>{remark(j)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            )
          })}
        </Table>
        {!groups.length && <p className="px-4 py-10 text-center text-sm text-muted-foreground">No machines in this unit yet. Add them under Lists.</p>}
      </Box>
      <Box title="Kg by type" sub="Re-process is kept outside the total">
        <Table>
          <TableHeader><TableRow className="bg-muted/50 hover:bg-muted/50"><TableHead className="pl-4" />{TYPES.map((t) => <TableHead key={t} className={num}>{t}</TableHead>)}<TableHead className={num}>Total</TableHead><TableHead className={cn(num, 'pr-4')}>Re-process</TableHead></TableRow></TableHeader>
          <TableBody>{data.summary.map((s) => <TableRow key={s.name}><TableCell className="pl-4 font-medium">{s.name}</TableCell>{TYPES.map((t) => <TableCell key={t} className={num}>{kg(s.types[t])}</TableCell>)}<TableCell className={cn(num, 'font-semibold')}>{kg(s.total)}</TableCell><TableCell className={cn(num, 'pr-4')}>{kg(s.reprocess)}</TableCell></TableRow>)}</TableBody>
        </Table>
      </Box>
      <div className="grid gap-4 lg:grid-cols-2">
        <Box title="Shifts">
          <Table>
            <TableHeader><TableRow className="bg-muted/50 hover:bg-muted/50"><TableHead className="pl-4">Shift</TableHead><TableHead>Supervisor</TableHead><TableHead className={num}>Dyed</TableHead><TableHead className={num}>Hydro</TableHead><TableHead className={cn(num, 'pr-4')}>Dryer</TableHead></TableRow></TableHeader>
            <TableBody>{data.shifts.map((s) => <TableRow key={s.shift}><TableCell className="pl-4 font-medium">{s.shift}</TableCell><TableCell>{s.supervisors.join(', ') || '—'}</TableCell><TableCell className={num}>{kg(s.dyed_kg)}</TableCell><TableCell className={num}>{kg(s.hydro_kg)}</TableCell><TableCell className={cn(num, 'pr-4')}>{kg(s.dryer_kg)}</TableCell></TableRow>)}</TableBody>
          </Table>
        </Box>
        <Box title="Extra machine operators">
          <Table>
            <TableHeader><TableRow className="bg-muted/50 hover:bg-muted/50"><TableHead className="pl-4">Name</TableHead><TableHead>Machine</TableHead><TableHead>Lot</TableHead><TableHead>Shift</TableHead><TableHead className="pr-4">Counts as</TableHead></TableRow></TableHeader>
            <TableBody>
              {data.extra.map((e, i) => <TableRow key={i}><TableCell className="pl-4 font-medium">{e.extra_operator}</TableCell><TableCell>{e.machine}</TableCell><TableCell><Link to={`/lots/${e.lot_id}`} className="hover:underline">{e.lot_no}</Link></TableCell><TableCell>{e.shift}</TableCell><TableCell className="pr-4">{e.extra_pay ?? '—'}</TableCell></TableRow>)}
              {!data.extra.length && <TableRow><TableCell colSpan={5} className="py-6 text-center text-muted-foreground">Nobody ran an extra machine.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </Box>
      </div>
    </>
  )
}

function MonthSheet({ data, onDay }: { data: ProductionMonth; onDay: (day: string) => void }) {
  const t = data.total
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4">
        <Stat label="Dyed this month" value={kgText(t.total)} hint={`${t.batches} batches with re-process`} />
        <Stat label="Re-process" value={kgText(t.reprocess)} tone={t.reprocess ? 'warning' : 'default'} hint="Not in the total" />
        <Stat label="Through hydro" value={kgText(t.hydro_kg)} />
        <Stat label="Through the dryer" value={kgText(t.dryer_kg)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Box title="Kg by machine" sub="With re-process">
          <Table><TableBody>{data.machines.map((m) => <TableRow key={m.id}><TableCell className="pl-4 font-medium">{m.name}</TableCell><TableCell className={cn(num, 'text-muted-foreground')}>{m.batches ? `${m.batches} batches` : 'Idle'}</TableCell><TableCell className={cn(num, 'pr-4 font-semibold')}>{kg(m.kg)}</TableCell></TableRow>)}</TableBody></Table>
        </Box>
        <Box title="Extra machine operators" sub="For extra pay">
          <Table>
            <TableHeader><TableRow className="bg-muted/50 hover:bg-muted/50"><TableHead className="pl-4">Name</TableHead><TableHead className={num}>Batches</TableHead><TableHead className={num}>Half days</TableHead><TableHead className={cn(num, 'pr-4')}>Full days</TableHead></TableRow></TableHeader>
            <TableBody>
              {data.extra.map((e) => <TableRow key={e.name}><TableCell className="pl-4 font-medium">{e.name}</TableCell><TableCell className={num}>{e.batches}</TableCell><TableCell className={num}>{e.half_days || '–'}</TableCell><TableCell className={cn(num, 'pr-4')}>{e.full_days || '–'}</TableCell></TableRow>)}
              {!data.extra.length && <TableRow><TableCell colSpan={4} className="py-6 text-center text-muted-foreground">Nobody ran an extra machine.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </Box>
      </div>
      <Box title="Day by day" sub="Press a day to open its sheet">
        <Table className="print:text-[10px]">
          <TableHeader><TableRow className="bg-muted/50 hover:bg-muted/50"><TableHead className="pl-4">Day</TableHead>{TYPES.map((x) => <TableHead key={x} className={num}>{x}</TableHead>)}<TableHead className={num}>Total</TableHead><TableHead className={num}>Re-process</TableHead><TableHead className={num}>Hydro</TableHead><TableHead className={cn(num, 'pr-4')}>Dryer</TableHead></TableRow></TableHeader>
          <TableBody>
            {[...data.days].reverse().map((d) => (
              <TableRow key={d.day} className="cursor-pointer" onClick={() => onDay(d.day)}><TableCell className="pl-4"><button type="button" className="font-medium">{fullDay(d.day)}</button></TableCell>{TYPES.map((x) => <TableCell key={x} className={num}>{kg(d.types[x])}</TableCell>)}
                <TableCell className={cn(num, 'font-semibold')}>{kg(d.total)}</TableCell><TableCell className={num}>{kg(d.reprocess)}</TableCell><TableCell className={num}>{kg(d.hydro_kg)}</TableCell><TableCell className={cn(num, 'pr-4')}>{kg(d.dryer_kg)}</TableCell></TableRow>
            ))}
            <TableRow className="bg-muted/50 font-semibold"><TableCell className="pl-4">Month</TableCell>{TYPES.map((x) => <TableCell key={x} className={num}>{kg(t.types[x])}</TableCell>)}<TableCell className={num}>{kg(t.total)}</TableCell><TableCell className={num}>{kg(t.reprocess)}</TableCell><TableCell className={num}>{kg(t.hydro_kg)}</TableCell><TableCell className={cn(num, 'pr-4')}>{kg(t.dryer_kg)}</TableCell></TableRow>
          </TableBody>
        </Table>
      </Box>
    </>
  )
}

function saveDay(d: ProductionDay) {
  downloadCsv(`${d.unit.toLowerCase()}-production-${d.day}`, [
    [`${d.unit} production report`, d.day], [], ['Machine', 'Customer', 'Job no.', 'Lot no.', 'Type', 'Shade', 'Rolls', 'Weight kg', 'Loaded', 'Unloaded', 'Total hrs', 'Operator', 'Shift', 'Remarks'],
    ...d.jobs.map((j) => [j.machine, j.party, j.job_no, j.lot_no, j.job_type, j.shade, j.rolls, j.kg, clock(j.loaded_at), clock(j.unloaded_at), span(j.hours), j.operator, j.shift, remark(j)]),
    [], ['Machine', 'Kg'], ...d.machines.map((m) => [m.name, m.kg]),
    [], ['', ...TYPES, 'Total', 'Re-process'], ...d.summary.map((s) => [s.name, ...TYPES.map((t) => s.types[t]), s.total, s.reprocess]),
    [], ['Shift', 'Supervisor', 'Dyed kg', 'Hydro kg', 'Dryer kg'], ...d.shifts.map((s) => [s.shift, s.supervisors.join(', '), s.dyed_kg, s.hydro_kg, s.dryer_kg]),
    [], ['Extra machine operator', 'Machine', 'Lot', 'Shift', 'Counts as'], ...d.extra.map((e) => [e.extra_operator, e.machine, e.lot_no, e.shift, e.extra_pay]),
  ], false)
}

function saveMonth(d: ProductionMonth) {
  downloadCsv(`${d.unit.toLowerCase()}-production-${d.month}`, [
    [`${d.unit} production report`, d.month], [], ['Day', ...TYPES, 'Total', 'Re-process', 'Hydro', 'Dryer'],
    ...d.days.map((x) => [x.day, ...TYPES.map((t) => x.types[t]), x.total, x.reprocess, x.hydro_kg, x.dryer_kg]),
    ['Month', ...TYPES.map((t) => d.total.types[t]), d.total.total, d.total.reprocess, d.total.hydro_kg, d.total.dryer_kg],
    [], ['Machine', 'Batches', 'Kg'], ...d.machines.map((m) => [m.name, m.batches, m.kg]),
    [], ['Extra machine operator', 'Batches', 'Half days', 'Full days'], ...d.extra.map((e) => [e.name, e.batches, e.half_days, e.full_days]),
  ], false)
}
