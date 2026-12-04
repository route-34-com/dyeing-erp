import { ChevronDown, Droplets, LogOut } from 'lucide-react'
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router'

import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useStages } from '@/lib/hooks'
import { setMe, useMe } from '@/lib/me'
import { ROLE_ICON, ROLE_ORDER } from '@/lib/roles'
import { cn } from '@/lib/utils'

const tab = ({ isActive }: { isActive: boolean }) =>
  cn('rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap text-white/70 transition hover:bg-white/10 hover:text-white',
    isActive && 'bg-white/15 text-white')

export function Layout() {
  const me = useMe()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { data: st } = useStages()
  if (!me) return <Navigate to="/" replace />
  const MeIcon = ROLE_ICON[me.role]
  const teams = ROLE_ORDER.filter((r) => r !== 'manager')
  const onTeam = pathname.startsWith('/people/')
  const signOut = () => { setMe(null); navigate('/') }
  return (
    <div className="min-h-svh bg-[radial-gradient(1200px_420px_at_10%_-10%,oklch(0.93_0.05_280/.7),transparent),radial-gradient(900px_380px_at_95%_0%,oklch(0.94_0.05_200/.6),transparent)]">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-sidebar text-white">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-4 px-4">
          <span className="flex items-center gap-2 font-semibold tracking-tight"><Droplets className="size-5" />Dye House</span>
          <nav className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            {me.role === 'manager' ? (
              <>
                <NavLink to="/board" className={tab}>Floor board</NavLink>
                <DropdownMenu>
                  <DropdownMenuTrigger className={cn(tab({ isActive: onTeam }), 'flex items-center gap-1 outline-none')}>
                    Team lists<ChevronDown className="size-3.5" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-52">
                    {teams.map((r) => {
                      const Icon = ROLE_ICON[r]
                      return <DropdownMenuItem key={r} onClick={() => navigate(`/people/${r}`)}><Icon />{st?.roles[r]}</DropdownMenuItem>
                    })}
                  </DropdownMenuContent>
                </DropdownMenu>
                <NavLink to="/report" className={tab}>Late report</NavLink>
                <NavLink to="/targets" className={tab}>Targets</NavLink>
              </>
            ) : (
              <NavLink to="/my" className={tab}>My work</NavLink>
            )}
          </nav>
          <DropdownMenu>
            <DropdownMenuTrigger aria-label="Account menu" className="flex shrink-0 items-center gap-2 rounded-lg py-1 pr-2 pl-1 text-sm outline-none hover:bg-white/10">
              <span className="grid size-8 place-items-center rounded-lg bg-white/15"><MeIcon className="size-4" /></span>
              <span className="hidden font-medium sm:inline">{st?.roles[me.role]}</span>
              <ChevronDown className="size-3.5 text-white/60" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuGroup><DropdownMenuLabel>Signed in as {st?.roles[me.role]}</DropdownMenuLabel></DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={signOut}><LogOut />Sign out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      <main className="mx-auto max-w-[1600px] px-4 py-6"><Outlet /></main>
    </div>
  )
}
