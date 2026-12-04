import { Droplets, FlaskConical, LayoutDashboard, type LucideIcon, PackageOpen, ShieldCheck, Truck, Wind } from 'lucide-react'

import type { Role } from '@/lib/types'

export const ROLE_ICON: Record<Role, LucideIcon> = {
  stores: PackageOpen, lab: FlaskConical, dyeing: Droplets, finishing: Wind, qc: ShieldCheck, dispatch: Truck,
  manager: LayoutDashboard,
}

export const ROLE_HINT: Record<Role, string> = {
  stores: 'Grey fabric in', lab: 'Shade & recipe', dyeing: 'Machines', finishing: 'Stenter · compactor',
  qc: 'Pass or re-dye', dispatch: 'Pack & send', manager: 'Sees everything',
}

export const ROLE_ORDER: Role[] = ['stores', 'lab', 'dyeing', 'finishing', 'qc', 'dispatch', 'manager']
