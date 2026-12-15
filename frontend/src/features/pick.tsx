import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Eye, EyeOff } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { toast } from 'sonner'

import { Brand } from '@/components/shared/brand'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api } from '@/lib/api'
import { homeFor, useMeQuery } from '@/lib/me'
import type { Me, Meta } from '@/lib/types'
import { Loading, Spinner } from '@/components/ui/spinner'

/** Sign in with username or email and password; on the demo data, one click fills a demo account. */
export function PickPage() {
  const { data: me, isLoading } = useMeQuery()
  const { data: meta } = useQuery({ queryKey: ['meta'], queryFn: () => api.get<Meta>('/api/meta') })
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [forgot, setForgot] = useState(false)
  const navigate = useNavigate()
  const qc = useQueryClient()
  const login = useMutation({
    mutationFn: (v: { username: string; password: string }) => api.post('/api/login', v),
    onSuccess: async () => {
      const fresh = await qc.fetchQuery({ queryKey: ['me'], queryFn: () => api.get<Me>('/api/me'), staleTime: 0 })
      navigate(homeFor(fresh), { replace: true })
    },
    onError: (e: Error) => toast.error(e.message),
  })
  const open = meta ? !meta.auth_required : false
  if (me) return <Navigate to={homeFor(me)} replace />
  if (isLoading) return <Loading className="min-h-svh" />
  if (open && meta && meta.demo_accounts.length > 0) {
    return (
      <AuthShell>
        <div className="text-center">
          <h1 className="text-2xl font-semibold tracking-tight">Who are you?</h1>
          <p className="mt-1 text-sm text-muted-foreground">Tap your team to go in.</p>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3">
          {meta.demo_accounts.map((a, i) => (
            <Button key={a.username} type="button" variant={a.username === 'manager' ? 'default' : 'outline'}
              className={(a.username === 'manager' || (i === meta.demo_accounts.length - 2 && i % 2 === 0) ? 'col-span-2 ' : '') + 'h-14 text-base font-semibold'}
              disabled={login.isPending} onClick={() => login.mutate({ username: a.username, password: meta.demo_password ?? '' })}>
              {login.isPending && login.variables?.username === a.username && <Spinner />}{a.team}
            </Button>
          ))}
        </div>
      </AuthShell>
    )
  }
  return (
    <AuthShell>
      <form className="grid gap-4" onSubmit={(e) => {
        e.preventDefault()
        const f = new FormData(e.currentTarget)
        const v = { username: String(f.get('username') ?? '').trim(), password: String(f.get('password') ?? '') }
        if (!v.username) { toast.error('Type your username or email'); return }
        if (!open && !v.password) { toast.error('Type your password'); return }
        login.mutate(v)
      }}>
        <div className="text-center">
          <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
          <p className="mt-1 text-sm text-muted-foreground">Use the username or email and password from your invitation.</p>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="username">Username or email</Label>
          <Input id="username" name="username" className="h-11" autoComplete="username" autoFocus value={username} onChange={(e) => setUsername(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <button type="button" className="text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" onClick={() => setForgot(true)}>Forgot password?</button>
          </div>
          <div className="relative">
            <Input id="password" name="password" className="h-11 pr-11" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}
              className="absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted">
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </div>
        <Button type="submit" className="h-11 text-base" disabled={login.isPending}>
          {login.isPending ? <><Spinner />Signing in…</> : <>Sign in<ArrowRight /></>}
        </Button>
      </form>
      {forgot && <ForgotDialog onClose={() => setForgot(false)} />}
    </AuthShell>
  )
}

function ForgotDialog({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState('')
  const [answer, setAnswer] = useState('')
  const send = useMutation({
    mutationFn: () => api.post<{ message: string }>('/api/auth/forgot-password', { email }),
    onSuccess: (r) => setAnswer(r.message),
    onError: (e: Error) => toast.error(e.message),
  })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reset your password</DialogTitle>
          <DialogDescription>Enter the email on your account. We'll send a link to choose a new password.</DialogDescription>
        </DialogHeader>
        {answer ? <p className="rounded-lg border bg-muted/50 px-4 py-3 text-sm">{answer}</p> : (
          <form id="forgot" className="grid gap-1.5" onSubmit={(e) => { e.preventDefault(); send.mutate() }}>
            <Label htmlFor="forgot-email">Email</Label>
            <Input id="forgot-email" type="email" autoFocus className="h-11" value={email} onChange={(e) => setEmail(e.target.value)} />
          </form>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{answer ? 'Close' : 'Cancel'}</Button>
          {!answer && <Button type="submit" form="forgot" disabled={send.isPending || !email}>{send.isPending && <Spinner />}Send reset link</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** The centred card every signed-out page uses. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh items-center justify-center bg-background px-4 py-10 sm:px-8">
      <main className="flex w-full max-w-[460px] flex-col items-center gap-8">
        <Brand tone="dark" className="scale-110" />
        <div className="w-full rounded-2xl border bg-card p-6 shadow-sm sm:p-8">{children}</div>
      </main>
    </div>
  )
}
