export type Role = 'office' | 'lab' | 'dyeing' | 'cropping' | 'dispatch' | 'manager'
export type Person = { id: number; name: string; role: Role }
export type Field = { key: string; label: string; type?: 'number' | 'select' | 'textarea' | 'date'; required?: boolean; options?: string[]; list?: 'operators' | 'products' }
export type Stage = { key: string; name: string; role: Role; position: number; target_hours: number; fields: Field[] }
export type StagesResponse = { stages: Stage[]; roles: Record<Role, string> }

export type OpenLot = {
  id: number; lot_no: string; party: string; fabric: string; colour: string; grey_kg: number; rolls: number | null
  due_date: string | null; redyes: number; machine_id: number | null; machine: string | null; job_type: JobType; finish: Finish; size: string | null
  step_id: number; job_no: number | null; shade_ok: boolean | null; loaded_kg: string | null; stage: string; entered_at: string; started_at: string | null
  target_hours: number; started_by_name: string | null; hours: number; late: boolean
}
export type DoneLot = {
  stage_name: string; id: number; lot_no: string; party: string; fabric: string; colour: string; grey_kg: number; finished_at: string
  result: string; by_name: string | null; hours: number; late: boolean; target_hours: number
}
export type Todo = { waiting: OpenLot[]; in_progress: OpenLot[]; done_today: DoneLot[] }
export type Board = { lots: OpenLot[]; dispatched: { id: number; lot_no: string; party: string; colour: string; grey_kg: number; closed_at: string; redyes: number; dc_no: string | null }[] }

export type ShadeCheck = {
  id: number; step_id: number; at: string; matches: boolean; note: string; by_name: string | null
  additions: { chemical_id: number; name: string; percent: number | null; grams: number }[]
}
export type Step = {
  id: number; job_no: number | null; stage: string; stage_name: string; entered_at: string; started_at: string | null; finished_at: string | null
  result: string | null; data: Record<string, string>; note: string; started_by: string | null; finished_by: string | null
  target_hours: number; hours: number; late: boolean; wait_hours: number
}
export type LotDetail = {
  id: number; lot_no: string; party: string; fabric: string; colour: string; grey_kg: number; rolls: number | null
  due_date: string | null; stage: string | null; stage_name: string | null; redyes: number; created_at: string
  closed_at: string | null; steps: Step[]
  order_id: number | null; order_no: string | null; order_name: string | null; size: string | null; gsm: number | null; packing: string | null; cropping: boolean
  supplier: string | null; party_dc_no: string | null; balance_kg: number | null; balance_rolls: number | null
  grey_lot_no: string | null; recipe_code: string | null; machine: string | null; litres: number | null; total_litres: number | null
  card: string | null; job: Bath[]; job_type: JobType; finish: Finish; dc_no: string | null; address: string | null; gst_no: string | null; checks: ShadeCheck[]
}
export type Report = {
  by_stage: { key: string; name: string; target_hours: number; done: number; avg_hours: number | null; late: number; open_now: number; late_now: number }[]
  late_steps: { lot_id: number; lot_no: string; party: string; stage_name: string; started_at: string | null; finished_at: string | null; hours: number; target_hours: number }[]
  redyes: { lot_id: number; lot_no: string; party: string; colour: string; finished_at: string; reason: string | null }[]
}

export type Me = {
  id: number; name: string; role: Role; username: string; email: string | null; status: string
  permissions: Record<string, boolean>; access: string[]
}
export type RoleInfo = { key: Role; name: string; access: string[]; permissions: Record<string, boolean> }
export type Meta = { demo: boolean; demo_password: string | null; demo_accounts: { username: string; team: string }[]; auth_required: boolean }
export type UserRow = {
  id: number; name: string; email: string | null; username: string | null; role: Role; status: 'invited' | 'active' | 'disabled'
  created_at: string | null; last_login_at: string | null; you: boolean
}
export type LinkResult = { id?: number; emailed: boolean; link?: string; warning?: string }
export type AuditEntry = {
  id: number; at: string; person_id: number | null; person_name: string; action: string; entity: string | null
  entity_id: number | null; label: string; details: Record<string, unknown>; ip: string
}
export type Dashboard = {
  on_floor: number; kg_on_floor: number; late: number; redyes: number; done_today: number; dispatched_today: number
  dispatched_week: number; kg_dispatched_week: number
  by_stage: { key: string; name: string; role: Role; target_hours: number; lots: number; late: number; kg: number }[]
  before_floor: { orders_open: number; kg_to_plan: number; grey_kg: number; labs_open: number; labs_with_buyer: number; orders_overdue: number }
  late_lots: OpenLot[]; recent: AuditEntry[]
  throughput: { day: string; in: number; out: number }[]; lead_time_hours: number | null; qc_first_pass: number | null
}

