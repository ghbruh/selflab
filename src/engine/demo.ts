import type { Arm, Lab, Run } from '../model'
import { shift, today } from './calendar'
import { metric } from './markers'
import fitbit from './fitbit.csv?raw'

// The original dates remain in the fixture. Replay them intact relative to
// yesterday. Only daily wearable readings are real. All routines are simulated.
export function demo(): Lab {
  const reference = today()
  const day = (offset: number) => shift(reference, offset)
  const ids = ['sleep', 'steps', 'active', 'inBed']
  const rows = fitbit.trim().split(/\r?\n/).slice(1)
  const observations = rows.flatMap((row, i) => {
    const [date, ...values] = row.split(',')
    return ids.map((markerId, j) => ({
      date: day(i - rows.length),
      markerId,
      value: Number(values[j]),
      source: 'Fitbit replay · ' + date,
    }))
  })

  const coffee: Run = {
    id: 'coffee', name: 'Caffeine & sleep',
    question: 'Do I sleep longer after an earlier caffeine cutoff?',
    a: 'Usual routine', b: 'No caffeine after noon',
    start: day(-11), created: day(-11), pairs: 14, lag: 1,
    effect: 30, pairedSd: 55,
    primary: { ...metric('sleep') },
    markers: [
      { id: 'lastCoffee', name: 'Last caffeine', kind: 'time', required: true, rule: { arm: 'B', op: '<=', value: '12:00' } },
      { id: 'cups', name: 'Coffee', kind: 'number', unit: 'cups' },
      { id: 'alcohol', name: 'Alcohol', kind: 'boolean' },
      { ...metric('steps') },
    ],
    schedule: 'AB BA AB AB BA BA AB BA BA AB BA AB AB BA'.split(' ').join('').split('') as Arm[],
    status: 'active', logs: [], simulated: true,
  }
  coffee.logs = coffee.schedule.slice(0, 11).map((actual, i) => {
    const cups = i % 3 ? 2 : 1
    const late = actual === 'A'
    const time = late ? '14:30' : '10:10'
    return {
      date: shift(coffee.start, i),
      actual, values: { lastCoffee: time, cups, alcohol: i === 1 || i === 7 },
      events: [
        ...(cups === 2 ? [{ time: '08:00', label: 'Coffee', amount: '1 cup' }] : []),
        { time, label: 'Coffee', amount: '1 cup' },
      ],
    }
  })
  // A single recorded exception on a B day.
  coffee.logs[7].values.lastCoffee = '13:15'
  coffee.logs[7].events = [{ time: '08:00', label: 'Coffee', amount: '1 cup' }, { time: '13:15', label: 'Coffee', amount: '1 cup' }]
  coffee.logs[7].note = 'Had coffee at a late lunch.'

  const light: Run = {
    id: 'light', name: 'Morning light',
    question: 'Does outdoor daylight in the morning change my afternoon focus?',
    a: 'Usual morning', b: '10 minutes outdoors',
    start: day(-5), created: day(-5), pairs: 7, lag: 0, effect: 1, pairedSd: 1.4,
    primary: { id: 'focus', name: 'Focus', kind: 'number', unit: '/10' },
    markers: [
      { id: 'outdoors', name: 'Outdoor daylight', kind: 'number', unit: 'min', required: true, rule: { arm: 'B', op: '>=', value: 10 } },
      { id: 'weather', name: 'Weather', kind: 'choice', choices: ['Clear', 'Cloudy', 'Rain'] },
      { ...metric('sleep') },
    ],
    schedule: 'BA AB AB BA AB BA AB'.split(' ').join('').split('') as Arm[],
    status: 'active', logs: [], simulated: true,
  }
  light.logs = light.schedule.slice(0, 5).map((actual, i) => ({
    date: shift(light.start, i), actual,
    values: { outdoors: [12, 4, 2, 16, 3][i], focus: [8, 5, 7, 9, 6][i], weather: i % 2 ? 'Cloudy' : 'Clear' },
  }))

  const walking: Run = {
    id: 'walking', name: 'Walking & sleep',
    question: 'Does a short evening walk change how long I sleep that night?',
    a: 'Usual evening', b: '20-minute walk',
    start: day(-30), created: day(-30), finished: day(-2), pairs: 14, lag: 1,
    effect: 30, pairedSd: 50,
    primary: { ...metric('sleep') },
    markers: [
      { id: 'walk', name: 'Evening walk', kind: 'boolean', required: true, rule: { arm: 'B', op: '=', value: true } },
      { ...metric('steps') }, { ...metric('active') },
    ],
    schedule: 'BA AB AB BA BA AB BA AB BA AB AB BA AB BA'.split(' ').join('').split('') as Arm[],
    status: 'complete', logs: [], simulated: true,
    frozen: observations.filter(o => o.date >= day(-30) && o.date <= day(-2) && o.markerId !== 'inBed').map(o => ({ ...o })),
  }
  walking.logs = walking.schedule.map((arm, i) => ({
    date: shift(walking.start, i),
    actual: i === 7 ? 'other' : arm,
    values: { walk: arm === 'B' && i !== 7 },
    note: i === 7 ? 'Travel day' : undefined,
  }))

  return { runs: [coffee, light, walking], observations, markers: ids.map(id => ({ ...metric(id) })), threads: {} }
}
