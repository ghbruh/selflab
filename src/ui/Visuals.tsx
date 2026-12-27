import {useId, useMemo, useState, type PointerEvent} from 'react'
import {Activity, ChevronDown, Moon, Table2, ChartSpline, Upload} from 'lucide-react'
import type {Marker, Observation, Run} from '../model'
import {days, shift, today} from '../engine'
import {useLab} from '../context'
import {dateLabel,minutes,number,pad,reading} from './format'

interface Point {date:string; value:number; arm?:'A'|'B'}
interface Series {id:string; name:string; marker:Marker; points:Point[]}
const polar=(radius:number,angle:number)=>[75+radius*Math.sin(angle*Math.PI/180),75-radius*Math.cos(angle*Math.PI/180)]
const arc=(r:number,start:number,end:number)=>
  'M'+polar(r,start).join(' ')+' A'+r+' '+r+' 0 '+(end-start>180?1:0)+' 1 '+polar(r,end).join(' ')

export function Dial({day,total}:{day:number;total:number}){
  const progress=day/total
  const angle=-140+280*progress
  return <div className="sl-dial" role="img" aria-label={'Day '+day+' of '+total}>
    <svg aria-hidden="true" viewBox="0 0 150 150" fill="none">
      <path d={arc(68,-140,140)} stroke="var(--line-strong)" strokeWidth=".65"/>
      {Array.from({length:81},(_,i)=>{
        const theta=-140+i*3.5
        const [x1,y1]=polar(72,theta)
        const [x2,y2]=polar(i%10===0?63:i%5===0?65:68,theta)
        return <line key={i} x1={x1} x2={x2} y1={y1} y2={y2} strokeWidth={i%5===0?1.5:.75} stroke={day&&theta<=angle?'currentColor':'#666970'}/>
      })}
      <path d={arc(58,-140,140)} stroke="#313338" strokeWidth="7"/>
      {!!day&&<path d={arc(58,-140,angle)} stroke="currentColor" strokeWidth="7"/>}
      <path d={arc(49,-130,130)} stroke="#4a4b50" strokeDasharray="1 3"/>
      <path d="M19 126h9l8 8h5M131 126h-9l-8 8h-5M49 133h52" stroke="var(--line-strong)" strokeWidth=".8"/>
      <path d="M70 138h10" stroke="currentColor" strokeWidth="2"/>
      <path d="M0 72h6M144 72h6M75 0v9" stroke="var(--text)" strokeWidth="1.5"/>
    </svg>
    <span aria-hidden="true">
      <small>Day</small><b>{pad(day)}</b><small>of {total}</small>
    </span>
  </div>
}

function valueLabel(value:number, marker:Marker){
  const v=Math.round(value)
  return minutes(marker)&&v>=60
    ?<>{Math.floor(v/60)}<small>h</small> {pad(v%60)}<small>m</small></>
    :<>{number(value)}<small>{marker.unit}</small></>
}

