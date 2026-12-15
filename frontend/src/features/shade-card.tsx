import { Navigate, useParams } from 'react-router'

import { Desk, Sheet } from '@/components/shared/paper'
import { Loading } from '@/components/ui/spinner'
import { useMeQuery } from '@/lib/me'
import { fullDay, useRecords } from '@/lib/records'

/** The shade card sent to the customer: a space to staple each dip, labelled like 8946-A, and the one they picked. */
export function ShadeCardPage() {
  const { id } = useParams()
  const { data: me, isLoading } = useMeQuery()
  const { data: labs } = useRecords('labs', !!me)
  const lab = labs?.find((l) => String(l.id) === id)
  if ((!isLoading && !me) || (labs && !lab)) return <Navigate to="/" replace />
  if (!lab) return <Loading className="min-h-svh" />
  return (
    <Desk>
      <Sheet title="Shade card" number={lab.lab_code} facts={[['Company', lab.customer], ['Colour', lab.shade], ['Date', fullDay(lab.lab_date)], ['Order no.', lab.order_no],
        ['Pantone no.', lab.pantone_no], ['Buyer reference', lab.buyer_ref], ['Fabric', lab.fabric_type], ['Dyes', lab.dye_type]]}>
        <div className="grid grid-cols-2 gap-4">
          {lab.options.map((o) => (
            <section key={o.letter} className="break-inside-avoid border border-foreground/40">
              <header className="flex justify-between border-b border-foreground/40 px-3 py-1.5 text-sm font-bold"><span>{lab.lab_code}-{o.letter}</span>{o.letter === lab.picked && <span className="text-success">OK · customer's choice</span>}</header>
              <div className="grid h-36 place-items-center text-xs text-black/40">Staple sample here</div>
            </section>
          ))}
        </div>
        {!lab.options.length && <p className="py-12 text-center text-sm text-black/60">No options entered yet.</p>}
        <div className="mt-12 flex justify-between text-sm"><span>Lab in charge</span><span>Customer sign and date</span></div>
      </Sheet>
    </Desk>
  )
}
