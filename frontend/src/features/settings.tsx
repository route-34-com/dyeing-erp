import { useState } from 'react'

import { Page, Section } from '@/components/shared/page'
import { Loading } from '@/components/ui/spinner'
import { TargetRow } from '@/features/targets'
import { useStages } from '@/lib/hooks'
import { currentPalette, type Palette, setPalette } from '@/lib/palette'
import { cn } from '@/lib/utils'

/** Manager settings: stage target times; plus a hidden colour switch for choosing the brand look. */
export function SettingsPage() {
  const { data: st } = useStages()
  return (
    <Page title="Settings" description="How long each stage should take before a batch counts as late.">
      <Section title="Target times" aside="Past this, a batch shows as late">
        {!st && <Loading />}
        <div className="divide-y">{st?.stages.map((s) => <TargetRow key={s.key} stage={s} who={st.roles[s.role]} />)}</div>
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
    <div className="group fixed right-0 bottom-0 z-30 hidden p-3 md:block">
      <div className="flex items-center gap-1 rounded-full border bg-card p-1 opacity-0 shadow-md transition-opacity duration-200 group-hover:opacity-100 focus-within:opacity-100">
        {([['green', '#0c3c3a', 'Evergreen'], ['charcoal', '#1c1c1a', 'Charcoal']] as const).map(([key, colour, name]) => (
          <button key={key} type="button" title={name} aria-label={`Use ${name}`} aria-pressed={palette === key} onClick={() => pick(key)}
            className={cn('flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition', palette === key ? 'bg-muted' : 'text-muted-foreground hover:bg-muted/60')}>
            <span className="size-3.5 rounded-full ring-1 ring-black/10" style={{ background: colour }} />{name}
          </button>
        ))}
      </div>
    </div>
  )
}
