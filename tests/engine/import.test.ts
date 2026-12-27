import { describe, expect, it } from 'vitest'
import type { Marker, Observation } from '../../src/model'
import { demo, importData, merge } from '../../src/engine'
import fitbit from '../../src/engine/fitbit.csv?raw'

function sample(rows: Observation[], date: string, markerId: string) {
  return rows.find(row => row.date === date && row.markerId === markerId)?.value
}
const record = (type: string, value: string, startDate: string, endDate = startDate, unit = 'count', sourceName = 'Watch') =>
  '<Record type="HKQuantityTypeIdentifier' + type + '" sourceName="' + sourceName +
  '" startDate="' + startDate + '" endDate="' + endDate + '" value="' + value + '" unit="' + unit + '"/>'
const sleep = (type: string, startDate: string, endDate: string) =>
  '<Record type="HKCategoryTypeIdentifierSleepAnalysis" value="HKCategoryValueSleepAnalysis' + type +
  '" startDate="' + startDate + '" endDate="' + endDate + '"/>'

describe('CSV', () => {
  it('reads the real Fitbit fixture without relabeling dates or zeroes', async () => {
    const { observations, issues, columns } = await importData(new File([fitbit], 'fitbit.csv'))
    expect(observations).toHaveLength(31 * 4)
    expect(sample(observations, '2016-04-12', 'sleep')).toBe(441)
    expect(sample(observations, '2016-04-13', 'active')).toBe(0)
    expect(sample(observations, '2016-05-12', 'inBed')).toBe(475)
    expect(observations.map(row => row.value)).toEqual(demo().observations.map(row => row.value))
    expect(issues).toEqual([])
    expect(columns?.map(c => c.marker?.id)).toEqual([undefined, 'sleep', 'steps', 'active', 'inBed'])
  })

  it('matches quoted, custom, boolean and time columns and skips missing or invalid observations', async () => {
    const csv = '\uFEFFTime,Steps,"Focus, score",Naps,Wake,Weight (kg),Sleep (h)\r\n' +
      '4/22/2025 12:00 AM,"12,345",2,no,07:00,,7.5\r\n2025-04-23,0,4,yes,09:20,60.4,not recorded\r\n' +
      '2025-04-31,1,3,yes,07:30,62,2\r\n'
    const { observations, markers, issues } = await importData(csv)
    expect(sample(observations, '2025-04-22', 'steps')).toBe(12345)
    expect(sample(observations, '2025-04-22', 'sleep')).toBe(450)
    expect(sample(observations, '2025-04-22', 'csv_naps')).toBe(false)
    expect(sample(observations, '2025-04-22', 'csv_wake')).toBe('07:00')
    expect(sample(observations, '2025-04-23', 'steps')).toBe(0)
    expect(markers.find(m => m.name === 'Weight')?.unit).toBe('kg')
    expect(observations.some(o => o.date === '2025-04-31')).toBe(false)
    expect(issues.join(' ')).toMatch(/invalid dates/)
    expect(issues.join(' ')).toMatch(/invalid values/)
  })

  it('honors explicit date and marker mapping, ignores skipped columns and replaces duplicates', async () => {
    const csv = 'unused;foo;bar;location\n1;2026-01-01;1,5;outdoors\n1;2026-01-01;2,5;home'
    const marker: Marker = { id: 'mine', name: 'New', kind: 'number' }
    const { observations, issues } = await importData(csv, {
      dateColumn: 'foo',
      mappings: { unused: null, bar: marker, location: { id: 'place', name: 'Place', kind: 'choice', choices: ['Outdoors', 'Home'] } },
    })
    expect(observations).toHaveLength(2)
    expect(sample(observations, '2026-01-01', 'mine')).toBe(2.5)
    expect(sample(observations, '2026-01-01', 'place')).toBe('Home')
    expect(issues.join(' ')).toMatch(/repeated/)
    const changes = [{ ...observations[0], value: 99 }]
    expect(merge(observations, changes)).toHaveLength(2)
    expect(merge(observations, changes)[0].value).toBe(99)
    expect(observations[0].value).toBe(2.5)
  })

  it('rejects empty, malformed, duplicate-header and compressed input', async () => {
    for (const invalid of ['', 'a,a\n1,2', 'x', 'Date,Value\n"2026-02-02,3', 'PK\u0003\u0004', 'Date,__proto__\n2026-02-27,1'])
      await expect(importData(invalid)).rejects.toThrow()
  })
})

