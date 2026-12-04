import { DndContext, type DragEndEvent, DragOverlay, type DragStartEvent } from '@dnd-kit/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Inbox, Loader, Play, Plus, X } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { toast } from 'sonner'

import { Draggable, DropZone, useDragSensors } from '@/components/shared/dnd'
import { Stat } from '@/components/shared/stat'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DoneDialog, NewLotDialog } from '@/features/forms'
import { LotCard, Swatch } from '@/features/lot-card'
import { api } from '@/lib/api'
import { hoursText, timeText, useStages } from '@/lib/hooks'
import { useMe } from '@/lib/me'
import { ROLE_ICON } from '@/lib/roles'
import { ROLE_TONE, type Tone, TONES } from '@/lib/tones'
import type { OpenLot, Role, Todo } from '@/lib/types'
import { cn } from '@/lib/utils'

type Col = 'waiting' | 'in_progress' | 'done'
type Focus = Col | 'late' | null
const COL_TONE: Record<Col, Tone> = { waiting: 'amber', in_progress: 'sky', done: 'emerald' }

/** A team's own list: waiting → in progress → done today. Tiles and column titles highlight one part. */
export function MyWorkPage() {
  const me = useMe()
  const params = useParams()
  const role = (params.role ?? me?.role) as Role | undefined
  const { data: st } = useStages()
  const { data } = useQuery({
    queryKey: ['todo', role], enabled: !!role && role !== 'manager',
    queryFn: () => api.get<Todo>(`/api/todo/${role}`), refetchInterval: 10_000,
  })
  const [doing, setDoing] = useState<OpenLot | null>(null)
  const [newLot, setNewLot] = useState(false)
  const [tab, setTab] = useState<Col>('waiting')
  const [focus, setFocus] = useState<Focus>(null)
  const [dragging, setDragging] = useState<OpenLot | null>(null)
  const sensors = useDragSensors()
  const qc = useQueryClient()
  const start = useMutation({
    mutationFn: (lot: OpenLot) => api.post(`/api/lots/${lot.id}/start`),
    onSuccess: (_, lot) => { toast.success(`${lot.lot_no} started`); qc.invalidateQueries() },
    onError: (e: Error) => toast.error(e.message),
  })
  if (!me) return <Navigate to="/" replace />
  if (!role || role === 'manager') return <Navigate to="/board" replace />

  const open = [...(data?.waiting ?? []), ...(data?.in_progress ?? [])]
  const findLot = (id: unknown) => open.find((l) => String(l.id) === String(id))
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null)
    const lot = findLot(e.active.id)
    if (!lot || !e.over) return
    if (e.over.id === 'in_progress' && !lot.started_at) start.mutate(lot)
    if (e.over.id === 'done') setDoing(lot)
  }
  const pick = (f: Exclude<Focus, null>) => {
    setFocus((cur) => (cur === f ? null : f))
    if (f !== 'late') setTab(f)
  }
  const viewing = me.role === 'manager'
  const Icon = ROLE_ICON[role]
  const tone = TONES[ROLE_TONE[role]]
  const late = open.filter((l) => l.late).length
  const stageNames = st?.stages.filter((s) => s.role === role).map((s) => s.name).join(', ')
  const fade = (l: OpenLot) => (focus === 'late' && !l.late ? 'opacity-35 saturate-50' : focus === 'late' ? 'rounded-xl ring-2 ring-rose-400 ring-offset-2 ring-offset-background' : '')

  const cols: Record<Col, ReactNode> = {
    waiting: (
      <Column id="waiting" title="Waiting" icon={Inbox} count={data?.waiting.length} focus={focus} onPick={pick}
        empty="Nothing waiting. New lots appear here by themselves.">
        {data?.waiting.map((lot) => (
          <div key={lot.id} className={cn('transition', fade(lot))}>
            <Draggable id={String(lot.id)}><LotCard lot={lot}>
              <div className="mt-1 grid grid-cols-2 gap-2">
                <Button size="lg" variant="outline" className="h-10" disabled={start.isPending} onClick={() => start.mutate(lot)}><Play />Start</Button>
                <Button size="lg" className="h-10" onClick={() => setDoing(lot)}><CheckCircle2 />Done</Button>
              </div>
            </LotCard></Draggable>
          </div>
        ))}
      </Column>
    ),
    in_progress: (
      <Column id="in_progress" title="In progress" icon={Loader} count={data?.in_progress.length} focus={focus} onPick={pick}
        empty="Press Start on a lot — or drag it here — when you pick it up.">
        {data?.in_progress.map((lot) => (
          <div key={lot.id} className={cn('transition', fade(lot))}>
            <Draggable id={String(lot.id)}><LotCard lot={lot}>
              <div className="text-xs text-muted-foreground">Started {timeText(lot.started_at)}</div>
              <Button size="lg" className="mt-1 h-10 w-full" onClick={() => setDoing(lot)}><CheckCircle2 />Done · send on</Button>
            </LotCard></Draggable>
          </div>
        ))}
      </Column>
    ),
    done: (
      <Column id="done" title="Done today" icon={CheckCircle2} count={data?.done_today.length} focus={focus} onPick={pick}
        empty="Lots you finish today show here. Drop a card here to finish it.">
        {data?.done_today.map((d) => (
          <Link key={`${d.id}-${d.finished_at}`} to={`/lots/${d.id}`}
            className={cn('flex items-center gap-3 rounded-xl border bg-card px-3 py-2.5 text-sm shadow-xs transition hover:shadow-sm', focus === 'late' && !d.late && 'opacity-35')}>
            <Swatch colour={d.colour} />
            <span className="min-w-0 flex-1">
              <span className="font-medium">{d.lot_no}</span> <span className="text-muted-foreground">· {d.colour}</span>
              {d.result === 'fail' && <span className="font-medium text-destructive"> · failed QC</span>}
              <span className="block text-xs text-muted-foreground">{timeText(d.finished_at)}</span>
            </span>
            <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs tabular-nums', d.late ? 'bg-rose-100 font-semibold text-rose-700' : 'bg-emerald-50 text-emerald-700')}>
              {hoursText(d.hours)}{d.late && ' · late'}
            </span>
          </Link>
        ))}
      </Column>
    ),
  }

  return (
    <div className="grid gap-6">
      <div className="relative overflow-hidden rounded-2xl bg-sidebar p-5 text-white shadow-sm sm:p-6">
        <div className="weave absolute inset-0 opacity-[0.06]" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className={cn('grid size-14 place-items-center rounded-2xl shadow-lg', tone.solid)}><Icon className="size-7" /></span>
            <div>
              <p className="text-sm text-white/65">{viewing ? 'Team list' : 'My work'}{stageNames && ` · ${stageNames}`}</p>
              <h1 className="text-3xl font-semibold tracking-tight">{st?.roles[role]}</h1>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {late > 0 && <span className="flex items-center gap-1.5 rounded-full bg-rose-500/15 px-3 py-1.5 text-sm font-medium text-rose-200 ring-1 ring-rose-400/40"><AlertTriangle className="size-4" />{late} past target</span>}
            {role === 'stores' && <Button size="lg" className="h-10 bg-white text-slate-900 hover:bg-white/90" onClick={() => setNewLot(true)}><Plus />New lot</Button>}
          </div>
        </div>
      </div>

      {data ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat icon={Inbox} label="Waiting" value={data.waiting.length} tone="amber" active={focus === 'waiting'} onClick={() => pick('waiting')} />
          <Stat icon={Loader} label="In progress" value={data.in_progress.length} tone="sky" active={focus === 'in_progress'} onClick={() => pick('in_progress')} />
          <Stat icon={AlertTriangle} label="Past target" value={late} tone="rose" active={focus === 'late'} onClick={() => pick('late')} />
          <Stat icon={CheckCircle2} label="Done today" value={data.done_today.length} tone="emerald" active={focus === 'done'} onClick={() => pick('done')} />
        </div>
      ) : <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[66px] rounded-xl" />)}</div>}

      <div className="-mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <p>Press <b className="text-foreground">Start</b> when you pick a lot up and <b className="text-foreground">Done</b> when it is finished — or drag the card across. It goes to the next team by itself.</p>
        {focus && <Button variant="ghost" size="sm" onClick={() => setFocus(null)}><X />Show all</Button>}
      </div>

      <Tabs value={tab} onValueChange={(v) => { setTab(v as Col); setFocus(null) }} className="lg:hidden">
        <TabsList className="w-full">
          <TabsTrigger value="waiting">Waiting {data?.waiting.length ?? ''}</TabsTrigger>
          <TabsTrigger value="in_progress">In progress {data?.in_progress.length ?? ''}</TabsTrigger>
          <TabsTrigger value="done">Done {data?.done_today.length ?? ''}</TabsTrigger>
        </TabsList>
      </Tabs>
      <div className="lg:hidden">{cols[tab]}</div>
      <DndContext sensors={sensors} onDragStart={(e: DragStartEvent) => setDragging(findLot(e.active.id) ?? null)}
        onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
        <div className="hidden gap-4 lg:grid lg:grid-cols-3">{cols.waiting}{cols.in_progress}{cols.done}</div>
        <DragOverlay dropAnimation={null}>
          {dragging && <div className="w-[340px] rotate-1 cursor-grabbing shadow-2xl"><LotCard lot={dragging} /></div>}
        </DragOverlay>
      </DndContext>

      {doing && <DoneDialog lot={doing} onClose={() => setDoing(null)} />}
      {newLot && <NewLotDialog onClose={() => setNewLot(false)} />}
    </div>
  )
}

