export type Palette = 'green' | 'charcoal'
const KEY = 'dye.palette'

export const currentPalette = (): Palette => (localStorage.getItem(KEY) === 'charcoal' ? 'charcoal' : 'green')

export function applyPalette(p: Palette = currentPalette()) {
  if (p === 'charcoal') document.documentElement.dataset.palette = 'charcoal'
  else delete document.documentElement.dataset.palette
}

export function setPalette(p: Palette) {
  localStorage.setItem(KEY, p)
  applyPalette(p)
}
