import {useState} from 'react'
import {ArrowRight, Check, CheckCheck, ChevronRight, ClipboardList, FileChartColumn, ListChecks, Pencil, Plus} from 'lucide-react'
import {useLab} from '../context'
import {days, shift, today} from '../engine'
import type {Run} from '../model'
import {CreateButton, Empty} from './Shell'
import {Dial, Monitor} from './Visuals'
import {count, condition, dateLabel, dayNumber, pad} from './format'

function CheckIns({active}:{active:Run[]}){
  const {lab,log,go}=useLab()
  const now=today()
  const yesterday=shift(now,-1)
  const entries=active.flatMap(run=>{
    const series=days(run,lab.observations)
    const assignment=series.find(d=>d.date===now)
    const due=run.lag?series.find(d=>d.date===yesterday&&d.primary===undefined):undefined
    const d=assignment??due
    return d?[{run,d,due,done:!!d.log&&!due}]:[]
  })
  const done=entries.filter(e=>e.done).length
  return <section className="panel sl-today">
    <div className="sl-today-head">
      <h2 className="section-title">Today’s check-ins</h2>
      <span className="sl-check-total">{done}<span> / {entries.length}</span></span>
    </div>
    {entries.length?<div className="sl-today-entries" role="list">
      {entries.map(({run,d,due})=><div className="sl-check" key={run.id} role="listitem">
        <div className="sl-check-copy">
          <button className="sl-check-title" onClick={()=>go('run',run.id)}>{run.name}</button>
          <div className="sl-check-condition">
            <span className={'sl-arm is-'+d.arm} aria-label={'Assigned condition '+d.arm}>{d.arm}</span>
            <span>{d===due?'Yesterday · ':''}{condition(run,d.arm)}</span>
          </div>
          {due&&d!==due&&<button className="sl-link sl-overnight" onClick={()=>log(run,due.date)}>Record {run.primary.name.toLowerCase()} for yesterday <ArrowRight size={14}/></button>}
          {d===due?<small className="sl-warn">{run.primary.name} due today</small>:d.log&&<small className={d.deviations.length?'sl-warn':'sl-good'}>{d.deviations.length?'Deviation recorded':d.missing.some(name=>!run.lag||name!==run.primary.name)?'Saved · missing data':'Entry saved'}</small>}
        </div>
        <button className={d.log?'btn small':'btn small sl-log'} onClick={()=>log(run,d.date)} aria-label={(d.log?'Edit':'Log')+' '+run.name}>
          {d.log?<><Pencil size={14}/>Edit</>:<><Plus size={16}/>Log</>}
        </button>
      </div>)}
    </div>:<div className="sl-inset-empty">
      <CheckCheck size={36}/><h3>No check-ins today</h3>
      <p>{active.length?'Review your schedules for upcoming or past check-ins.':'Your daily tasks will appear here once you start an experiment.'}</p>
    </div>}
    {entries.length>0&&<div className="sl-check-tail">
      <span className="eyebrow">{entries.length===done?<><Check size={14}/> All entries saved</>:<><ListChecks size={16}/> {count(entries.length-done,'entry').replace('entrys','entries')} left</>}</span>
      <div className="sl-completion" aria-hidden="true">
        {entries.slice(0,28).map(({run,done})=><i key={run.id} className={done?'done':''}/>)}
      </div>
    </div>}
  </section>
}

