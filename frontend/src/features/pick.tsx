import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Eye, EyeOff, LoaderCircle } from 'lucide-react'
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
import { ROLE_ICON } from '@/lib/roles'
import type { Me, Meta, Role } from '@/lib/types'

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
    mutationFn: () => api.post('/api/login', { username, password }),
    onSuccess: async () => {
      const fresh = await qc.fetchQuery({ queryKey: ['me'], queryFn: () => api.get<Me>('/api/me'), staleTime: 0 })
      navigate(homeFor(fresh), { replace: true })
    },
    onError: (e: Error) => toast.error(e.message),
  })
  if (me) return <Navigate to={homeFor(me)} replace />
  if (isLoading) return null
  return (
    <AuthShell>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); login.mutate() }}>
        <div className="text-center">
          <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
          <p className="mt-1 text-sm text-muted-foreground">Use the username or email and password from your invitation.</p>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="username">Username or email</Label>
          <Input id="username" className="h-11" autoComplete="username" autoFocus value={username} onChange={(e) => setUsername(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <button type="button" className="text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" onClick={() => setForgot(true)}>Forgot password?</button>
          </div>
          <div className="relative">
            <Input id="password" className="h-11 pr-11" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}
              className="absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted">
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </div>
        <Button type="submit" className="h-11 text-base" disabled={login.isPending || !username || !password}>
          {login.isPending ? <LoaderCircle className="animate-spin" /> : <>Sign in<ArrowRight /></>}
        </Button>
      </form>
      {meta?.demo && (
        <div className="mt-6 border-t pt-5">
          <p className="text-center text-xs font-medium tracking-wide text-muted-foreground uppercase">Demo accounts · password {meta.demo_password}</p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {meta.demo_accounts.map((a) => {
              const Icon = ROLE_ICON[a.username as Role]
              return (
                <button key={a.username} type="button" onClick={() => { setUsername(a.username); setPassword(meta.demo_password ?? '') }}
                  className="flex items-center gap-2 rounded-lg border bg-background px-2.5 py-2 text-left text-sm shadow-xs transition hover:-translate-y-0.5 hover:border-foreground/40 hover:shadow-sm">
                  <Icon className="size-4 shrink-0 text-muted-foreground" /><span className="truncate">{a.team}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}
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
          {!answer && <Button type="submit" form="forgot" disabled={send.isPending || !email}>Send reset link</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** The centred card every signed-out page uses. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col items-center bg-background px-4 py-6 sm:px-8">
      <Brand tone="dark" className="items-center" />
      <main className="my-auto w-full max-w-[460px] py-6">
        <div className="rounded-2xl border bg-card p-6 shadow-sm sm:p-8">{children}</div>
      </main>
    </div>
  )
}
