import { DndContext, type DragEndEvent, DragOverlay, type DragStartEvent } from '@dnd-kit/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Play, Plus, X } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { toast } from 'sonner'

import { Draggable, DropZone, useDragSensors } from '@/components/shared/dnd'
import { Page } from '@/components/shared/page'
import { Stat } from '@/components/shared/stat'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DoneDialog } from '@/features/forms'
import { LotCard, Swatch } from '@/features/lot-card'
import { PlanDialog } from '@/features/plan'
import { api } from '@/lib/api'
import { hoursText, timeText, useStages } from '@/lib/hooks'
import { can, homeFor, useMe } from '@/lib/me'
import { FLOOR_TEAMS } from '@/lib/roles'
import type { OpenLot, Role, Todo } from '@/lib/types'
import { cn } from '@/lib/utils'
import { Spinner } from '@/components/ui/spinner'

type Col = 'waiting' | 'in_progress' | 'done'
type Focus = Col | 'late' | null

/** A team's own list: waiting → in progress → done today. Tiles and column titles highlight one part. */
export function MyWorkPage() {
  const me = useMe()
  const params = useParams()
  const role = (params.role ?? me?.role) as Role | undefined
  const { data: st } = useStages()
  const { data } = useQuery({
    queryKey: ['todo', role], enabled: !!role && FLOOR_TEAMS.includes(role),
    queryFn: () => api.get<Todo>(`/api/todo/${role}`), refetchInterval: 10_000,
  })
  const [doing, setDoing] = useState<OpenLot | null>(null)
  const [planning, setPlanning] = useState(false)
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
  if (!role || !FLOOR_TEAMS.includes(role)) return <Navigate to={homeFor(me)} replace />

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
  const late = open.filter((l) => l.late).length
  const stageNames = st?.stages.filter((s) => s.role === role).map((s) => s.name).join(', ')
  const fade = (l: OpenLot) => (focus === 'late' && !l.late ? 'opacity-35' : focus === 'late' ? 'rounded-lg ring-2 ring-destructive ring-offset-2 ring-offset-muted' : '')

  const cols: Record<Col, ReactNode> = {
    waiting: (
      <Column id="waiting" title="Waiting" count={data?.waiting.length} focus={focus} onPick={pick}
        empty="Nothing waiting. New batches appear here by themselves.">
        {data?.waiting.map((lot) => (
          <div key={lot.id} className={cn('transition', fade(lot))}>
            <Draggable id={String(lot.id)}><LotCard lot={lot}>
              <div className="mt-1 grid grid-cols-2 gap-2">
                <Button size="lg" variant="outline" className="h-11 text-base" disabled={start.isPending} onClick={() => start.mutate(lot)}>{start.isPending && start.variables?.id === lot.id ? <Spinner /> : <Play />}Start</Button>
                <Button size="lg" className="h-11 text-base" onClick={() => setDoing(lot)}><CheckCircle2 />Done</Button>
              </div>
            </LotCard></Draggable>
          </div>
        ))}
      </Column>
    ),
    in_progress: (
      <Column id="in_progress" title="In progress" count={data?.in_progress.length} focus={focus} onPick={pick}
        empty="Press Start on a batch, or drag it here, when you pick it up.">
        {data?.in_progress.map((lot) => (
          <div key={lot.id} className={cn('transition', fade(lot))}>
            <Draggable id={String(lot.id)}><LotCard lot={lot}>
              <div className="text-xs text-muted-foreground">Started {timeText(lot.started_at)}</div>
              <Button size="lg" className="mt-1 h-11 w-full text-base" onClick={() => setDoing(lot)}><CheckCircle2 />Done · send on</Button>
            </LotCard></Draggable>
          </div>
        ))}
      </Column>
    ),
    done: (
      <Column id="done" title="Done today" count={data?.done_today.length} focus={focus} onPick={pick}
        empty="Batches you finish today show here. Drop a card here to finish it.">
        {data?.done_today.map((d) => (
          <Link key={`${d.id}-${d.finished_at}`} to={`/lots/${d.id}`}
            className={cn('flex items-center gap-3 rounded-lg border bg-card px-3 py-2.5 text-sm shadow-xs transition duration-150 hover:-translate-y-0.5 hover:border-foreground/25 hover:shadow-md', focus === 'late' && !d.late && 'opacity-35')}>
            <Swatch colour={d.colour} />
            <span className="min-w-0 flex-1">
              <span className="font-medium">{d.lot_no}</span> <span className="text-muted-foreground">· {d.colour}</span>
              {d.result === 'fail' && <span className="font-medium text-destructive"> · failed</span>}
              <span className="block text-xs text-muted-foreground">{timeText(d.finished_at)}</span>
            </span>
            <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs tabular-nums', d.late ? 'bg-destructive/10 font-semibold text-destructive' : 'bg-success/10 text-success')}>
              {hoursText(d.hours)}{d.late && ' · late'}
            </span>
          </Link>
        ))}
      </Column>
    ),
  }

  return (
    <Page title={st?.roles[role] ?? ''}
      description={<>{viewing ? 'Team list' : 'My work'}{stageNames && ` · ${stageNames}`}. Press <b className="text-foreground">Start</b> when you pick a batch up and <b className="text-foreground">Done</b> when it is finished. It goes to the next team by itself.</>}
      actions={role === 'dyeing' && can(me, 'lots.create') && <Button size="lg" className="h-11 text-base" onClick={() => setPlanning(true)}><Plus />Plan batch</Button>}>
      {data ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Waiting" value={data.waiting.length} active={focus === 'waiting'} onClick={() => pick('waiting')} />
          <Stat label="In progress" value={data.in_progress.length} active={focus === 'in_progress'} onClick={() => pick('in_progress')} />
          <Stat label="Past target" value={late} tone={late ? 'danger' : 'default'} active={focus === 'late'} onClick={() => pick('late')} />
          <Stat label="Done today" value={data.done_today.length} tone="success" active={focus === 'done'} onClick={() => pick('done')} />
        </div>
      ) : <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[74px] rounded-xl" />)}</div>}
      {focus && (
        <div className="-mt-2 flex items-center gap-2 text-sm text-muted-foreground">
          <span>{focus === 'late' ? 'Batches past their target time are outlined.' : 'One column highlighted.'}</span>
          <Button variant="ghost" size="sm" onClick={() => setFocus(null)}><X />Show all</Button>
        </div>
      )}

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
      {planning && <PlanDialog onClose={() => setPlanning(false)} />}
    </Page>
  )
}

