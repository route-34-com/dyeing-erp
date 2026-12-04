import { DndContext, type DragEndEvent, DragOverlay, type DragStartEvent } from '@dnd-kit/core'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { AlertTriangle, CheckCircle2, Layers, RotateCcw, Truck, X } from 'lucide-react'
import { Link } from 'react-router'

import { Draggable, DropZone, useDragSensors } from '@/components/shared/dnd'
import { Stat } from '@/components/shared/stat'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { BoardFilters, type BoardFilter, NO_FILTER, passes } from '@/features/board-filters'
import { MoveDialog } from '@/features/forms'
import { LotCard, Swatch } from '@/features/lot-card'
import { api } from '@/lib/api'
import { timeText, useStages } from '@/lib/hooks'
import { ROLE_ICON } from '@/lib/roles'
import { ROLE_TONE, TONES } from '@/lib/tones'
import { cn } from '@/lib/utils'
import type { Board, OpenLot } from '@/lib/types'

/** Manager's floor board: a column per stage, every lot where it is right now. */
export function BoardPage() {
  const { data: st } = useStages()
  const { data } = useQuery({ queryKey: ['board'], queryFn: () => api.get<Board>('/api/board'), refetchInterval: 10_000 })
  const lots = data?.lots ?? []
  const late = lots.filter((l) => l.late).length
  const redyes = lots.filter((l) => l.redyes > 0).length
  const sensors = useDragSensors()
  const [focus, setFocus] = useState<'late' | 'redye' | 'dispatched' | null>(null)
  const pick = (f: 'late' | 'redye' | 'dispatched') => {
    setFocus((cur) => (cur === f ? null : f))
    if (f === 'dispatched') setTimeout(() => document.getElementById('dispatched')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
  }
  const [filter, setFilter] = useState<BoardFilter>(NO_FILTER)
  const stages = (st?.stages ?? []).filter((s) => !filter.team || s.role === filter.team)
  const shown = lots.filter((l) => passes(l, filter) && stages.some((s) => s.key === l.stage))
  const teams = [...new Map((st?.stages ?? []).map((s) => [s.role, st!.roles[s.role]]))] as [typeof stages[number]['role'], string][]
  const filtered = Object.values(filter).some(Boolean)
  const matches = (l: OpenLot) => (focus === 'late' ? l.late : focus === 'redye' ? l.redyes > 0 : true)
  const [dragging, setDragging] = useState<OpenLot | null>(null)
  const [moving, setMoving] = useState<{ lot: OpenLot; to: string } | null>(null)
  const nameOf = (key: string) => st?.stages.find((s) => s.key === key)?.name ?? key
  const onStart = (e: DragStartEvent) => setDragging(lots.find((l) => String(l.id) === String(e.active.id)) ?? null)
  const onEnd = (e: DragEndEvent) => {
    setDragging(null)
    const lot = lots.find((l) => String(l.id) === String(e.active.id))
    const to = e.over ? String(e.over.id) : null
    if (lot && to && to !== lot.stage) setMoving({ lot, to })
  }
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Floor board</h1>
          <p className="text-sm text-muted-foreground">Where every lot is right now. Drag a card to another stage to move it. Updates every 10 seconds.</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={Layers} label="Lots on the floor" value={data ? lots.length : '–'} tone="indigo" active={focus === null && !!data} onClick={() => setFocus(null)} />
        <Stat icon={AlertTriangle} label="Past target time" value={data ? late : '–'} tone="rose" active={focus === 'late'} onClick={() => pick('late')} />
        <Stat icon={RotateCcw} label="Being re-dyed" value={data ? redyes : '–'} tone="orange" active={focus === 'redye'} onClick={() => pick('redye')} />
        <Stat icon={Truck} label="Dispatched" hint="last 7 days" value={data ? data.dispatched.length : '–'} tone="emerald" active={focus === 'dispatched'} onClick={() => pick('dispatched')} />
      </div>
      {focus && focus !== 'dispatched' && (
        <div className="-mt-2 flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Showing {focus === 'late' ? 'lots past their target time' : 'lots being re-dyed'} — the rest are faded.</span>
          <Button variant="ghost" size="sm" onClick={() => setFocus(null)}><X />Show all</Button>
        </div>
      )}
      <BoardFilters value={filter} onChange={setFilter} lots={lots} teams={teams} />
      {filtered && <p className="-mt-3 text-sm text-muted-foreground">Showing <b className="text-foreground">{shown.length}</b> of {lots.length} lots.</p>}
      <DndContext sensors={sensors} onDragStart={onStart} onDragEnd={onEnd} onDragCancel={() => setDragging(null)}>
      <div className="-mx-4 overflow-x-auto px-4 pb-3">
        <div className="grid gap-3" style={{ gridTemplateColumns: stages.length > 2 ? `repeat(${stages.length}, minmax(190px, 1fr))` : `repeat(${stages.length || 1}, minmax(190px, 420px))`, minWidth: stages.length > 1 ? 1180 : undefined }}>
          {stages.map((s) => {
            const i = s.position - 1
            const here = shown.filter((l) => l.stage === s.key)
            const lateHere = here.filter((l) => l.late).length
            const Icon = ROLE_ICON[s.role]
            const t = TONES[ROLE_TONE[s.role]]
            const hit = here.some(matches)
            return (
              <section key={s.key} className={cn('relative flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-white/70 transition', focus && focus !== 'dispatched' && !hit && 'opacity-50')}>
                <span className={cn('absolute inset-x-0 top-0 h-1 bg-gradient-to-r', t.bar)} />
                <Link to={`/people/${s.role}`} className={cn('flex items-center gap-2.5 px-3 pt-3.5 pb-3 transition hover:bg-muted/60')}>
                  <span className={cn('grid size-8 place-items-center rounded-lg', t.chip)}><Icon className="size-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{i + 1}. {s.name}</span>
                    <span className="block text-xs text-muted-foreground">Target {s.target_hours} h{lateHere > 0 && <span className="font-medium text-destructive"> · {lateHere} late</span>}</span>
                  </span>
                  <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums', t.chip)}>{here.length}</span>
                </Link>
                <DropZone id={s.key} className="grid flex-1 content-start gap-2 rounded-b-2xl px-2 pb-2">
                  {!data && <Skeleton className="h-32 rounded-xl" />}
                  {here.map((l) => (
                    <div key={l.id} className={cn('transition', focus && focus !== 'dispatched' && (matches(l) ? cn('rounded-xl ring-2 ring-offset-2 ring-offset-background', focus === 'late' ? 'ring-rose-400' : 'ring-orange-400') : 'opacity-30 saturate-50'))}>
                      <Draggable id={String(l.id)}><LotCard lot={l} compact /></Draggable>
                    </div>
                  ))}
                  {data && !here.length && <div className="rounded-xl border border-dashed bg-background/60 py-6 text-center text-xs text-muted-foreground">No lots here</div>}
                </DropZone>
              </section>
            )
          })}
        </div>
      </div>
      <DragOverlay dropAnimation={null}>
        {dragging && <div className="w-[210px] rotate-2 cursor-grabbing shadow-xl"><LotCard lot={dragging} compact /></div>}
      </DragOverlay>
      </DndContext>
      {moving && <MoveDialog lot={moving.lot} to={moving.to} toName={nameOf(moving.to)} fromName={nameOf(moving.lot.stage)} onClose={() => setMoving(null)} />}
      {data && data.dispatched.length > 0 && (
        <section id="dispatched" className={cn('rounded-2xl border bg-card shadow-xs transition', focus === 'dispatched' && 'border-emerald-200 bg-emerald-50/60 shadow-lg ring-2 ring-emerald-400')}>
          <header className="flex items-center gap-2 border-b px-5 py-3">
            <CheckCircle2 className="size-4 text-success" /><h2 className="text-sm font-semibold">Dispatched</h2>
            <span className="text-xs text-muted-foreground">last 7 days</span>
          </header>
          <div className="flex flex-wrap gap-2 p-3">
            {data.dispatched.map((d) => (
              <Link key={d.id} to={`/lots/${d.id}`} className="flex items-center gap-2.5 rounded-xl border px-3 py-2 text-sm transition hover:bg-muted/60">
                <Swatch colour={d.colour} />
                <span><span className="font-semibold">{d.lot_no}</span> <span className="text-muted-foreground">· {d.party} · {timeText(d.closed_at)}{d.redyes > 0 && ` · ${d.redyes} re-dye`}</span></span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
