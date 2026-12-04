export type Role = 'stores' | 'lab' | 'dyeing' | 'finishing' | 'qc' | 'dispatch' | 'manager'
export type Person = { id: number; name: string; role: Role }
export type Field = { key: string; label: string; type?: 'number' | 'select' | 'textarea'; required?: boolean; options?: string[] }
export type Stage = { key: string; name: string; role: Role; position: number; target_hours: number; fields: Field[] }
export type StagesResponse = { stages: Stage[]; roles: Record<Role, string> }

export type OpenLot = {
  id: number; lot_no: string; party: string; fabric: string; colour: string; grey_kg: number; rolls: number | null
  due_date: string | null; redyes: number; step_id: number; stage: string; entered_at: string; started_at: string | null
  target_hours: number; started_by_name: string | null; hours: number; late: boolean
}
export type DoneLot = {
  id: number; lot_no: string; party: string; fabric: string; colour: string; grey_kg: number; finished_at: string
  result: string; by_name: string | null; hours: number; late: boolean; target_hours: number
}
export type Todo = { waiting: OpenLot[]; in_progress: OpenLot[]; done_today: DoneLot[] }
export type Board = { lots: OpenLot[]; dispatched: { id: number; lot_no: string; party: string; colour: string; grey_kg: number; closed_at: string; redyes: number }[] }

export type Step = {
  id: number; stage: string; stage_name: string; entered_at: string; started_at: string | null; finished_at: string | null
  result: string | null; data: Record<string, string>; note: string; started_by: string | null; finished_by: string | null
  target_hours: number; hours: number; late: boolean; wait_hours: number
}
export type LotDetail = {
  id: number; lot_no: string; party: string; fabric: string; colour: string; grey_kg: number; rolls: number | null
  due_date: string | null; stage: string | null; stage_name: string | null; redyes: number; created_at: string
  closed_at: string | null; steps: Step[]
}
export type Report = {
  by_stage: { key: string; name: string; target_hours: number; done: number; avg_hours: number | null; late: number; open_now: number; late_now: number }[]
  late_steps: { lot_id: number; lot_no: string; party: string; stage_name: string; started_at: string | null; finished_at: string | null; hours: number; target_hours: number }[]
  redyes: { lot_id: number; lot_no: string; party: string; colour: string; finished_at: string; reason: string | null }[]
}
