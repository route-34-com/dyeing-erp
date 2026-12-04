import type { Role } from '@/lib/types'

/** Colour sets, written out in full so Tailwind keeps every class. */
export const TONES = {
  indigo: { glow: 'bg-indigo-500', chip: 'bg-indigo-100 text-indigo-700', solid: 'bg-indigo-600 text-white', soft: 'bg-indigo-50/80', ring: 'ring-indigo-400', text: 'text-indigo-700', bar: 'from-indigo-600 to-violet-600', border: 'border-indigo-200' },
  amber: { glow: 'bg-amber-500', chip: 'bg-amber-100 text-amber-700', solid: 'bg-amber-500 text-white', soft: 'bg-amber-50/80', ring: 'ring-amber-400', text: 'text-amber-700', bar: 'from-amber-500 to-orange-500', border: 'border-amber-200' },
  violet: { glow: 'bg-violet-500', chip: 'bg-violet-100 text-violet-700', solid: 'bg-violet-600 text-white', soft: 'bg-violet-50/80', ring: 'ring-violet-400', text: 'text-violet-700', bar: 'from-violet-600 to-fuchsia-600', border: 'border-violet-200' },
  sky: { glow: 'bg-sky-500', chip: 'bg-sky-100 text-sky-700', solid: 'bg-sky-600 text-white', soft: 'bg-sky-50/80', ring: 'ring-sky-400', text: 'text-sky-700', bar: 'from-sky-600 to-cyan-500', border: 'border-sky-200' },
  teal: { glow: 'bg-teal-500', chip: 'bg-teal-100 text-teal-700', solid: 'bg-teal-600 text-white', soft: 'bg-teal-50/80', ring: 'ring-teal-400', text: 'text-teal-700', bar: 'from-teal-600 to-emerald-500', border: 'border-teal-200' },
  emerald: { glow: 'bg-emerald-500', chip: 'bg-emerald-100 text-emerald-700', solid: 'bg-emerald-600 text-white', soft: 'bg-emerald-50/80', ring: 'ring-emerald-400', text: 'text-emerald-700', bar: 'from-emerald-600 to-teal-500', border: 'border-emerald-200' },
  rose: { glow: 'bg-rose-500', chip: 'bg-rose-100 text-rose-700', solid: 'bg-rose-600 text-white', soft: 'bg-rose-50/80', ring: 'ring-rose-400', text: 'text-rose-700', bar: 'from-rose-600 to-red-500', border: 'border-rose-200' },
  orange: { glow: 'bg-orange-500', chip: 'bg-orange-100 text-orange-700', solid: 'bg-orange-500 text-white', soft: 'bg-orange-50/80', ring: 'ring-orange-400', text: 'text-orange-700', bar: 'from-orange-500 to-amber-500', border: 'border-orange-200' },
  slate: { glow: 'bg-slate-400', chip: 'bg-slate-100 text-slate-700', solid: 'bg-slate-700 text-white', soft: 'bg-slate-50/80', ring: 'ring-slate-400', text: 'text-slate-700', bar: 'from-slate-700 to-slate-500', border: 'border-slate-200' },
} as const

export type Tone = keyof typeof TONES

/** Each team has its own colour, used on its screen, its board column and the login tile. */
export const ROLE_TONE: Record<Role, Tone> = {
  stores: 'amber', lab: 'violet', dyeing: 'indigo', finishing: 'teal', qc: 'rose', dispatch: 'sky', manager: 'slate',
}
