import {useMemo, useState} from 'react'
import {AlertTriangle, Check, Coffee, Plus, Trash2} from 'lucide-react'
import type {DayLog, Run} from './model'
import {days, shift, today} from './engine'
import {coffeeSummary,linkDrinks} from './engine/events'
import {useLab} from './context'
import {Modal} from './shared'
import {ValueField} from './ValueField'

export function Log({run,initialDate,close}:{run:Run;initialDate:string;close:()=>void}){
  const {lab,save,toast}=useLab()
  const end=shift(run.start,run.schedule.length-1)
  const max=[end,today()].sort()[0]
  const [date,setDate] = useState([run.start,initialDate,max].sort()[1])
  const existing=run.logs.find(l=>l.date===date)
  const [edits,setEdits]=useState<Record<string,DayLog>>({})
  const entry:DayLog=edits[date]??existing??{date,values:{}}
  function update(partial:Partial<DayLog>){setEdits({...edits,[date]:{...entry,...partial}})}
  const original=useMemo(()=>days({...run,logs:[]},lab.observations),[run,lab.observations])
  const index=original.findIndex(d=>d.date===date)
  const assigned=original[index]
  const evaluated=days({...run,logs:[entry]},lab.observations)[index]
  const events=entry.events??[]
  const coffee=run.markers.some(m=>m.id==='cups'||m.id==='lastCoffee')
  const sync=entry.syncCoffee??(entry.values.cups==null&&entry.values.lastCoffee==null)
  const summary=coffee?coffeeSummary(events):undefined
  function setEvents(next:NonNullable<DayLog['events']>,linked=sync){
    update(linkDrinks(entry,run.markers,next,coffee&&linked))
  }
  const saveLog=()=>{
    const all=Object.values({...edits,[date]:entry})
    const empty=all.find(x=>!Object.keys(x.values).length&&!x.note?.trim()&&!x.actual&&!x.events?.length&&!x.deviation?.trim())
    if(empty){setDate(empty.date);setIssue('Record a value or confirm which routine you followed.');return}
    if(all.some(x=>x.events?.some(e=>!e.label.trim()||!e.time))){setIssue('Enter a name and time for each event.');return}
    save(s=>({...s,runs:s.runs.map(r=>{
      if(r.id!==run.id)return r
      const logs=new Map(r.logs.map(l=>[l.date,l]))
      all.forEach(l=>logs.set(l.date,l))
      return {...r,logs:[...logs.values()].sort((a,b)=>a.date.localeCompare(b.date))}
    })}))
    close()
    toast('Log saved'+(evaluated.deviations.length?' · Deviation recorded':''))
  }
  const [issue,setIssue]=useState('')
  return <Modal title="Log observations" close={close} large>
    {max<run.start || run.status!=='active'?<p className="modal-body">This experiment is outside its active dates.</p>:<form onSubmit={e=>{e.preventDefault();saveLog()}}>
      <div className="modal-body stack">
        <div className="form-twin"><div><span className="eyebrow">Day {index+1} / {run.schedule.length}</span><h3>{run.name}</h3></div>
          <label className="field">Experiment date<input type="date" min={run.start} max={max} value={date} required onChange={e=>{const next=e.target.value;if(next>=run.start&&next<=max){setDate(next);setIssue('')}}}/></label>
        </div>
        <div className="annotation"><b>Assigned {assigned.arm}</b> · {assigned.arm==='A'?run.a:run.b}</div>
        <label className="field">Which routine did you follow?
          <select value={entry.actual??''} onChange={e=>update({actual:(e.target.value||undefined) as DayLog['actual']})}>
            <option value="">Still in progress</option>
            <option value="A">A · {run.a}</option>
            <option value="B">B · {run.b}</option>
            <option value="other">Another routine</option>
          </select>
        </label>
        <div className="form-twin">
          {[run.primary,...run.markers].map((marker,i)=>{
            const imported=assigned.values[marker.id]
            const manual=entry.values[marker.id]
            const when=i===0&&run.lag?shift(date,run.lag):date
            return <label key={marker.id} className="field">
              <span>{marker.name}{marker.unit?' ('+marker.unit+')':''}{(!i||marker.required)&&' *'}</span>
              {when>today()?<span className="form-hint">Record on {when}</span>:
                <ValueField marker={marker} value={manual} placeholder={imported!=null?String(imported):'Not recorded'}
                  change={v=>{
                    const values={...entry.values}
                    if(v==null)delete values[marker.id]
                    else values[marker.id]=v
                    update({values,...(marker.id==='lastCoffee'||marker.id==='cups'?{syncCoffee:false}:{})})
                  }}/>}
              {when!==date&&when<=today()&&<span className="form-hint">Outcome on {when}</span>}
              {imported!=null&&<span className="form-hint">Imported {String(imported)}{manual!=null?' · Manual override':''}</span>}
              {marker.rule&&(marker.rule.arm==='both'||marker.rule.arm===assigned.arm)&&<span className="form-hint">Target {marker.rule.op} {typeof marker.rule.value==='boolean'?(marker.rule.value?'Yes':'No'):marker.rule.value}</span>}
            </label>
          })}
        </div>
        <p className="form-hint">* Required for a complete day. You can save a partial log now and return later.</p>
        <div className="form-split"><h3>Timed events</h3><div className="chips">
          {coffee&&<button type="button" className="btn small" onClick={()=>setEvents([...events,{time:new Date().toTimeString().slice(0,5),label:'Coffee',amount:'1 cup'}])}><Coffee size={16}/>Add coffee</button>}
          <button type="button" className="btn small" onClick={()=>setEvents([...events,{time:new Date().toTimeString().slice(0,5),label:''}])}><Plus size={16}/>Add event</button>
        </div></div>
        {events.map((event,i)=><div className="event" key={i}>
          <input required type="time" aria-label="Event time" value={event.time} onChange={e=>setEvents(events.map((v,j)=>j===i?{...v,time:e.target.value}:v))}/>
          <input required maxLength={100} aria-label="Event name" placeholder="Coffee" value={event.label} onChange={e=>setEvents(events.map((v,j)=>j===i?{...v,label:e.target.value}:v))}/>
          <input maxLength={60} aria-label="Event amount" placeholder="1 cup" value={event.amount??''} onChange={e=>setEvents(events.map((v,j)=>j===i?{...v,amount:e.target.value}:v))}/>
          <button type="button" aria-label="Remove event" className="icon-btn" onClick={()=>setEvents(events.filter((_,j)=>j!==i))}><Trash2 size={16}/></button>
        </div>)}
        {summary?<div className="annotation">
          <label className="form-check"><input type="checkbox" checked={sync} onChange={e=>setEvents(events,e.target.checked)}/>Use coffee events to fill daily markers</label>
          <p className="form-hint">Last coffee at {summary.time}. {summary.cups!=null?'Total cups recorded · '+summary.cups:'Enter each amount in cups to calculate a total.'} Other events are notes.</p>
        </div>:events.length>0&&<p className="form-hint">Record marker values above for analysis.</p>}
        <label className="field">Protocol deviation (optional)<input maxLength={250} placeholder="A change to the plan, illness or travel" value={entry.deviation??''} onChange={e=>update({deviation:e.target.value})}/></label>
        <label className="field">Daily notes<textarea maxLength={1000} rows={2} value={entry.note??''} onChange={e=>update({note:e.target.value})} placeholder="How did you feel?"/></label>
        {!!evaluated.deviations.length&&<aside role="status" className="annotation warning">
          <b><AlertTriangle size={16}/> Deviation detected</b>{evaluated.deviations.map((d,i)=><p key={i}>{d}</p>)}<p>The main analysis keeps your original assignment.</p>
        </aside>}
        {issue&&<p role="alert" className="bad">{issue}</p>}
      </div>
      <div className="form-actions modal-actions"><button type="button" className="btn ghost" onClick={close}>Cancel</button><button className="btn primary"><Check size={17}/>Save log</button></div>
    </form>}
  </Modal>
}