function Column({ id, title, count, empty, focus, onPick, children }: {
  id: Col; title: string; count?: number; empty: string; focus: Focus; onPick: (c: Col) => void; children: ReactNode
}) {
  const on = focus === id
  const dim = focus !== null && focus !== 'late' && !on
  return (
    <section className={cn('flex min-w-0 flex-col rounded-xl border bg-muted/50 transition duration-200', on && 'border-foreground/40 ring-1 ring-foreground/20', dim && 'opacity-45')}>
      <button type="button" onClick={() => onPick(id)} aria-pressed={on}
        className="flex items-center gap-2.5 rounded-t-xl px-4 py-3 text-left transition hover:bg-muted">
        <h2 className="text-sm font-semibold">{title}</h2>
        <span className={cn('ml-auto rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ring-1 ring-border', on ? 'bg-foreground text-background ring-foreground' : 'bg-card')}>{count ?? '–'}</span>
      </button>
      <DropZone id={id} disabled={id === 'waiting'} className="grid flex-1 content-start gap-3 rounded-b-xl px-3 pb-3">
        {count === 0 ? <div className="rounded-lg border border-dashed bg-card/60 px-4 py-8 text-center text-sm text-muted-foreground">{empty}</div> : children}
        {count === undefined && [0, 1].map((i) => <Skeleton key={i} className="h-36 rounded-lg" />)}
      </DropZone>
    </section>
  )
}
