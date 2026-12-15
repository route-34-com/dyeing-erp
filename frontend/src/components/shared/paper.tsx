import { ArrowLeft, Printer } from 'lucide-react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router'

import { ADDRESS, COMPANY } from '@/components/shared/brand'
import { Button } from '@/components/ui/button'

export const box = 'border border-foreground/40 px-2 py-1.5'

/** The grey desk a printable card lies on, with Back and Print; only the cards themselves go to the printer. */
export function Desk({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  return (
    <div className="grid min-h-svh content-start gap-6 bg-muted py-6 print:block print:bg-white print:p-0">
      <div className="mx-auto flex w-full max-w-[190mm] justify-between px-4 sm:px-0" data-print="hide">
        <Button variant="outline" size="lg" className="bg-card" onClick={() => navigate(-1)}><ArrowLeft />Back</Button>
        <Button size="lg" onClick={() => window.print()}><Printer />Print</Button>
      </div>
      {children}
    </div>
  )
}

/** One A4 card headed like the company's own stationery: mark, name, address, card title and number. */
export function Sheet({ title, number, facts, children }: { title: string; number: string; facts: [string, unknown][]; children: ReactNode }) {
  return (
    <section className="mx-auto w-full max-w-[190mm] break-after-page overflow-x-auto bg-white p-4 text-black shadow-md [print-color-adjust:exact] last:break-after-auto sm:p-6 print:max-w-none print:overflow-visible print:p-px print:shadow-none">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b-2 border-primary pb-3">
        <img src="/brand/evergreen-mark.png" alt="" className="h-14" />
        <div className="min-w-0 flex-1"><p className="text-lg leading-tight font-bold text-primary uppercase sm:text-xl">{COMPANY}</p><p className="text-[11px] text-black/70">{ADDRESS}</p></div>
        <div className="text-right"><h1 className="rounded bg-primary px-2 py-0.5 text-sm font-semibold text-white uppercase">{title}</h1><p className="mt-1 text-xl font-bold tabular-nums">{number}</p></div>
      </header>
      <dl className="my-4 grid grid-cols-2 text-sm sm:grid-cols-4 print:grid-cols-4">
        {facts.map(([k, v]) => <div key={k} className={`${box} -mt-px -ml-px`}><dt className="text-[10px] tracking-wide text-black/60 uppercase">{k}</dt><dd className="min-h-5 font-semibold">{v ? String(v) : ''}</dd></div>)}
      </dl>
      {children}
    </section>
  )
}
