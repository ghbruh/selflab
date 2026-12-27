import {useEffect, useRef, useState} from 'react'
import {ArrowUp, CirclePlus, Sparkles} from 'lucide-react'
import type {Message,Run} from './model'
import {useLab} from './context'
import {localAnswer, chatContext, remote, safety} from './advisor'
import {Modal} from './shared'
import {Consent, useAI} from './aiControls'

export function Chat({run,close}:{run?:Run;close:()=>void}){
  const {lab,go}=useLab()
  const [id,setId]=useState(run?.id??lab.runs[0]?.id)
  const selected=lab.runs.find(r=>r.id===id)
  return <Modal title="Lab assistant" close={close}>
    <div className="modal-body stack">
      {!selected?<><p>Create an experiment first. The assistant can review a plan and explain measurements as you go.</p>
        <button className="btn primary" onClick={()=>go('design')}><CirclePlus size={16}/>New experiment</button></>:<>
        <label className="field">Experiment
          <select value={id} onChange={e=>setId(e.target.value)}>{lab.runs.map(r=><option key={r.id} value={r.id}>{r.name} · {r.start}</option>)}</select>
        </label>
        <Conversation key={id} run={selected}/>
      </>}
    </div>
  </Modal>
}

function Conversation({run}:{run:Run}){
  const {lab,save}=useLab()
  const [text,setText]=useState('')
  const [sending,setSending]=useState(false)
  const [enabled,setEnabled]=useState(false)
  const connected=useAI()
  const mounted=useRef(true)
  const end=useRef<HTMLDivElement>(null)
  const input=useRef<HTMLInputElement>(null)
  const thread=lab.threads[run.id]??[]
  useEffect(()=>()=>{mounted.current=false},[])
  useEffect(()=>{const box=end.current;if(box)box.scrollTop=box.scrollHeight},[thread.length,sending])
  async function send(question:string){
    const clean=question.trim()
    if(!clean||sending)return
    setSending(true)
    setText('')
    const next:Message[]=[...thread,{role:'user',text:clean}]
    function store(messages:Message[]){
      if(mounted.current)save(s=>({...s,threads:{...s.threads,[run.id]:messages}}))
    }
    store(next)
    let answer=localAnswer(run,lab,clean,thread)
    let ai=false
    if(enabled&&connected&&!safety(clean)){
      try {
        const data=await remote('chat',{experiment:chatContext(run,lab),thread:next.slice(-6).map(m=>({role:m.role,text:m.text.slice(0,1200)}))})
        answer=data.text
        ai=true
      }catch{
        answer='The AI service is unavailable. Local guidance follows. '+answer
      }
    }
    if(!mounted.current)return
    store([...next,{role:'assistant',text:answer,ai}])
    setSending(false)
    input.current?.focus()
  }
  const complete=run.status==='complete'
  const examples=[complete?'What are my results?':'What do I track today?', 'Any deviations?', complete?'How can I improve the design?':'Is this long enough?']
  return <>
    <div className="assistant-status"><Sparkles size={16}/>{enabled?'OpenAI · Review its answers':'On-device guide · Rule-based answers'}</div>
    <div role="log" className="thread" ref={end}>
      {!thread.length&&<div className="answer"><p>Ask about {run.name}, its markers, deviations, statistical power or results.</p></div>}
      {thread.map((m,i)=><div key={i} className={m.role==='user'?'prompt':'answer'}>
        <span className="eyebrow">{m.role==='user'?'You':m.ai?'OpenAI':'Local guide'}</span><p>{m.text}</p>
      </div>)}
      {sending&&<span className="form-hint">Reviewing this run…</span>}
    </div>
    <div className="chips">{examples.map(q=><button key={q} type="button" className="btn small" disabled={sending} onClick={()=>send(q)}>{q}</button>)}</div>
    <form className="row" onSubmit={e=>{e.preventDefault();send(text)}}>
      <input ref={input} value={text} aria-label="Question about experiment" maxLength={1000} placeholder="Ask about this experiment…" onChange={e=>setText(e.target.value)}/>
      <button type="submit" className="btn primary" disabled={sending||!text.trim()} aria-label="Send question"><ArrowUp size={20}/></button>
    </form>
    {connected&&<Consent enabled={enabled} onChange={setEnabled} mode="chat"/>}
    <p className="form-hint">Messages stay in this lab. This guide cannot diagnose conditions or recommend treatment.</p>
  </>
}
