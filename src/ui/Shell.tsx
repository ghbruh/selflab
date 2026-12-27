import {useEffect, useRef, useState, type ReactNode} from 'react'
import {ArrowLeft, ChartNoAxesCombined, Check, ChevronDown, Database, FlaskConical, LayoutDashboard, MessageSquareText, Plus, Settings, Sparkles} from 'lucide-react'
import {useLab, type Page} from '../context'
import {Dashboard, RunList} from './Overview'
import {RunDetail} from './Detail'
import {ReportView} from './Report'
import '../theme.css'
import './ui.css'

const links = [
  {to:'dashboard', label:'Overview', Icon:LayoutDashboard},
  {to:'runs', label:'Experiments', Icon:FlaskConical},
  {to:'reports', label:'Reports', Icon:ChartNoAxesCombined},
  {to:'data', label:'Data', Icon:Database}
] as const

function WorkspacePicker() {
  const {workspace, switchWorkspace} = useLab()
  const [open,setOpen] = useState(false)
  const menu = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const demo = workspace==='demo'
  useEffect(()=>{
    if(!open) return
    const dismiss=(e:Event)=>{if(!menu.current?.contains(e.target as Node)) setOpen(false)}
    const escape=(e:KeyboardEvent)=>{
      if(e.key==='Escape') {setOpen(false); trigger.current?.focus()}
    }
    document.addEventListener('pointerdown',dismiss)
    document.addEventListener('focusin',dismiss)
    document.addEventListener('keydown',escape)
    return ()=>{
      document.removeEventListener('pointerdown',dismiss)
      document.removeEventListener('focusin',dismiss)
      document.removeEventListener('keydown',escape)
    }
  },[open])
  return <div className="sl-workspace" ref={menu}>
    <button className="sl-work-trigger" ref={trigger} aria-expanded={open} aria-controls={open?'workspace-options':undefined} onClick={()=>setOpen(!open)}>
      <span className={'sl-dot '+(demo?'is-demo':'')}/>{demo?'Demo lab':'My lab'}<ChevronDown size={14}/>
    </button>
    {open&&<div id="workspace-options" className="sl-work-dropdown panel">
      <div className="eyebrow">Switch workspace</div>
      {(['demo','personal'] as const).map(id=>
        <button key={id} aria-pressed={workspace===id} onClick={()=>{setOpen(false);if(workspace!==id) switchWorkspace()}}>
          <span><strong>{id==='demo'?'Demo lab':'My lab'}</strong>
          <small>{id==='demo'?'Sample data and simulated runs':'Your experiments on this device'}</small></span>
          {workspace===id&&<Check size={16}/>}
        </button>
      )}
    </div>}
  </div>
}

function Header(){
  const {page,go,chat,run}=useLab()
  const current:Page=page==='design'||page==='run'?'runs':page==='report'?'reports':page
  return <header className="sl-header"><div className="sl-container sl-bar">
    <button className="sl-logo" aria-label="SelfLab home" onClick={()=>go('dashboard')}>
      <img width="36" height="36" alt="" src="/favicon.svg"/>SELF<span>LAB</span>
    </button>
    <nav aria-label="Main" className="sl-nav">
      {links.map(({to,label,Icon})=>
        <button key={to} onClick={()=>go(to)} aria-current={current===to?'page':undefined}>
          <Icon size={17}/>{label}
        </button>
      )}
      <button className="sl-mobile-chat" onClick={()=>chat(run)}><MessageSquareText size={18}/>Assistant</button>
    </nav>
    <div className="sl-tools">
      <button className="sl-ask" onClick={()=>chat(run)}><Sparkles size={17}/>Assistant</button>
      <WorkspacePicker/>
      <button className="sl-gear" aria-label="Settings" title="Settings" onClick={()=>go('settings')} aria-current={page==='settings'?'page':undefined}><Settings size={20}/></button>
    </div>
  </div></header>
}

export function CreateButton(){
  const {go}=useLab()
  return <button className="btn primary sl-create" onClick={()=>go('design')}><Plus size={18}/>New experiment</button>
}

export function Empty({title,children,action}: {title:string;children:ReactNode;action?:ReactNode}){
  return <section className="sl-empty panel"><FlaskConical size={32}/>
    <h2>{title}</h2><p>{children}</p>{action??<CreateButton/>}
  </section>
}

function Body(){
  const {page,run,go}=useLab()
  if(page==='dashboard') return <Dashboard/>
  if(page==='runs'||page==='reports') return <RunList reports={page==='reports'}/>
  if(page==='run'&&run) return <RunDetail run={run}/>
  if(page==='report'&&run) return <ReportView run={run}/>
  return <Empty title="Experiment unavailable" action={<button className="btn" onClick={()=>go('dashboard')}><ArrowLeft size={16}/>Back to overview</button>}>
    Check your workspace or choose another experiment.
  </Empty>
}

export default function Shell({children}:{children?:ReactNode}){
  const {page, run, workspace} = useLab()
  const content = useRef<HTMLElement>(null)
  const initial = useRef(true)
  useEffect(()=>{
    if(!initial.current) content.current?.focus({preventScroll:true})
    initial.current=false
  },[page,run?.id,workspace])
  return <div className="sl-app">
    <a href="#content" className="sl-skip" onClick={e=>{e.preventDefault();content.current?.focus()}}>Skip to content</a>
    <Header/>
    <main className="sl-container sl-main" id="content" tabIndex={-1} ref={content}>
      {children??<Body key={workspace+page+(run?.id??'')}/>}
    </main>
    <footer className="sl-container sl-footer">
      <span><span className="sl-hash" aria-hidden="true"/>SelfLab</span>
      {workspace==='demo'?'Demo lab · Simulated experiments':'My lab · Saved in this browser'}
    </footer>
  </div>
}
