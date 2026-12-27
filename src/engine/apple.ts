import type { ImportResult, Observation } from '../model'
import { metric } from './markers'
import { dateOnly, numeric } from './parse'

type Attributes = Record<string, string>
type Interval = { start: number; end: number; wake: string; type: string }
type Aggregate = { sum: number; n: number }

const supported = new Map(Object.entries({
  RestingHeartRate: 'rhr',
  StepCount: 'steps',
  HeartRateVariabilitySDNN: 'hrv',
  AppleExerciseTime: 'active',
  ActiveEnergyBurned: 'energy',
  RespiratoryRate: 'respiration',
  DietaryCaffeine: 'caffeine',
  OxygenSaturation: 'oxygen',
}))
const totals = new Set(['steps', 'active', 'energy', 'caffeine'])

function timestamp(value: string) {
  // Apple writes "YYYY-MM-DD HH:mm:ss +0700". Preserve offsets for elapsed
  // duration across travel and daylight-saving transitions.
  let iso = value.replace(' ', 'T').replace(/\s*([+-]\d\d):?(\d\d)$/, '$1:$2')
  if (!/(?:[+-]\d\d:\d\d|Z)$/.test(iso)) iso += 'Z'
  return Date.parse(iso)
}

function normalized(id: string, attrs: Attributes): number | undefined {
  const value = numeric(attrs.value || '')
  if (value == null || value < 0) return
  const unit = attrs.unit || ''
  if (id === 'caffeine' && unit === 'g') return value * 1000
  if (id === 'hrv' && unit === 's') return value * 1000
  if (id === 'active' && unit === 's') return value / 60
  if (id === 'energy' && unit === 'kJ') return value / 4.184
  if (id === 'oxygen' && value <= 1) return value * 100
  return value
}

// Do not build an XML DOM, expand entities or retain unrelated health data.
// Only the attributes on opening Record tags carry the supported readings.
async function scan(file: File | string, visit: (attributes: Attributes) => void): Promise<void> {
  const size = typeof file === 'string' ? file.length : file.size
  const step = 1024 * 1024
  const decoder = new TextDecoder()
  let tail = ''
  for (let pos = 0; pos < size; pos += step) {
    const chunk = typeof file === 'string' ? file.slice(pos, pos + step) :
      decoder.decode(await file.slice(pos, pos + step).arrayBuffer(), { stream: pos + step < size })
    const text = tail + chunk
    for (const tag of text.matchAll(/<Record\s[^<>]*>/g)) {
      const raw = tag[0]
      const type = /\btype\s*=\s*["']HK(?:QuantityTypeIdentifier|CategoryTypeIdentifier)(\w+)["']/.exec(raw)?.[1]
      if (!type || !(type === 'SleepAnalysis' || supported.has(type))) continue
      const attrs: Attributes = Object.create(null)
      for (const attr of raw.matchAll(/(\w+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))
        attrs[attr[1]] = attr[2] ?? attr[3]
      attrs.type = type
      visit(attrs)
    }
    const open = text.lastIndexOf('<')
    tail = open > text.lastIndexOf('>') ? text.slice(open) : ''
    if (tail.length > step) throw new Error('Invalid Apple Health XML record.')
  }
}

function minutes(intervals: Interval[]) {
  // Merge overlapping stage, generic sleep and duplicate device records.
  let end = -Infinity
  let total = 0
  for (const item of intervals) {
    total += Math.max(0, item.end - Math.max(end, item.start))
    end = Math.max(end, item.end)
  }
  return total / 60000
}

export async function readApple(file: File | string): Promise<ImportResult> {
  const source = 'Apple Health'
  const issues: string[] = []
  const intervals: Interval[] = []
  const values = new Map<string, Map<string, Aggregate>>()
  const seen = new Set<string>()
  let skipped = 0, duplicates = 0, multipleSources = 0
  await scan(file, attrs => {
    const date = dateOnly(attrs.startDate || '')
    if (!date) { skipped++; return }
    if (attrs.type === 'SleepAnalysis') {
      const type = (attrs.value || '').replace('HKCategoryValueSleepAnalysis', '')
      if (type !== 'InBed' && !type.startsWith('Asleep')) return
      const wake = dateOnly(attrs.endDate || '')
      const start = timestamp(attrs.startDate)
      const end = timestamp(attrs.endDate || '')
      if (!wake || !(end > start) || end - start > 86400000) { skipped++; return }
      intervals.push({ start, end, wake, type })
      return
    }
    const marker = supported.get(attrs.type)!
    const amount = normalized(marker, attrs)
    if (amount == null || !Number.isFinite(amount)) { skipped++; return }
    const key = date + ':' + marker
    const device = attrs.sourceName || 'Health'
    const identity = [key, device, attrs.startDate, attrs.endDate, amount].join('|')
    if (seen.has(identity)) { duplicates++; return }
    seen.add(identity)
    let sources = values.get(key)
    if (!sources) values.set(key, sources = new Map())
    const item = sources.get(device) ?? { sum: 0, n: 0 }
    item.sum += amount
    item.n++
    sources.set(device, item)
  })

  const observations: Observation[] = []
  const put = (key: string, amount: number) => {
    const [date, markerId] = key.split(':')
    observations.push({ date, markerId, value: Math.round(amount * 100) / 100, source })
  }
  for (const [key, sources] of values) {
    const contributors = [...sources.values()]
    if (totals.has(key.split(':')[1])) {
      // Phone and watch can both record the same steps. Avoid adding them.
      if (contributors.length > 1) multipleSources++
      put(key, Math.max(...contributors.map(v => v.sum)))
    } else {
      put(key, contributors.reduce((sum, v) => sum + v.sum, 0) / contributors.reduce((sum, v) => sum + v.n, 0))
    }
  }

  intervals.sort((a, b) => a.start - b.start)
  const durations = new Map<string, number>()
  for (let i = 0; i < intervals.length;) {
    // Group stage fragments across midnight. Attribute each session to the
    // local calendar day of its last interval, including daytime rest.
    let last = intervals[i]
    const session = [last]
    i++
    while (i < intervals.length && intervals[i].start <= last.end + 90 * 60000) {
      const next = intervals[i++]
      if (next.end > last.end) last = next
      session.push(next)
    }
    const add = (id: string, parts: Interval[]) => {
      if (!parts.length) return
      const key = last.wake + ':' + id
      durations.set(key, (durations.get(key) ?? 0) + minutes(parts))
    }
    add('sleep', session.filter(v => v.type.startsWith('Asleep')))
    add('inBed', session.filter(v => v.type === 'InBed'))
    add('rem', session.filter(v => v.type === 'AsleepREM'))
    add('deep', session.filter(v => v.type === 'AsleepDeep'))
  }
  for (const [key, amount] of durations) put(key, amount)
  if (!observations.length) throw new Error('No supported Apple Health records. Select export.xml from your unzipped Health export.')
  if (skipped) issues.push('Skipped ' + skipped + ' invalid records.')
  if (duplicates) issues.push('Skipped ' + duplicates + ' duplicate records.')
  if (multipleSources) issues.push('For ' + multipleSources + ' daily totals with multiple devices, kept the largest device total.')
  if (intervals.length) issues.push('Sleep uses the wake date and includes naps. Segments up to 90 minutes apart form one session.')
  const markers = [...new Set(observations.map(o => o.markerId))].map(id => ({ ...metric(id) }))
  observations.sort((a, b) => a.date.localeCompare(b.date))
  return { markers, observations, issues, source }
}
