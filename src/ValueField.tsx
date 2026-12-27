import type {Marker,Reading} from './model'

export const kinds={number:'Number',boolean:'Yes / no',choice:'Choice',time:'Time'}
export function ValueField({marker, value, change, label, placeholder, required=false}:{
  marker:Marker;value?:Reading;change:(v?:Reading)=>void;label?:string;placeholder?:string;required?:boolean
}){
  const name=label||marker.name
  if(marker.kind==='choice'||marker.kind==='boolean'){
    const boolean=marker.kind==='boolean'
    return <select aria-label={name} required={required} value={String(value??'')} onChange={e=>{
      const next=e.target.value
      change(next===''?undefined:boolean?next==='true':next)
    }}>
      <option value="">{placeholder||'Choose…'}</option>
      {boolean?<><option value="true">Yes</option><option value="false">No</option></>:marker.choices?.map(c=><option key={c}>{c}</option>)}
    </select>
  }
  return <input aria-label={name} required={required} type={marker.kind==='time'?'time':'number'} step={marker.kind==='time'?60:'any'}
    value={String(value??'')} placeholder={placeholder} onChange={e=>{
      const next=e.target.value
      change(!next?undefined:marker.kind==='time'?next:Number(next))
    }}/>
}
