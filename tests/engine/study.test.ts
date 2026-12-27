import { describe, expect, it } from 'vitest'
import type { Observation, Run } from '../../src/model'
import { baseline, days, demo, plan, report, schedule, shift, today } from '../../src/engine'

function reading(date: string, value: number): Observation {
  return { date, value, markerId: 'score', source: 'CSV' }
}

function trial(): Run {
  const start = '2024-02-26'
  const values = [1, 2, 4, 2, 3, 6]
  const assignment: Run['schedule'] = ['A', 'B', 'B', 'A', 'A', 'B']
  return {
    name: 'Baseline', question: 'Does walking change my focus?', id: 'user-run',
    a: 'Usual day', b: 'Evening walk', primary: { id: 'score', kind: 'number', name: 'Focus' },
    markers: [
      { id: 'work', kind: 'number', name: 'Work', required: true },
      { id: 'break', kind: 'boolean', name: 'Break', rule: { arm: 'B', op: '=', value: true } },
      { id: 'time', kind: 'time', name: 'Finish', rule: { arm: 'both', op: '<=', value: '20:00' } },
      { id: 'site', kind: 'choice', name: 'Place', choices: ['Home', 'Lab'], rule: { arm: 'A', op: '=', value: 'Home' } },
    ],
    start, created: start, pairs: 3, lag: 0, effect: 1, pairedSd: 2, schedule: assignment,
    status: 'complete', logs: assignment.map((actual, i) => ({
      date: shift(start, i), actual,
      values: { score: values[i], work: -2 * values[i], break: actual === 'B', time: '19:59', site: actual === 'B' ? 'Lab' : 'Home' },
    })),
  }
}

describe('Scheduling and data alignment', () => {
  it('creates balanced disjoint pairs, each in one of two orders', () => {
    const arms = schedule(100)
    expect(arms).toHaveLength(200)
    for (let i = 0; i < arms.length; i += 2)
      expect(['BA', 'AB']).toContain(arms[i] + arms[i + 1])
    for (const invalid of [0, -1, 0.5, Infinity, NaN]) expect(() => schedule(invalid)).toThrow()
  })

  it('crosses leap days, calendar years and daylight changes', () => {
    expect(shift('2024-02-28', 2)).toBe('2024-03-01')
    expect(shift('2025-01-01', -1)).toBe('2024-12-31')
    expect(shift('2024-03-10', 1)).toBe('2024-03-11')
    expect(shift('2024-11-03', 1)).toBe('2024-11-04')
  })

  it('matches tonight to next morning while additional markers stay on their own date', () => {
    const run = trial()
    run.logs = []
    run.lag = 1
    const tomorrow = shift(run.start, 1)
    const data = [reading(run.start, 11), reading(tomorrow, 0), { ...reading(run.start, 12), markerId: 'work' }]
    const first = days(run, data)[0]
    expect(first.primary).toBe(0)
    expect(first.values.work).toBe(12)
    expect(first.missing).toEqual([])
    expect(days(run, data)[1].missing).toEqual(['Focus', 'Work'])
    run.logs.push({ date: run.start, values: { score: 42 } })
    expect(days(run, data)[0].primary).toBe(42)
    expect(days({ ...run, logs: [] }, data)[0].primary).toBe(0)
    expect(data[1].value).toBe(0)
  })

  it('detects only applicable violations and preserves actual values', () => {
    const run = trial()
    expect(days(run, []).every(d => !d.deviations.length)).toBe(true)
    Object.assign(run.logs[1].values, { break: false, time: '20:01' })
    run.logs[1].actual = 'other'
    run.logs[1].deviation = 'Travel'
    run.logs[3].values.site = 'Lab'
    const actual = days(run, [])
    expect(actual[1].deviations).toHaveLength(4)
    expect(actual[3].deviations).toHaveLength(1)
    expect(actual[1].values.break).toBe(false)
    expect(report(run, []).n).toBe(3)
    expect(report(run, []).sensitivity.n).toBe(1)
    run.logs[5].actual = undefined
    expect(report(run, []).sensitivity.n).toBe(0)
  })
})

