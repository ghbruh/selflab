import type { Arm, DateKey, Day, Marker, Observation, Reading, Run } from '../model'
import {coffeeSummary} from './events'

export function today(): DateKey {
  const now = new Date()
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-')
}

// Perform calendar arithmetic in UTC. A local day need not have 24 hours.
export function shift(date: DateKey, offset: number): DateKey {
  const value = new Date(date + 'T00:00:00Z')
  value.setUTCDate(value.getUTCDate() + offset)
  return value.toISOString().slice(0, 10)
}

export function schedule(pairs: number): Arm[] {
  if (!Number.isSafeInteger(pairs) || pairs < 1 || pairs > 10000)
    throw new RangeError('Choose 1 to 10,000 pairs.')
  const result: Arm[] = []
  for (let pair = 0; pair < pairs; pair++) {
    if (Math.random() < 0.5) result.push('A', 'B')
    else result.push('B', 'A')
  }
  return result
}

function deviation(marker: Marker, arm: Arm, value: Reading): string | undefined {
  const rule = marker.rule
  if (!rule || (rule.arm !== 'both' && rule.arm !== arm)) return
  const ok = rule.op === '=' ? value === rule.value :
    rule.op === '>=' ? value >= rule.value : value <= rule.value
  if (ok) return
  const format = (v: Reading) => typeof v === 'boolean' ? v ? 'yes' : 'no' : String(v)
  return marker.name + ' was ' + format(value) + '. Expected ' + rule.op + ' ' + format(rule.value) +
    (marker.unit ? ' ' + marker.unit : '') + '.'
}

export function days(run: Run, observations: Observation[]): Day[] {
  // A manual correction belongs to this run. It never changes the original import.
  const byDate = new Map<DateKey, Map<string, Reading>>()
  for (const item of run.frozen ?? observations) {
    let record = byDate.get(item.date)
    if (!record) byDate.set(item.date, record = new Map())
    record.set(item.markerId, item.value)
  }
  const logs = new Map(run.logs.map(log => [log.date, log]))
  return run.schedule.map((arm, index) => {
    const date = shift(run.start, index)
    const log = logs.get(date)
    const deviations: string[] = []
    const lastDrink=coffeeSummary(log?.events??[])?.time
    if (log?.actual && log.actual !== arm)
      deviations.push('Assigned ' + arm + ', followed ' + (log.actual === 'other' ? 'another routine' : log.actual) + '.')
    if (log?.deviation?.trim()) deviations.push(log.deviation.trim())
    const values: Record<string, Reading> = Object.create(null)
    const missing: string[] = []
    for (const marker of [run.primary, ...run.markers]) {
      const isPrimary = marker.id === run.primary.id
      const measurementDate = isPrimary && run.lag ? shift(date, run.lag) : date
      const manual = log && Object.hasOwn(log.values, marker.id) ? log.values[marker.id] : undefined
      const eventTime=marker.id==='lastCoffee' && marker.kind==='time' ? lastDrink : undefined
      const value = manual ?? byDate.get(measurementDate)?.get(marker.id) ?? eventTime
      if (value == null || value === '' || (marker.kind === 'number' && !Number.isFinite(value))) {
        if (isPrimary || marker.required) missing.push(marker.name)
        continue
      }
      values[marker.id] = value
      const issue = deviation(marker, arm, value)
      if (issue) deviations.push(issue)
      else if(eventTime&&eventTime!==value&&deviation(marker,arm,eventTime)){
        deviations.push('A coffee event at '+eventTime+' conflicts with the condition rule.')
      }
    }
    const primary = values[run.primary.id]
    return { date, arm, log, values, primary: typeof primary === 'number' ? primary : undefined, deviations, missing }
  })
}
