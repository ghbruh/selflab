// Preserve source-local dates, including for devices in other time zones.
export function dateOnly(cell: string): string | undefined {
  const iso = /^(\d{4})[-/](\d\d?)[-/](\d\d?)(?:$|[ T])/i.exec(cell)
  const us = /^(\d\d?)\/(\d\d?)\/(\d{4})(?:$|[ T])/i.exec(cell)
  const fields = iso ? [iso[1], iso[2], iso[3]] : us ? [us[3], us[1], us[2]] : null
  if (!fields) return
  const date = fields.map(value => value.padStart(2, '0')).join('-')
  const parsed = new Date(date + 'T00:00:00Z')
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().startsWith(date) ? date : undefined
}

export function numeric(cell: string, decimalComma = false): number | undefined {
  const v = cell.replace(/\s*%$/, '')
  const normalized = decimalComma ? v.replace(',', '.') :
    /^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(v) ? v.replaceAll(',', '') : v
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(normalized)) return
  const number = Number(normalized)
  if (Number.isFinite(number)) return number
}
