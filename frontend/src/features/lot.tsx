import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, ArrowLeft, Check, MoveRight, RotateCcw, X } from 'lucide-react'
import { useNavigate, useParams } from 'react-router'

import { TimeBar } from '@/components/shared/time-bar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { colourOf, Swatch } from '@/features/lot-card'
import { api } from '@/lib/api'
import { hoursText, timeText, useStages } from '@/lib/hooks'
import { ROLE_ICON } from '@/lib/roles'
import type { LotDetail } from '@/lib/types'
import { cn } from '@/lib/utils'

const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

/** One lot's whole story: where it is now, then every stage with times, what was entered, and whether it was late. */
export function LotPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data: st } = useStages()
  const { data: lot } = useQuery({ queryKey: ['lot', id], queryFn: () => api.get<LotDetail>(`/api/lots/${id}`), refetchInterval: 10_000 })
  if (!lot || !st) return <div className="grid gap-4"><Skeleton className="h-24 rounded-2xl" /><Skeleton className="h-96 rounded-2xl" /></div>
  const current = st.stages.findIndex((s) => s.key === lot.stage)
  const finished = lot.stage === null
  const fieldsOf = (key: string) => st.stages.find((x) => x.key === key)?.fields ?? []
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-4">
          <span className="size-14 rounded-2xl shadow-inner ring-1 ring-black/10" style={{ background: `linear-gradient(135deg, rgb(255 255 255 / .2), transparent 60%), ${colourOf(lot.colour)}` }} />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{lot.lot_no}</h1>
              {finished ? <Badge className="bg-success text-white">Dispatched</Badge> : <Badge variant="secondary">{lot.stage_name}</Badge>}
              {lot.redyes > 0 && <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800"><RotateCcw />{lot.redyes} re-dye</Badge>}
            </div>
            <p className="text-sm text-muted-foreground">{lot.party} · {lot.fabric}</p>
          </div>
        </div>
        <Button variant="outline" onClick={() => navigate(-1)}><ArrowLeft />Back</Button>
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[['Colour', <span key="c" className="flex items-center gap-2"><Swatch colour={lot.colour} />{lot.colour}</span>],
          ['Grey weight', `${lot.grey_kg} kg${lot.rolls ? ` · ${lot.rolls} rolls` : ''}`],
          ['Came in', timeText(lot.created_at)],
          [finished ? 'Dispatched' : 'Due', finished ? timeText(lot.closed_at) : lot.due_date ? day(lot.due_date) : '—']].map(([k, v]) => (
          <div key={String(k)} className="rounded-xl border bg-card px-4 py-3 shadow-xs">
            <dt className="text-xs text-muted-foreground">{k}</dt><dd className="mt-1 font-medium">{v}</dd>
          </div>
        ))}
      </dl>

      <ol className="flex overflow-x-auto rounded-2xl border bg-card p-4 shadow-xs">
        {st.stages.map((s, i) => {
          const state = finished || i < current ? 'done' : i === current ? 'now' : 'next'
          const Icon = ROLE_ICON[s.role]
          return (
            <li key={s.key} className="flex min-w-28 flex-1 flex-col items-center gap-2 text-center">
              <div className="flex w-full items-center">
                <span className={cn('h-0.5 flex-1', i === 0 ? 'invisible' : state === 'next' ? 'bg-border' : 'bg-primary')} />
                <span className={cn('grid size-9 place-items-center rounded-full ring-1',
                  state === 'done' && 'bg-primary text-primary-foreground ring-primary',
                  state === 'now' && 'bg-accent text-primary ring-2 ring-primary',
                  state === 'next' && 'bg-muted text-muted-foreground ring-border')}>
                  {state === 'done' ? <Check className="size-4" /> : <Icon className="size-4" />}
                </span>
                <span className={cn('h-0.5 flex-1', i === st.stages.length - 1 ? 'invisible' : state === 'done' && (finished || i + 1 <= current) ? 'bg-primary' : 'bg-border')} />
              </div>
              <span className={cn('px-1 text-xs', state === 'now' ? 'font-semibold text-primary' : 'text-muted-foreground')}>{s.name}</span>
            </li>
          )
        })}
      </ol>

      <section className="rounded-2xl border bg-card shadow-xs">
        <header className="border-b px-5 py-3.5"><h2 className="text-sm font-semibold">Timeline</h2></header>
        <ol className="relative px-5 py-2">
          {lot.steps.map((s, i) => {
            const open = !s.finished_at
            const failed = s.result === 'fail'
            const moved = s.result === 'moved'
            const fields = fieldsOf(s.stage).filter((f) => s.data[f.key] && f.key !== 'result')
            return (
              <li key={s.id} className="relative grid grid-cols-[2.25rem_1fr] gap-3 py-3">
                {i < lot.steps.length - 1 && <span className="absolute top-12 bottom-0 left-[1.06rem] w-px bg-border" />}
                <span className={cn('z-10 grid size-9 place-items-center rounded-full ring-4 ring-card',
                  failed ? 'bg-destructive text-white' : moved ? 'bg-primary text-primary-foreground' : open ? 'bg-accent text-primary ring-2 ring-primary' : 'bg-success text-white')}>
                  {failed ? <X className="size-4" /> : moved ? <MoveRight className="size-4" /> : open ? (() => { const I = ROLE_ICON[st.stages.find((x) => x.key === s.stage)!.role]; return <I className="size-4" /> })() : <Check className="size-4" />}
                </span>
                <div className="grid min-w-0 gap-2 sm:grid-cols-[1fr_15rem] sm:gap-6">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 font-medium">
                      {s.stage_name}
                      {failed && <Badge variant="destructive">Failed QC</Badge>}
                      {moved && <Badge variant="outline" className="border-primary/30 bg-accent text-accent-foreground"><MoveRight />Moved by manager</Badge>}
                      {open && <Badge variant="secondary">{s.started_at ? 'In progress' : 'Waiting'}</Badge>}
                      {s.late && <Badge variant="destructive"><AlertTriangle />Late</Badge>}
                    </div>
                    <div className="mt-0.5 text-sm text-muted-foreground">
                      Reached {timeText(s.entered_at)}
                      {s.started_at && <> · started {timeText(s.started_at)}</>}
                      {s.finished_at && <> · {moved ? 'moved on' : 'done'} {timeText(s.finished_at)}</>}
                    </div>
                    {(fields.length > 0 || failed) && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {fields.map((f) => (
                          <span key={f.key} className="rounded-md bg-muted px-2 py-1 text-xs"><span className="text-muted-foreground">{f.label}:</span> {s.data[f.key]}</span>
                        ))}
                      </div>
                    )}
                    {s.note && <p className="mt-2 text-sm text-muted-foreground italic">“{s.note}”</p>}
                  </div>
                  <div className="self-center">
                    <TimeBar hours={s.hours} target={s.target_hours} />
                    {s.wait_hours > 0 && <div className="mt-1 text-xs text-muted-foreground">waited {hoursText(s.wait_hours)} before start</div>}
                  </div>
                </div>
              </li>
            )
          })}
        </ol>
      </section>
    </div>
  )
}
