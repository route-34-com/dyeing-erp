import { useMutation } from '@tanstack/react-query'
import { Droplets } from 'lucide-react'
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
import { ROLE_TONE, TONES } from '@/lib/tones'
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
    <div className="grid min-h-svh lg:grid-cols-[1fr_1.1fr]">
      <aside className="relative hidden overflow-hidden bg-sidebar p-10 text-white lg:flex lg:flex-col">
        <div className="weave absolute inset-0 opacity-[0.07]" />
        <div className="absolute -right-24 -bottom-24 size-96 rounded-full bg-[oklch(0.55_0.17_275)] opacity-40 blur-3xl" />
        <div className="absolute top-1/3 -left-20 size-72 rounded-full bg-[oklch(0.62_0.12_200)] opacity-25 blur-3xl" />
        <div className="relative flex items-center gap-2 text-lg font-semibold"><Droplets className="size-6" />Dye House</div>
        <div className="relative mt-auto max-w-md">
          <h1 className="text-4xl leading-tight font-semibold tracking-tight">Every lot, from grey fabric to dispatch.</h1>
          <p className="mt-4 text-white/70">Each team sees only its own work. When they finish, the lot moves to the next team by itself, and the manager sees where every lot is and what is running late.</p>
          <div className="mt-8 flex flex-wrap gap-2">
            {st?.stages.map((s, i) => (
              <span key={s.key} className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-white/80">{i + 1}. {s.name}</span>
            ))}
          </div>
        </div>
      </aside>
      <main className="flex items-center justify-center px-5 py-10">
        <form className="w-full max-w-md"
          onSubmit={(e) => { e.preventDefault(); if (!role) { toast.error('Pick your role'); return } login.mutate() }}>
          <div className="mb-8 flex items-center gap-2 text-lg font-semibold lg:hidden"><Droplets className="size-6 text-primary" />Dye House</div>
          <h2 className="text-2xl font-semibold tracking-tight">Sign in</h2>
          <p className="mt-1 text-sm text-muted-foreground">Choose your role to open your work list.</p>
          <fieldset className="mt-6">
            <legend className="mb-2 text-sm font-medium">Role</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {ROLE_ORDER.map((r) => {
                const Icon = ROLE_ICON[r]
                const on = role === r
                const t = TONES[ROLE_TONE[r]]
                return (
                  <button key={r} type="button" aria-pressed={on} onClick={() => setRole(r)}
                    className={cn('flex flex-col items-start gap-2 rounded-xl border bg-card p-3 text-left transition',
                      'hover:border-primary/50 hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none',
                      on && cn('ring-2', t.ring, t.soft, t.border),
                      r === 'manager' && 'col-span-2 flex-row items-center sm:col-span-3')}>
                    <span className={cn('grid size-8 place-items-center rounded-lg transition', on ? t.solid : t.chip)}>
                      <Icon className="size-4" />
                    </span>
                    <span>
                      <span className="block text-sm font-medium">{st?.roles[r] ?? ''}</span>
                      <span className="block text-xs text-muted-foreground">{ROLE_HINT[r]}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </fieldset>
          <div className="mt-5 grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="username">Username</Label>
              <Input id="username" className="h-10" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="password">Password</Label>
              <Input id="password" className="h-10" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <Button type="submit" className="h-11 text-base" disabled={login.isPending}>Sign in</Button>
            <p className="text-center text-xs text-muted-foreground">Demo: username and password are not checked yet.</p>
          </div>
        </form>
      </main>
    </div>
  )
}