export type JobType = 'Reactive' | 'Vat' | 'White' | 'Washing' | 'Bio wash'
export type Finish = 'Packing' | 'Cropping' | 'Shearing'
export type Unit = 'Colour' | 'White'
export type ListKind = 'customers' | 'suppliers' | 'products' | 'chemicals' | 'machines' | 'locations' | 'operators'
export type Named = { id: number; name: string; active: boolean; code?: string | null; job?: string | null; kind?: string | null; unit?: Unit; capacity_kg?: number | null
  address?: string | null; gst_no?: string | null; contact?: string | null; phone?: string | null }
export type Order = {
  id: number; order_no: string; order_date: string; order_name: string | null; customer_id: number; customer: string; product: string; size: string | null
  gsm: number | null; shade: string; shade_kind: 'Shade' | 'Pantone' | 'Customer reference'; pantone_no: string | null; customer_ref: string | null
  qty_kg: number; finish: Finish; price_per_kg?: number | null; extra_per_kg?: number | null; packing: string | null; delivery_date: string | null
  status: 'Open' | 'In production' | 'Delivered' | 'Cancelled'; planned_kg: number; delivered_kg: number
}
export type GreyItem = { product: string; size: string | null; gsm: number | null; kg: number | null }
export type GreyInward = {
  id: number; party_dc_no: string; inward_date: string; customer_id: number; customer: string; supplier_id: number | null
  supplier: string | null; product: string; grey_lot_no: string; size: string | null; gsm: number | null; qty_kg: number; rolls: number
  items: GreyItem[]; location: string | null; vehicle_no: string | null; taken_kg: number; taken_rolls: number; balance_kg: number; balance_rolls: number
}
export type LabStatus = 'Pending' | 'In progress' | 'Sent to buyer' | 'Approved' | 'Rejected'
export type LabOption = {
  letter: string; dyes: { chemical_id: number; name: string; percent: number }[]
  salt_gpl: number | null; soda_gpl: number | null; caustic_pct: number | null; hydrose_pct: number | null
}
export type LabRecipe = {
  id: number; lab_code: string; lab_date: string; customer_id: number; customer: string; order_id: number | null; order_no: string | null
  shade: string; pantone_no: string | null; buyer_ref: string | null; fabric_type: string; dye_type: string; delivery_date: string | null
  status: LabStatus; picked: string | null; price_per_kg?: number | null; options: LabOption[]
}
export type BathLine = { chemical_id: number; name: string; amount: number; unit: '%' | 'GPL'; grams?: number | null }
export type Bath = { name?: string | null; temp: number | null; minutes: number | null; lines: BathLine[] }
export type Recipe = {
  id: number; recipe_code: string; recipe_date: string; customer_id: number; customer: string; shade: string
  lab_id: number | null; lab_code: string | null; card: Unit; job_type: JobType; baths: Bath[]
}
export type LabOrder = { id: number; order_no: string; customer_id: number; customer: string; shade: string; pantone_no: string | null; customer_ref: string | null }
type Dyed = { types: Record<JobType, number>; total: number; reprocess: number }
export type ProductionJob = {
  lot_id: number; lot_no: string; job_no: number | null; party: string; shade: string; rolls: number | null; kg: number; job_type: JobType; machine_id: number | null
  machine: string | null; reprocess: boolean; loaded_at: string | null; unloaded_at: string | null; hours: number | null; operator: string | null; remarks: string; shift: string
}
export type MachineKg = { id: number; name: string; capacity_kg: number | null; kg: number; batches: number }
export type ProductionDay = {
  day: string; unit: Unit; jobs: ProductionJob[]; machines: MachineKg[]; summary: ({ name: string } & Dyed)[]
  shifts: { shift: string; supervisors: string[]; dyed_kg: number; hydro_kg: number; dryer_kg: number }[]
  extra: { extra_operator: string; machine: string | null; lot_id: number; lot_no: string; shift: string; extra_pay: string | null; kg: number }[]
}
export type ProductionMonth = {
  month: string; unit: Unit; machines: MachineKg[]; days: ({ day: string; batches: number; hydro_kg: number; dryer_kg: number } & Dyed)[]
  total: { batches: number; hydro_kg: number; dryer_kg: number } & Dyed; extra: { name: string; batches: number; half_days: number; full_days: number }[]
}
