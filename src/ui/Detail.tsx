import {useState} from 'react'
import {
  AlertTriangle, ArrowLeft, CalendarDays, ChartNoAxesCombined, Check, ChevronLeft,
  ChevronRight, Copy, Download, Flag, LockKeyhole, MessageSquareText, Pencil, Plus, Trash2
} from 'lucide-react'
import {useLab} from '../context'
import {days, today, shift, plan} from '../engine'
import type {Run, Day} from '../model'
import {condition, count, dateLabel, dayNumber, number, reading} from './format'
import {Dial} from './Visuals'

function Schedule({run,series}:{run:Run;series:Day[]}){
  const {log}=useLab()
  const active=run.status==='active'
  const current=series.findIndex(d=>d.date===today())
  const pageSize=14
  const lastDay=Math.max(0,series.filter(d=>d.date<=(run.finished??today())).length-1)
  const [index,setIndex]=useState(current<0||!active?lastDay:current)
  const day=series[index]
  const offset=Math.floor(index/pageSize)*pageSize
  const available=series.slice(offset,offset+pageSize)
  const end=offset+available.length-1
  const planned=day.date>today()
  const canLog=active&&!planned
  const markers=[run.primary,...run.markers]
  const outcomeDue=!!run.lag&&day.date===today()&&active&&day.primary===undefined
  const missing=day.missing.filter(name=>!outcomeDue||name!==run.primary.name)
  return <section className="panel sl-schedule">
    <div className="sl-section-head">
      <h2 className="section-title">Schedule</h2>
      <div className="sl-steps">
        <button className="icon-btn small ghost" aria-label="Previous days" disabled={!offset} onClick={()=>setIndex(offset-1)}><ChevronLeft size={18}/></button>
        <span>{offset+1}–{end+1} / {series.length}</span>
        <button className="icon-btn small ghost" aria-label="Next days" disabled={end>=series.length-1} onClick={()=>setIndex(end+1)}><ChevronRight size={18}/></button>
      </div>
    </div>
    <div className="sl-schedule-tiles">
      {available.map((d,i)=>{
        const issue=d.deviations.length>0
        return <button key={d.date} className={'sl-day'+(issue?' has-issue':'')+(d.date===today()?' is-today':'')} aria-pressed={index===offset+i} aria-label={dateLabel(d.date,true)+', '+d.arm+(issue?', deviation':'')+(d.log?', logged':'')} onClick={()=>setIndex(offset+i)}>
          <span>{dateLabel(d.date)}</span>
          <strong>{d.arm}</strong>
          {issue?<AlertTriangle size={13}/>:d.log?<Check size={13}/>:<span className="sl-blank-mark"/>}
        </button>
      })}
    </div>
    <div className="sl-schedule-key">
      <span><Check size={14} className="sl-good"/>Logged</span>
      <span><AlertTriangle size={13} className="sl-warn"/>Deviation</span>
      {current>=0&&<button className="sl-link" onClick={()=>setIndex(current)}>Today</button>}
    </div>
    <div className="sl-day-record" aria-live="polite">
      <div className="sl-section-head">
        <div className="sl-day-date">
          <span className="eyebrow">Day {index+1} · {dateLabel(day.date,true)}</span>
          <div><span className={'sl-arm is-'+day.arm}>{day.arm}</span><strong>{condition(run,day.arm)}</strong></div>
        </div>
        {canLog&&<button onClick={()=>log(run,day.date)} className="btn small">
          {day.log?<><Pencil size={16}/>Edit entry</>:<><Plus size={16}/>Log entry</>}
        </button>}
      </div>
      {day.deviations.length>0&&<div className="sl-notice">
        <strong><AlertTriangle size={15}/> Protocol deviation</strong>
        {day.deviations.map((msg,i)=><p key={i}>{msg}</p>)}
      </div>}
      {day.log?.actual&&<p className="sl-small">Routine followed · {day.log.actual==='other'?'Another routine':day.log.actual}</p>}
      <dl className="sl-day-values">
        {markers.map((m,i)=>{
          const value=day.values[m.id]
          return <div key={m.id}>
            <dt>{m.name}{i===0&&run.lag?' · '+dateLabel(shift(day.date,1)):''}</dt>
            <dd>{i===0&&outcomeDue?'Due tomorrow':reading(value,m)}{value!==undefined&&<small>{day.log?.values[m.id]!==undefined?'Manual':'Imported'}</small>}</dd>
          </div>
        })}
      </dl>
      {day.log?.events?.map((event,i)=><p key={i} className="sl-event"><time>{event.time}</time>{event.label} {event.amount}</p>)}
      {day.log?.note&&<p className="sl-day-note">{day.log.note}</p>}
      {!planned&&missing.length>0&&<p className="sl-small">Missing · {missing.join(', ')}</p>}
      {planned&&active&&<p className="sl-small">This day opens on {dateLabel(day.date)}.</p>}
      {!active&&!day.log&&<p className="sl-small">No check-in recorded.</p>}
    </div>
  </section>
}

