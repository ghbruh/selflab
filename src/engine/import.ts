import type { ImportOptions, ImportResult, Observation } from '../model'
import { readApple } from './apple'
import { readCsv } from './csv'

export function merge(existing: Observation[], incoming: Observation[]): Observation[] {
  const data = new Map<string, Observation>()
  for (const rows of [existing, incoming]) {
    for (const obs of rows) data.set(obs.date + ':' + obs.markerId, obs)
  }
  return [...data.values()].sort((a, b) => a.date.localeCompare(b.date))
}

export async function importData(file: File | string, options: ImportOptions = {}): Promise<ImportResult> {
  const head = (typeof file === 'string' ? file.slice(0, 4096) : await file.slice(0, 4096).text()).trimStart()
  if (!head) throw new Error('The file has no data.')
  if (head.startsWith('PK\u0003\u0004')) throw new Error('Unzip the archive. Select export.xml or a CSV file.')
  if (options.format === 'apple' || (!options.format && head.startsWith('<'))) return readApple(file)
  if (typeof file !== 'string' && file.size > 30 * 1024 * 1024)
    throw new Error('Split the CSV into files smaller than 30 MB.')
  return readCsv(typeof file === 'string' ? file : await file.text(), options)
}
