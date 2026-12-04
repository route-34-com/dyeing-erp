import { useMutation } from '@tanstack/react-query'
import { ArrowRight, Check, Droplets } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api } from '@/lib/api'
import { useStages } from '@/lib/hooks'
import { setMe } from '@/lib/me'
import { ROLE_HINT, ROLE_ICON, ROLE_ORDER } from '@/lib/roles'
import type { Person, Role } from '@/lib/types'
import { cn } from '@/lib/utils'

/** Prototype login: choose a role; username and password are not checked yet (empty works too). */
export function PickPage() {
  const { data: st } = useStages()
  const [role, setRole] = useState<Role | ''>('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const navigate = useNavigate()
  const login = useMutation({
    mutationFn: () => api.post<Person>('/api/login', { role, username, password }),
    onSuccess: (p) => { setMe(p); navigate(p.role === 'manager' ? '/board' : '/my') },
    onError: (e: Error) => toast.error(e.message),
  })
  return (
    <div className="grid min-h-svh lg:grid-cols-[minmax(420px,36%)_1fr]">
      <aside className="sticky top-0 hidden h-svh flex-col gap-10 overflow-hidden bg-sidebar px-12 py-10 text-sidebar-foreground lg:flex">
        <Brand />
        <div>
          <h1 className="text-[2rem] leading-tight font-semibold tracking-tight text-white">Every lot, from grey fabric to dispatch.</h1>
          <p className="mt-3 max-w-md text-sidebar-foreground/70">Each team sees only its own work. Press Done and the lot moves to the next team. The manager sees every lot and what is running late.</p>
        </div>
        <div className="flex min-h-0 flex-1 flex-col">
          <p className="mb-4 text-[11px] font-medium tracking-wide text-sidebar-foreground/50 uppercase">How a lot moves</p>
          <ol className="flex max-h-[600px] min-h-0 flex-1 flex-col justify-between">
            {st?.stages.map((s, i) => {
              const Icon = ROLE_ICON[s.role]
              const last = i === st.stages.length - 1
              return (
                <li key={s.key} className="relative flex flex-1 items-start gap-4">
                  {!last && <span className="absolute top-10 bottom-0 left-[19px] w-px bg-sidebar-border" />}
                  <span className="relative grid size-10 shrink-0 place-items-center rounded-full border border-sidebar-border bg-sidebar-accent text-white"><Icon className="size-4.5" /></span>
                  <span className="flex min-w-0 flex-1 items-baseline justify-between gap-3 pt-2">
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-white"><span className="mr-2 text-sidebar-foreground/45 tabular-nums">{s.position}</span>{s.name}</span>
                      <span className="block text-xs text-sidebar-foreground/55">{st.roles[s.role]} team</span>
                    </span>
                    <span className="shrink-0 text-xs text-sidebar-foreground/55 tabular-nums">target {s.target_hours} h</span>
                  </span>
                </li>
              )
            })}
          </ol>
        </div>
      </aside>
      <main className="flex items-center justify-center px-5 py-10 sm:px-12">
        <form className="w-full max-w-[680px]"
          onSubmit={(e) => { e.preventDefault(); if (!role) { toast.error('Pick your team first'); return } login.mutate() }}>
          <div className="mb-8 lg:hidden"><Brand dark /></div>
          <h2 className="text-3xl font-semibold tracking-tight">Sign in</h2>
          <p className="mt-1.5 text-muted-foreground">Pick your team to open its work list.</p>
          <fieldset className="mt-8">
            <legend className="sr-only">Team</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {ROLE_ORDER.map((r) => {
                const Icon = ROLE_ICON[r]
                const on = role === r
                return (
                  <button key={r} type="button" aria-pressed={on} onClick={() => setRole(r)}
                    className={cn('flex h-[76px] items-center gap-4 rounded-xl border bg-card px-4 text-left transition',
                      'hover:border-foreground/40 focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none',
                      on && 'border-foreground ring-1 ring-foreground',
                      r === 'manager' && 'sm:col-span-2')}>
                    <span className={cn('grid size-11 shrink-0 place-items-center rounded-lg transition', on ? 'bg-foreground text-background' : 'bg-muted text-foreground')}>
                      <Icon className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold">{st?.roles[r] ?? ''}</span>
                      <span className="block truncate text-sm text-muted-foreground">{ROLE_HINT[r]}</span>
                    </span>
                    <span className={cn('grid size-5 shrink-0 place-items-center rounded-full border transition', on ? 'border-foreground bg-foreground text-background' : 'border-input')}>
                      {on && <Check className="size-3.5" />}
                    </span>
                  </button>
                )
              })}
            </div>
          </fieldset>
          <div className="mt-7 grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="username">Username</Label>
              <Input id="username" className="h-12 bg-card" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="password">Password</Label>
              <Input id="password" className="h-12 bg-card" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
          </div>
          <Button type="submit" className="mt-6 h-13 w-full rounded-xl text-base" disabled={login.isPending}>
            {role ? <>Sign in as {st?.roles[role] ?? ''}<ArrowRight /></> : 'Pick your team to sign in'}
          </Button>
          <p className="mt-3 text-center text-xs text-muted-foreground">Demo: username and password are not checked yet.</p>
        </form>
      </main>
    </div>
  )
}

function Brand({ dark = false }: { dark?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className={cn('grid size-9 place-items-center rounded-lg', dark ? 'bg-primary text-primary-foreground' : 'bg-sidebar-primary text-sidebar-primary-foreground')}><Droplets className="size-5" /></span>
      <span className="leading-tight">
        <span className={cn('block text-lg font-semibold', !dark && 'text-white')}>Dye House</span>
        <span className={cn('block text-xs', dark ? 'text-muted-foreground' : 'text-sidebar-foreground/60')}>Floor ERP</span>
      </span>
    </div>
  )
}