function ProtocolSummary({run}:{run:Run}){
  const all=[run.primary,...run.markers]
  const rules=all.filter(m=>m.rule)
  const {power}=plan(run.effect,run.pairedSd,run.pairs)
  return <section className="panel sl-protocol">
    <div className="sl-section-head"><h2 className="section-title">Protocol</h2><span className="eyebrow"><LockKeyhole size={13}/> Locked</span></div>
    <div className="sl-protocol-conditions">{(['A','B'] as const).map(arm=>
      <div key={arm}><span className={'sl-arm is-'+arm}>{arm}</span>{condition(run,arm)}</div>
    )}</div>
    <dl className="sl-protocol-list">
      <div><dt>Primary outcome</dt><dd>{run.primary.name}{run.primary.unit?' ('+run.primary.unit+')':''}</dd></div>
      <div><dt>Measure</dt><dd>{run.lag?'Next day':'Same day'}</dd></div>
      <div><dt>Target change</dt><dd>{reading(run.effect,run.primary)}</dd></div>
      <div><dt>Paired SD</dt><dd>{reading(run.pairedSd,run.primary)}</dd></div>
      <div><dt>Planned power</dt><dd>{number(100*power,1)}%</dd></div>
      <div><dt>Design</dt><dd>{run.pairs} randomized A/B pairs</dd></div>
    </dl>
    {run.markers.length>0&&<div className="sl-extra-markers"><h3 className="eyebrow">Additional markers</h3>
      {run.markers.map(m=><p key={m.id}>{m.name}{m.unit?' ('+m.unit+')':''}{m.required?' · required':''}</p>)}
    </div>}
    {rules.length>0&&<div className="sl-extra-markers"><h3 className="eyebrow">Adherence rules</h3>
      {rules.map(m=><p key={m.id}>{m.rule!.arm==='both'?'A + B':m.rule!.arm} · {m.name} {m.rule!.op} {reading(m.rule!.value,m)}</p>)}
    </div>}
  </section>
}

export function RunDetail({run}:{run:Run}){
  const {lab,log,go,chat,finish,remove,exportRun}=useLab()
  const series=days(run,lab.observations)
  const active=run.status==='active'
  const now=today()
  const day=active?dayNumber(series):series.filter(d=>d.date<=(run.finished??now)).length
  const last=series.at(-1)!
  const entry=series[Math.max(0,day-1)]
  const ongoing=active&&day>0&&now<=last.date
  const status=active?(day===0?'Scheduled':ongoing?'Active':'Review due'):'Completed'
  const n=series.filter(d=>d.deviations.length).length
  return <div className="sl-detail">
    <button className="sl-link sl-back" onClick={()=>go('runs')}><ArrowLeft size={15}/>Experiments</button>
    <div className="sl-pagehead">
      <div><div className="sl-status eyebrow"><i className="sl-dot"/>{status}{run.simulated&&' · Simulated run'}</div>
        <h1>{run.name}</h1>
        <p className="sl-sub">{run.question}</p></div>
      <div className="sl-actions">
        <button className="btn" onClick={()=>chat(run)}><MessageSquareText size={17}/>Discuss run</button>
        {active&&day>0?<button className="btn primary" onClick={()=>log(run,entry.date)}>
          {entry.log?<Pencil size={17}/>:<Plus size={18}/>}{entry.log?'Edit':'Log'} {ongoing?'today':'last day'}
        </button>:<button className="btn primary" onClick={()=>go('design',run.id)}><Copy size={16}/>Use as template</button>}
      </div>
    </div>
    <div className="sl-detail-grid">
      <div>
        <div className="panel sl-progress">
          <Dial day={day} total={series.length}/>
          <div>
            <div className="sl-small"><CalendarDays size={16}/> {dateLabel(run.start)} – {dateLabel(last.date)}</div>
            <h2>{ongoing?'Today · '+entry.arm:status}</h2>
            {ongoing&&<p>{condition(run,entry.arm)}</p>}
            {!ongoing&&active&&day===0&&<p>Check-ins start on {dateLabel(run.start,true)}.</p>}
            <div className="sl-run-totals">
              <span>{count(run.logs.length,'check-in')}</span>
              <span>{count(series.filter(d=>d.primary!==undefined).length,'outcome')}</span>
              <span className={n?'sl-warn':''}>{count(n,'day')} with deviations</span>
            </div>
          </div>
        </div>
        <Schedule run={run} series={series}/>
      </div>
      <aside>
        <button className="btn sl-report-button" onClick={()=>go('report',run.id)}><ChartNoAxesCombined size={17}/>{active?'View preliminary report':'View report'}<ChevronRight size={16}/></button>
        <ProtocolSummary run={run}/>
        <div className="sl-manage">
          <button className="btn" onClick={()=>exportRun(run)}><Download size={16}/>Export CSV</button>
          {active&&day>0&&<button className="btn" onClick={()=>go('design',run.id)}><Copy size={16}/>Use as template</button>}
          {active&&<button className="btn" onClick={()=>finish(run)}><Flag size={16}/>Finish experiment</button>}
          <button className="btn ghost" onClick={()=>remove(run)}><Trash2 size={16}/>Delete experiment</button>
        </div>
      </aside>
    </div>
  </div>
}
