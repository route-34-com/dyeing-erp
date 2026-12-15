import { useQuery } from '@tanstack/react-query'
import { Navigate, useParams } from 'react-router'

import { box, Desk, Sheet } from '@/components/shared/paper'
import { Loading } from '@/components/ui/spinner'
import { JobCard } from '@/features/job-card'
import { api } from '@/lib/api'
import { timeText, useStages } from '@/lib/hooks'
import { useMeQuery } from '@/lib/me'
import { fullDay, kgText, rollsText } from '@/lib/records'
import type { LotDetail, Step } from '@/lib/types'

const weightOf = ({ data }: Step) => [data.loading_kg ?? data.dry_kg ?? data.packed_kg].filter(Boolean).map((v) => `${v} kg`).concat(data.pieces ? `${data.pieces} pcs` : []).join(' · ')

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
  const main: [string, unknown][] = [['Company name', lot.party], ['Order name', lot.order_name], ['Order no.', lot.order_no], ['Date', fullDay(lot.created_at)],
    ['Colour', lot.colour], ['Weight', kgText(lot.grey_kg)], ['Size', lot.size], ['Machine no.', lot.machine]]
  return (
    <Desk>
      <Sheet title={`${lot.card ?? ''} lot card`} number={lot.lot_no} facts={[...main, ['Product', lot.fabric], ['GSM', lot.gsm], ['No. of rolls', lot.rolls], ['Cropping', lot.cropping ? 'Yes' : 'No'],
        ['Grey lot no.', lot.grey_lot_no], ['Party DC no.', lot.party_dc_no], ['Weaving', lot.supplier], ['Packing', lot.packing],
        ['Delivery date', fullDay(lot.due_date)], ['Balance in grey lot', lot.balance_kg ? `${kgText(lot.balance_kg)} · ${rollsText(lot.balance_rolls ?? 0)}` : 'Completed']]}>
        <p className="mb-4 min-h-12 border border-foreground/40 px-2 py-1.5 text-sm"><b>Rolls taken:</b> {lot.roll_list}</p>
        <table className="w-full min-w-[34rem] border-collapse text-sm">
          <thead><tr className="text-left">{['Stage', 'Done at', 'Weight / pieces', 'Operator', 'Sign'].map((h) => <th key={h} className={box}>{h}</th>)}</tr></thead>
          <tbody>{stages.map((s) => {
            const done = doneAt(s.key)
            return <tr key={s.key} className="h-11"><td className={`${box} font-semibold`}>{s.name}</td><td className={box}>{done && timeText(done.finished_at)}</td><td className={box}>{done && weightOf(done)}</td><td className={box}>{done?.data.operator ?? done?.finished_by}</td><td className={box} /></tr>
          })}</tbody>
        </table>
        <p className="mt-4 text-sm font-semibold">Remarks</p><div className="mt-1 h-20 border border-foreground/40" />
      </Sheet>
      {lot.job.length > 0 && (
        <Sheet title={`${lot.card} job card`} number={lot.lot_no} facts={[...main, ['Recipe', lot.recipe_code], ['Total water', lot.litres ? `${lot.litres} litres` : ''], ['No. of rolls', lot.rolls], ['Grey lot no.', lot.grey_lot_no]]}>
          <JobCard baths={lot.job} className="border border-foreground/40" />
          <dl className="mt-4 grid grid-cols-2 text-sm">{[['Loading time', dyed?.started_at], ['Unloading time', dyed?.finished_at]].map(([k, at]) => <div key={k} className={`${box} -ml-px`}><dt className="text-[10px] text-black/60 uppercase">{k}</dt><dd className="min-h-5 font-semibold">{at && timeText(at)}</dd></div>)}</dl>
          <div className="mt-12 flex justify-between text-sm"><span>M/C operator{dyed?.data.operator && `: ${dyed.data.operator}`}</span><span>Shift supervisor</span><span>Master</span></div>
        </Sheet>
      )}
    </Desk>
  )
}
