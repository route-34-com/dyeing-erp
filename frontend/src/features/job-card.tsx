import { Thermometer, Timer } from 'lucide-react'

import { Input } from '@/components/ui/input'
import { splitGrams } from '@/lib/records'
import type { Bath } from '@/lib/types'
import { cn } from '@/lib/utils'

const cell = 'px-1.5 py-1.5 sm:px-3 print:px-3'

/** Every bath with its chemicals and dyes, and how much to weigh in kg and grams. With onGrams the weights can be typed. */
export function JobCard({ baths, grams, onGrams, className }: {
  baths: Bath[]; grams?: string[][]; onGrams?: (next: string[][]) => void; className?: string
}) {
  const put = (b: number, l: number, v: string) => onGrams?.(grams!.map((row, i) => (i === b ? row.map((old, j) => (j === l ? v : old)) : row)))
  return (
    <div className={cn('overflow-x-auto', className)}>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
            <th className={cn(cell, 'font-medium')}>Chemical / dye</th><th className={cn(cell, 'num font-medium')}>Dose</th>
            {onGrams ? <th className={cn(cell, 'num font-medium')}>Grams</th>
              : <><th className={cn(cell, 'num w-10 font-medium sm:w-16 print:w-16')}>Kg</th><th className={cn(cell, 'num w-14 font-medium sm:w-20 print:w-20')}>Grams</th></>}
          </tr>
        </thead>
        {baths.map((bath, b) => (
          <tbody key={b} className="break-inside-avoid border-b last:border-b-0">
            <tr className="bg-muted/25">
              <td colSpan={onGrams ? 3 : 4} className={cell}>
                <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                  <b className="text-sm font-semibold">Bath {b + 1}{bath.name && ` · ${bath.name}`}</b>
                  {bath.temp != null && <span className="flex items-center gap-1"><Thermometer className="size-3.5 text-muted-foreground" />{bath.temp} °C</span>}
                  {bath.minutes != null && <span className="flex items-center gap-1"><Timer className="size-3.5 text-muted-foreground" />{bath.minutes} min</span>}
                  {b > 0 && <span className="ml-auto text-muted-foreground">Drain and fill first</span>}
                </span>
              </td>
            </tr>
            {bath.lines.map((line, l) => {
              const w = line.grams != null ? splitGrams(line.grams) : null
              return (
                <tr key={l} className="border-t border-border/60">
                  <td className={cell}><span className="mr-1.5 inline-block w-4 text-right sm:mr-2 text-muted-foreground tabular-nums">{l + 1}</span>{line.name}</td>
                  <td className={cn(cell, 'num text-muted-foreground')}>{line.amount} {line.unit}</td>
                  {onGrams ? (
                    <td className={cn(cell, 'num')}><Input aria-label={`Grams of ${line.name}`} inputMode="decimal" className="ml-auto h-9 w-24 text-right sm:h-8 sm:w-28 tabular-nums" value={grams![b][l]} onChange={(e) => put(b, l, e.target.value)} /></td>
                  ) : w ? <><td className={cn(cell, 'num font-semibold')}>{w.kg || '–'}</td><td className={cn(cell, 'num font-semibold')}>{w.g}</td></>
                    : <td colSpan={2} className={cn(cell, 'num text-xs text-muted-foreground')}>needs {line.unit === '%' ? 'weight' : 'litres'}</td>}
                </tr>
              )
            })}
          </tbody>
        ))}
      </table>
    </div>
  )
}
