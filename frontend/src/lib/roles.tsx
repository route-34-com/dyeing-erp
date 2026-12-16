import { BookOpen, Droplets, FlaskConical, LayoutDashboard, ListTree, type LucideIcon, PackageOpen, ReceiptText, Scissors, ShoppingCart, Truck } from 'lucide-react'

import { can } from '@/lib/me'
import type { Me, Role } from '@/lib/types'

export const ROLE_ICON: Record<Role, LucideIcon> = {
  office: ReceiptText, lab: FlaskConical, dyeing: Droplets, cropping: Scissors, dispatch: Truck,
  manager: LayoutDashboard,
}

export const FLOOR_TEAMS: Role[] = ['dyeing', 'cropping', 'dispatch']

const OFFICE_PAGES: [string, string, string, LucideIcon][] = [
  ['orders.view', '/orders', 'Sales orders', ShoppingCart], ['inwards.view', '/grey', 'Grey inward', PackageOpen],
  ['labs.view', '/labs', 'Lab recipes', FlaskConical], ['recipes.view', '/recipes', 'Recipe master', BookOpen],
  ['masters.edit', '/lists', 'Lists', ListTree],
]

/** The order, grey, lab and recipe pages this person's team may open. */
export const officePages = (me: Me) => OFFICE_PAGES.filter(([permission]) => can(me, permission)).map(([, to, label, icon]) => ({ to, label: to === '/orders' && !can(me, 'orders.edit') ? 'Batch plan' : to === '/grey' && !can(me, 'inwards.edit') ? 'Grey stock' : label, icon }))