describe('WHOOP', () => {
  it('recognizes physiological cycles and associates sleep with local wake dates', async () => {
    const csv = 'Cycle start time,Cycle end time,Cycle timezone,Recovery score %,Resting heart rate (bpm),Heart rate variability (ms),Day Strain,Sleep onset,Wake onset,Asleep duration (min),Sleep efficiency %\n' +
      '2026-01-01 22:30:00,2026-01-02 23:30:00,UTC+09:00,72,62,81,8.1,2026-01-01 22:30:00,2026-01-02 06:30:00,445,93'
    const { source, observations } = await importData(csv)
    expect(source).toBe('WHOOP')
    expect(observations).toHaveLength(6)
    expect(sample(observations, '2026-01-02', 'sleep')).toBe(445)
    expect(sample(observations, '2026-01-02', 'hrv')).toBe(81)
    expect(sample(observations, '2026-01-02', 'rhr')).toBe(62)
    expect(sample(observations, '2026-01-02', 'strain')).toBe(8.1)
    expect(sample(observations, '2026-01-02', 'recovery')).toBe(72)
    expect(sample(observations, '2026-01-02', 'efficiency')).toBe(93)
  })

  it('skips naps without overriding nighttime duration', async () => {
    const csv = 'Cycle start time,Wake onset,Asleep duration (min),Deep (SWS) duration (min),Nap\n' +
      '2025-02-25,2025-02-26,424,53,false\n2025-02-26,2025-02-26,25,5,true'
    const result = await importData(csv, { format: 'whoop' })
    expect(sample(result.observations, '2025-02-26', 'sleep')).toBe(424)
    expect(sample(result.observations, '2025-02-26', 'deep')).toBe(53)
    expect(result.issues.join(' ')).toMatch(/nap/)
  })
})

describe('Apple Health', () => {
  it('unifies stage overlaps and midnight fragments without counting awake time', async () => {
    const start = '2026-01-01 22:00:00 +0700', midnight = '2026-01-02 00:00:00 +0700', end = '2026-01-02 06:00:00 +0700'
    const xml = '<HealthData>' +
      sleep('InBed', start, end) +
      sleep('AsleepDeep', start, '2026-01-01 23:00:00 +0700') +
      sleep('Asleep', start, midnight) +
      sleep('AsleepCore', '2026-01-01 23:00:00 +0700', midnight) +
      sleep('Awake', midnight, '2026-01-02 00:10:00 +0700') +
      sleep('AsleepREM', '2026-01-02 00:10:00 +0700', end) +
      '</HealthData>'
    const { observations, source } = await importData(xml)
    expect(source).toBe('Apple Health')
    expect(sample(observations, '2026-01-02', 'sleep')).toBe(470)
    expect(sample(observations, '2026-01-02', 'inBed')).toBe(480)
    expect(sample(observations, '2026-01-02', 'deep')).toBe(60)
    expect(sample(observations, '2026-01-02', 'rem')).toBe(350)
    expect(observations).toHaveLength(4)
  })

  it('handles offset changes, chunk boundaries and unexpanded entity declarations', async () => {
    const head = '<!DOCTYPE HealthData [<!ELEMENT HealthData ANY>]><HealthData>'
    const xml = head.padEnd(1024 * 1024 - 3, ' ') +
      sleep('AsleepUnspecified', '2024-03-09 22:00:00 -0800', '2024-03-10 06:00:00 -0700') +
      '</HealthData>'
    const data = await importData(new File([xml], 'export.xml'))
    expect(sample(data.observations, '2024-03-10', 'sleep')).toBe(420)
  })

  it('sums steps by device, removes duplicates and averages heart readings', async () => {
    const start = '2026-01-02 06:00:00 +0700'
    const end = '2026-01-02 06:30:00 +0700'
    const steps = record('StepCount', '1000', start, end)
    const xml = '<HealthData>' + steps + steps +
      record('StepCount', '300', end) +
      record('StepCount', '850', start, end, 'count', 'Phone') +
      record('RestingHeartRate', '60', start, start, 'count/min') +
      record('RestingHeartRate', '66', end, end, 'count/min') +
      record('HeartRateVariabilitySDNN', '0.051', start, end, 's') +
      record('DietaryCaffeine', '0.1', start, end, 'g') +
      record('OxygenSaturation', '0.98', start, end, '%') +
      '</HealthData>'
    const { observations, issues } = await importData(xml)
    expect(sample(observations, '2026-01-02', 'steps')).toBe(1300)
    expect(sample(observations, '2026-01-02', 'rhr')).toBe(63)
    expect(sample(observations, '2026-01-02', 'hrv')).toBe(51)
    expect(sample(observations, '2026-01-02', 'caffeine')).toBe(100)
    expect(sample(observations, '2026-01-02', 'oxygen')).toBe(98)
    expect(issues.join(' ')).toMatch(/duplicate/)
    expect(issues.join(' ')).toMatch(/multiple devices/)
    await expect(importData('<HealthData/>')).rejects.toThrow()
  })
})
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Optional independent fixture checks. The public WHOOP export comes from
// github.com/tanarchytan/whoop-dataset, contributions/4.0/user-69-7e79.
// The Apple Health XML is an equivalent staged conversion of the Fitbit fixture.
const dir = process.env.SELFLAB_FIXTURES
if (dir) {
  for (const [file, count, sum] of [
    ['physiological_cycles.csv', 291, 118532],
    ['sleeps.csv', 292, 122380],
    ['export.xml', 31, 14368],
  ] as const) {
    it('reconciles ' + file + ' to independent row counts and sleep totals', async () => {
      const result = await importData(readFileSync(join(dir, file), 'utf8'))
      const nights = result.observations.filter(o => o.markerId === 'sleep')
      expect(nights.length).toBe(count)
      expect(nights.reduce((t, o) => t + Number(o.value), 0)).toBe(sum)
    })
  }
}
