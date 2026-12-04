import { useMutation, useQuery } from '@tanstack/react-query'
import { CircleCheck, CircleX, Send } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { Page, Section } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { TargetRow } from '@/features/targets'
import { api } from '@/lib/api'
import { useStages } from '@/lib/hooks'
import { useMe } from '@/lib/me'
import { currentPalette, type Palette, setPalette } from '@/lib/palette'
import { cn } from '@/lib/utils'

type EmailStatus = { configured: boolean; host: string | null; from: string | null; app_url: string | null }

/** Manager settings: stage target times and email; plus a hidden colour switch for choosing the brand look. */
export function SettingsPage() {
  const { data: st } = useStages()
  const me = useMe()
  const { data: email } = useQuery({ queryKey: ['email-status'], queryFn: () => api.get<EmailStatus>('/api/settings/email') })
  const [to, setTo] = useState(me?.email ?? '')
  const test = useMutation({
    mutationFn: () => api.post<{ to: string }>('/api/settings/email/test', { to }),
    onSuccess: (r) => toast.success(`Test email sent to ${r.to}`),
    onError: (e: Error) => toast.error(e.message),
  })
  return (
    <Page title="Settings" description="Target times for each stage and how the ERP sends email.">
      <Section title="Target times" aside="Past this, a lot shows as late">
        <div className="divide-y">{st?.stages.map((s) => <TargetRow key={s.key} stage={s} who={st.roles[s.role]} />)}</div>
      </Section>
      <Section title="Email" aside="Invitations and password resets" padded>
        {email && (
          <div className="grid gap-5">
            <div className="flex items-start gap-3">
              {email.configured ? <CircleCheck className="mt-0.5 size-5 text-success" /> : <CircleX className="mt-0.5 size-5 text-destructive" />}
              <div>
                <p className="font-medium">{email.configured ? 'Email is set up' : 'Email is not set up'}</p>
                <p className="text-sm text-muted-foreground">
                  {email.configured ? <>Sending as <b className="text-foreground">{email.from}</b> through {email.host}. Links point to {email.app_url ?? 'this site'}.</>
                    : 'Without email, invitations and resets give you a link to copy instead.'}
                </p>
              </div>
            </div>
            {email.configured && (
              <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); test.mutate() }}>
                <label className="grid min-w-72 flex-1 gap-1.5 text-sm font-medium sm:max-w-md">Send a test email to
                  <Input type="email" value={to} onChange={(e) => setTo(e.target.value)} /></label>
                <Button type="submit" disabled={test.isPending || !to}><Send />Send test</Button>
              </form>
            )}
          </div>
        )}
      </Section>
      <PaletteSwitch />
    </Page>
  )
}

/** Hidden: shows only when the pointer rests on the bottom-right corner. */
function PaletteSwitch() {
  const [palette, setState] = useState<Palette>(currentPalette)
  const pick = (p: Palette) => { setPalette(p); setState(p) }
  return (
    <div className="group fixed right-0 bottom-0 z-30 p-3">
      <div className="flex items-center gap-1 rounded-full border bg-card p-1 opacity-0 shadow-md transition-opacity duration-200 group-hover:opacity-100 focus-within:opacity-100">
        {([['green', '#0c3c3a', 'Emsworth green'], ['charcoal', '#1c1c1a', 'Charcoal']] as const).map(([key, colour, name]) => (
          <button key={key} type="button" title={name} aria-label={`Use ${name}`} aria-pressed={palette === key} onClick={() => pick(key)}
            className={cn('flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition', palette === key ? 'bg-muted' : 'text-muted-foreground hover:bg-muted/60')}>
            <span className="size-3.5 rounded-full ring-1 ring-black/10" style={{ background: colour }} />{name}
          </button>
        ))}
      </div>
    </div>
  )
}
