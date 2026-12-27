import type {Marker, Reading, Run, Day} from '../model'
import {today} from '../engine'

export const dateLabel=(date:string, full=false)=>new Date(date+'T12:00:00').toLocaleDateString('en-US',full?{weekday:'long',month:'long',day:'numeric',year:'numeric'}:{month:'short',day:'numeric'})
export const dayNumber=(series:Day[])=>series.filter(d=>d.date<=today()).length
export const condition=(run:Run, arm:'A'|'B')=>arm==='A'?run.a:run.b
export const count=(n:number,word:string)=>n+' '+word+(n!==1?'s':'')
export const number=(v:number|undefined, precision=2, signed=false)=>v===undefined||!Number.isFinite(v)?'—':(signed&&v>0?'+':'')+v.toLocaleString('en-US',{maximumFractionDigits:precision})
export function reading(v:Reading|undefined,m:Marker){
  if(v===undefined)return '—'
  if(typeof v==='boolean')return v?'Yes':'No'
  return (typeof v==='number'?number(v):v)+(m.unit?(m.unit==='%'?'':' ')+m.unit:'')
}
export const pad=(n:number)=>String(n).padStart(2,'0')
export const minutes=(m:Marker)=>/^(min|minutes)$/i.test(m.unit??'')&&/sleep|bed/i.test(m.name)
