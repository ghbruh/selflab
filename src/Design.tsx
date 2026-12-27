import {useMemo, useState} from 'react'
import {ArrowLeft, ArrowRight, Check, CirclePlus, Coffee, Edit3, Eye, Plus, Sparkles, Sun, X} from 'lucide-react'
import type {Marker, Protocol, Reading} from './model'
import {useLab} from './context'
import {baseline, markers, plan, shift, today} from './engine'
import {replay, supportsReplay} from './engine/replay'
import {audit, remote, safety, suggestions, type Suggestion} from './advisor'
import {Modal, uid} from './shared'
import {Consent, useAI} from './aiControls'
import {ValueField, kinds} from './ValueField'

const extras:Marker[]=[
  {id:'focus',name:'Focus',kind:'number',unit:'/10'},
  {id:'wellbeing',name:'Well-being',kind:'number',unit:'/10'}
]
const templates=[
  {Icon:Coffee,name:'Caffeine & sleep',question:'Does an earlier caffeine cutoff change my sleep duration?',a:'Usual caffeine routine',b:'No caffeine after noon',primary:'sleep',lag:1,effect:20,pairedSd:30,
    markers:[{id:'lastCoffee',name:'Last caffeine',kind:'time',rule:{arm:'B',op:'<=',value:'12:00'}},{id:'cups',name:'Coffee intake',kind:'number',unit:'cups'}]},
  {Icon:Sun,name:'Morning light',question:'Does morning daylight change my afternoon focus?',a:'Usual morning',b:'Spend 10 minutes outdoors in morning daylight',primary:'focus',lag:0,effect:1,pairedSd:1.5,
    markers:[{id:'outdoor',name:'Outdoor time',kind:'number',unit:'min',required:true,rule:{arm:'B',op:'>=',value:10}}]},
  {Icon:Eye,name:'Screen breaks',question:'How does a screen break affect my focus at 3 pm?',a:'Usual routine',b:'Take a five-minute screen break at 2 pm',primary:'focus',lag:0,effect:1,pairedSd:1.5,
    markers:[{id:'break',name:'Screen break',kind:'boolean',required:true,rule:{arm:'B',op:'=',value:true}}]}
] as const

const sections=['Question','Markers','Review']
const units=(m:Marker)=>m.name+(m.unit?' ('+m.unit+')':'')
const same=(a:Marker,b:Marker)=>a.id===b.id||a.name.trim().toLowerCase()===b.name.trim().toLowerCase()

