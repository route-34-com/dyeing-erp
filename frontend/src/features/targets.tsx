import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'

import { Page, Section } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useStages } from '@/lib/hooks'
import { ROLE_ICON } from '@/lib/roles'
import type { Stage } from '@/lib/types'
import { Spinner } from '@/components/ui/spinner'

/** Manager sets how many hours each stage should take; past that a lot shows as late. */
export function TargetsPage() {
  const { data } = useStages()
  return (
    <Page title="Target times" description="How long each stage should take, counted from when the lot reaches it. Past this, it shows as late.">
      <Section>
        <div className="divide-y">{data?.stages.map((s) => <TargetRow key={s.key} stage={s} who={data.roles[s.role]} />)}</div>
      </Section>
    </Page>
  )
}

export function TargetRow({ stage, who }: { stage: Stage; who: string }) {
  const [value, setValue] = useState(String(stage.target_hours))
  const qc = useQueryClient()
  const save = useMutation({
    mutationFn: () => api.put(`/api/stages/${stage.key}`, { target_hours: value }),
    onSuccess: () => { toast.success('Saved'); qc.invalidateQueries() },
    onError: (e: Error) => toast.error(e.message),
  })
  return (
    <form className="flex items-center gap-3 px-4 py-3" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-foreground">{(() => { const I = ROLE_ICON[stage.role]; return <I className="size-4" /> })()}</span>
      <div className="min-w-0 flex-1"><div className="font-medium">{stage.position}. {stage.name}</div><div className="text-xs text-muted-foreground">{who} team</div></div>
      <Input className="h-10 w-20 text-right tabular-nums" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
      <span className="w-10 text-sm text-muted-foreground">hours</span>
      <Button type="submit" className="h-10" disabled={save.isPending || value === String(stage.target_hours)}>{save.isPending && <Spinner />}Save</Button>
    </form>
  )
}
