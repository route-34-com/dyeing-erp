import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowLeft, Check, CircleDot, MoveRight, Pencil, Printer, Truck, X } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'

import { TimeBar } from '@/components/shared/time-bar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Loading, Spinner } from '@/components/ui/spinner'
import { JobCard } from '@/features/job-card'
import { colourOf, RedyePill, Swatch } from '@/features/lot-card'
import { ShadeChecks } from '@/features/shade-check'
import { api } from '@/lib/api'
import { hoursText, timeText, useStages } from '@/lib/hooks'
import { can, useMe } from '@/lib/me'
import { litresText } from '@/lib/records'
import { ROLE_ICON } from '@/lib/roles'
import type { LotDetail } from '@/lib/types'
import { cn } from '@/lib/utils'

const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

/** One batch's whole story: where it is now, then every stage with times, what was entered, and whether it was late. */
export function LotPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const me = useMe()
  const { data: st } = useStages()
  const { data: lot } = useQuery({ queryKey: ['lot', id], queryFn: () => api.get<LotDetail>(`/api/lots/${id}`), refetchInterval: 10_000 })
  if (!lot || !st) return <Loading className="min-h-[60vh]" label="Loading batch…" />
  const stages = st.stages.filter((s) => s.key !== 'cropping' || lot.cropping || lot.steps.some((x) => x.stage === 'cropping'))
  const current = stages.findIndex((s) => s.key === lot.stage)
  const finished = lot.stage === null
  const jobNo = [...lot.steps].reverse().find((s) => s.job_no)?.job_no
  const labelOf = (stage: string, key: string) => st.stages.find((x) => x.key === stage)?.fields.find((f) => f.key === key)?.label ?? key.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
  const iconOf = (stage: string) => { const role = st.stages.find((x) => x.key === stage)?.role; return role ? ROLE_ICON[role] : CircleDot }
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-4">
          <span className="size-12 shrink-0 rounded-lg ring-1 ring-black/15 ring-inset" style={{ background: colourOf(lot.colour) }} />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{lot.lot_no}</h1>
              {finished ? <Badge className="bg-success text-white">Delivered</Badge> : <Badge variant="secondary">{lot.stage_name}</Badge>}
              {lot.redyes > 0 && <RedyePill count={lot.redyes} />}
            </div>
            <p className="text-sm text-muted-foreground">{lot.party} · {lot.fabric}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {lot.dc_no && <Button nativeButton={false} render={<Link to={`/lots/${lot.id}/challan`} />}><Truck />Delivery challan</Button>}
          {lot.job.length > 0 && <Button variant="outline" nativeButton={false} render={<Link to={`/lots/${lot.id}/print`} />}><Printer />Print lot and job card</Button>}
          <Button variant="outline" onClick={() => navigate(-1)}><ArrowLeft />Back</Button>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border shadow-xs sm:grid-cols-4">
        {[['Colour', <span key="c" className="flex items-center gap-2"><Swatch colour={lot.colour} />{lot.colour}</span>],
          ['Grey weight', `${lot.grey_kg} kg${lot.rolls ? ` · ${lot.rolls} rolls` : ''}`],
          ['Planned', timeText(lot.created_at)],
          [finished ? 'Delivered' : 'Due', finished ? timeText(lot.closed_at) : lot.due_date ? day(lot.due_date) : '—'],
          ...(lot.order_no ? [['Order', lot.order_no], ['Grey lot', lot.grey_lot_no], ['Machine', `${lot.machine ?? '—'}${lot.job_type ? ` · ${lot.job_type}` : ''}`], ['Recipe', lot.recipe_code],
            ['Order name', lot.order_name ?? '—'], ['Size and GSM', [lot.size, lot.gsm && `${lot.gsm} GSM`].filter(Boolean).join(' · ') || '—'], ['Weaving', lot.supplier ?? '—'], ['Party DC', lot.party_dc_no],
            ['Finishing', lot.finish], ['Water, all baths', lot.total_litres ? litresText(lot.total_litres) : '—'], ['Job card no.', jobNo ?? '—'], ['Delivery challan', lot.dc_no ?? '—']] : [])].map(([k, v]) => (
          <div key={String(k)} className="bg-card px-4 py-3">
            <dt className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{k}</dt><dd className="mt-1 font-medium">{v}</dd>
          </div>
        ))}
      </dl>

      <ol className="flex overflow-x-auto rounded-xl border bg-card p-4 shadow-xs transition-shadow duration-150 hover:shadow-md">
        {stages.map((s, i) => {
          const state = finished || i < current ? 'done' : i === current ? 'now' : 'next'
          const Icon = ROLE_ICON[s.role]
          return (
            <li key={s.key} className="flex min-w-28 flex-1 flex-col items-center gap-2 text-center">
              <div className="flex w-full items-center">
                <span className={cn('h-0.5 flex-1', i === 0 ? 'invisible' : state === 'next' ? 'bg-border' : 'bg-primary')} />
                <span className={cn('grid size-9 place-items-center rounded-full ring-1',
                  state === 'done' && 'bg-primary text-primary-foreground ring-primary',
                  state === 'now' && 'bg-card text-foreground ring-2 ring-foreground',
                  state === 'next' && 'bg-muted text-muted-foreground ring-border')}>
                  {state === 'done' ? <Check className="size-4" /> : <Icon className="size-4" />}
                </span>
                <span className={cn('h-0.5 flex-1', i === stages.length - 1 ? 'invisible' : state === 'done' && (finished || i + 1 <= current) ? 'bg-primary' : 'bg-border')} />
              </div>
              <span className={cn('px-1 text-xs', state === 'now' ? 'font-semibold text-foreground' : 'text-muted-foreground')}>{s.name}</span>
            </li>
          )
        })}
      </ol>

      {lot.job.length > 0 && <JobSection key={lot.id} lot={lot} />}

      {(lot.checks.length > 0 || (lot.stage === 'dyeing' && can(me, 'lots.create'))) && <ShadeChecks lot={lot} canAdd={lot.stage === 'dyeing' && can(me, 'lots.create')} />}

      <section className="rounded-xl border bg-card shadow-xs transition-shadow duration-150 hover:shadow-md">
        <header className="border-b px-5 py-3"><h2 className="text-sm font-semibold">Timeline</h2></header>
        <ol className="relative px-5 py-2">
          {lot.steps.map((s, i) => {
            const open = !s.finished_at
            const failed = s.result === 'fail'
            const moved = s.result === 'moved'
            const fields = Object.entries(s.data).filter(([key, v]) => v && key !== 'result' || v === 'Pass')
            return (
              <li key={s.id} className="relative grid grid-cols-[2.25rem_1fr] gap-3 py-3">
                {i < lot.steps.length - 1 && <span className="absolute top-12 bottom-0 left-[1.06rem] w-px bg-border" />}
                <span className={cn('z-10 grid size-9 place-items-center rounded-full ring-4 ring-card',
                  failed ? 'bg-destructive text-white' : moved ? 'bg-primary text-primary-foreground' : open ? 'bg-card text-foreground ring-2 ring-foreground' : 'bg-success text-white')}>
                  {failed ? <X className="size-4" /> : moved ? <MoveRight className="size-4" /> : open ? (() => { const I = iconOf(s.stage); return <I className="size-4" /> })() : <Check className="size-4" />}
                </span>
                <div className="grid min-w-0 gap-2 sm:grid-cols-[1fr_15rem] sm:gap-6">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 font-medium">
                      {s.stage_name}{s.job_no && <span className="text-sm font-normal text-muted-foreground">job card {s.job_no}</span>}
                      {failed && <Badge variant="destructive">Failed</Badge>}
                      {moved && <Badge variant="outline"><MoveRight />Moved by manager</Badge>}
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
                        {fields.map(([key, v]) => (
                          <span key={key} className="rounded-md bg-muted px-2 py-1 text-xs"><span className="text-muted-foreground">{labelOf(s.stage, key)}:</span> {v}</span>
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

/** The weights for this batch; dyeing and the manager can correct grams until dyeing is done. */
function JobSection({ lot }: { lot: LotDetail }) {
  const me = useMe()
  const qc = useQueryClient()
  const [grams, setGrams] = useState<string[][] | null>(null)
  const save = useMutation({
    mutationFn: () => api.put(`/api/lots/${lot.id}/job`, { grams }),
    onSuccess: () => { toast.success('Job card saved'); setGrams(null); qc.invalidateQueries() },
    onError: (e: Error) => toast.error(e.message),
  })
  const mayEdit = lot.stage === 'dyeing' && (me?.role === 'dyeing' || me?.role === 'manager')
  return (
    <section className="overflow-hidden rounded-xl border bg-card shadow-xs transition-shadow duration-150 hover:shadow-md">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3">
        <h2 className="text-sm font-semibold">{lot.job_type} job card</h2>
        {mayEdit && (grams
          ? <span className="flex gap-2"><Button variant="outline" size="sm" onClick={() => setGrams(null)}>Cancel</Button><Button size="sm" disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending && <Spinner />}Save weights</Button></span>
          : <Button variant="outline" size="sm" onClick={() => setGrams(lot.job.map((b) => b.lines.map((l) => String(l.grams ?? ''))))}><Pencil />Correct weights</Button>)}
      </header>
      <JobCard baths={lot.job} grams={grams ?? undefined} onGrams={grams ? setGrams : undefined} className="px-2" />
    </section>
  )
}
