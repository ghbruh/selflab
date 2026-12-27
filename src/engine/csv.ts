import Papa from 'papaparse'
import type { ImportOptions, ImportResult, Marker, Observation, Reading } from '../model'
import { metric } from './markers'
import { dateOnly, numeric } from './parse'

const norm = (key: string) => key.toLowerCase().replace(/[^\p{L}0-9]/gu, '')
const aliases = new Map<string, string>()
for (const [id, headers] of Object.entries({
  sleep: ['Sleep duration', 'Sleep minutes', 'Asleep duration (min)', 'TotalMinutesAsleep', 'Sleep duration (min)', 'Sleep (min)', 'Sleep hours', 'Sleep (h)', 'Sleep duration (hours)', 'Total sleep (min)', 'Total sleep duration (min)'],
  steps: ['Steps', 'TotalSteps', 'Step count', 'Steps (count)'],
  active: ['Active minutes', 'VeryActiveMinutes', 'Active time (min)', 'Exercise minutes'],
  inBed: ['Time in bed (min)', 'TotalTimeInBed', 'In bed duration (min)', 'In bed minutes'],
  rhr: ['Resting heart rate', 'Resting heart rate (bpm)', 'Resting HR', 'RHR', 'RHR bpm'],
  hrv: ['HRV', 'HRV ms', 'Heart rate variability (ms)'],
  recovery: ['Recovery score %', 'Recovery %'],
  strain: ['Day Strain', 'Strain'],
  efficiency: ['Sleep efficiency %'],
  rem: ['REM duration (min)', 'REM sleep (min)'],
  deep: ['Deep (SWS) duration (min)', 'Deep sleep (min)'],
  oxygen: ['Blood oxygen %', 'SpO2 %'],
  respiration: ['Respiratory rate (rpm)'],
  energy: ['Energy burned (cal)', 'Energy burned (kcal)', 'Calories'],
  caffeine: ['Caffeine (mg)'],
})) for (const header of headers) aliases.set(norm(header), id)

function infer(key: string, index: number, rows: string[][], decimalComma: boolean, whoop: boolean): Marker | undefined {
  const normalized = norm(key)
  const id = aliases.get(normalized)
  if (id) return { ...metric(id) }
  if (whoop || !normalized || /^(?:id|userid|subjectid|personid|participantid|recordid|accountid|email|name|phone|dob|timestamp)$/.test(normalized)) return
  const samples = rows.slice(0, 200).map(row => row[index]?.trim()).filter(Boolean)
  const name = key.replace(/[_]+/g, ' ').trim().slice(0, 100)
  const marker = { name, id: 'csv_' + normalized.slice(0, 128) }
  if (samples.length && samples.every(v => /^(?:true|false|yes|no)$/i.test(v))) return { ...marker, kind: 'boolean' }
  if (samples.length && samples.every(v => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v))) return { ...marker, kind: 'time' }
  if (samples.some(v => numeric(v, decimalComma) != null)) {
    const unit = /\(([^()]{1,16})\)$/.exec(name)?.[1]
    return { ...marker, kind: 'number', unit, name: unit ? name.slice(0, -unit.length - 2).trim() || name : name }
  }
}

function reading(cell: string, marker: Marker, key: string, decimalComma: boolean): Reading | undefined {
  if (marker.kind === 'choice') return marker.choices?.find(c => c.toLowerCase() === cell.toLowerCase())
  if (marker.kind === 'boolean') {
    if (/^(?:true|yes|1)$/i.test(cell)) return true
    if (/^(?:false|no|0)$/i.test(cell)) return false
    return
  }
  if (marker.kind === 'time') return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(cell) ? cell : undefined
  const value = numeric(cell, decimalComma)
  if (value == null) return
  if (marker.id === 'sleep' && /^(?:sleep(?:duration)?(?:hours?|hrs?|h))$/.test(norm(key))) return Math.round(value * 600) / 10
  return value
}