function Editor({initial,apply,close,existing}:{initial:Marker;apply:(m:Marker)=>void;close:()=>void;existing:Marker[]}){
  const [m,set]=useState(initial)
  const [options,setOptions]=useState(initial.choices?.join(', ')??'')
  const builtin=markers.some(x=>x.id===m.id)
  const choiceList=[...new Set(options.split(',').map(t=>t.trim()).filter(Boolean))]
  const invalid=existing.some(x=>x.id!==m.id&&same(x,m))
  const canSubmit=m.name.trim()&&!invalid&&(m.kind!=='choice'||choiceList.length>1)&&(!m.rule||(m.rule.value!==''&&(m.kind!=='choice'||choiceList.includes(String(m.rule.value)))))
  function patch(values:Partial<Marker>){set({...m,...values})}
  const defaultValue:Reading=m.kind==='boolean'?true:m.kind==='time'?'12:00':m.kind==='number'?0:choiceList[0]??''
  return <Modal title={initial.name?'Edit marker':'Add marker'} close={close}>
    <form className="modal-body stack" onSubmit={e=>{
      e.preventDefault();e.stopPropagation()
      if(canSubmit)apply({...m,name:m.name.trim(),unit:m.kind==='number'?m.unit:undefined,choices:m.kind==='choice'?choiceList:undefined})
    }}>
      <label className="field">Marker name<input required maxLength={65} value={m.name} disabled={builtin} onChange={e=>patch({name:e.target.value})} placeholder="e.g. Morning energy"/></label>
      {invalid&&<p role="alert" className="bad">This marker is already in the experiment.</p>}
      <div className="form-twin">
        <label className="field">Input type<select disabled={builtin} value={m.kind} onChange={e=>patch({kind:e.target.value as Marker['kind'],rule:undefined})}>
          {Object.entries(kinds).map(([key,name])=><option key={key} value={key}>{name}</option>)}
        </select></label>
        {m.kind==='number'&&<label className="field">Units<input value={m.unit??''} maxLength={25} disabled={builtin} placeholder="e.g. cups" onChange={e=>patch({unit:e.target.value})}/></label>}
      </div>
      {m.kind==='choice'&&<label className="field">Choices, separated by commas<input required value={options} maxLength={220} placeholder="Low, Medium, High" onChange={e=>setOptions(e.target.value)}/>
        <small className="form-hint">Enter at least two different choices.</small></label>}
      <label className="form-check"><input type="checkbox" checked={!!m.required} onChange={e=>patch({required:e.target.checked})}/>Required for a complete day</label>
      <label className="form-check"><input type="checkbox" checked={!!m.rule} onChange={e=>patch({rule:e.target.checked?{arm:'B',op:'=',value:defaultValue}:undefined})}/>Flag deviations from a rule</label>
      {m.rule&&<div className="form-twin">
        <label className="field">Condition<select value={m.rule.arm} onChange={e=>patch({rule:{...m.rule!,arm:e.target.value as 'A'|'B'|'both'}})}>
          <option value="A">A only</option><option value="B">B only</option><option value="both">Both</option>
        </select></label>
        <label className="field">Expected value<select value={m.rule.op} onChange={e=>patch({rule:{...m.rule!,op:e.target.value as '='|'<='|'>='}})}>
          <option value="=">Equal to</option>
          {(m.kind==='time'||m.kind==='number')&&<><option value="<=">At most</option><option value=">=">At least</option></>}
        </select></label>
        <ValueField marker={{...m,choices:choiceList}} value={m.rule.value} label="Rule target" change={v=>patch({rule:{...m.rule!,value:v??''}})} required/>
      </div>}
      <div className="form-actions"><button type="button" className="btn ghost" onClick={close}>Cancel</button><button className="btn primary" disabled={!canSubmit}>Save marker</button></div>
    </form>
  </Modal>
}

function MarkerList({p,change,catalog}:{p:Protocol;change:(patch:Partial<Protocol>)=>void;catalog:Marker[]}){
  const [editing,edit]=useState<Marker>()
  const [enabled,setEnabled]=useState(false)
  const [review,setReview]=useState<{text:string;suggestions:Suggestion[]}>()
  const [waiting,setWaiting]=useState(false)
  const connected=useAI()
  const selected=[p.primary,...p.markers]
  const available=catalog.filter(m=>!selected.some(x=>same(x,m)))
  function put(marker:Marker){
    const exists=p.markers.some(m=>m.id===marker.id)
    change({markers:exists?p.markers.map(m=>m.id===marker.id?marker:m):[...p.markers,marker]})
    edit(undefined)
  }
  const offered=[...(review?.suggestions??[]),...suggestions(p)].filter(({marker},i,all)=>
    !selected.some(x=>same(marker,x))&&!all.slice(0,i).some(({marker:m})=>same(marker,m)))
  async function reviewPlan(){
    setWaiting(true)
    try {setReview(await remote('review',p))}
    catch {setReview({text:'The AI service is unavailable. The local guide still works.',suggestions:[]})}
    finally {setWaiting(false)}
  }
  return <>
    <section className="panel box stack">
      <div className="form-split"><h2 className="section-title">Daily check-in</h2>
        <button type="button" className="btn small" onClick={()=>edit({id:'m-'+uid(),name:'',kind:'number'})}><Plus size={16}/>Custom marker</button>
      </div>
      <div className="reading-row"><div><b>{units(p.primary)}</b><p className="form-hint">{p.lag?'Following day':'Same day'}</p></div><span className="badge accent">Primary</span></div>
      {p.markers.map(m=><div className="reading-row" key={m.id}><div>
        <b>{units(m)}</b><p className="form-hint">{kinds[m.kind]} · {m.required?'Required':'Optional'}
          {m.rule?' · '+m.rule.arm+' '+m.rule.op+' '+String(m.rule.value):''}</p>
      </div><div className="row">
        <button className="icon-btn small" type="button" aria-label={'Edit '+m.name} onClick={()=>edit(m)}><Edit3 size={15}/></button>
        <button className="icon-btn small ghost" type="button" aria-label={'Remove '+m.name} onClick={()=>change({markers:p.markers.filter(x=>x.id!==m.id)})}><X size={17}/></button>
      </div></div>)}
      <label className="field">Add a standard or imported marker<select value="" onChange={e=>{const m=available.find(m=>m.id===e.target.value);if(m)put(m)}}>
        <option value="">Choose marker…</option>{available.map(m=><option key={m.id} value={m.id}>{units(m)}</option>)}
      </select></label>
      <p className="form-hint">Daily readings link by date. Click edit to set a condition rule. Add timed events separately during a check-in.</p>
    </section>
    <section className="panel box stack">
      <div className="assistant-status"><Sparkles size={17}/>Design assistant</div>
      <h2 className="section-title">Suggested markers</h2>
      <p className="form-hint">Local rules use your question to suggest what else to track. Keep only the markers you can record consistently.</p>
      {connected&&<><Consent enabled={enabled} onChange={setEnabled} mode="review"/>
        <button disabled={!enabled||waiting} type="button" className="btn" onClick={reviewPlan}>{waiting?'Reviewing…':'Ask OpenAI to audit this plan'}</button></>}
      {review&&<p className="annotation">{review.text}</p>}
      {offered.slice(0,6).map(({marker,reason})=><div className="reading-row" key={marker.id}>
        <div><span className="eyebrow">{marker.id.startsWith('ai-')?'AI · ':''}{kinds[marker.kind]}</span>
          <p><b>{units(marker)}</b></p><p className="form-hint">{reason}</p>
        </div><button className="icon-btn" type="button" aria-label={'Add '+marker.name} onClick={()=>put(marker)}><Plus size={18}/></button>
      </div>)}
      {!offered.length&&<p>All suggested markers are in your plan.</p>}
    </section>
    {editing&&<Editor initial={editing} apply={put} close={()=>edit(undefined)} existing={selected}/>}
  </>
}

