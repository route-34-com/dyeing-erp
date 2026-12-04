import { useMutation } from '@tanstack/react-query'
import { Check, Droplets } from 'lucide-react'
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
    <div className="grid min-h-svh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <aside className="hidden flex-col bg-sidebar p-10 text-sidebar-foreground lg:flex">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground"><Droplets className="size-5" /></span>
          <span className="leading-tight"><span className="block text-lg font-semibold text-white">Dye House</span><span className="block text-xs text-sidebar-foreground/60">Floor ERP</span></span>
        </div>
        <div className="mt-auto max-w-md">
          <h1 className="text-3xl leading-tight font-semibold tracking-tight text-white">Every lot, from grey fabric to dispatch.</h1>
          <p className="mt-3 text-sidebar-foreground/70">Each team sees only its own work. Press Done and the lot moves to the next team. The manager sees every lot and what is running late.</p>
          <ol className="mt-8 grid gap-px overflow-hidden rounded-lg border border-sidebar-border bg-sidebar-border">
            {st?.stages.map((s) => (
              <li key={s.key} className="flex items-center gap-3 bg-sidebar px-4 py-2.5 text-sm">
                <span className="w-4 text-right text-sidebar-foreground/50 tabular-nums">{s.position}</span>
                <span className="flex-1 text-white">{s.name}</span>
                <span className="text-xs text-sidebar-foreground/50">{st.roles[s.role]}</span>
              </li>
            ))}
          </ol>
        </div>
      </aside>
      <main className="flex items-center justify-center px-5 py-10">
        <form className="w-full max-w-lg"
          onSubmit={(e) => { e.preventDefault(); if (!role) { toast.error('Pick your team first'); return } login.mutate() }}>
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground"><Droplets className="size-5" /></span>
            <span className="text-lg font-semibold">Dye House</span>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">Sign in</h2>
          <p className="mt-1 text-sm text-muted-foreground">Pick your team to open its work list.</p>
          <fieldset className="mt-6">
            <legend className="mb-2 text-sm font-medium">Team</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {ROLE_ORDER.map((r) => {
                const Icon = ROLE_ICON[r]
                const on = role === r
                return (
                  <button key={r} type="button" aria-pressed={on} onClick={() => setRole(r)}
                    className={cn('relative flex min-h-20 items-center gap-3 rounded-lg border bg-card p-3 text-left transition',
                      'hover:border-foreground/40 focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none',
                      on && 'border-foreground bg-muted/60 ring-1 ring-foreground',
                      r === 'manager' && 'col-span-2 min-h-16 sm:col-span-3')}>
                    <span className={cn('grid size-9 shrink-0 place-items-center rounded-md transition', on ? 'bg-foreground text-background' : 'bg-muted text-foreground')}>
                      <Icon className="size-4.5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{st?.roles[r] ?? ''}</span>
                      <span className="block text-xs text-muted-foreground">{ROLE_HINT[r]}</span>
                    </span>
                    {on && <Check className="absolute top-2 right-2 size-4" />}
                  </button>
                )
              })}
            </div>
          </fieldset>
          <div className="mt-6 grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="username">Username</Label>
              <Input id="username" className="h-11" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="password">Password</Label>
              <Input id="password" className="h-11" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <Button type="submit" className="h-12 text-base" disabled={login.isPending}>
              {role ? `Sign in as ${st?.roles[role] ?? ''}` : 'Sign in'}
            </Button>
            <p className="text-center text-xs text-muted-foreground">Demo: username and password are not checked yet.</p>
          </div>
        </form>
      </main>
    </div>
  )
}
