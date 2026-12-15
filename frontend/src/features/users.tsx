import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Download, KeyRound, MailPlus, MoreHorizontal, Pencil, Power, Send, Trash2, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { Confirm } from '@/components/shared/confirm'
import { Dropdown } from '@/components/shared/dropdown'
import { LoadingRow, Page } from '@/components/shared/page'
import { Stat } from '@/components/shared/stat'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { AccessList } from '@/features/auth-links'
import { api } from '@/lib/api'
import { downloadCsv } from '@/lib/csv'
import { timeText } from '@/lib/hooks'
import type { LinkResult, RoleInfo, UserRow } from '@/lib/types'
import { cn } from '@/lib/utils'
import { Spinner } from '@/components/ui/spinner'

const STATUS: Record<UserRow['status'], [string, string]> = {
  active: ['Active', 'bg-success/10 text-success'], invited: ['Invited', 'bg-warning/15 text-warning-foreground'],
  disabled: ['Switched off', 'bg-muted text-muted-foreground'],
}

function useRoles() {
  return useQuery({ queryKey: ['roles'], queryFn: () => api.get<RoleInfo[]>('/api/roles'), staleTime: Infinity })
}

/** People who can sign in, what team each is on, and the manager's controls. */
export function UsersPage() {
  const { data: users } = useQuery({ queryKey: ['users'], queryFn: () => api.get<UserRow[]>('/api/users') })
  const { data: roles } = useRoles()
  const qc = useQueryClient()
  const [inviting, setInviting] = useState(false)
  const [editing, setEditing] = useState<UserRow | null>(null)
  const [removing, setRemoving] = useState<UserRow | null>(null)
  const [link, setLink] = useState<{ title: string; result: LinkResult } | null>(null)
  const done = (title: string) => (result: LinkResult) => {
    qc.invalidateQueries({ queryKey: ['users'] })
    if (result.emailed) toast.success(`${title} · email sent`)
    else setLink({ title, result })
  }
  const fail = (e: Error) => toast.error(e.message)
  const resend = useMutation({ mutationFn: (u: UserRow) => api.post<LinkResult>(`/api/users/${u.id}/resend-invite`), onSuccess: done('Invitation sent again'), onError: fail })
  const reset = useMutation({ mutationFn: (u: UserRow) => api.post<LinkResult>(`/api/users/${u.id}/reset-link`), onSuccess: done('Password reset link'), onError: fail })
  const toggle = useMutation({
    mutationFn: (u: UserRow) => api.put(`/api/users/${u.id}`, { status: u.status === 'active' ? 'disabled' : 'active' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); toast.success('Saved') }, onError: fail,
  })
  const remove = useMutation({
    mutationFn: (u: UserRow) => api.delete(`/api/users/${u.id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); setRemoving(null); toast.success('Removed') }, onError: fail,
  })
  const teamName = (r: string) => roles?.find((x) => x.key === r)?.name ?? r
  const count = (s: UserRow['status']) => users?.filter((u) => u.status === s).length ?? 0
  return (
    <Page title="Users & Access" description="Invite people by email, choose their team, and see what each team can do."
      actions={<>
        <Button size="lg" variant="outline" disabled={!users} onClick={() => downloadCsv('users', [
          ['Name', 'Email', 'Username', 'Team', 'Status', 'Last signed in'],
          ...(users ?? []).map((u) => [u.name, u.email, u.status === 'invited' ? '' : u.username, teamName(u.role), STATUS[u.status][0], u.last_login_at ?? 'Never']),
        ])}><Download />Export CSV</Button>
        <Button size="lg" onClick={() => setInviting(true)}><UserPlus />Invite person</Button>
      </>}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="People" value={users?.length ?? '–'} />
        <Stat label="Active" value={count('active')} tone="success" />
        <Stat label="Waiting to join" value={count('invited')} tone={count('invited') ? 'warning' : 'default'} />
        <Stat label="Switched off" value={count('disabled')} />
      </div>
      <div className="overflow-hidden rounded-xl border bg-card shadow-xs transition-shadow duration-150 hover:shadow-md">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead className="pl-4">Name</TableHead><TableHead>Team</TableHead><TableHead>Status</TableHead>
              <TableHead>Last signed in</TableHead><TableHead className="w-12 pr-4" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {!users && <LoadingRow span={5} />}
            {users?.map((u) => (
              <TableRow key={u.id}>
                <TableCell className="pl-4">
                  <div className="flex items-center gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted font-semibold">{u.name.charAt(0).toUpperCase()}</span>
                    <span className="min-w-0"><span className="block font-semibold">{u.name}{u.you && <span className="ml-1.5 text-xs font-normal text-muted-foreground">(you)</span>}</span>
                      <span className="block text-sm text-muted-foreground">{u.email ?? '—'}{u.username && u.status !== 'invited' ? ` · ${u.username}` : ''}</span></span>
                  </div>
                </TableCell>
                <TableCell className="font-medium">{teamName(u.role)}</TableCell>
                <TableCell><span className={cn('rounded-md px-2 py-0.5 text-xs font-medium', STATUS[u.status][1])}>{STATUS[u.status][0]}</span></TableCell>
                <TableCell className="text-sm text-muted-foreground">{u.last_login_at ? timeText(u.last_login_at) : 'Never'}</TableCell>
                <TableCell className="pr-4 text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`Actions for ${u.name}`} />}><MoreHorizontal /></DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-52">
                      <DropdownMenuItem onClick={() => setEditing(u)}><Pencil />Edit name, email or team</DropdownMenuItem>
                      {u.status === 'invited' && <DropdownMenuItem onClick={() => resend.mutate(u)}><Send />Send invitation again</DropdownMenuItem>}
                      {u.status === 'active' && <DropdownMenuItem onClick={() => reset.mutate(u)}><KeyRound />Send password reset</DropdownMenuItem>}
                      {u.status !== 'invited' && !u.you && <DropdownMenuItem onClick={() => toggle.mutate(u)}><Power />{u.status === 'active' ? 'Switch off' : 'Switch on'}</DropdownMenuItem>}
                      {!u.you && <><DropdownMenuSeparator /><DropdownMenuItem variant="destructive" onClick={() => setRemoving(u)}><Trash2 />Remove</DropdownMenuItem></>}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <section className="rounded-xl border bg-card p-5 shadow-xs transition-shadow duration-150 hover:shadow-md">
        <h2 className="text-base font-semibold">What each team can do</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {roles?.map((r) => <AccessList key={r.key} team={r.name} lines={r.access} />)}
        </div>
      </section>
      {inviting && <InviteDialog onClose={() => setInviting(false)} onDone={(r) => { setInviting(false); done('Invitation')(r) }} />}
      {editing && <EditDialog user={editing} onClose={() => setEditing(null)} />}
      {removing && (
        <Confirm title={`Remove ${removing.name}?`} action="Remove" busy={remove.isPending} onClose={() => setRemoving(null)} onConfirm={() => remove.mutate(removing)}>
          They can no longer sign in. Batches they worked on keep their name in the history. This can't be undone.
        </Confirm>
      )}
      {link && <LinkDialog title={link.title} result={link.result} onClose={() => setLink(null)} />}
    </Page>
  )
}

function TeamPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { data: roles } = useRoles()
  const picked = roles?.find((r) => r.key === value)
  return (
    <div className="grid gap-3">
      <div className="grid gap-1.5">
        <Label>Team</Label>
        <Dropdown value={value} onChange={onChange} options={(roles ?? []).map((r) => [r.key, r.name])} placeholder="Pick a team" />
      </div>
      {picked && <AccessList team={picked.name} lines={picked.access} />}
    </div>
  )
}

function InviteDialog({ onClose, onDone }: { onClose: () => void; onDone: (r: LinkResult) => void }) {
  const [form, setForm] = useState({ email: '', name: '', role: '' })
  const invite = useMutation({ mutationFn: () => api.post<LinkResult>('/api/users/invite', form), onSuccess: onDone, onError: (e: Error) => toast.error(e.message) })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Invite a person</DialogTitle>
          <DialogDescription>They get an email with a link, valid for 7 days, to choose a username and password.</DialogDescription>
        </DialogHeader>
        <form id="invite" className="grid gap-4" onSubmit={(e) => { e.preventDefault(); invite.mutate() }}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5"><Label htmlFor="ie">Email</Label><Input id="ie" type="email" autoFocus value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div className="grid gap-1.5"><Label htmlFor="in">Name</Label><Input id="in" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Optional" /></div>
          </div>
          <TeamPicker value={form.role} onChange={(role) => setForm({ ...form, role })} />
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="invite" disabled={invite.isPending || !form.email || !form.role}>{invite.isPending ? <Spinner /> : <MailPlus />}Send invitation</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function EditDialog({ user, onClose }: { user: UserRow; onClose: () => void }) {
  const [form, setForm] = useState({ name: user.name, email: user.email ?? '', role: user.role as string })
  const qc = useQueryClient()
  const save = useMutation({
    mutationFn: () => api.put(`/api/users/${user.id}`, form),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); toast.success('Saved'); onClose() },
    onError: (e: Error) => toast.error(e.message),
  })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit {user.name}</DialogTitle>
          <DialogDescription>Changing the team signs them out so their new access applies straight away.</DialogDescription>
        </DialogHeader>
        <form id="edit" className="grid gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5"><Label htmlFor="en">Name</Label><Input id="en" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div className="grid gap-1.5"><Label htmlFor="ee">Email</Label><Input id="ee" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
          </div>
          <TeamPicker value={form.role} onChange={(role) => setForm({ ...form, role })} />
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="edit" disabled={save.isPending}>{save.isPending && <Spinner />}Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function LinkDialog({ title, result, onClose }: { title: string; result: LinkResult; onClose: () => void }) {
  const copy = () => navigator.clipboard.writeText(result.link ?? '').then(() => toast.success('Link copied'))
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{result.warning ?? 'Email is not set up here. Copy the link and send it on WhatsApp or email yourself.'}</DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Input readOnly value={result.link ?? ''} onFocus={(e) => e.target.select()} className="font-mono text-xs" />
          <Button onClick={copy}><Copy />Copy</Button>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Done</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