function RunCard({run,showReport=false}:{run:Run;showReport?:boolean}){
  const {lab,go}=useLab()
  const series=days(run,lab.observations)
  const day=dayNumber(series)
  const logged=series.filter(d=>d.log).length
  const deviating=series.filter(d=>d.deviations.length>0).length
  const complete=run.status==='complete'
  const status=complete?'Completed':day===0?'Scheduled':series.at(-1)!.date<today()?'Review due':'Active'
  const completedDays=complete&&run.finished?series.filter(d=>d.date<=run.finished!.slice(0,10)).length:day
  return <button className="sl-run-card panel" onClick={()=>go(showReport?'report':'run',run.id)} aria-label={(showReport?'View report for ':'View experiment ')+run.name}>
    <Dial day={completedDays} total={series.length}/>
    <span className="sl-card-copy">
      <span className="sl-status eyebrow"><i className={'sl-dot '+(complete?'is-done':'')}/>{status}{run.simulated&&<i className="sl-sim">Demo</i>}</span>
      <strong>{run.name}</strong>
      <span className="sl-card-metric">{run.primary.name}</span>
      <span className="sl-card-summary">
        <span><ClipboardList size={14}/> {count(logged,'check-in')}</span>
        <span>{count(deviating,'deviation')}</span>
      </span>
    </span>
    {showReport?<FileChartColumn className="sl-card-arrow" size={20}/>:<ChevronRight className="sl-card-arrow" size={22}/>}
  </button>
}

export function Dashboard(){
  const {lab,workspace,go}=useLab()
  const active=lab.runs.filter(r=>r.status==='active')
  const finished=lab.runs.filter(r=>r.status==='complete')
  return <div className="sl-dashboard">
    <div className="sl-pagehead">
      <div>
        <div className="eyebrow sl-date">{dateLabel(today(),true)}</div>
        <h1>Lab overview</h1>
      </div>
      <CreateButton/>
    </div>
    <div className="sl-top">
      <Monitor/>
      <CheckIns active={active}/>
    </div>
    <section className="sl-section">
      <div className="sl-section-head">
        <h2 className="section-title">Active experiments <span className="sl-count">{pad(active.length)}</span></h2>
        {lab.runs.length>0&&<button className="sl-link" onClick={()=>go('runs')}>View all <ArrowRight size={16}/></button>}
      </div>
      {active.length?<div className="sl-grid">{active.map(r=><RunCard key={r.id} run={r}/>)}</div>:<Empty title="Start a personal experiment">
        Choose a question, select markers and plan a comparison between two conditions.
      </Empty>}
    </section>
    {finished.length>0&&<section className="sl-recent panel">
      <FileChartColumn size={22}/>
      <span><small className="eyebrow">Latest report</small><strong>{finished[0].name}</strong></span>
      <button className="sl-link" onClick={()=>go('report',finished[0].id)}>View report <ArrowRight size={16}/></button>
    </section>}
    {workspace==='demo'&&<div className="sl-demo-note">This demo pairs sample wearable data with simulated experiments. <button className="sl-link" onClick={()=>go('settings')}>Workspace settings</button></div>}
  </div>
}

export function RunList({reports}:{reports:boolean}){
  const {lab,go}=useLab()
  const [mode,setMode]=useState<'all'|'active'|'complete'>(reports?'complete':'all')
  const visible=lab.runs.filter(r=>mode==='all'||r.status===mode)
  return <>
    <div className="sl-pagehead"><div>
      <div className="eyebrow sl-date">{count(lab.runs.length,'experiment')}</div>
      <h1>{reports?'Reports':'Experiments'}</h1>
    </div>{!reports&&<CreateButton/>}</div>
    <div className="sl-filters">
      {(['all','active','complete'] as const).map(k=>
        <button key={k} aria-pressed={mode===k} onClick={()=>setMode(k)}>
          {k==='all'?'All':k==='active'?(reports?'In progress':'Active'):'Completed'}
          <span>{lab.runs.filter(r=>k==='all'||r.status===k).length}</span>
        </button>
      )}
    </div>
    {reports&&<p className="sl-report-about">View results for completed experiments. Reports for active experiments show preliminary estimates.</p>}
    {visible.length?<div className="sl-grid">{visible.map(run=><RunCard key={run.id} run={run} showReport={reports}/>)}</div>
      :<Empty title={reports?'No matching reports':'No matching experiments'} action={lab.runs.length?<button className="btn" onClick={()=>setMode('all')}>Show all</button>:<button className="btn primary" onClick={()=>go('design')}>New experiment</button>}>
        {lab.runs.length?'Change the filter to see more experiments.':'Start an experiment and add your first check-in.'}
      </Empty>}
  </>
}
