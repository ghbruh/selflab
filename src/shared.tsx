import {useEffect, useRef, type ReactNode} from 'react'
import {X} from 'lucide-react'
import {createPortal} from 'react-dom'

export function uid() {
  const words = crypto.getRandomValues(new Uint32Array(3))
  return [...words].map(n => n.toString(36)).join('-')
}
export function Modal({title, children, close, large=false}: {title:string;children:ReactNode;close:()=>void;large?:boolean}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const node = ref.current!
    node.showModal()
    const old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      node.close()
      document.body.style.overflow = old
    }
  },[])
  return createPortal(<dialog className={'modal' + (large?' wide':'')} ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();close()}}>
    <header><h2>{title}</h2><button type="button" className="icon-btn" aria-label="Close" onClick={close}><X size={19}/></button></header>
    {children}
  </dialog>,document.body)
}
