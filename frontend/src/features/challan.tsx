import { useQuery } from '@tanstack/react-query'
import { Navigate, useParams } from 'react-router'

import { box, Desk, Sheet } from '@/components/shared/paper'
import { Loading } from '@/components/ui/spinner'
import { api } from '@/lib/api'
import { useMeQuery } from '@/lib/me'
import { fullDay } from '@/lib/records'
import type { LotDetail } from '@/lib/types'

/** The delivery challan printed when packing is done: laid out like the company's invoice, without prices. */
export function ChallanPage() {
  const { id } = useParams()
  const { data: me, isLoading } = useMeQuery()
  const { data: lot } = useQuery({ queryKey: ['lot', id], queryFn: () => api.get<LotDetail>(`/api/lots/${id}`), enabled: !!me })
  if (!isLoading && !me) return <Navigate to="/" replace />
  if (!lot) return <Loading className="min-h-svh" />
  if (!lot.dc_no) return <Navigate to={`/lots/${lot.id}`} replace />
  const packed = [...lot.steps].reverse().find((s) => s.stage === 'packing' && s.finished_at)?.data ?? {}
  const vehicle = packed.vehicle ?? [...lot.steps].reverse().find((s) => s.stage === 'dispatch')?.data.vehicle
  const work = [lot.job_type === 'White' ? 'Bleached white' : ['Reactive', 'Vat'].includes(lot.job_type) ? `${lot.job_type} dyed` : lot.job_type, lot.finish !== 'Packing' && lot.finish.toLowerCase()].filter(Boolean).join(', ')
  const heads: [string, string][] = [['S.no', 'w-12'], ['Product', ''], ['Size', 'w-24'], ['Shade', 'w-32'], ['Rolls', 'w-16 text-right'], ['Bundles', 'w-20 text-right'], ['Weight (kg)', 'w-28 text-right']]
  return (
    <Desk>
      <Sheet title="Delivery challan" number={lot.dc_no} facts={[['Date', fullDay(lot.closed_at)], ['Lot no.', lot.lot_no], ['Order no.', lot.order_no], ['Your DC no.', lot.party_dc_no],
        ['Order name', lot.order_name], ['Grey lot no.', lot.grey_lot_no], ['Grey weight', `${lot.grey_kg} kg`], ['Vehicle no.', vehicle]]}>
        <section className={`${box} mb-4 text-sm`}>
          <p className="text-[10px] tracking-wide text-black/60 uppercase">Deliver to</p>
          <p className="text-base font-bold">{lot.party}</p>
          <p className="whitespace-pre-line">{lot.address}</p>
          <p><b>GSTIN:</b> {lot.gst_no}</p>
        </section>
        <table className="w-full min-w-[34rem] border-collapse text-sm">
          <thead><tr className="text-left">{heads.map(([h, c]) => <th key={h} className={`${box} ${c}`}>{h}</th>)}</tr></thead>
          <tbody>
            <tr className="h-44 align-top"><td className={box}>1</td><td className={box}><b>{packed.product ?? lot.fabric}</b><span className="block text-xs">{work}{lot.gsm ? ` · ${lot.gsm} GSM` : ''}</span></td><td className={box}>{packed.size ?? lot.size}</td><td className={box}>{lot.colour}</td>
              <td className={`${box} num`}>{packed.rolls ?? lot.rolls}</td><td className={`${box} num`}>{packed.bundles}</td><td className={`${box} num font-semibold`}>{packed.packed_kg}</td></tr>
            <tr className="font-bold"><td className={box} colSpan={4}>Total</td><td className={`${box} num`}>{packed.rolls ?? lot.rolls}</td><td className={`${box} num`}>{packed.bundles}</td><td className={`${box} num`}>{packed.packed_kg}</td></tr>
          </tbody>
        </table>
        <p className="mt-4 text-xs text-black/70">For job work, not for sale. Please check the goods on receipt and tell us about any shortage the same day.</p>
        <div className="mt-16 flex justify-between text-sm"><span>Receiver's sign and stamp</span><span>Checked by</span><span>For Evergreen Fabric Process Pvt Ltd</span></div>
      </Sheet>
    </Desk>
  )
}
