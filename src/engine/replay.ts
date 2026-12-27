import type {Protocol, Run} from '../model'
import {schedule, shift, today} from './calendar'
import {demo} from './demo'

export function supportsReplay(p:Protocol) {
  return ['sleep','steps','active','inBed'].includes(p.primary.id) &&
    Number.isSafeInteger(p.pairs) && p.pairs>=2 && p.pairs<=15
}

// Use only the bundled, date-shifted sample. Never assign real user readings
// to a condition after collection or invent manual values to fill gaps.
export function replay(p:Protocol,id:string):Run {
  if(!supportsReplay(p)) throw new Error('Choose a sample marker and at most 15 pairs.')
  const arms=schedule(p.pairs)
  const finished=shift(today(),-1)
  const start=shift(finished,1-arms.length-p.lag)
  const ids=new Set([p.primary.id,...p.markers.map(m=>m.id)])
  const frozen=demo().observations.filter(o=>ids.has(o.markerId)&&o.date>=start&&o.date<=finished)
  return {
    ...p, id, start, schedule:arms, created:today(), finished, status:'complete',
    simulated:true, replay:true, frozen, logs:[]
  }
}