function Column({ id, title, icon: Icon, count, empty, focus, onPick, children }: {
  id: Col; title: string; icon: typeof Inbox; count?: number; empty: string; focus: Focus; onPick: (c: Col) => void; children: ReactNode
}) {
  const t = TONES[COL_TONE[id]]
  const on = focus === id
  const dim = focus !== null && focus !== 'late' && !on
  return (
    <section className={cn('flex min-w-0 flex-col rounded-2xl border transition duration-200', t.soft, t.border,
      on && cn('shadow-lg ring-2', t.ring), dim && 'scale-[0.985] opacity-45 saturate-50')}>
      <button type="button" onClick={() => onPick(id)} aria-pressed={on}
        className="flex items-center gap-2.5 rounded-t-2xl px-4 py-3 text-left transition hover:bg-white/60">
        <span className={cn('grid size-7 place-items-center rounded-lg', on ? t.solid : t.chip)}><Icon className="size-4" /></span>
        <h2 className="text-sm font-semibold">{title}</h2>
        <span className={cn('ml-auto rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums', on ? t.solid : t.chip)}>{count ?? '–'}</span>
      </button>
      <DropZone id={id} disabled={id === 'waiting'} className="grid flex-1 content-start gap-3 rounded-b-2xl px-3 pb-3">
        {count === 0 ? <div className="rounded-xl border border-dashed bg-white/70 px-4 py-8 text-center text-sm text-muted-foreground">{empty}</div> : children}
        {count === undefined && [0, 1].map((i) => <Skeleton key={i} className="h-36 rounded-xl" />)}
      </DropZone>
    </section>
  )
}