describe('Statistics', () => {
  it('estimates dispersion using whole adjacent pairs without crossing gaps', () => {
    const data = [
      reading('2025-01-11', 7), reading('2025-01-01', 2), reading('2025-01-10', 3),
      reading('2025-01-05', 100), reading('2025-01-02', 5),
    ]
    const result = baseline('score', data)
    expect(result.n).toBe(2)
    expect(result.pairedSd).toBeCloseTo(Math.sqrt((9 + 16) / 2))
    expect(baseline('other', data).pairedSd).toBeUndefined()
    expect(baseline('score', data.slice(0, 3)).pairedSd).toBeUndefined()
  })

  it('returns two-sided power and the first pair count reaching 80 percent', () => {
    expect(plan(1, 2, 34).pairs).toBe(34)
    expect(plan(1, 2, 34).power).toBeCloseTo(.8078, 3)
    expect(plan(20, 30, 14).pairs).toBe(20)
    for (const sd of [.2, .5, 2, 3, 10, 20, 100]) {
      const { pairs } = plan(1, sd, 2)
      expect(plan(1, sd, pairs).power).toBeGreaterThanOrEqual(.8)
      expect(plan(1, sd, pairs - 1).power).toBeLessThan(.8)
    }
    expect(plan(1, 2, 1).power).toBe(0)
    expect(plan(0, 2, 8).power).toBe(0)
    expect(plan(2, 0, 8).pairs).toBe(0)
  })

  it('uses B minus A independent of pair order and returns a two-sided t test', () => {
    const run = trial()
    const result = report(run, [])
    // Pair differences [1, 2, 3] have mean 2, SD 1 and t=sqrt(12) with df=2.
    expect(result.n).toBe(3)
    expect(result.meanA).toBeCloseTo(2)
    expect(result.meanB).toBeCloseTo(4)
    expect(result.effect).toBeCloseTo(2)
    expect(result.p).toBeCloseTo(1 - Math.sqrt(12 / 14), 6)
    expect(result.lower).toBeCloseTo(2 - 4.30265273 / Math.sqrt(3), 5)
    expect(result.upper).toBeCloseTo(2 + 4.30265273 / Math.sqrt(3), 5)
    expect(result.correlations[0].r).toBeCloseTo(-1)
    expect(result.correlations[0].n).toBe(6)
    expect(report({ ...run, status: 'active' }, []).p).toBeUndefined()
  })

  it('does not bridge incomplete pairs or report certainty with no variation', () => {
    const run = trial()
    run.logs = [run.logs[0], run.logs[2], run.logs[4], run.logs[5]]
    const one = report(run, [])
    expect(one.n).toBe(1)
    expect(one.effect).toBe(3)
    expect(one.p).toBeUndefined()
    run.logs.pop()
    expect(report(run, []).effect).toBeUndefined()
    const flat = trial()
    for (const log of flat.logs) log.values.score = 7
    expect(report(flat, []).p).toBeUndefined()
    expect(report(flat, []).correlations).toHaveLength(0)
  })
})

describe('Simulated runs with historical Fitbit replay', () => {
  it('loads data shifted to the current date with two simultaneous studies', () => {
    const lab = demo()
    expect(lab.observations).toHaveLength(124)
    const [first, second, finished] = lab.runs
    expect(first.logs.length).toBe(11)
    expect(second.logs.length).toBe(5)
    expect(days(first, lab.observations)[11].date).toBe(today())
    expect(days(second, lab.observations)[5].date).toBe(today())
    expect(days(first, lab.observations).filter(d => d.deviations.length)).toHaveLength(1)
    expect(days(first, lab.observations).filter(d => d.primary != null)).toHaveLength(10)
    expect(report(finished, lab.observations).n).toBe(14)
    expect(report(finished, lab.observations).sensitivity.n).toBe(13)
    expect(lab.runs.every(run => run.simulated)).toBe(true)
  })

  it('freezes finished analysis across re-imports and isolates demo resets', () => {
    const lab = demo()
    const completed = lab.runs[2]
    const before = report(completed, lab.observations)
    for (const o of lab.observations) o.value = 0
    expect(report(completed, lab.observations)).toEqual(before)
    expect(report(completed, [])).toEqual(before)
    expect(demo().observations[0].value).toBe(441)
  })
})
