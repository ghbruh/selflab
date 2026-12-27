import jStat from 'jstat'
import type { Day, Estimate, Marker, Observation, Report, Run } from '../model'
import { days, shift } from './calendar'

const mean = (values: number[]) => values.reduce((total, v) => total + v, 0) / values.length
const critical = (df: number) => df > 100000 ? 1.95996398454 : jStat.studentt.inv(.975, df)

export function baseline(markerId: string, observations: Observation[]): { pairedSd?: number; n: number } {
  const values = new Map<string, number>()
  for (const obs of observations)
    if (obs.markerId === markerId && typeof obs.value === 'number' && Number.isFinite(obs.value))
      values.set(obs.date, obs.value)
  const dates = [...values.keys()].sort()
  const squares: number[] = []
  for (let i = 1; i < dates.length; i++) {
    const previous = dates[i - 1]
    if (shift(previous, 1) !== dates[i]) continue
    squares.push((values.get(previous)! - values.get(dates[i])!) ** 2)
    i++ // Each night contributes at most once.
  }
  // The unknown sign of each difference is equiprobable under randomized AB/BA.
  // The resulting null mean is zero, so estimate dispersion by the RMS difference.
  const rms = Math.sqrt(mean(squares))
  return { n: squares.length, pairedSd: squares.length >= 2 && rms > 0 ? rms : undefined }
}

function normalCdf(z: number) {
  return z > 9 ? 1 : z < -9 ? 0 : jStat.normal.cdf(z, 0, 1)
}

// Two-sided paired t test at alpha = 0.05. Under the alternative, T has
// distribution (Z + effect * sqrt(n)/sd) / (X / sqrt(df)), Z standard normal,
// X independent chi(df). Integrate both tails over X with Simpson's rule.
// Center the integration around the chi mode to avoid overflow for long runs.
function tPower(ratio: number, n: number): number {
  if (n < 2 || !Number.isSafeInteger(n)) return 0
  const df = n - 1
  const delta = ratio * Math.sqrt(n)
  const mode = Math.sqrt(df - 1)
  const left = Math.max(0, mode - 10)
  const steps = df < 5 ? 512 : 128
  const step = (mode + 10 - left) / steps
  const threshold = critical(df) / Math.sqrt(df)
  let sum = 0
  let weight = 0
  for (let i = 0; i <= steps; i++) {
    const x = left + step * i
    const log = mode === 0 ? -x * x / 2 : (df - 1) * Math.log(x / mode) - (x - mode) * (x + mode) / 2
    const w = Math.exp(log) * (i === 0 || i === steps ? 1 : i % 2 ? 4 : 2)
    const cutoff = x * threshold
    sum += w * (normalCdf(delta - cutoff) + normalCdf(-delta - cutoff))
    weight += w
  }
  return Math.min(1, Math.max(0, sum / weight))
}

export function plan(effect: number, pairedSd: number, pairs: number): { pairs: number; power: number } {
  if (!(effect > 0 && pairedSd > 0 && Number.isFinite(effect) && Number.isFinite(pairedSd)))
    return { pairs: 0, power: 0 }
  const ratio = effect / pairedSd
  // Start near the normal approximation. Then find the smallest viable pair count.
  const minimum = Math.ceil((2.801585 / ratio) ** 2)
  const power = tPower(ratio, pairs)
  if (!Number.isSafeInteger(minimum + 4)) return { pairs: Infinity, power }
  let low = 1
  let high = Math.max(2, minimum + 4)
  while (tPower(ratio, high) < .8) {
    if (high > Number.MAX_SAFE_INTEGER / 2) return { pairs: Infinity, power }
    high *= 2
  }
  while (high - low > 1) {
    const mid = low + Math.floor((high - low) / 2)
    if (tPower(ratio, mid) >= .8) high = mid
    else low = mid
  }
  return { pairs: high, power }
}

