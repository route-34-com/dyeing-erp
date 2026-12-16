import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, CheckCircle2, ClipboardPen, Pipette, Play, Plus, X } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'

import { Page } from '@/components/shared/page'
import { Stat } from '@/components/shared/stat'
import { Button } from '@/components/ui/button'
import { Loading, Spinner } from '@/components/ui/spinner'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DoneDialog } from '@/features/forms'
import { LotCard, Swatch } from '@/features/lot-card'
import { PlanDialog } from '@/features/plan'
import { ShadeCheckDialog } from '@/features/shade-check'
import { api } from '@/lib/api'
import { hoursText, timeText } from '@/lib/hooks'
import { kgText, useNames } from '@/lib/records'
import type { Named, OpenLot, Todo } from '@/lib/types'
import { cn } from '@/lib/utils'

type Tab = 'dyeing' | 'hydro' | 'dryer' | 'done'
const DYED = ['Reactive', 'Vat']

/** The supervisor's floor: batches queued under each dyeing machine, then hydro, dryer and what finished today. */
export function SupervisorPage() {
  const { data } = useQuery({ queryKey: ['todo', 'dyeing'], queryFn: () => api.get<Todo>('/api/todo/dyeing'), refetchInterval: 10_000 })
  const { data: machines } = useNames('machines')
  const [tab, setTab] = useState<Tab>('dyeing')
  const [doing, setDoing] = useState<OpenLot | null>(null)
  const [checking, setChecking] = useState<OpenLot | null>(null)
  const [planning, setPlanning] = useState(false)
  const qc = useQueryClient()
  const start = useMutation({
    mutationFn: (lot: OpenLot) => api.post(`/api/lots/${lot.id}/start`),
    onSuccess: (_, lot) => { toast.success(`${lot.lot_no} ${lot.stage === 'dyeing' ? 'loaded' : 'started'}`); qc.invalidateQueries() },
    onError: (e: Error) => toast.error(e.message),
  })
  const open = [...(data?.in_progress ?? []), ...(data?.waiting ?? [])]
  const at = (stage: string) => open.filter((l) => l.stage === stage)
  const starting = (lot: OpenLot) => start.isPending && start.variables?.id === lot.id
  const startButton = (lot: OpenLot, text: string) => <Button size="lg" variant="outline" className="h-11 text-base" disabled={start.isPending} onClick={() => start.mutate(lot)}>{starting(lot) ? <Spinner /> : <Play />}{text}</Button>

  const running = (lot: OpenLot) => (
    <LotCard key={lot.id} lot={lot}>
      <div className="text-xs text-muted-foreground">Job card {lot.job_no} · {lot.job_type} · loaded {timeText(lot.started_at)}</div>
      {lot.shade_ok !== null && <div className={cn('flex items-center gap-1.5 text-xs font-medium', lot.shade_ok ? 'text-success' : 'text-destructive')}>{lot.shade_ok ? <Check className="size-3.5" /> : <X className="size-3.5" />}{lot.shade_ok ? 'Shade matches' : 'Shade did not match yet'}</div>}
      <div className="mt-1 grid gap-2">
        {DYED.includes(lot.job_type) && <Button size="lg" variant="outline" className="h-11 text-base" onClick={() => setChecking(lot)}><Pipette />Shade check</Button>}
        <Button size="lg" className="h-11 text-base" onClick={() => setDoing(lot)}><CheckCircle2 />Unloaded · to hydro</Button>
      </div>
    </LotCard>
  )
  const queued = (lot: OpenLot, place: number, free: boolean) => (
    <LotCard key={lot.id} lot={lot}>
      <div className="text-xs text-muted-foreground">{place === 0 && free ? 'Next to load' : `Number ${place + 1} in line`} · job card {lot.job_no} · {lot.job_type}</div>
      {free && place === 0 && <div className="mt-1 grid">{startButton(lot, 'Load and start')}</div>}
    </LotCard>
  )
  const simple = (stage: 'hydro' | 'dryer') => {
    const lots = at(stage)
    return (
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {lots.map((lot) => (
          <LotCard key={lot.id} lot={lot}>
            {lot.started_at && <div className="text-xs text-muted-foreground">Started {timeText(lot.started_at)}</div>}
            <div className={cn('mt-1 grid gap-2', !lot.started_at && 'grid-cols-2')}>{!lot.started_at && startButton(lot, 'Start')}
              <Button size="lg" className="h-11 text-base" onClick={() => setDoing(lot)}><CheckCircle2 />{lot.started_at ? 'Done · send on' : 'Done'}</Button></div>
          </LotCard>
        ))}
        {data && !lots.length && <Nothing>Nothing here. Batches arrive by themselves from {stage === 'hydro' ? 'dyeing' : 'hydro'}.</Nothing>}
      </div>
    )
  }
  const dyeing = at('dyeing')
  const columns: (Named | null)[] = [...(machines ?? []).filter((m) => m.active || dyeing.some((l) => l.machine_id === m.id)).sort((a, b) => (a.unit ?? '').localeCompare(b.unit ?? '') || a.name.localeCompare(b.name)),
    ...(dyeing.some((l) => l.machine_id === null) ? [null] : [])]
  const late = open.filter((l) => l.late).length
  return (
    <Page title="Dyeing floor" description="Batches wait in line under their machine. Done sends a batch on by itself: dyeing, hydro, dryer, then cropping or packing."
      actions={<Button size="lg" className="h-11 text-base" onClick={() => setPlanning(true)}><Plus />Plan batch</Button>}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Machines running" value={data && machines ? `${new Set(dyeing.filter((l) => l.started_at).map((l) => l.machine_id)).size} of ${machines.filter((m) => m.active).length}` : '–'} />
        <Stat label="Waiting for a machine" value={data ? dyeing.filter((l) => !l.started_at).length : '–'} />
        <Stat label="Past target" value={data ? late : '–'} tone={late ? 'danger' : 'default'} />
        <Stat label="Done today" value={data?.done_today.length ?? '–'} tone={data ? 'success' : 'default'} active={tab === 'done'} onClick={() => setTab('done')} />
      </div>
      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="overflow-x-auto overflow-y-hidden">
        <TabsList>
          <TabsTrigger value="dyeing">Dyeing {data && dyeing.length}</TabsTrigger><TabsTrigger value="hydro">Hydro {data && at('hydro').length}</TabsTrigger>
          <TabsTrigger value="dryer">Dryer {data && at('dryer').length}</TabsTrigger><TabsTrigger value="done">Done today {data?.done_today.length}</TabsTrigger>
        </TabsList>
      </Tabs>
      {!data || !machines ? <Loading label="Loading machines…" /> : tab === 'dyeing' ? (
        <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {columns.map((m) => {
            const here = dyeing.filter((l) => l.machine_id === (m?.id ?? null))
            const now = here.filter((l) => l.started_at)
            const line = here.filter((l) => !l.started_at)
            return (
              <section key={m?.id ?? 'none'} className="grid min-w-0 content-start gap-3 rounded-xl border bg-muted/50 p-3">
                <header className="flex items-start justify-between gap-2 px-1">
                  <div className="min-w-0"><h2 className="truncate font-semibold">{m?.name ?? 'No machine set'}</h2><p className="text-xs text-muted-foreground">{[m?.unit, m?.capacity_kg && `holds ${kgText(m.capacity_kg)}`].filter(Boolean).join(' · ')}</p></div>
                  <span className={cn('shrink-0 rounded-md px-2 py-0.5 text-xs font-medium', now.length ? 'bg-success/10 text-success' : 'bg-card text-muted-foreground ring-1 ring-border')}>{now.length ? 'Running' : line.length ? 'Ready to load' : 'Idle'}</span>
                </header>
                {now.map(running)}
                {line.length > 0 && now.length > 0 && <p className="px-1 text-xs font-medium text-muted-foreground">Next in line</p>}
                {line.map((l, i) => queued(l, i, !now.length))}
                {!here.length && <p className="rounded-lg border border-dashed bg-card/60 px-4 py-6 text-center text-sm text-muted-foreground">No batches planned</p>}
              </section>
            )
          })}
          {!columns.length && <Nothing>No machines yet. The office adds them under Lists.</Nothing>}
        </div>
      ) : tab === 'done' ? (
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {data.done_today.map((d) => (
            <Link key={`${d.id}-${d.finished_at}`} to={`/lots/${d.id}`} className="flex items-center gap-3 rounded-lg border bg-card px-3 py-2.5 text-sm shadow-xs transition duration-150 hover:border-foreground/25 hover:shadow-md">
              <Swatch colour={d.colour} /><span className="min-w-0 flex-1"><span className="font-medium">{d.lot_no}</span> <span className="text-muted-foreground">· {d.stage_name} · {d.party}</span><span className="block text-xs text-muted-foreground">{timeText(d.finished_at)}</span></span>
              <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs tabular-nums', d.late ? 'bg-destructive/10 font-semibold text-destructive' : 'bg-success/10 text-success')}>{hoursText(d.hours)}{d.late && ' · late'}</span>
            </Link>
          ))}
          {!data.done_today.length && <Nothing>Nothing finished yet today.</Nothing>}
        </div>
      ) : simple(tab)}
      <p className="flex items-center gap-2 text-sm text-muted-foreground"><ClipboardPen className="size-4 shrink-0" />Open a batch number to see its job card, correct weights or print it.</p>
      {doing && <DoneDialog lot={doing} onClose={() => setDoing(null)} />}
      {checking && <ShadeCheckDialog lot={checking} onClose={() => setChecking(null)} />}
      {planning && <PlanDialog onClose={() => setPlanning(false)} />}
    </Page>
  )
}

function Nothing({ children }: { children: ReactNode }) {
  return <p className="col-span-full rounded-xl border border-dashed bg-card/60 px-4 py-10 text-center text-sm text-muted-foreground">{children}</p>
}
