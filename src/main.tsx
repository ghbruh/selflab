import {useEffect, useRef, useState} from 'react'
import {createRoot} from 'react-dom/client'
import {get, set} from 'idb-keyval'
import {AlertTriangle} from 'lucide-react'
import {Context, type LabContext, type Page, type Workspace} from './context'
import {demo, schedule, shift, today} from './engine'
import type {Lab, Run} from './model'
import Shell from './ui/Shell'
import {Modal, uid} from './shared'
import {Chat} from './Chat'
import {Design} from './Design'
import {Log} from './Log'
import {Data, Settings} from './Data'
import {backup, exportRun} from './transfer'
import './forms.css'

type Overlay =
  | {kind:'log'; runId:string; date?:string}
  | {kind:'chat'; runId?:string}
  | {kind:'confirm'; title:string; body:string; action:string; fn:()=>void; danger?:boolean}

const storageKey = (space:Workspace) => 'selflab/v1/'+space
const pref = 'selflab/workspace'
const routes = new Set(['dashboard','runs','run','reports','report','data','design','settings'])
function route() {
  const [path,id] = location.hash.slice(1).split('/')
  return {page:routes.has(path) ? path as Page : 'dashboard' as const, id}
}
function startSpace(): Workspace {
  try {return localStorage.getItem(pref)==='personal'?'personal':'demo'} catch {return 'demo'}
}
export function emptyLab():Lab {
  return {runs:[],observations:[],markers:[],threads:{}}
}

function App() {
  const [workspace, setWorkspace] = useState<Workspace>(startSpace)
  const [current, setCurrent] = useState<Lab>()
  const latest = useRef<Lab>(emptyLab())
  const [issue,setIssue] = useState('')
  const [address, setAddress] = useState(route)
  const [message,setMessage] = useState('')
  const [overlay,setOverlay] = useState<Overlay>()
  const [date,setDate] = useState(today)
  const close=()=>setOverlay(undefined)
  const go:LabContext['go'] = (page,id)=>{
    close()
    const hash='#'+page+(id?'/'+id:'')
    if (location.hash!==hash) history.pushState(null,'',hash)
    setAddress(route())
    window.scrollTo(0,0)
  }
  useEffect(()=>{
    const onHistory=()=>{close();setAddress(route());window.scrollTo(0,0)}
    window.addEventListener('hashchange',onHistory)
    const tick=window.setInterval(()=>setDate(today()),30000)
    return ()=>{window.removeEventListener('hashchange',onHistory);window.clearInterval(tick)}
  },[])
  useEffect(()=>{
    if(!message)return
    const timeout=window.setTimeout(()=>setMessage(''),3500)
    return ()=>window.clearTimeout(timeout)
  },[message])
  useEffect(()=>{
    let live=true
    const key=storageKey(workspace)
    function show(next:Lab){latest.current=next;setCurrent(next)}
    const blank=()=>workspace==='demo'?demo():emptyLab()
    const warn=()=>{if(live)setIssue('This browser could not access local storage. Changes may be temporary. Download a backup before leaving.')}
    get<Lab>(key).then(saved=>{
      if(!live)return
      if(saved) show(saved)
      else {
        const created=blank()
        show(created)
        set(key,created).catch(warn)
      }
    }).catch(()=>{if(live){warn();show(blank())}})
    return ()=>{live=false}
  },[workspace])
  if(!current) return <div className="lab-loading" role="status">Opening SelfLab…</div>
  const lab = current
  const save:LabContext['save'] = fn=>{
    const next=fn(latest.current)
    latest.current=next
    setCurrent(next)
    set(storageKey(workspace),next).catch(()=>setIssue('Could not save to this browser. Download a backup before leaving.'))
  }
  const confirm:LabContext['confirm'] = (title,body,action,fn,danger)=>setOverlay({kind:'confirm',title,body,action,fn,danger})
  const switchWorkspace = ()=>{
    const next = workspace==='demo'?'personal':'demo'
    setCurrent(undefined)
    setWorkspace(next)
    setIssue('')
    try{localStorage.setItem(pref,next)}catch{ /* the lab remains usable in this session */ }
    go('dashboard')
    setMessage(next==='demo'?'Demo lab · Simulated experiments':'My lab · Your private workspace')
  }
  const run=lab.runs.find(r=>r.id===address.id)
  const selected=overlay&&'runId' in overlay?lab.runs.find(r=>r.id===overlay.runId):undefined
  const value:LabContext = {
    workspace,lab,run,page:address.page,go,save,switchWorkspace,confirm,
    log:(r,d)=>setOverlay({kind:'log',runId:r.id,date:d}),
    chat:r=>setOverlay({kind:'chat',runId:r?.id}),
    finish:r=>confirm('Finish experiment?', 'SelfLab will analyze the recorded days and flag any missing pairs. You cannot change the logs after you finish.', 'Finish and view report',()=>{
      const ids=new Set([r.primary.id,...r.markers.map(m=>m.id)])
      const end=shift(r.start,r.schedule.length-1+r.lag)
      save(s=>{
        const frozen=s.observations.filter(o=>ids.has(o.markerId)&&o.date>=r.start&&o.date<=end)
        return {...s,runs:s.runs.map(x=>x.id===r.id?{...x,status:'complete',finished:today(),frozen}:x)}
      })
      go('report',r.id)
    }),
    remove:r=>confirm('Delete experiment?', 'This deletes “'+r.name+'”, its manual logs and assistant messages. Imported readings stay in your lab.', 'Delete experiment',()=>{
      save(s=>{
        const threads={...s.threads}
        delete threads[r.id]
        return {...s,threads,runs:s.runs.filter(x=>x.id!==r.id)}
      })
      go('runs')
      setMessage('Experiment deleted')
    },true),
    exportRun:r=>exportRun(r,lab),
    toast:setMessage,
    start:protocol=>{
      const result:Run={...protocol,id:uid(),schedule:schedule(protocol.pairs),status:'active',created:today(),logs:[],simulated:workspace==='demo'}
      save(s=>({...s,runs:[result,...s.runs]}))
      go('run',result.id)
      setMessage('Experiment created · Schedule locked')
    },
  }
  const {page}=address
  return <Context.Provider value={value}>
    {issue&&<div className="storage-warning" role="alert">
      <AlertTriangle size={20}/>{issue}<button className="btn small" onClick={()=>backup(lab,workspace)}>Download backup</button>
    </div>}
    <Shell key={workspace}>
      {page==='design'?<Design key={run?.id}/>:page==='data'?<Data/>:page==='settings'?<Settings/>:null}
    </Shell>
    {overlay?.kind==='confirm'&&<Modal title={overlay.title} close={close}>
      <div className="modal-body stack">
        <p>{overlay.body}</p>
        <div className="form-actions"><button className="btn ghost" onClick={close}>Cancel</button>
          <button className={'btn '+(overlay.danger?'danger':'primary')} onClick={()=>{close();overlay.fn()}}>{overlay.action}</button>
        </div>
      </div>
    </Modal>}
    {overlay?.kind==='log'&&selected&&<Log run={selected} initialDate={overlay.date??date} close={close}/>}
    {overlay?.kind==='chat'&&<Chat run={selected} close={close}/>}
    <div role="status" aria-live="polite" className={message?'app-toast':''}>{message}</div>
  </Context.Provider>
}

createRoot(document.getElementById('root')!).render(<App/>)