export function Design(){
  const {lab,run,go,start,workspace,save,confirm}=useLab()
  const catalog=useMemo(()=>Array.from(new Map([...markers,...extras,...lab.markers].map(m=>[m.id,m])).values()),[lab.markers])
  const stats=(id:string)=>baseline(id,lab.observations)
  const [step,stage]=useState(0)
  const [p,update]=useState<Protocol>(()=>{
    const {name,question,a,b,primary,markers:fields,pairs,pairedSd,effect,lag}=run??{
      name:'',question:'',a:'Usual routine',b:'',primary:catalog[0],markers:[],pairs:14,
      pairedSd:Number((stats('sleep').pairedSd??30).toFixed(2)),effect:20,lag:1
    }
    return {name,question,a,b,primary,markers:fields,pairs,pairedSd,effect,lag,start:today()}
  })
  function change(patch:Partial<Protocol>){update(current=>({...current,...patch}))}
  function choose(index:number){
    const template=templates[index]
    const {name,question,a,b,lag,effect,pairedSd}=template
    const primary=catalog.find(m=>m.id===template.primary)!
    change({name,question,a,b,lag,effect,primary,pairedSd:Number((stats(primary.id).pairedSd??pairedSd).toFixed(2)),markers:template.markers.map(m=>({...m}))})
  }
  function select(id:string){
    const primary=catalog.find(m=>m.id===id)??{id:'m-'+uid(),name:'',unit:'',kind:'number' as const}
    const sleep=primary.id==='sleep'
    change({primary,pairedSd:Number((stats(primary.id).pairedSd??(sleep?30:1.5)).toFixed(2)),effect:sleep?20:1,lag:sleep?1:0,markers:p.markers.filter(m=>!same(m,primary))})
  }
  const custom=!catalog.some(m=>m.id===p.primary.id)
  const history=stats(p.primary.id)
  const danger=safety([p.name,p.question,p.a,p.b].join(' '))
  const duplicate=p.a.trim()===p.b.trim()&&p.a.trim()
  const forecast=plan(p.effect,p.pairedSd,p.pairs)
  const validDays=Number.isInteger(p.pairs)&&p.pairs>=2&&p.pairs<=365
  const valid=validDays&&p.start>=today()&&p.start<='2099-12-31'&&p.effect>0&&p.pairedSd>0
  const checks=step===2&&valid?audit(p,lab,history.n):[]
  const ready=p.name.trim()&&p.question.trim()&&p.a.trim()&&p.b.trim()&&p.primary.name.trim()&&!duplicate&&!danger
  const next=(to:number)=>{stage(to);window.scrollTo(0,0)}
  const tryDemo=()=>{
    if(workspace!=='demo'||!supportsReplay(p)||!valid||!ready)return
    confirm('Replay this plan?', 'This demonstration pairs '+p.pairs*2+' historical Fitbit readings with simulated A/B assignments. It uses sample dates and leaves manual check-ins empty. These results cannot establish a health effect.', 'View sample report',()=>{
      const sample=replay(p,uid())
      save(s=>({...s,runs:[sample,...s.runs]}))
      go('report',sample.id)
    })
  }
  return <form className="design stack" onSubmit={e=>{
    e.preventDefault()
    if(!ready)return
    if(step<2)next(step+1)
    else if(valid)start({...p,name:p.name.trim(),question:p.question.trim(),a:p.a.trim(),b:p.b.trim()})
  }}>
    <div className="form-split">
      <div><p className="eyebrow">Design / {workspace==='demo'?'Demo lab':'My lab'}</p><h1>{run?'Repeat experiment':'New experiment'}</h1></div>
      <button type="button" className="btn ghost" onClick={()=>go('runs')}>Cancel</button>
    </div>
    <div className="steps">{sections.map((label,i)=><button key={label} type="button" disabled={i>step} aria-current={i===step?'step':undefined} onClick={()=>next(i)}>
      <span>{i<step?<Check size={15}/>:('0'+(i+1))}</span>{label}
    </button>)}</div>
    {step===0&&<>
      <div className="template-list">{templates.map(({name,Icon},i)=><button key={name} type="button" className="panel" aria-pressed={name===p.name} onClick={()=>choose(i)}>
        <Icon size={21}/><span><span className="eyebrow">Template 0{i+1}</span><b>{name}</b></span>
      </button>)}</div>
      <div className="form-grid">
        <section className="panel box stack">
          <h2 className="section-title">What do you want to test?</h2>
          <label className="field">Experiment name<input required value={p.name} maxLength={75} placeholder="e.g. Caffeine & sleep" onChange={e=>change({name:e.target.value})}/></label>
          <label className="field">Research question<textarea required rows={3} maxLength={500} placeholder="Does changing one routine affect a measurable outcome?" value={p.question} onChange={e=>change({question:e.target.value})}/></label>
          <label className="field">Primary outcome<select value={custom?'custom':p.primary.id} onChange={e=>select(e.target.value)}>
            {catalog.filter(m=>m.kind==='number').map(m=><option value={m.id} key={m.id}>{units(m)}</option>)}<option value="custom">Custom numeric outcome</option>
          </select></label>
          {custom&&<div className="form-twin">
            <label className="field">Outcome name<input maxLength={60} required value={p.primary.name} onChange={e=>change({primary:{...p.primary,name:e.target.value}})}/></label>
            <label className="field">Units<input maxLength={25} required value={p.primary.unit??''} onChange={e=>change({primary:{...p.primary,unit:e.target.value}})}/></label>
          </div>}
          <label className="field">Measure the outcome<select value={p.lag} onChange={e=>change({lag:Number(e.target.value) as 0|1})}>
            <option value="0">On the same day</option><option value="1">On the next day (e.g. sleep)</option>
          </select></label>
        </section>
        <section className="panel box stack">
          <h2 className="section-title">Compare two routines</h2>
          <p className="form-hint">Each two-day pair includes A and B in random order. Choose a low-risk change that wears off before the next day.</p>
          <label className="field">A · Usual routine<input required maxLength={160} value={p.a} onChange={e=>change({a:e.target.value})}/></label>
          <label className="field">B · Changed routine<input required maxLength={160} value={p.b} placeholder="One measurable adjustment" onChange={e=>change({b:e.target.value})}/></label>
          {duplicate&&<p className="bad">Use two different routines.</p>}
          <div className="annotation"><b>One change at a time</b><p>Keep the device, measurement time and other habits consistent. This prototype is for everyday routines only.</p></div>
          {danger&&<p className="bad" role="alert">{danger}</p>}
        </section>
      </div>
    </>}
    {step===1&&<div className="form-grid"><MarkerList p={p} change={change} catalog={catalog}/></div>}
    {step===2&&<div className="form-grid">
      <section className="panel box stack">
        <h2 className="section-title">Plan the schedule</h2>
        <div className="form-twin">
          <label className="field">Start date<input required type="date" min={today()} max="2099-12-31" value={p.start} onChange={e=>change({start:e.target.value})}/></label>
          <label className="field">Pairs of days<input required type="number" min={2} max={365} value={p.pairs||''} onChange={e=>change({pairs:Number(e.target.value)})}/></label>
        </div>
        {valid&&<p className="form-hint">{p.pairs*2} condition days · Last outcome on {shift(p.start,p.pairs*2-1+p.lag)}</p>}
        <label className="field">Smallest useful change ({p.primary.unit||'units'})<input required min={.00001} step="any" type="number" value={p.effect||''} onChange={e=>change({effect:Number(e.target.value)})}/></label>
        <label className="field">Paired variability ({p.primary.unit||'units'})<input required min={.00001} step="any" type="number" value={p.pairedSd||''} onChange={e=>change({pairedSd:Number(e.target.value)})}/></label>
        <p className="form-hint">Expected standard deviation of B minus A. {history.pairedSd?'Historical estimate '+history.pairedSd.toFixed(2)+' from '+history.n+' pairs.':'No reliable history. The default is illustrative. Enter your estimate or run a pilot.'}</p>
        {valid&&<div className="power stack">
          <div className="form-split"><span className="eyebrow">Estimated power</span><strong>{(forecast.power*100).toFixed(1)}%</strong></div>
          <div className="power-scale"><i style={{width:forecast.power*100+'%'}}/></div>
          {forecast.pairs<=365?<p>About <b>{forecast.pairs*2} days</b> for 80% power with complete data.</p>:<p>More than 730 days for 80% power. Consider a pilot.</p>}
          {forecast.pairs<=365&&forecast.pairs!==p.pairs&&<button className="btn small" type="button" onClick={()=>change({pairs:forecast.pairs})}>Use {forecast.pairs} pairs</button>}
        </div>}
        <details className="form-hint"><summary>How this estimate works</summary>
          <p>Two-sided paired t test at 5%. Power estimates how often the test would detect a real change of your chosen size under the model. It cannot promise a significant result.</p>
          <p>Assumes independent, roughly normal paired differences, stable variability and no carryover. The historical estimate uses the root mean square of changes in separate pairs of consecutive days. Missing outcomes reduce power.</p>
        </details>
      </section>
      <section className="panel box stack">
        <div className="assistant-status"><Sparkles size={17}/>Protocol audit · Local rules</div>
        <h2>{p.name}</h2><p>{p.question}</p>
        <div className="annotation"><p><b>A</b> · {p.a}</p><p><b>B</b> · {p.b}</p></div>
        <p><b>{units(p.primary)}</b> · {p.lag?'Following day':'Same day'}</p>
        {!!p.markers.length&&<p className="form-hint">Also track {p.markers.map(m=>m.name).join(', ')}.</p>}
        {checks.map(note=><p className="audit" key={note}>{note}</p>)}
        <p className="form-hint">Starting locks the schedule and analysis plan. The report compares B minus A using all complete outcome pairs. Record deviations during check-ins.</p>
        {workspace==='demo'&&<div className="annotation stack">
          <p>Demo lab marks all runs as simulations. Use My lab for personal experiments.</p>
          {supportsReplay(p)&&valid&&<button type="button" className="btn" onClick={tryDemo}>Replay with sample readings</button>}
          <p className="form-hint">Preview a report immediately with 2–15 pairs of historical Fitbit readings for sleep duration, steps, active time or time in bed.</p>
        </div>}
      </section>
    </div>}
    <div className="form-actions">
      {step>0&&<button type="button" className="btn" onClick={()=>next(step-1)}><ArrowLeft size={16}/>Back</button>}
      <button type="submit" className="btn primary" disabled={!ready||(step===2&&!valid)}>
        {step===0?'Choose markers':step===1?'Review plan':'Start experiment'}{step===2?<CirclePlus size={17}/>:<ArrowRight size={17}/>}
      </button>
    </div>
  </form>
}