function Trend({series,length,showTable}:{series:Series;length:number;showTable:boolean}){
  const [index,setIndex]=useState<number>()
  const id=useId().replace(/:/g,'')
  const {marker,points}=series
  const last=points.at(-1)!
  const dates=Array.from({length},(_,i)=>shift(last.date,1-length+i))
  const map=new Map(points.map(p=>[p.date,p]))
  const visible=dates.map(d=>map.get(d))
  const entries=visible.filter((p):p is Point=>!!p)
  const values=entries.map(p=>p.value)
  const avg=values.reduce((a,b)=>a+b,0)/values.length
  const min=Math.min(...values)
  const max=Math.max(...values)
  const padY=(max-min)*.16||Math.abs(max)*.1||1
  const low=min-padY, high=max+padY
  const at=index??length-1
  const current=visible[at]
  const pointX=(i:number)=>i/(length-1)*640
  const pointY=(v:number)=>160-160*(v-low)/(high-low)
  const runs:{start:number;end:number;d:string}[]=[]
  visible.forEach((p,i)=>{
    if(!p)return
    const xy=pointX(i)+' '+pointY(p.value)
    if(!visible[i-1])runs.push({start:i,end:i,d:'M'+xy})
    else {runs.at(-1)!.end=i;runs.at(-1)!.d+='L'+xy}
  })
  function inspect(e:PointerEvent<HTMLDivElement>){
    const rect=e.currentTarget.getBoundingClientRect()
    setIndex(Math.max(0,Math.min(length-1,Math.round((length-1)*(e.clientX-rect.left)/rect.width))))
  }
  return <>
    <div className="sl-trend-readouts">
      <div className="sl-readout">
        <strong>{current?valueLabel(current.value,marker):'—'}</strong>
        <span className="eyebrow">{index===undefined?'Latest':'Selected'} · {dateLabel(dates[at])}</span>
      </div>
      <div className="sl-mean">
        <span className="eyebrow">Average</span>
        <b>{valueLabel(avg,marker)}</b>
      </div>
    </div>
    {showTable?<div className="sl-plot-table">
      <table><caption className="sl-visually-hidden">{marker.name} readings</caption><thead><tr><th>Date</th><th>{marker.name}</th></tr></thead>
        <tbody>{visible.map((p,i)=><tr key={i}><td>{dateLabel(dates[i])}</td><td>{reading(p?.value,marker)}</td></tr>)}</tbody>
      </table>
    </div>:<div className="sl-plot-wrap">
      <div className="sl-y-axis" aria-hidden="true">
        {[high,(high+low)/2,low].map((n,i)=><span key={i}>{minutes(marker)&&Math.abs(n)>60?number(n/60,1)+'h':Math.abs(n)>=1000?number(n/1000,1)+'k':number(n,1)}</span>)}
      </div>
      <div className="sl-plot" onPointerMove={e=>{if(e.pointerType==='mouse')inspect(e)}} onPointerDown={inspect} onPointerLeave={e=>{if(e.pointerType==='mouse')setIndex(undefined)}} onBlur={()=>setIndex(undefined)}
        role="slider" tabIndex={0} aria-label={marker.name+' history'} aria-valuemin={1} aria-valuemax={length} aria-valuenow={at+1}
        aria-valuetext={dateLabel(dates[at])+', '+(current?reading(current.value,marker):'No reading')}
        onKeyDown={e=>{
          if(e.key==='ArrowLeft'||e.key==='ArrowDown')setIndex(Math.max(0,at-1))
          else if(e.key==='ArrowRight'||e.key==='ArrowUp')setIndex(Math.min(length-1,at+1))
          else if(e.key==='Home')setIndex(0)
          else if(e.key==='End')setIndex(undefined)
          else return
          e.preventDefault()
        }}>
        <svg viewBox="0 0 640 160" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={'fill'+id} x1="0" y1="0" x2="0" y2="1"><stop stopColor="currentColor" stopOpacity=".32"/><stop offset="1" stopColor="currentColor" stopOpacity=".015"/></linearGradient>
            <pattern id={'diag'+id} width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 6L6 0" stroke="currentColor" strokeWidth=".8" opacity=".34"/></pattern>
          </defs>
          {Array.from({length:9},(_,i)=><path key={i} d={'M0 '+i*20+'H640'} stroke="#888a94" strokeOpacity={i%4===0?.32:.1} vectorEffect="non-scaling-stroke" fill="none"/>)}
          {dates.map((_,i)=>i%Math.ceil((length-1)/20)===0?<path key={i} d={'M'+pointX(i)+' 0v160'} stroke="#888a94" strokeOpacity={.16} vectorEffect="non-scaling-stroke"/>:null)}
          <path d={'M0 '+pointY(avg)+'H640'} stroke="#e7e7e5" opacity=".46" strokeDasharray="4 5" vectorEffect="non-scaling-stroke"/>
          {runs.map(({start,end,d})=>{
            const area=d+'L'+pointX(end)+' 160H'+pointX(start)+'Z'
            return <g key={start}><path d={area} fill={'url(#fill'+id+')'}/><path d={area} fill={'url(#diag'+id+')'}/>
              <path d={d} stroke="currentColor" strokeWidth="2.4" vectorEffect="non-scaling-stroke" fill="none" strokeLinejoin="round"/></g>
          })}
          <path d={'M'+pointX(at)+' 0v160'} stroke="currentColor" opacity=".68" strokeDasharray="2 3" vectorEffect="non-scaling-stroke"/>
        </svg>
        {visible.map((p,i)=>p&&(length<=31||i===at||!visible[i+1]&&!visible[i-1])?<i key={i} className={i===at?'is-active':''} style={{left:pointX(i)/6.4+'%',top:pointY(p.value)/1.6+'%'}}/>:null)}
        <div className="sl-x-axis" aria-hidden="true">
          {Array.from({length:5},(_,i)=><span key={i}>{dateLabel(dates[Math.round((length-1)*i/4)])}</span>)}
        </div>
      </div>
    </div>}
  </>
}

