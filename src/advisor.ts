import {z} from 'zod'
import type {Lab, Marker, Message, Protocol, Run} from './model'
import {days, markers, plan, report, shift, today} from './engine'

export interface Suggestion {marker:Marker;reason:string}
export function safety(text:string) {
  if(/(?:star(?:e|ing)|look(?:ing)?|gaz(?:e|ing)|watch(?:ing)?) (?:directly )?(?:at |into )?(?:the )?sun\b|sun[ -]?gaz/i.test(text))
    return 'Track time outdoors in morning daylight. Never look directly at the sun.'
  if(/\b(?:dose|dosing|medication|insulin|prescription|drug withdrawal|sleep deprivation|dehydrat(?:e|ion)|starv(?:ing|e|ation))\b/i.test(text))
    return 'This tool does not design medication changes or unsafe exposure tests. Choose an ordinary low-risk routine. Discuss treatment questions with a clinician.'
}

export function suggestions(p: Protocol):Suggestion[] {
  const text=[p.name,p.question,p.a,p.b,p.primary.name].join(' ')
  const suggested:Suggestion[]=[]
  const add=(marker:Marker,reason:string)=>suggested.push({marker,reason})
  const numeric=(id:string,name:string,unit:string):Marker=>({id,name,unit,kind:'number'})
  if(/caffeine|tea\b|coffee|espresso|latte/i.test(text)){
    add({id:'lastCoffee',name:'Last caffeine',kind:'time'},'Check the cutoff against the time of the last drink.')
    add(numeric('cups','Coffee intake','cups'),'Separate quantity from timing. Log individual drinks as events.')
    add(markers.find(m=>m.id==='caffeine')!,'Account for different serving sizes when the amount is known.')
  }
  if(/light\b|sun|outdoor|walk/i.test(text)){
    add(numeric('outdoor','Outdoor time','min'),'Record the duration of exposure.')
    add({id:'outdoorStart',name:'Outdoor start',kind:'time'},'Compare routines at similar times.')
    add({id:'weather',name:'Sky conditions',kind:'choice',choices:['Clear','Mixed','Overcast']},'Outdoor light can vary by weather.')
  }
  if(/break|focus|screen|work\b|stress|relax|energ/i.test(text)){
    add({id:'distracted',name:'Interrupted',kind:'boolean'},'Flag unusual interruptions.')
    add(numeric('workload','Workload','1–10'),'Track changes in task difficulty.')
    add({id:'location',name:'Work setting',kind:'choice',choices:['Home','Office','Elsewhere']},'Keep the environment consistent.')
  }
  if(/meal|lunch|dinner|eating|food|diet/i.test(text)){
    add({id:'lastMeal',name:'Last meal',kind:'time'},'Check meal timing separately from quantity.')
    add({id:'portion',name:'Meal size',kind:'choice',choices:['Small','Usual','Large']},'Flag changes in portion size.')
  }
  if(/train|gym|run|exercise|walk|recovery|hrv/i.test(text)){
    add(markers.find(m=>m.id==='active')!,'Compare total activity across conditions.')
    add({id:'intensity',name:'Session intensity',kind:'choice',choices:['Rest','Easy','Moderate','Hard']},'Account for changes in exertion.')
  }
  if(/sleep|bed|night|wake/i.test(text)){
    add({id:'nap',name:'Daytime nap',kind:'boolean'},'Check whether naps coincide with the assigned routine.')
    add({id:'bedtime',name:'Bedtime',kind:'time'},'Check for changes in the sleep window.')
    add(numeric('morning','Morning energy','1–10'),'Add a consistent subjective measure after waking.')
  }
  add({id:'unusual',name:'Unusual day',kind:'boolean'},'Flag travel, illness or interruptions.')
  add({id:'stress',name:'Stress level',kind:'choice',choices:['Low','Moderate','High']},'Record daily context with one tap.')
  add(numeric('wellbeing','Well-being','1–10'),'Track a subjective outcome at the same time each day.')
  return suggested.filter(({marker})=>![p.primary,...p.markers].some(m=>m.id===marker.id||m.name.toLowerCase()===marker.name.toLowerCase()))
}

export function audit(p:Protocol,lab:Lab, historicalPairs:number) {
  const checks:string[]=[]
  const forecast=plan(p.effect,p.pairedSd,p.pairs)
  if(forecast.power<.8) checks.push('The planned duration falls below 80% power. Extend it or treat this as a pilot.')
  if(historicalPairs<5) checks.push('Limited baseline data. Review the assumed variability after a pilot.')
  if(!p.markers.length) checks.push('Add a marker for actual exposure to check adherence.')
  if(!p.markers.some(m=>m.rule)) checks.push('Add a condition rule for automatic deviation alerts. Otherwise, log changes manually.')
  if(p.markers.length>6) checks.push('Consider fewer daily fields to reduce missed check-ins.')
  const active=lab.runs.filter(r=>r.status==='active'&&r.start<=shift(p.start,p.pairs*2-1)&&shift(r.start,r.schedule.length-1)>=p.start)
  if(active.length) checks.push('Overlaps with '+active.map(r=>r.name).join(', ')+'. Separate runs if one routine affects the other.')
  if(/coffee|caffeine|sleep|workout|train/i.test(p.question+' '+p.a+' '+p.b))
    checks.push('Effects can carry into the next day. Daily randomization may be unsuitable if recovery takes longer.')
  return checks
}

