import {useRef,useState} from 'react'
import {Download, Upload} from 'lucide-react'
import {useLab} from './context'
import {demo,importData,markers,merge} from './engine'
import type {ImportOptions,ImportResult,Marker} from './model'
import {backup,download,exportReadings,readArchive} from './transfer'
import {useAI} from './aiControls'
import sample from './engine/fitbit.csv?raw'

function Attribution(){
  return <div className="form-hint">
    <b>Demo data</b> · <a href="https://doi.org/10.5281/zenodo.53894">Crowd-sourced Fitbit datasets</a> by Robert Furberg, Julia Brinton, Michael Keating and Alexa Ortiz (2016), <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
    One participant, 31 daily records. IDs removed, dates normalized, daily activity merged with sleep. Demo lab shifts dates and simulates assignments and user logs.
  </div>
}
export function Settings(){
  const {lab,workspace,confirm,save,toast,go}=useLab()
  const connected=useAI()
  const [error,setError]=useState('')
  const example=workspace==='demo'
  const label=example?'Demo lab':'My lab'
  async function restore(file:File){
    setError('')
    try{
      const next=readArchive(await file.text(),workspace)
      confirm('Restore '+label+'?', 'Replace all data with '+next.runs.length+' experiments and '+next.observations.length+' readings?', 'Restore backup',()=>{
        save(()=>next);go('dashboard');toast('Lab restored')
      },true)
    }catch(err){setError(err instanceof Error?err.message:'Could not read backup.')}
  }
  return <div className="stack">
    <h1>Settings</h1>
    <div className="form-grid">
      <section className="panel box stack">
        <h2>Backup & restore</h2>
        <p>{label} stores data in this browser on this device. Clearing site data or ending a private session can erase it.</p>
        <p className="form-hint">Keep your unencrypted backup private. It includes readings, experiments, logs and chats. You can save it to your cloud drive.</p>
        <button className="btn primary" onClick={()=>backup(lab,workspace)}><Download size={17}/>Download JSON backup</button>
        <label className="filebox"><Upload size={22}/><b>Restore a JSON backup</b>
          <input type="file" aria-label="Restore backup" accept=".json,application/json" onChange={e=>{
            const file=e.target.files?.[0];if(file)restore(file);e.target.value=''
          }}/>
        </label>
        {error&&<p role="alert" className="bad">{error}</p>}
      </section>
      <section className="panel box stack">
        <h2>Lab assistant</h2>
        <span className="badge">{connected?'OpenAI available':'Local rules'}</span>
        <p>The local guide uses your plan, check-ins and statistics. It needs no account.</p>
        <p className="form-hint">{connected?'Enable OpenAI in a chat or design review to send selected context.':'Optional AI requires a separate OpenAI API key on the local server.'}</p>
        {example&&<Attribution/>}
        <button className="btn danger" onClick={()=>confirm(example?'Reset Demo lab?':'Erase My lab?','This removes all readings, experiments and chats in '+label+'.',example?'Reset demo':'Erase My lab',()=>{
          save(()=>example?demo():{runs:[],markers:[],observations:[],threads:{}})
          go('dashboard')
        },true)}>{example?'Reset demo':'Erase My lab'}</button>
      </section>
    </div>
  </div>
}
export function Data(){
  const {lab,workspace,save,confirm,toast,switchWorkspace,go}=useLab()
  const [file,select]=useState<File>()
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [preview,show]=useState<ImportResult>()
  const [settings,options]=useState<ImportOptions>({})
  const [catalog,setCatalog]=useState<Marker[]>([])
  const chooser=useRef<HTMLInputElement>(null)
  async function read(file:File,params:ImportOptions){
    setBusy(true);select(file);setError('');options(params)
    try{
      const result=await importData(file,params)
      if(!params.mappings&&!params.dateColumn){
        const fields=lab.runs.filter(r=>r.status==='active').flatMap(r=>[r.primary,...r.markers])
        setCatalog([...new Map([...fields,...lab.markers,...result.markers,...markers].map(m=>[m.id,m])).values()])
      }
      show(result)
    }catch(err){show(undefined);setError(err instanceof Error?err.message:'Could not open the file.')}
    finally{setBusy(false)}
  }
  function clear(){
    show(undefined);setError('');select(undefined)
    if(chooser.current)chooser.current.value=''
  }
  function commit(){
    if(!preview)return
    const imported=preview
    save(s=>({...s,markers:[...new Map([...s.markers,...imported.markers].map(m=>[m.id,m])).values()],observations:merge(s.observations,imported.observations)}))
    toast(imported.observations.length+' readings imported')
    clear()
  }
  const existing=new Set(lab.observations.map(o=>o.date+'_'+o.markerId))
  const overlaps=preview?.observations.filter(o=>existing.has(o.date+'_'+o.markerId)).length??0
  const counts=new Map<string,number>()
  for(const o of lab.observations)counts.set(o.markerId,(counts.get(o.markerId)??0)+1)
  const used=preview?.columns?.filter(c=>c.marker).map(c=>c.marker!.id)??[]
  const duplicate=used.length!==new Set(used).size
  const names=new Map(preview?.markers.map(m=>[m.id,m.name]))
  return <div className="stack">
    <div className="form-split"><h1>Data</h1><button className="btn" onClick={()=>go('settings')}>Backup & restore</button></div>
    {workspace==='demo'&&<div className="form-split annotation">
      <p>Switch to My lab before importing personal files.</p><button className="btn small" onClick={switchWorkspace}>Go to My lab</button>
    </div>}
    <div className="form-grid">
      <section className="panel box stack">
        <h2>Import readings</h2>
        <label className="filebox"><Upload size={24}/><b>{file?file.name:'Choose a data file'}</b>
          <span>CSV · Apple Health XML · WHOOP</span>
          <input ref={chooser} type="file" aria-label="Import file" disabled={busy} accept=".csv,.xml,.tsv,text/csv,text/xml" onChange={e=>{
            const chosen=e.target.files?.[0];if(chosen)read(chosen,{})
          }}/>
        </label>
        {busy&&<p role="status">Reading file locally…</p>}
        {error&&<p className="bad" role="alert">{error}</p>}
        {preview&&file&&<>
          <div className="form-split"><h3>Import preview</h3><span className="badge">{preview.source}</span></div>
          <p>{preview.observations.length} reading{preview.observations.length!==1&&'s'} · {preview.markers.length} marker{preview.markers.length!==1&&'s'}</p>
          {!!preview.columns&&<details open={!preview.observations.length}>
            <summary>Map CSV columns</summary>
            <div className="stack mapping">
              <label className="field">Date column<select disabled={busy} value={preview.dateColumn} onChange={e=>read(file,{...settings,dateColumn:e.target.value})}>
                {preview.columns.map(c=><option key={c.key}>{c.key}</option>)}
              </select></label>
              {preview.columns.filter(c=>c.key!==preview.dateColumn).map(c=><label key={c.key} className="field">{c.key}
                <select disabled={busy} value={c.marker?.id??''} onChange={e=>read(file,{...settings,mappings:{...settings.mappings,[c.key]:catalog.find(m=>m.id===e.target.value)??null}})}>
                  <option value="">Skip column</option>
                  {catalog.map(m=><option key={m.id} value={m.id}>{m.name}{m.unit?' ('+m.unit+')':''}</option>)}
                </select>
              </label>)}
            </div>
          </details>}
          <div>{preview.observations.slice(0,5).map(o=><div key={o.date+o.markerId} className="reading-row">
            <small>{o.date}</small><span>{names.get(o.markerId)}</span><b>{String(o.value)}</b>
          </div>)}</div>
          {preview.issues.map(issue=><p key={issue} className="audit">{issue}</p>)}
          {overlaps>0&&<p className="audit">Replaces {overlaps} matching values. Completed reports keep their original data.</p>}
          <div className="form-actions">
            <button className="btn" onClick={clear} disabled={busy}>Cancel</button>
            <button className="btn primary" disabled={busy||duplicate||!preview.observations.length} onClick={()=>overlaps?
              confirm('Replace matching readings?',overlaps+' existing values will change.','Replace and import',commit):commit()}>
              Import readings
            </button>
          </div>
        </>}
        <details className="form-hint"><summary>Supported formats</summary>
          <p>CSV · One row per day with a date such as 2026-12-26 and columns for readings. Check units before importing.</p>
          <p>Apple Health · Extract export.xml from your archive.</p>
          <p>WHOOP · Extract sleeps.csv or physiological_cycles.csv. Import one file at a time. Sleep uses the wake date.</p>
        </details>
        <button className="btn ghost" onClick={()=>download('fitbit-sample.csv',sample)}>Download sample CSV</button>
        <Attribution/>
      </section>
      <section className="panel box stack">
        <h2>Imported readings</h2>
        <div className="annotation"><b>{lab.observations.length} readings</b> · {new Set(lab.observations.map(o=>o.date)).size} days</div>
        {lab.markers.filter(m=>counts.has(m.id)).map(m=><div key={m.id} className="reading-row">
          <span>{m.name} <small className="form-hint">{m.unit}</small></span><b>{counts.get(m.id)}</b>
        </div>)}
        <p className="form-hint">Readings link to experiments by date. Export individual runs to include manual logs and deviations.</p>
        <button className="btn" disabled={!lab.observations.length} onClick={()=>exportReadings(lab)}>Export readings CSV</button>
        <button className="btn" onClick={()=>backup(lab,workspace)}>Export entire lab (JSON)</button>
      </section>
    </div>
  </div>
}