function fromRun(r:Run,observations:Observation[],now:string):Series{
  const points=days(r,observations).flatMap(d=>{
    const date=shift(d.date,r.lag)
    return d.primary===undefined||date>now?[]:[{date,value:d.primary,arm:d.arm}]
  })
  return {id:'r/'+r.id,name:r.primary.name+' · '+r.name,marker:r.primary,points}
}

export function Monitor(){
  const {lab,go}=useLab()
  const [selected,setSelected]=useState('')
  const [length,setLength]=useState(14)
  const [table,setTable]=useState(false)
  const now=today()
  const series=useMemo(()=>{
    const readings=new Map<string,Observation[]>()
    for(const o of lab.observations){
      if(o.date>now||typeof o.value!=='number')continue
      const list=readings.get(o.markerId)
      if(list)list.push(o)
      else readings.set(o.markerId,[o])
    }
    const result:Series[]=lab.markers.filter(m=>m.kind==='number').map(marker=>({
      id:'m/'+marker.id,marker,name:marker.name,
      points:(readings.get(marker.id)??[]).map(o=>({date:o.date,value:Number(o.value)})).sort((a,b)=>a.date.localeCompare(b.date))
    })).filter(s=>s.points.length).sort((a,b)=>Number(minutes(b.marker))-Number(minutes(a.marker)))
    result.push(...lab.runs.map(r=>fromRun(r,readings.get(r.primary.id)??[],now)).filter(s=>s.points.length))
    return result
  },[lab.markers,lab.observations,lab.runs,now])
  const active=series.find(s=>s.id===selected)??series[0]
  const Icon=active&&minutes(active.marker)?Moon:Activity
  return <section className="panel sl-monitor sl-corners" aria-label="Marker history">
    <div className="sl-monitor-head">
      {active?<div className="sl-selector"><Icon size={19}/><select aria-label="Marker" value={active.id} onChange={e=>setSelected(e.target.value)}>
        {series.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
      </select><span>{active.name}</span><ChevronDown size={15}/></div>:<h2 className="section-title">Marker history</h2>}
      {active&&<div className="sl-chart-tools">
        <div className="sl-options" role="group" aria-label="Date range">
          {[7,14,30].map(n=><button aria-pressed={length===n} key={n} onClick={()=>setLength(n)}>{n}D</button>)}
        </div>
        <button className="sl-table-btn" aria-label={table?'Show chart':'Show data table'} title={table?'Show chart':'Show data table'} onClick={()=>setTable(!table)}>{table?<ChartSpline size={16}/>:<Table2 size={16}/>}</button>
      </div>}
    </div>
    {active?<Trend series={active} length={length} key={JSON.stringify([active.id,length,table])} showTable={table}/>:<div className="sl-inset-empty">
      <Activity size={40}/><h3>See your trends</h3><p>Import measurements or log an outcome to view your history.</p>
      <button className="btn" onClick={()=>go('data')}><Upload size={16}/>Import data</button>
    </div>}
  </section>
}
