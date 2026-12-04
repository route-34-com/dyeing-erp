import { useQuery } from '@tanstack/react-query'
import { ClipboardList, History, LayoutDashboard, LayoutGrid, LogOut, type LucideIcon, Menu, Settings, TriangleAlert, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Navigate, NavLink, Outlet, useLocation } from 'react-router'

import { Brand } from '@/components/shared/brand'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { api } from '@/lib/api'
import { useStages } from '@/lib/hooks'
import { can, useMeQuery, useSignOut } from '@/lib/me'
import { ROLE_ICON, ROLE_ORDER } from '@/lib/roles'
import type { Board, Me, Role } from '@/lib/types'
import { cn } from '@/lib/utils'

type Item = { to: string; label: string; icon: LucideIcon; count?: number; late?: number }

const CARD_PAGES = [/^\/board/, /^\/my/, /^\/people\//]

/** Card pages (board, team lists) scale with the window; other pages keep LoomArc's fixed size. */
function useCardZoom(pathname: string) {
  const card = CARD_PAGES.some((r) => r.test(pathname))
  const [zoom, setZoom] = useState(1)
  useEffect(() => {
    if (!card) return
    const update = () => {
      const w = window.innerWidth
      setZoom(w < 1024 ? 1 : Math.min(1, Math.max(13, 0.0047 * w + 6) / 16))
    }
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [card])
  return card ? zoom : 1
}

export function Layout() {
  const { data: me, isLoading } = useMeQuery()
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const zoom = useCardZoom(pathname)
  if (isLoading) return null
  if (!me) return <Navigate to="/" replace />
  return (
    <div className="min-h-svh lg:grid lg:grid-cols-[17.5rem_1fr]">
      <aside className="sticky top-0 hidden h-screen lg:block"><Sidebar me={me} /></aside>
      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 bg-sidebar px-3 text-sidebar-foreground lg:hidden">
        <button type="button" aria-label="Open menu" onClick={() => setOpen(true)} className="grid size-10 place-items-center rounded-lg hover:bg-sidebar-accent"><Menu className="size-5" /></button>
        <Brand />
      </header>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-72 border-0 bg-sidebar p-0" showCloseButton={false}>
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <Sidebar key={pathname} me={me} onPick={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
      <main className="min-w-0 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        <div className="mx-auto max-w-[1500px]" style={zoom !== 1 ? { zoom } : undefined}><Outlet /></div>
      </main>
    </div>
  )
}

function Sidebar({ me, onPick }: { me: Me; onPick?: () => void }) {
  const signOut = useSignOut()
  const { data: st } = useStages()
  const manager = can(me, 'board.view')
  const { data: board } = useQuery({ queryKey: ['board'], queryFn: () => api.get<Board>('/api/board'), refetchInterval: 10_000, enabled: manager })
  const roleOf = (stage: string) => st?.stages.find((s) => s.key === stage)?.role
  const teamLots = (r: Role) => board?.lots.filter((l) => roleOf(l.stage) === r)
  const groups: { title?: string; items: Item[] }[] = []
  if (manager) {
    groups.push({ items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/board', label: 'Floor board', icon: LayoutGrid, count: board?.lots.length },
      { to: '/report', label: 'Late report', icon: TriangleAlert, late: board?.lots.filter((l) => l.late).length },
    ] })
    groups.push({ title: 'Team lists', items: ROLE_ORDER.filter((r) => r !== 'manager').map((r) => {
      const here = teamLots(r)
      return { to: `/people/${r}`, label: st?.roles[r] ?? r, icon: ROLE_ICON[r], count: here?.length, late: here?.filter((l) => l.late).length }
    }) })
  } else {
    groups.push({ items: [{ to: '/my', label: 'My work', icon: ClipboardList }] })
  }
  const admin: Item[] = [
    ...(can(me, 'users.manage') ? [{ to: '/users', label: 'Users & Access', icon: Users }] : []),
    ...(can(me, 'audit.view') ? [{ to: '/audit', label: 'Audit Trail', icon: History }] : []),
    ...(can(me, 'settings.manage') ? [{ to: '/settings', label: 'Settings', icon: Settings }] : []),
  ]
  if (admin.length) groups.push({ title: 'Administration', items: admin })
  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-[4.5rem] items-center border-b border-sidebar-border px-5"><Brand /></div>
      <nav className="flex-1 overflow-y-auto px-3 py-4">
        {groups.map((g, i) => (
          <div key={g.title ?? i} className={cn(i > 0 && 'mt-6')}>
            {g.title && <p className="mb-2 px-3 text-sm font-medium text-sidebar-foreground/50">{g.title}</p>}
            <ul className="grid gap-1">
              {g.items.map(({ to, label, icon: Icon, count, late }) => (
                <li key={to}>
                  <NavLink to={to} onClick={onPick} className={({ isActive }) => cn('flex h-11 items-center gap-3.5 rounded-lg px-3 text-base text-sidebar-foreground/85 transition hover:bg-sidebar-accent hover:text-white',
                    isActive && 'bg-sidebar-accent font-medium text-white')}>
                    <Icon className="size-5 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                    {!!late && <span title={`${late} late`} className="min-w-6 rounded-md bg-destructive px-1.5 py-0.5 text-center text-xs font-medium text-white tabular-nums">{late}</span>}
                    {!!count && <span className="min-w-6 rounded-md bg-white/10 px-1.5 py-0.5 text-center text-xs tabular-nums">{count}</span>}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="flex items-center gap-3 border-t border-sidebar-border px-4 py-3.5">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sidebar-accent text-base font-semibold text-white">{me.name.trim().charAt(0).toUpperCase()}</span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate font-medium text-white">{me.name}</span>
          <span className="block truncate text-sm text-sidebar-foreground/60">{st?.roles[me.role] ?? me.role}</span>
        </span>
        <button type="button" onClick={signOut} aria-label="Sign out" title="Sign out" className="grid size-9 place-items-center rounded-lg text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-white"><LogOut className="size-5" /></button>
      </div>
    </div>
  )
}
