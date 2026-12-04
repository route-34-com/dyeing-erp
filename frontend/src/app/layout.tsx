import { useQuery } from '@tanstack/react-query'
import { ClipboardList, Droplets, LayoutGrid, LogOut, type LucideIcon, Menu, Timer, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router'

import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { api } from '@/lib/api'
import { useStages } from '@/lib/hooks'
import { setMe, useMe } from '@/lib/me'
import { ROLE_ICON, ROLE_ORDER } from '@/lib/roles'
import type { Board, Role } from '@/lib/types'
import { cn } from '@/lib/utils'

type Item = { to: string; label: string; icon: LucideIcon; count?: number; late?: number }

export function Layout() {
  const me = useMe()
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  if (!me) return <Navigate to="/" replace />
  return (
    <div className="min-h-svh lg:grid lg:grid-cols-[15.5rem_1fr]">
      <aside className="sticky top-0 hidden h-screen lg:block"><Sidebar /></aside>
      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 bg-sidebar px-3 text-sidebar-foreground lg:hidden">
        <button type="button" aria-label="Open menu" onClick={() => setOpen(true)} className="grid size-10 place-items-center rounded-lg hover:bg-sidebar-accent"><Menu className="size-5" /></button>
        <Brand />
      </header>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-72 border-0 bg-sidebar p-0" showCloseButton={false}>
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <Sidebar key={pathname} onPick={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
      <main className="min-w-0 px-4 py-6 sm:px-6 lg:px-8"><div className="mx-auto max-w-[1500px]"><Outlet /></div></main>
    </div>
  )
}

function Brand() {
  return (
    <span className="flex items-center gap-2.5">
      <span className="grid size-8 place-items-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground"><Droplets className="size-4.5" /></span>
      <span className="leading-tight"><span className="block font-semibold">Dye House</span><span className="block text-[11px] text-sidebar-foreground/60">Floor ERP</span></span>
    </span>
  )
}

function Sidebar({ onPick }: { onPick?: () => void }) {
  const me = useMe()!
  const navigate = useNavigate()
  const { data: st } = useStages()
  const manager = me.role === 'manager'
  const { data: board } = useQuery({ queryKey: ['board'], queryFn: () => api.get<Board>('/api/board'), refetchInterval: 10_000, enabled: manager })
  const roleOf = (stage: string) => st?.stages.find((s) => s.key === stage)?.role
  const teamCount = (r: Role) => board?.lots.filter((l) => roleOf(l.stage) === r)
  const MeIcon = ROLE_ICON[me.role]
  const main: Item[] = manager
    ? [{ to: '/board', label: 'Floor board', icon: LayoutGrid, count: board?.lots.length },
      { to: '/report', label: 'Late report', icon: TriangleAlert, late: board?.lots.filter((l) => l.late).length },
      { to: '/targets', label: 'Target times', icon: Timer }]
    : [{ to: '/my', label: 'My work', icon: ClipboardList }]
  const teams: Item[] = manager
    ? ROLE_ORDER.filter((r) => r !== 'manager').map((r) => {
      const here = teamCount(r)
      return { to: `/people/${r}`, label: st?.roles[r] ?? r, icon: ROLE_ICON[r], count: here?.length, late: here?.filter((l) => l.late).length }
    })
    : []
  const signOut = () => { setMe(null); navigate('/') }
  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-16 items-center border-b border-sidebar-border px-4"><Brand /></div>
      <nav className="flex-1 overflow-y-auto px-2.5 py-3">
        <NavGroup items={main} onPick={onPick} />
        {teams.length > 0 && <>
          <p className="mt-5 mb-1.5 px-3 text-[11px] font-medium tracking-wide text-sidebar-foreground/50 uppercase">Team lists</p>
          <NavGroup items={teams} onPick={onPick} />
        </>}
      </nav>
      <div className="flex items-center gap-3 border-t border-sidebar-border px-4 py-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sidebar-accent"><MeIcon className="size-4" /></span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-sm font-medium">{st?.roles[me.role] ?? ''}</span>
          <span className="block text-xs text-sidebar-foreground/60">{manager ? 'Sees every team' : 'Team login'}</span>
        </span>
        <button type="button" onClick={signOut} aria-label="Sign out" title="Sign out" className="grid size-9 place-items-center rounded-lg text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-white"><LogOut className="size-4" /></button>
      </div>
    </div>
  )
}

function NavGroup({ items, onPick }: { items: Item[]; onPick?: () => void }) {
  return (
    <ul className="grid gap-0.5">
      {items.map(({ to, label, icon: Icon, count, late }) => (
        <li key={to}>
          <NavLink to={to} onClick={onPick} className={({ isActive }) => cn('flex h-10 items-center gap-3 rounded-lg px-3 text-sm text-sidebar-foreground/80 transition hover:bg-sidebar-accent hover:text-white',
            isActive && 'bg-sidebar-accent font-medium text-white')}>
            <Icon className="size-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate">{label}</span>
            {!!late && <span title={`${late} late`} className="min-w-6 rounded-md bg-destructive px-1.5 py-0.5 text-center text-xs font-medium text-white tabular-nums">{late}</span>}
            {!!count && <span className="min-w-6 rounded-md bg-white/10 px-1.5 py-0.5 text-center text-xs tabular-nums">{count}</span>}
          </NavLink>
        </li>
      ))}
    </ul>
  )
}
