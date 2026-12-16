import { COATED, TEXTILE } from '@/lib/pantone-codes'

export type Pantone = { code: string; hex: string; name?: string }

let known: Map<string, Pantone> | null = null

/** Every known Pantone code with its approximate screen colour; read once, on first use. */
function codes() {
  if (!known) {
    known = new Map()
    for (const item of COATED.split(',')) { const [code, hex] = item.split(':'); known.set(code, { code: `${code} C`, hex: `#${hex}` }) }
    for (const item of TEXTILE.split(',')) { const [code, hex, name] = item.split(':'); known.set(code, { code: `${code} TCX`, hex: `#${hex}`, name }) }
  }
  return known
}

/** Find a typed Pantone code such as 18-4017, 18-4017 TCX, 213C or Pantone 213. */
export function pantoneOf(typed: string): Pantone | undefined {
  const code = typed.trim().toUpperCase().replace(/^PANTONE\s*/, '').match(/^(\d{2}-\d{4}|\d{3,4})\s*(TCX|TPX|TPG|C|U|CP)?$/)
  return code ? codes().get(code[1]) : undefined
}

/** Find a Pantone code inside a shade name, such as Night Owl 18-4017 TCX or Pantone 213 C. */
export function pantoneIn(name: string): Pantone | undefined {
  const textile = name.match(/\b\d{2}-\d{4}\b/)
  const coated = name.match(/\b(?:pantone\s+(\d{3,4})|(\d{3,4})\s*C)\b/i)
  return textile ? codes().get(textile[0]) : coated ? codes().get(coated[1] ?? coated[2]) : undefined
}
