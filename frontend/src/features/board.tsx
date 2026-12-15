import { DndContext, type DragEndEvent, DragOverlay, type DragStartEvent } from '@dnd-kit/core'
import { useQuery } from '@tanstack/react-query'
import { Columns3, Download, List, X } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'

import { Draggable, DropZone, useDragSensors } from '@/components/shared/dnd'
import { Page } from '@/components/shared/page'
import { Stat } from '@/components/shared/stat'
import { TimeBar } from '@/components/shared/time-bar'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { BoardFilters, type BoardFilter, NO_FILTER, passes } from '@/features/board-filters'
import { MoveDialog } from '@/features/forms'
import { LatePill, LotCard, RedyePill, StatePill, Swatch } from '@/features/lot-card'
import { api } from '@/lib/api'
import { downloadCsv } from '@/lib/csv'
import { timeText, useStages } from '@/lib/hooks'
import type { Board, OpenLot, Stage } from '@/lib/types'
import { cn } from '@/lib/utils'

type Focus = 'late' | 'redye' | 'dispatched' | null
type View = 'board' | 'list'
const VIEW_KEY = 'dye.board.view'

const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

/** Manager's floor board: every batch where it is right now, as stage columns or one list. */
export function BoardPage() {
  const { data: st } = useStages()
  const { data } = useQuery({ queryKey: ['board'], queryFn: () => api.get<Board>('/api/board'), refetchInterval: 10_000 })
  const lots = data?.lots ?? []
  const late = lots.filter((l) => l.late).length
  const redyes = lots.filter((l) => l.redyes > 0).length
  const [view, setViewState] = useState<View>(() => (localStorage.getItem(VIEW_KEY) as View) || 'board')
  const setView = (v: View) => { setViewState(v); localStorage.setItem(VIEW_KEY, v) }
  const [focus, setFocus] = useState<Focus>(null)
  const pick = (f: Exclude<Focus, null>) => {
    setFocus((cur) => (cur === f ? null : f))
    if (f === 'dispatched') setTimeout(() => document.getElementById('dispatched')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
  }
  const [filter, setFilter] = useState<BoardFilter>(NO_FILTER)
  const stages = (st?.stages ?? []).filter((s) => !filter.team || s.role === filter.team)
  const matches = (l: OpenLot) => (focus === 'late' ? l.late : focus === 'redye' ? l.redyes > 0 : true)
  const shown = lots.filter((l) => passes(l, filter) && stages.some((s) => s.key === l.stage))
  const teams = [...new Map((st?.stages ?? []).map((s) => [s.role, st!.roles[s.role]]))] as [Stage['role'], string][]
  const filtered = Object.values(filter).some(Boolean)

  return (
    <Page title="Floor board" description="Where every batch is right now. Updates every 10 seconds."
      actions={<>
        <Button variant="outline" disabled={!data} onClick={() => downloadCsv('batches-on-floor', [
          ['Batch', 'Customer', 'Fabric', 'Colour', 'Grey kg', 'Stage', 'Status', 'Hours at stage', 'Target hours', 'Late', 'Re-dyes', 'Due'],
          ...shown.map((l) => [l.lot_no, l.party, l.fabric, l.colour, l.grey_kg, st?.stages.find((s) => s.key === l.stage)?.name,
            l.started_at ? 'In progress' : 'Waiting', l.hours, l.target_hours, l.late ? 'Yes' : 'No', l.redyes, l.due_date ?? '']),
        ])}><Download />Export CSV</Button>
        <Tabs value={view} onValueChange={(v) => setView(v as View)}>
          <TabsList>
            <TabsTrigger value="board"><Columns3 />Board</TabsTrigger>
            <TabsTrigger value="list"><List />List</TabsTrigger>
          </TabsList>
        </Tabs>
      </>}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="On the floor" value={data ? lots.length : '–'} active={focus === null && !!data} onClick={() => setFocus(null)} />
        <Stat label="Past target time" value={data ? late : '–'} tone={late ? 'danger' : 'default'} active={focus === 'late'} onClick={() => pick('late')} />
        <Stat label="Re-dyeing" value={data ? redyes : '–'} tone={redyes ? 'warning' : 'default'} active={focus === 'redye'} onClick={() => pick('redye')} />
        <Stat label="Delivered" hint="Last 7 days" value={data ? data.dispatched.length : '–'} tone="success" active={focus === 'dispatched'} onClick={() => pick('dispatched')} />
      </div>
      <BoardFilters value={filter} onChange={setFilter} lots={lots} teams={teams} />
      {(filtered || (focus && focus !== 'dispatched')) && (
        <div className="-mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>Showing <b className="text-foreground">{(focus && focus !== 'dispatched' ? shown.filter(matches) : shown).length}</b> of {lots.length} lots
            {focus === 'late' && ' past their target time'}{focus === 'redye' && ' being re-dyed'}.</span>
          {focus && focus !== 'dispatched' && <Button variant="ghost" size="sm" onClick={() => setFocus(null)}><X />Show all</Button>}
        </div>
      )}
      {view === 'board'
        ? <BoardColumns stages={stages} lots={shown} loading={!data} focus={focus} matches={matches} />
        : <LotList stages={st?.stages ?? []} lots={focus && focus !== 'dispatched' ? shown.filter(matches) : shown} loading={!data} />}
      {data && data.dispatched.length > 0 && (
        <section id="dispatched" className={cn('rounded-xl border bg-card transition', focus === 'dispatched' && 'border-success ring-2 ring-success/30')}>
          <header className="flex items-baseline gap-2 border-b px-4 py-3">
            <h2 className="text-sm font-semibold">Delivered</h2>
            <span className="text-xs text-muted-foreground">last 7 days</span>
          </header>
          <div className="flex flex-wrap gap-2 p-3">
            {data.dispatched.map((d) => (
              <Link key={d.id} to={`/lots/${d.id}`} className="flex items-center gap-2.5 rounded-lg border bg-card px-3 py-2 text-sm shadow-xs transition duration-150 hover:-translate-y-0.5 hover:shadow-md">
                <Swatch colour={d.colour} />
                <span><span className="font-semibold">{d.lot_no}</span> <span className="text-muted-foreground">· {d.party} · {timeText(d.closed_at)}{d.redyes > 0 && ` · ${d.redyes} re-dye`}</span></span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </Page>
  )
}

function BoardColumns({ stages, lots, loading, focus, matches }: {
  stages: Stage[]; lots: OpenLot[]; loading: boolean; focus: Focus; matches: (l: OpenLot) => boolean
}) {
  const { data: st } = useStages()
  const sensors = useDragSensors()
  const [dragging, setDragging] = useState<OpenLot | null>(null)
  const [moving, setMoving] = useState<{ lot: OpenLot; to: string } | null>(null)
  const nameOf = (key: string) => st?.stages.find((s) => s.key === key)?.name ?? key
  const highlighting = focus === 'late' || focus === 'redye'
  const onStart = (e: DragStartEvent) => setDragging(lots.find((l) => String(l.id) === String(e.active.id)) ?? null)
  const onEnd = (e: DragEndEvent) => {
    setDragging(null)
    const lot = lots.find((l) => String(l.id) === String(e.active.id))
    const to = e.over ? String(e.over.id) : null
    if (lot && to && to !== lot.stage) setMoving({ lot, to })
  }
  return (
    <>
      <p className="-mt-2 text-xs text-muted-foreground">Drag a card to another stage to move it there.</p>
      <DndContext sensors={sensors} onDragStart={onStart} onDragEnd={onEnd} onDragCancel={() => setDragging(null)}>
        <div className="-mx-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          <div className="grid gap-3" style={{ gridTemplateColumns: stages.length > 2 ? `repeat(${stages.length}, minmax(11.5rem, 1fr))` : `repeat(${stages.length || 1}, minmax(11.5rem, 26rem))`, minWidth: stages.length > 2 ? `${stages.length * 12}rem` : undefined }}>
            {stages.map((s) => {
              const here = lots.filter((l) => l.stage === s.key)
              const lateHere = here.filter((l) => l.late).length
              return (
                <section key={s.key} className={cn('flex min-w-0 flex-col rounded-xl border bg-muted/50 transition', highlighting && !here.some(matches) && 'opacity-50')}>
                  <Link to={`/people/${s.role}`} title={`Open ${st?.roles[s.role] ?? ''} list`} className="flex items-start gap-2.5 rounded-t-xl px-3 pt-3 pb-2.5 transition hover:bg-muted">
                    <span className="grid size-6 shrink-0 place-items-center rounded-md bg-foreground text-xs font-semibold text-background tabular-nums">{s.position}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{s.name}</span>
                      <span className="block text-xs text-muted-foreground">Target {s.target_hours} h{lateHere > 0 && <span className="font-medium text-destructive"> · {lateHere} late</span>}</span>
                    </span>
                    <span className="rounded-md bg-card px-2 py-0.5 text-xs font-semibold tabular-nums ring-1 ring-border">{here.length}</span>
                  </Link>
                  <DropZone id={s.key} className="grid flex-1 content-start gap-2 rounded-b-xl px-2 pb-2">
                    {loading && <Skeleton className="h-32 rounded-lg" />}
                    {here.map((l) => (
                      <div key={l.id} className={cn('rounded-lg transition', highlighting && (matches(l) ? cn('ring-2 ring-offset-2 ring-offset-muted', focus === 'late' ? 'ring-destructive' : 'ring-warning') : 'opacity-30'))}>
                        <Draggable id={String(l.id)}><LotCard lot={l} compact /></Draggable>
                      </div>
                    ))}
                    {!loading && !here.length && <div className="rounded-lg border border-dashed py-6 text-center text-xs text-muted-foreground">No batches here</div>}
                  </DropZone>
                </section>
              )
            })}
          </div>
        </div>
        <DragOverlay dropAnimation={null}>
          {dragging && <div className="w-[220px] rotate-1 cursor-grabbing shadow-xl"><LotCard lot={dragging} compact /></div>}
        </DragOverlay>
      </DndContext>
      {moving && <MoveDialog lot={moving.lot} to={moving.to} toName={nameOf(moving.to)} fromName={nameOf(moving.lot.stage)} onClose={() => setMoving(null)} />}
    </>
  )
}

function LotList({ stages, lots, loading }: { stages: Stage[]; lots: OpenLot[]; loading: boolean }) {
  const navigate = useNavigate()
  const order = (l: OpenLot) => stages.find((s) => s.key === l.stage)?.position ?? 99
  const rows = [...lots].sort((a, b) => Number(b.late) - Number(a.late) || order(a) - order(b) || b.hours / b.target_hours - a.hours / a.target_hours)
  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-xs transition-shadow duration-150 hover:shadow-md">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/50 hover:bg-muted/50">
            <TableHead className="pl-4">Batch</TableHead>
            <TableHead>Customer</TableHead>
            <TableHead>Colour</TableHead>
            <TableHead className="text-right">Grey kg</TableHead>
            <TableHead>Stage</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="w-52">Time at stage</TableHead>
            <TableHead className="pr-4">Due</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading && <TableRow><TableCell colSpan={8}><Skeleton className="h-24" /></TableCell></TableRow>}
          {rows.map((l) => (
            <TableRow key={l.id} onClick={() => navigate(`/lots/${l.id}`)} className={cn('cursor-pointer', l.late && 'bg-destructive/[0.04] hover:bg-destructive/[0.07]')}>
              <TableCell className={cn('pl-4 font-semibold', l.late && 'border-l-3 border-l-destructive pl-3.5')}>{l.lot_no}</TableCell>
              <TableCell>{l.party}<div className="text-xs text-muted-foreground">{l.fabric}</div></TableCell>
              <TableCell><span className="flex items-center gap-2"><Swatch colour={l.colour} />{l.colour}</span></TableCell>
              <TableCell className="text-right tabular-nums">{l.grey_kg}</TableCell>
              <TableCell><span className="text-muted-foreground tabular-nums">{order(l)}.</span> {stages.find((s) => s.key === l.stage)?.name}</TableCell>
              <TableCell><span className="flex flex-wrap gap-1"><StatePill started={!!l.started_at} />{l.late && <LatePill />}{l.redyes > 0 && <RedyePill count={l.redyes} />}</span></TableCell>
              <TableCell><TimeBar hours={l.hours} target={l.target_hours} compact /></TableCell>
              <TableCell className="pr-4 whitespace-nowrap">{l.due_date ? day(l.due_date) : <span className="text-muted-foreground">—</span>}</TableCell>
            </TableRow>
          ))}
          {!loading && !rows.length && <TableRow><TableCell colSpan={8} className="py-10 text-center text-muted-foreground">No batches match.</TableCell></TableRow>}
        </TableBody>
      </Table>
    </div>
  )
}