function estimate(data: Day[], adherentOnly: boolean): Estimate {
  const a: number[] = []
  const b: number[] = []
  const diff: number[] = []
  for (let i = 1; i < data.length; i += 2) {
    const [dayA, dayB] = data[i - 1].arm === 'A' ? [data[i - 1], data[i]] : [data[i], data[i - 1]]
    if (dayA.primary == null || dayB.primary == null) continue
    if (adherentOnly && [dayA, dayB].some(d => d.deviations.length || d.missing.length || d.log?.actual !== d.arm)) continue
    a.push(dayA.primary)
    b.push(dayB.primary)
    diff.push(dayB.primary - dayA.primary)
  }
  const n = diff.length
  if (!n) return { n }
  const effect = mean(diff)
  const result = { n, meanA: mean(a), meanB: mean(b), effect }
  if (n < 2) return result
  const se = Math.sqrt(diff.reduce((total, v) => total + (v - effect) ** 2, 0) / (n * (n - 1)))
  if (!Number.isFinite(se) || se <= Number.EPSILON * Math.max(1, Math.abs(effect))) return result
  const margin = critical(n - 1) * se
  return {
    ...result,
    lower: effect - margin,
    upper: effect + margin,
    p: Math.min(1, 2 * jStat.studentt.cdf(-Math.abs(effect / se), n - 1)),
  }
}

function correlations(data: Day[], markers: Marker[]): Report['correlations'] {
  const entries: Report['correlations'] = []
  for (const marker of markers) {
    if (marker.kind !== 'number' && marker.kind !== 'boolean') continue
    const x: number[] = []
    const y: number[] = []
    for (const day of data) {
      const raw = day.values[marker.id]
      if (day.primary == null || typeof raw !== 'number' && typeof raw !== 'boolean') continue
      x.push(Number(raw))
      y.push(day.primary)
    }
    if (x.length < 5) continue
    const mx = mean(x), my = mean(y)
    let xy = 0, xx = 0, yy = 0
    for (let i = 0; i < x.length; i++) {
      xy += (x[i] - mx) * (y[i] - my)
      xx += (x[i] - mx) ** 2
      yy += (y[i] - my) ** 2
    }
    if (xx > 0 && yy > 0)
      entries.push({ marker, r: Math.max(-1, Math.min(1, xy / Math.sqrt(xx * yy))), n: x.length })
  }
  return entries.sort((a, b) => Math.abs(b.r) - Math.abs(a.r))
}

export function report(run: Run, observations: Observation[]): Report {
  const data = days(run, observations)
  const primary = estimate(data, false)
  const sensitivity = estimate(data, true)
  const warnings: string[] = []
  if (run.replay) warnings.push('The demo assigns A and B to historical Fitbit readings after collection. The participant did not follow this plan. This calculation only demonstrates the report.')
  else if (run.simulated) warnings.push('This replay uses simulated routines. Do not use it to make health decisions.')
  if (run.status === 'active') {
    warnings.push('This run is in progress. Wait for the planned end before drawing conclusions.')
    delete primary.p
    delete sensitivity.p
  }
  if (primary.n < run.pairs) warnings.push('Only pairs with both outcomes enter the analysis. Missing pairs can bias the result.')
  if (primary.n < 2) warnings.push('At least two complete pairs are needed to estimate uncertainty.')
  else if (primary.lower == null) warnings.push('The paired differences have no measurable variation. A t test is unavailable.')
  else if (tPower(run.effect / run.pairedSd, primary.n) < .8) warnings.push('With the planned variability, these pairs give less than 80% power for your target change.')
  if (sensitivity.n < primary.n) warnings.push('Some pairs lack confirmed adherence. Compare the primary and sensitivity estimates.')
  warnings.push('The paired t test assumes independent, approximately normal differences and no carryover between days.')
  return { ...primary, sensitivity, correlations: correlations(data, run.markers), warnings }
}
