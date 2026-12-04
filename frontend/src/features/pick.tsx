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
    <div className="flex min-h-svh flex-col items-center bg-background px-4 py-6 sm:px-8 sm:py-6">
      <Brand />
      <main className="my-auto w-full max-w-[620px] py-5">
        <form className="rounded-2xl border bg-card p-6 shadow-sm sm:p-8"
          onSubmit={(e) => { e.preventDefault(); if (!role) { toast.error('Pick your team first'); return } login.mutate() }}>
          <div className="text-center">
            <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
            <p className="mt-1 text-sm text-muted-foreground">Pick your team to open its work list.</p>
          </div>
          <fieldset className="mt-6">
            <legend className="sr-only">Team</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {ROLE_ORDER.map((r) => {
                const Icon = ROLE_ICON[r]
                const on = role === r
                return (
                  <button key={r} type="button" aria-pressed={on} onClick={() => setRole(r)}
                    className={cn('flex h-14 items-center gap-3 rounded-lg border bg-background px-3 text-left transition',
                      'hover:-translate-y-0.5 hover:border-foreground/40 hover:shadow-sm focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none',
                      on && 'border-foreground bg-card ring-1 ring-foreground',
                      r === 'manager' && 'sm:col-span-2')}>
                    <span className={cn('grid size-9 shrink-0 place-items-center rounded-md transition', on ? 'bg-foreground text-background' : 'bg-muted text-foreground')}>
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{st?.roles[r] ?? ''}</span>
                      <span className="block truncate text-xs text-muted-foreground">{ROLE_HINT[r]}</span>
                    </span>
                    <span className={cn('grid size-4 shrink-0 place-items-center rounded-full border transition', on ? 'border-foreground bg-foreground text-background' : 'border-input')}>
                      {on && <Check className="size-3" />}
                    </span>
                  </button>
                )
              })}
            </div>
          </fieldset>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="username">Username</Label>
              <Input id="username" className="h-10" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="password">Password</Label>
              <Input id="password" className="h-10" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
          </div>
          <Button type="submit" className="mt-5 h-11 w-full" disabled={login.isPending}>
            {role ? <>Sign in as {st?.roles[role] ?? ''}<ArrowRight /></> : 'Pick your team to sign in'}
          </Button>
          <p className="mt-3 text-center text-xs text-muted-foreground">Demo: username and password are not checked yet.</p>
        </form>
      </main>
      <footer className="w-full max-w-[620px]">
        <p className="mb-3 text-center text-[11px] font-medium tracking-wide text-muted-foreground uppercase">How a lot moves</p>
        <ol className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {st?.stages.map((s) => {
            const Icon = ROLE_ICON[s.role]
            return (
              <li key={s.key} className="flex flex-col items-center gap-1.5 rounded-lg px-1 py-2 text-center">
                <span className="grid size-8 place-items-center rounded-full border bg-card"><Icon className="size-3.5" /></span>
                <span className="text-xs leading-tight font-medium"><span className="text-muted-foreground tabular-nums">{s.position}.</span> {s.name}</span>
                <span className="text-[11px] text-muted-foreground tabular-nums">target {s.target_hours} h</span>
              </li>
            )
          })}
        </ol>
      </footer>
    </div>
  )
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground"><Droplets className="size-5" /></span>
      <span className="leading-tight">
        <span className="block font-semibold">Dye House</span>
        <span className="block text-xs text-muted-foreground">Floor ERP</span>
      </span>
    </div>
  )
}
