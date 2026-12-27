import type { Marker } from '../model'

// Stable IDs keep one measurement reusable across all runs.
export const markers: Marker[] = [
  ['sleep', 'Sleep duration', 'min'],
  ['steps', 'Steps', 'steps'],
  ['active', 'Active time', 'min'],
  ['inBed', 'Time in bed', 'min'],
  ['rhr', 'Resting heart rate', 'bpm'],
  ['hrv', 'HRV', 'ms'],
  ['recovery', 'Recovery', '%'],
  ['strain', 'Day strain', 'score'],
  ['efficiency', 'Sleep efficiency', '%'],
  ['rem', 'REM sleep', 'min'],
  ['deep', 'Deep sleep', 'min'],
  ['oxygen', 'Blood oxygen', '%'],
  ['respiration', 'Respiratory rate', 'rpm'],
  ['energy', 'Energy burned', 'kcal'],
  ['caffeine', 'Caffeine', 'mg'],
].map(([id, name, unit]) => ({ id, name, unit, kind: 'number' }))

export function metric(id: string): Marker {
  const marker = markers.find(item => item.id === id)
  if (!marker) throw new Error('Unknown measurement: ' + id)
  return marker
}