export function chatContext(run:Run,lab:Lab) {
  const data=days(run,lab.observations)
  const now=today()
  const due=data.filter(d=>d.date<=now)
  const {name,question,a,b,primary,pairs,pairedSd,effect,lag,markers,start,status,simulated}=run
  const final=status==='complete'?report(run,lab.observations):undefined
  return {
    name,question,a,b,start,status,simulated:!!simulated,primary,lag,markers,pairs,effect,pairedSd,
    estimate:plan(effect,pairedSd,pairs),
    days:run.schedule.length,
    today:data.find(d=>d.date===now)?.arm,
    logged:run.logs.length,
    deviations:due.filter(d=>d.deviations.length).length,
    missing:due.filter(d=>d.missing.length).length,
    measured:due.filter(d=>d.primary!=null).length,
    final:final&&{pairs:final.n,effect:final.effect,lower:final.lower,upper:final.upper,p:final.p},
  }
}

export function localAnswer(run:Run,lab:Lab,question:string,thread:Message[]=[]) {
  const danger=safety(question)
  if(danger)return danger
  const c=chatContext(run,lab)
  const r=c.final
  const q=question.toLowerCase()
  const routine=c.today?('Today is '+c.today+' · '+(c.today==='A'?run.a:run.b)+'.'):today()<run.start?'Your first assignment is on '+run.start+'.':'The scheduled days have ended.'
  const topics='Try “What do I track?”, “Any deviations?”, “How much power?” or “What are my results?”'
  if(/duration|power|long|enough|sample|how many|significan|extend|pilot/.test(q)&&!r){
    const n=c.estimate.pairs
    return 'Estimated power is '+Math.round(c.estimate.power*100)+'% for a change of '+run.effect+' '+(c.primary.unit||'units')+' across '+run.pairs+' pairs. '+(Number.isFinite(n)&&n<10000?'The 80% target takes about '+n+' complete pairs ('+(n*2)+' days).':'The target may require an impractically long run.')+' This assumes independent paired differences, stable variation and no carryover. Keep the schedule fixed and use a new run if you change the plan.'
  }
  if(/carry|confound|bias|risk|improve|adjust|why|valid|better design|review/.test(q)){
    const notes=audit(run,{...lab,runs:lab.runs.filter(o=>o.id!==run.id)},5)
    return 'Keep everything except the assigned routine as stable as possible. '+(notes[0]??'Confirm that the effects of A or B end before the next day. Record changes without removing inconvenient results.')+' Lock any revised design in a separate run.'
  }
  if(/deviat|miss|broke|broken|skip|adhere|violation|mistake|wrong|compli|forgot/.test(q)){
    const recent=days(run,lab.observations).filter(d=>d.deviations.length&&d.date<=today()).at(-1)
    return c.deviations+' day(s) with deviations. '+c.missing+' elapsed or current day(s) with missing values. '+(recent?'Latest deviation on '+recent.date+' — '+recent.deviations.join(' ')+' ':'')+'Record what actually happened. A deviation does not automatically invalidate the trial. The primary test keeps original assignments and uses complete outcome pairs.'
  }
  if(/result|report|outcome|effect|worked|conclu|impact|correlat|significan|findings|difference|analysis|progress/.test(q)||r){
    const info=c.simulated?'This replay cannot establish a personal health effect. ':''
    if(!r)return info+c.measured+' of '+c.days+' outcome values are available. The run is open. Finish the planned schedule before testing your hypothesis. '+routine
    if(r.effect==null)return info+'No complete pairs yet. A comparison needs one outcome for A and one for B in the same pair.'
    return info+'Across '+r.pairs+' complete pair(s), B minus A was '+r.effect.toFixed(2)+' '+(c.primary.unit||'units')+'. '+(r.lower!=null&&r.upper!=null?'The 95% confidence interval was '+r.lower.toFixed(2)+' to '+r.upper.toFixed(2)+'. '+(r.lower<=0&&r.upper>=0?'The interval includes zero. A clear difference is not established.':'Compare this interval with the meaningful change of '+c.effect+'.'):'There is not enough variation or enough pairs to estimate an interval.')
  }
  if(/data|upload|import|wearable|apple|whoop|csv/.test(q))return 'Open Data to import a CSV, WHOOP export or Apple Health XML. Match the column to '+run.primary.name+' in '+(run.primary.unit||'the same units')+'. This run links outcomes to '+(run.lag?'the following date.':'the same date.')+' A manual entry overrides an import for this run.'
  if(/track|log|today|check|next|routine|condition|marker|record|schedule|what do i/.test(q)||(!thread.length&&q.length<10))return routine+' Record the actual routine, '+c.primary.name+(c.lag?' on the next day':'')+(run.markers.length?', plus '+run.markers.map(m=>m.name).join(', '):'')+'. Use timed events for extra detail. Record any departure from the plan.'
  return 'I can explain this run with local rules. '+topics
}

const aiReply=z.object({text:z.string().trim().min(1).max(5000),markers:z.array(z.object({
  name:z.string().trim().min(1).max(80),kind:z.enum(['number','choice','boolean','time']),
  unit:z.string().max(30),choices:z.array(z.string().trim().min(1).max(80)).max(10),reason:z.string().max(500)
})).max(6)})
export async function remote(mode:'chat'|'review',context:unknown){
  const response=await fetch('/api/assistant',{
    method:'POST',signal:AbortSignal.timeout(35000),headers:{'Content-Type':'application/json','X-SelfLab-Consent':'yes'},
    body:JSON.stringify({mode,context})
  })
  if(!response.ok)throw new Error('Assistant unavailable.')
  const result=aiReply.parse(await response.json())
  const suggestions:Suggestion[]=[]
  for(const {name,unit,choices,kind,reason} of result.markers){
    const values=Array.from(new Set(choices))
    if(kind==='choice'&&values.length<2)continue
    suggestions.push({marker:{id:'ai-'+suggestions.length+'-'+Date.now(),name,kind,unit:kind==='number'?unit:undefined,choices:kind==='choice'?values:undefined},reason})
  }
  return {text:result.text,suggestions}
}
