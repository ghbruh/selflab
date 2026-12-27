import {useEffect, useState} from 'react'

export function useAI() {
  const [configured,update]=useState(false)
  useEffect(()=>{
    if(location.protocol==="file:" || location.hostname.endsWith(".github.io"))return
    const controller=new AbortController()
    fetch('/api/assistant',{signal:controller.signal})
      .then(r=>r.json()).then(r=>update(r.configured===true)).catch(()=>{})
    return ()=>controller.abort()
  },[])
  return configured
}

export function Consent({enabled, onChange, mode}:{enabled:boolean;onChange:(v:boolean)=>void;mode:'chat'|'review'}){
  return <div className="consent">
    <label className="form-check"><input checked={enabled} type="checkbox" onChange={e=>onChange(e.currentTarget.checked)}/>
      <span>Use OpenAI for this {mode==='chat'?'chat':'design review'}</span>
    </label>
    <p className="form-hint">{mode==='chat'?'Sends the plan, summary metrics and recent messages':'Sends the plan, marker definitions and variability estimate'} through this server to OpenAI. Raw files and daily logs stay here. Only enable this if you consent.</p>
  </div>
}
