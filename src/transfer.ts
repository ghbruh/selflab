import Papa from 'papaparse'
import {z} from 'zod'
import {days, today} from './engine'
import type {Lab, Run} from './model'
import type {Workspace} from './context'

const safe = z.string().min(1).max(180).refine(s=>!(s in Object.prototype) && s!=='prototype')
const date = z.iso.date()
const text = z.string().max(8192)
const reading = z.union([text,z.number(),z.boolean()])
const arm = z.enum(['A','B'])
const marker = z.object({
  id:safe, name:text.min(1), kind:z.enum(['number','choice','boolean','time']),
  unit:text.optional(), choices:z.array(text).optional(), required:z.boolean().optional(),
  rule:z.object({arm:z.enum(['A','B','both']),op:z.enum(['<=','>=','=']),value:reading}).optional()
}).refine(m=>m.kind!=='choice' || !!m.choices?.length)
const observation = z.object({date,markerId:safe,value:reading,source:text})
const run = z.object({
  frozen:z.array(observation).optional(),
  id:safe, name:text.min(1), question:text, a:text,b:text, start:date, pairs:z.number().int().min(1).max(1000),
  primary:marker.refine(m=>m.kind==='number'),markers:z.array(marker).max(150),
  effect:z.number().positive(),pairedSd:z.number().positive(),lag:z.union([z.literal(0),z.literal(1)]),
  schedule:z.array(arm), status:z.enum(['active','complete']),
  logs:z.array(z.object({
    date,values:z.record(safe,reading),actual:z.enum(['A','B','other']).optional(),syncCoffee:z.boolean().optional(),
    note:text.optional(),deviation:text.optional(),events:z.array(z.object({time:text,label:text,amount:text.optional()})).optional()
  })),
  created:date,finished:date.optional(),simulated:z.boolean().optional(),replay:z.boolean().optional()
}).refine(r=>r.schedule.length===r.pairs*2 && r.schedule.every((a,i)=>i%2===0||r.schedule[i-1]!==a))
const archive = z.object({
  format:z.literal('selflab/v1'), workspace:z.enum(['personal','demo']),
  lab:z.object({
    runs:z.array(run), markers:z.array(marker), observations:z.array(observation),
    threads:z.record(safe,z.array(z.object({role:z.enum(['user','assistant']),text,ai:z.boolean().optional()})))
  })
})
export function readArchive(input: string, destination: Workspace): Lab {
  let parsed: unknown
  try {parsed=JSON.parse(input)} catch {throw new Error('Choose a valid SelfLab JSON backup.')}
  const check = archive.safeParse(parsed)
  if (!check.success) throw new Error('This file does not match a SelfLab v1 backup. Your data has not changed.')
  const {workspace, lab} = check.data
  if (workspace!==destination || (destination==='personal' && lab.runs.some(r=>r.simulated||r.replay))) {
    throw new Error('Switch to the original workspace before restoring this backup.')
  }
  if (new Set(lab.runs.map(r=>r.id)).size!==lab.runs.length) throw new Error('Duplicate experiment IDs in backup.')
  return lab
}

export function download(name:string, content:string, type='text/csv') {
  const url=URL.createObjectURL(new Blob([content],{type:type+';charset=utf-8'}))
  const a=document.createElement('a')
  a.href=url
  a.download=name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),60000)
}
export function backup(lab: Lab,workspace: Workspace) {
  download('selflab-'+workspace+'-'+today()+'.json',JSON.stringify({format:'selflab/v1',workspace,lab},null,2),'application/json')
}
export function runCsv(run:Run,lab:Lab) {
  const fields = ['date','assigned','actual','primary: '+run.primary.name+' ('+(run.primary.unit||'value')+')',
    ...run.markers.map(m=>m.name+(m.unit?' ('+m.unit+')':'')), 'missing','deviations','events','note','simulated']
  const data=days(run,lab.observations).map(d=>[d.date,d.arm,d.log?.actual,d.primary,
    ...run.markers.map(m=>d.values[m.id]),d.missing.join(' | '),d.deviations.join(' | '),
    d.log?.events?.map(e=>[e.time,e.label,e.amount].filter(Boolean).join(' ')).join(' | '),d.log?.note,String(!!run.simulated)])
  return Papa.unparse({fields,data},{escapeFormulae:true})
}
export function exportRun(run:Run,lab:Lab) {
  download('selflab-'+run.name.replace(/[^\p{L}\d]+/gu,'-').slice(0,70)+'-'+run.start+'.csv',runCsv(run,lab))
}
export function exportReadings(lab:Lab) {
  const byId=new Map(lab.markers.map(m=>[m.id,m]))
  download('selflab-readings-'+today()+'.csv',Papa.unparse({
    fields:['date','marker','unit','value','source'],
    data:lab.observations.map(o=>[o.date,byId.get(o.markerId)?.name || o.markerId,byId.get(o.markerId)?.unit,o.value,o.source])
  }, {escapeFormulae:true}))
}
