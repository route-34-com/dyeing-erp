import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, CircleAlert, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthShell } from '@/features/pick'
import { api } from '@/lib/api'
import { homeFor } from '@/lib/me'
import type { Me } from '@/lib/types'
import { Loading, Spinner } from '@/components/ui/spinner'

const tokenFromHash = () => new URLSearchParams(window.location.hash.slice(1)).get('t') ?? ''

/** Lists what a team may do, so a new person knows their access before they join. */
export function AccessList({ team, lines }: { team: string; lines: string[] }) {
  return (
    <div className="rounded-xl border bg-muted/40 px-4 py-3 transition duration-150 hover:-translate-y-0.5 hover:shadow-md">
      <p className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="size-4" />What you can do as {team}</p>
      <ul className="mt-2 grid gap-1.5 text-sm">
        {lines.map((l) => (
          <li key={l} className="flex gap-2">
            {l.startsWith('No access') ? <CircleAlert className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" /> : <Check className="mt-0.5 size-3.5 shrink-0 text-success" />}
            <span className={l.startsWith('No access') ? 'text-muted-foreground' : ''}>{l}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Expired() {
  return (
    <div className="grid gap-4 text-center">
      <h1 className="text-xl font-semibold">This link no longer works</h1>
      <p className="text-sm text-muted-foreground">It has expired or was already used. Ask the manager to send a new one.</p>
      <Button nativeButton={false} render={<Link to="/" />} variant="outline">Go to sign in</Button>
    </div>
  )
}

function useSignedIn() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  return async () => {
    const me = await qc.fetchQuery({ queryKey: ['me'], queryFn: () => api.get<Me>('/api/me'), staleTime: 0 })
    window.history.replaceState(null, '', window.location.pathname)
    navigate(homeFor(me), { replace: true })
  }
}

/** Invitation link: shows who it's for and their access, then sets username and password. */
export function InvitePage() {
  const [token] = useState(tokenFromHash)
  const { data, isError, isLoading } = useQuery({
    queryKey: ['invite', token], retry: false, enabled: !!token,
    queryFn: () => api.post<{ email: string; name: string; role: string; team: string; access: string[] }>('/api/auth/invite', { token }),
  })
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const signedIn = useSignedIn()
  const join = useMutation({
    mutationFn: () => api.post('/api/auth/accept-invite', { token, username, password }),
    onSuccess: () => { toast.success('Welcome to Evergreen Fabric Process'); signedIn() },
    onError: (e: Error) => toast.error(e.message),
  })
  const mismatch = again.length > 0 && again !== password
  return (
    <AuthShell>
      {!token || isError ? <Expired /> : isLoading || !data ? <Loading /> : (
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (!mismatch) join.mutate() }}>
          <div className="text-center">
            <h1 className="text-2xl font-semibold tracking-tight">Welcome{data.name ? `, ${data.name}` : ''}</h1>
            <p className="mt-1 text-sm text-muted-foreground">You've been invited to join as <b className="text-foreground">{data.team}</b> · {data.email}</p>
          </div>
          <AccessList team={data.team} lines={data.access} />
          <div className="grid gap-1.5">
            <Label htmlFor="u">Choose a username</Label>
            <Input id="u" className="h-11" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} placeholder="e.g. ravi" />
            <p className="text-xs text-muted-foreground">Small letters, numbers, dot, dash or underscore.</p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="p">Choose a password</Label>
            <Input id="p" className="h-11" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <p className="text-xs text-muted-foreground">At least 8 characters.</p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="p2">Type it again</Label>
            <Input id="p2" className="h-11" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} aria-invalid={mismatch} />
            {mismatch && <p className="text-xs text-destructive">The two passwords don't match.</p>}
          </div>
          <Button type="submit" className="h-11 text-base" disabled={join.isPending || !username || password.length < 8 || again !== password}>{join.isPending && <Spinner />}Activate my account</Button>
        </form>
      )}
    </AuthShell>
  )
}

/** Reset link: choose a new password, then sign in. */
export function ResetPage() {
  const [token] = useState(tokenFromHash)
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [done, setDone] = useState(false)
  const reset = useMutation({
    mutationFn: () => api.post('/api/auth/reset-password', { token, password }),
    onSuccess: () => { setDone(true); window.history.replaceState(null, '', window.location.pathname) },
    onError: (e: Error) => toast.error(e.message),
  })
  const mismatch = again.length > 0 && again !== password
  return (
    <AuthShell>
      {!token ? <Expired /> : done ? (
        <div className="grid gap-4 text-center">
          <h1 className="text-xl font-semibold">Password changed</h1>
          <p className="text-sm text-muted-foreground">You were signed out everywhere. Sign in with your new password.</p>
          <Button nativeButton={false} render={<Link to="/" />}>Go to sign in</Button>
        </div>
      ) : (
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (!mismatch) reset.mutate() }}>
          <div className="text-center">
            <h1 className="text-2xl font-semibold tracking-tight">Choose a new password</h1>
            <p className="mt-1 text-sm text-muted-foreground">At least 8 characters.</p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="np">New password</Label>
            <Input id="np" className="h-11" type="password" autoComplete="new-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="np2">Type it again</Label>
            <Input id="np2" className="h-11" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} aria-invalid={mismatch} />
            {mismatch && <p className="text-xs text-destructive">The two passwords don't match.</p>}
          </div>
          <Button type="submit" className="h-11 text-base" disabled={reset.isPending || password.length < 8 || again !== password}>{reset.isPending && <Spinner />}Save new password</Button>
        </form>
      )}
    </AuthShell>
  )
}
