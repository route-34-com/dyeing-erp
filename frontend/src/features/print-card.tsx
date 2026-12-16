import { useQuery } from '@tanstack/react-query'
import { Navigate, useParams } from 'react-router'

import { box, Desk, Sheet } from '@/components/shared/paper'
import { Loading } from '@/components/ui/spinner'
import { JobCard } from '@/features/job-card'
import { api } from '@/lib/api'
import { hoursText, timeText, useStages } from '@/lib/hooks'
import { useMeQuery } from '@/lib/me'
import { fullDay, kgText, litresText, rollsText } from '@/lib/records'
import type { LotDetail, Step } from '@/lib/types'

const weightOf = ({ data }: Step) => [data.loading_kg ?? data.dry_kg ?? data.packed_kg].filter(Boolean).map((v) => `${v} kg`).concat(data.bundles ? `${data.bundles} bundles` : []).join(' · ')

/** Two A4 sheets for the floor: the lot card that travels with the fabric, and the job card for the dyeing machine. */
export function PrintCardPage() {
  const { id } = useParams()
  const { data: me, isLoading } = useMeQuery()
  const { data: st } = useStages()
  const { data: lot } = useQuery({ queryKey: ['lot', id], queryFn: () => api.get<LotDetail>(`/api/lots/${id}`), enabled: !!me })
  if (!isLoading && !me) return <Navigate to="/" replace />
  if (!lot || !st) return <Loading className="min-h-svh" />
  const stages = st.stages.filter((s) => s.key !== 'cropping' || lot.cropping)
  const doneAt = (key: string) => [...lot.steps].reverse().find((s) => s.stage === key && s.finished_at && s.result !== 'fail')
  const dyed = [...lot.steps].reverse().find((s) => s.stage === 'dyeing')
  const total = dyed?.started_at && dyed.finished_at ? hoursText((Date.parse(dyed.finished_at) - Date.parse(dyed.started_at)) / 3_600_000) : ''
  const main: [string, unknown][] = [['Company name', lot.party], ['Order name', lot.order_name], ['Order no.', lot.order_no], ['Date', fullDay(lot.created_at)],
    ['Colour', lot.colour], ['Weight', kgText(lot.grey_kg)], ['Size', lot.size], ['Machine no.', lot.machine]]
  return (
    <Desk>
      <Sheet title="Lot card" number={lot.lot_no} facts={[...main, ['Product', lot.fabric], ['GSM', lot.gsm], ['No. of rolls', lot.rolls], ['Finishing', lot.finish],
        ['Grey lot no.', lot.grey_lot_no], ['Party DC no.', lot.party_dc_no], ['Weaving', lot.supplier], ['Packing', lot.packing],
        ['Delivery date', fullDay(lot.due_date)], ['Balance in grey lot', lot.balance_kg ? `${kgText(lot.balance_kg)} · ${rollsText(lot.balance_rolls ?? 0)}` : 'Completed']]}>
        <table className="w-full min-w-[34rem] border-collapse text-sm">
          <thead><tr className="text-left">{['Stage', 'Done at', 'Weight / bundles', 'Operator', 'Sign'].map((h) => <th key={h} className={box}>{h}</th>)}</tr></thead>
          <tbody>{stages.map((s) => {
            const done = doneAt(s.key)
            return <tr key={s.key} className="h-11"><td className={`${box} font-semibold`}>{s.name}</td><td className={box}>{done && timeText(done.finished_at)}</td><td className={box}>{done && weightOf(done)}</td><td className={box}>{done?.data.operator ?? done?.finished_by}</td><td className={box} /></tr>
          })}</tbody>
        </table>
        <p className="mt-4 text-sm font-semibold">Remarks</p><div className="mt-1 h-20 border border-foreground/40" />
      </Sheet>
      {lot.job.length > 0 && (
        <Sheet title={`${lot.job_type} job card`} number={String(dyed?.job_no ?? lot.lot_no)} facts={[...main, ['Lot no.', lot.lot_no], ['Recipe', lot.recipe_code], ['Water, each bath', lot.litres ? litresText(lot.litres) : ''], ['Water, all baths', lot.total_litres ? litresText(lot.total_litres) : ''], ['Fresh / re-process', lot.redyes ? `Re-process ${lot.redyes}` : 'Fresh'], ['No. of rolls', lot.rolls], ['Grey lot no.', lot.grey_lot_no]]}>
          <JobCard baths={lot.job} className="border border-foreground/40" />
          {['Reactive', 'Vat'].includes(lot.job_type) && <Additions lot={lot} stepId={dyed?.id} />}
          <dl className="mt-4 grid grid-cols-3 text-sm">{[['Loading time', dyed?.started_at], ['Unloading time', dyed?.finished_at], ['Total hrs', null]].map(([k, at]) => <div key={k} className={`${box} -ml-px`}><dt className="text-[10px] text-black/60 uppercase">{k}</dt><dd className="min-h-5 font-semibold">{k === 'Total hrs' ? total : at && timeText(at)}</dd></div>)}</dl>
          <div className="mt-12 flex justify-between text-sm"><span>M/C operator{dyed?.data.operator && `: ${dyed.data.operator}`}</span><span>Shift supervisor</span><span>Master</span></div>
        </Sheet>
      )}
    </Desk>
  )
}

/** The card's own table for the shade check: what was recorded for this dyeing, then empty rows to fill by hand. */
function Additions({ lot, stepId }: { lot: LotDetail; stepId?: number }) {
  const done = lot.checks.filter((c) => c.step_id === stepId)
  const lines = done.flatMap((c) => (c.additions.length ? c.additions.map((a) => [timeText(c.at), a.name, [a.percent && `${a.percent} %`, `${a.grams} g`].filter(Boolean).join(' · '), c.by_name])
    : [[timeText(c.at), c.matches ? 'Shade matches' : c.note, '', c.by_name]]))
  const empty = Array.from({ length: Math.max(0, 4 - lines.length) }, () => ['', '', '', ''])
  return (
    <section className="mt-4 break-inside-avoid">
      <p className="mb-1 text-sm font-semibold">Shade check and additions <span className="font-normal text-black/60">45 minutes after salt and soda</span></p>
      <table className="w-full border-collapse text-sm">
        <thead><tr className="text-left">{['Time', 'Addition (dye / chemical)', 'Quantity', 'Sign'].map((h) => <th key={h} className={box}>{h}</th>)}</tr></thead>
        <tbody>{[...lines, ...empty].map((row, i) => <tr key={i} className="h-8">{row.map((v, n) => <td key={n} className={box}>{v}</td>)}</tr>)}</tbody>
      </table>
    </section>
  )
}
