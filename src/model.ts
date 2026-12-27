export type DateKey = string // yyyy-mm-dd in local calendar
export type Arm = 'A' | 'B'
export type Reading = string | number | boolean
export interface Marker {
  id: string
  name: string
  kind: 'number' | 'choice' | 'boolean' | 'time'
  unit?: string
  choices?: string[]
  required?: boolean
  // If set, a deviation is triggered when the daily value fails this test
  rule?: { arm: Arm | 'both'; op: '<=' | '>=' | '='; value: Reading }
}
export interface Observation {
  date: DateKey
  markerId: string
  value: Reading
  source: string
}
export interface Protocol {
  name: string
  question: string
  primary: Marker
  markers: Marker[] // additional, excludes primary
  a: string
  b: string
  start: DateKey
  pairs: number
  effect: number
  pairedSd: number
  // days between condition and primary outcome
  lag: 0 | 1
}
export interface DayLog {
  date: DateKey
  values: Record<string, Reading>
  actual?: Arm | 'other'
  note?: string
  deviation?: string // optional manual reason
  events?: { time: string; label: string; amount?: string }[]
  syncCoffee?: boolean
}
export interface Run extends Protocol {
  id: string
  status: 'active' | 'complete'
  schedule: Arm[]
  logs: DayLog[]
  created: string
  finished?: string
  simulated?: boolean
  replay?: boolean
  frozen?: Observation[]
}
export interface Message {
  role: 'user' | 'assistant'
  text: string
  ai?: boolean
}
export interface Lab {
  runs: Run[]
  observations: Observation[]
  markers: Marker[] // imported marker definitions
  threads: Record<string, Message[]>
}
export interface Day {
  date: DateKey
  arm: Arm
  log?: DayLog
  primary?: number
  values: Record<string, Reading>
  deviations: string[]
  missing: string[] // names
}
export interface Estimate {
  n: number // pairs
  meanA?: number
  meanB?: number
  effect?: number // B - A
  lower?: number
  upper?: number
  p?: number
}
export interface Report extends Estimate {
  sensitivity: Estimate
  correlations: { marker: Marker; r: number; n: number }[]
  warnings: string[]
}
export interface ImportColumn {
  key: string
  marker?: Marker
}
export interface ImportResult {
  markers: Marker[]
  observations: Observation[]
  issues: string[]
  source: string
  columns?: ImportColumn[]
  dateColumn?: string
}
export interface ImportOptions {
  format?: 'csv' | 'apple' | 'whoop'
  dateColumn?: string
  mappings?: Record<string, Marker | null>
}
// Expected exports from src/engine/index.ts
// today(): DateKey
// shift(date: DateKey, days: number): DateKey
// schedule(pairs: number): Arm[]
// days(run: Run, observations: Observation[]): Day[] // include all planned dates
// report(run: Run, observations: Observation[]): Report
// baseline(markerId: string, observations: Observation[]): { pairedSd?: number; n: number }
// plan(effect: number, pairedSd: number, pairs: number): { pairs: number; power: number } // power fraction
// importData(file: File | string, options?: ImportOptions): Promise<ImportResult>
// merge(existing: Observation[], incoming: Observation[]): Observation[]
// demo(): Lab
// markers: Marker[] // built-in metrics for wearable imports etc