export function readCsv(text: string, options: ImportOptions): ImportResult {
  const parsed = Papa.parse<string[]>(text.replace(/^\uFEFF/, ''), {
    header: false, skipEmptyLines: 'greedy', delimitersToGuess: [',', ';', '\t', '|'],
  })
  if (parsed.errors.some(e => e.type === 'Quotes')) throw new Error('Invalid CSV quoting. Check the file and try again.')
  const [header, ...rows] = parsed.data
  const keys = header?.map(k => k.trim()) ?? []
  if (keys.length < 2 || !rows.length) throw new Error('Use a CSV with a date column and at least one measurement.')
  if (keys.length > 300 || rows.length > 150000) throw new Error('Split the CSV into fewer rows or columns.')
  if (new Set(keys).size !== keys.length || keys.some(k => !k || k in Object.prototype || k === 'prototype')) {
    throw new Error('Use unique, nonempty column headers.')
  }
  const decimalComma = parsed.meta.delimiter === ';'
  const find = (...names: string[]) => names.map(n => keys.find(k => norm(k) === n)).find(Boolean)
  const dateKey = find('date', 'day', 'sleepday', 'activitydate', 'timestamp', 'datetime', 'startdate', 'time')
  const cycleKey = find('cyclestarttime')
  const wakeKey = find('wakeonset')
  const isWhoop = options.format === 'whoop' || !!(cycleKey && (wakeKey || find('recoveryscore', 'daystrain')))
  const dateColumn = options.dateColumn ?? (isWhoop ? wakeKey || cycleKey || dateKey : dateKey || wakeKey) ?? keys[0]
  if (!keys.includes(dateColumn)) throw new Error('Select a date column found in this CSV.')
  const dateIndex = keys.indexOf(dateColumn)
  const napIndex = keys.findIndex(k => norm(k) === 'nap')
  const source = isWhoop ? 'WHOOP' : 'CSV'
  const issues: string[] = []
  const columns = keys.map((key, i) => ({
    key, marker: key === dateColumn ? undefined :
      options.mappings && Object.hasOwn(options.mappings, key) ? options.mappings[key] ?? undefined :
        infer(key, i, rows, decimalComma, isWhoop),
  }))
  const selections = columns.flatMap(({ key, marker }, index) => marker ? [{ key, marker, index }] : [])
  const markers = [...new Map(selections.map(s => [s.marker.id, s.marker])).values()]
  if (markers.length !== selections.length) issues.push('Multiple columns use the same marker. Keep a single column for that marker.')
  const daily = new Map<string, Observation>()
  let badDates = 0, badValues = 0, naps = 0, repeated = 0, badRows = 0
  for (const row of rows) {
    if (row.length !== keys.length) { badRows++; continue }
    if (isWhoop && napIndex >= 0 && /^(?:1|true|yes)$/i.test(row[napIndex].trim())) { naps++; continue }
    const date = dateOnly(row[dateIndex].trim())
    if (!date) { badDates++; continue }
    for (const { marker, index, key } of selections) {
      const cell = row[index].trim()
      if (!cell || /^(?:n\/?a|null|nan|-)$/i.test(cell)) continue
      const value = reading(cell, marker, key, decimalComma)
      if (value == null || (typeof value === 'number' && !Number.isFinite(value))) { badValues++; continue }
      const id = date + ':' + marker.id
      if (daily.has(id)) repeated++
      daily.set(id, { date, markerId: marker.id, value, source })
    }
  }
  if (!selections.length) issues.push('No measurements recognized. Check your file type or select a marker.')
  if (naps) issues.push('Excluded ' + naps + ' nap rows.')
  if (badRows) issues.push('Skipped ' + badRows + ' rows with unexpected column counts.')
  if (badDates) issues.push('Skipped ' + badDates + ' missing or invalid dates. Use YYYY-MM-DD or MM/DD/YYYY.')
  if (badValues) issues.push('Skipped ' + badValues + ' invalid values.')
  if (repeated) issues.push('Replaced ' + repeated + ' repeated day and marker values with the last entry.')
  return { source, markers, observations: [...daily.values()].sort((a, b) => a.date.localeCompare(b.date)), columns, dateColumn, issues }
}
