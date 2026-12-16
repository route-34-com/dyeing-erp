type Cell = string | number | boolean | null | undefined

const quote = (v: Cell) => {
  const text = v === null || v === undefined ? '' : String(v)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** Download rows as a CSV file Excel opens correctly (UTF-8 with BOM), named with today's date unless told not to. */
export function downloadCsv(name: string, rows: Cell[][], dated = true) {
  const body = '﻿' + rows.map((r) => r.map(quote).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([body], { type: 'text/csv;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: `${name}${dated ? `-${new Date().toISOString().slice(0, 10)}` : ''}.csv` })
  a.click()
  URL.revokeObjectURL(url)
}
