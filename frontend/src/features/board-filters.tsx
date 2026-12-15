import { Search, X } from 'lucide-react'

import { Dropdown } from '@/components/shared/dropdown'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { OpenLot, Role } from '@/lib/types'

export type BoardFilter = { q: string; team: string; party: string; fabric: string; status: string }
export const NO_FILTER: BoardFilter = { q: '', team: '', party: '', fabric: '', status: '' }

const STATUS: [string, string][] = [['waiting', 'Waiting to start'], ['in_progress', 'In progress'], ['late', 'Past target'], ['redye', 'Re-dye']]

/** Does a batch pass the work filters (team is handled by hiding columns). */
export function passes(l: OpenLot, f: BoardFilter) {
  const q = f.q.trim().toLowerCase()
  if (q && ![l.lot_no, l.party, l.colour, l.fabric].some((v) => v.toLowerCase().includes(q))) return false
  if (f.party && l.party !== f.party) return false
  if (f.fabric && l.fabric !== f.fabric) return false
  if (f.status === 'waiting' && l.started_at) return false
  if (f.status === 'in_progress' && !l.started_at) return false
  if (f.status === 'late' && !l.late) return false
  if (f.status === 'redye' && l.redyes === 0) return false
  return true
}

/** Filter bar: team (who) and work (party, fabric, status, search). */
export function BoardFilters({ value, onChange, lots, teams }: {
  value: BoardFilter; onChange: (f: BoardFilter) => void; lots: OpenLot[]; teams: [Role, string][]
}) {
  const set = (k: keyof BoardFilter) => (v: string) => onChange({ ...value, [k]: v })
  const uniq = (pick: (l: OpenLot) => string) => [...new Set(lots.map(pick))].sort().map((v): [string, string] => [v, v])
  const active = Object.values(value).some(Boolean)
  return (
    <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3 shadow-xs transition-shadow duration-150 hover:shadow-md">
      <label className="grid min-w-52 flex-1 gap-1 text-xs font-medium text-muted-foreground">
        Search
        <span className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="h-9 pl-8" placeholder="Batch no., customer, colour…" value={value.q} onChange={(e) => set('q')(e.target.value)} />
        </span>
      </label>
      <Field label="Team (who)"><Dropdown className="h-9" value={value.team} onChange={set('team')} blank="All teams" options={teams} /></Field>
      <Field label="Customer"><Dropdown className="h-9" value={value.party} onChange={set('party')} blank="All customers" options={uniq((l) => l.party)} /></Field>
      <Field label="Fabric"><Dropdown className="h-9" value={value.fabric} onChange={set('fabric')} blank="All fabrics" options={uniq((l) => l.fabric)} /></Field>
      <Field label="Work status"><Dropdown className="h-9" value={value.status} onChange={set('status')} blank="Any status" options={STATUS} /></Field>
      {active && <Button variant="ghost" className="h-9" onClick={() => onChange(NO_FILTER)}><X />Clear</Button>}
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="grid w-44 gap-1 text-xs font-medium text-muted-foreground">{label}{children}</label>
}
