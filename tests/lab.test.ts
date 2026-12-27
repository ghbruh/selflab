import {afterEach, describe, expect, it, vi} from 'vitest'
import type {IncomingMessage, ServerResponse} from 'node:http'
import {readArchive, runCsv} from '../src/transfer'
import {audit, chatContext, localAnswer, remote, safety, suggestions} from '../src/advisor'
import {days, demo, report} from '../src/engine'
import {replay, supportsReplay} from '../src/engine/replay'
import {coffeeSummary,linkDrinks} from '../src/engine/events'
import {assistant} from '../server/assistant'

afterEach(()=>vi.unstubAllGlobals())

describe('Data portability and provenance',()=>{
  const pack=(lab:unknown)=>JSON.stringify({format:'selflab/v1',workspace:'demo',lab})
  it('preserves simulated schedules, events, threads, and frozen observations',()=>{
    const original=demo()
    original.threads.coffee=[{role:'user',text:'What do I track?'}]
    const restored=readArchive(pack(original),'demo')
    expect(JSON.stringify(restored.runs[0].schedule)).toBe(JSON.stringify(original.runs[0].schedule))
    expect(restored.runs[0].logs[7].events).toEqual(original.runs[0].logs[7].events)
    expect(restored.threads).toEqual(original.threads)
    expect(report(restored.runs[2],[])).toEqual(report(original.runs[2],original.observations))
  })
  it('refuses wrong-workspace restores, malformed dates, duplicate runs and impossible schedules',()=>{
    const lab=demo()
    expect(()=>readArchive(pack(lab),'personal')).toThrow(/workspace/i)
    expect(()=>readArchive(pack({...lab,runs:[...lab.runs,lab.runs[0]]}),'demo')).toThrow(/duplicate/i)
    lab.runs[0].start='2024-02-31'
    expect(()=>readArchive(pack(lab),'demo')).toThrow()
    const broken=demo()
    broken.runs[1].schedule[0]=broken.runs[1].schedule[1]
    expect(()=>readArchive(pack(broken),'demo')).toThrow()
    expect(()=>readArchive('{','demo')).toThrow()
  })
  it('exports a stable row per scheduled day and guards spreadsheet formula prefixes',()=>{
    const lab=demo()
    const run=lab.runs[0]
    run.logs[0].note='=1+1'
    const csv=runCsv(run,lab)
    expect(csv.split('\r\n').length).toBe(1+run.schedule.length)
    expect(csv).toContain("'=1+1")
    expect(csv).toContain('13:15 Coffee 1 cup')
  })
  it('restricts replay to supported metrics and measured historical observations',()=>{
    const [coffee,light]=demo().runs
    expect(supportsReplay(light)).toBe(false)
    expect(()=>replay(light,'test')).toThrow()
    expect(supportsReplay({...coffee,pairs:16})).toBe(false)
    const run=replay({...coffee,pairs:15},'demo-run')
    expect(run.simulated).toBe(true)
    expect(run.logs).toHaveLength(0)
    expect(report(run,[])).toMatchObject({n:15,sensitivity:{n:0}})
    expect(run.frozen?.every(o=>o.source.startsWith('Fitbit replay'))).toBe(true)
    expect(report(run,[]).warnings.join(' ')).toMatch(/after collection/)
  })
})

describe('Event tracking, auditing and local assistance',()=>{
  it('recognizes coffee serving sizes and ignores unrelated events',()=>{
    const events=[
      {time:'13:00',label:'Coffee',amount:'1.5 cups'},
      {time:'08:30',label:'Espresso',amount:'1 cup'},
      {time:'16:40',label:'Walk',amount:'30 minutes'}
    ]
    expect(coffeeSummary(events)).toEqual({time:'13:00',cups:2.5})
    expect(coffeeSummary([...events,{time:'14:15',label:'Latte',amount:'250 ml'}])).toEqual({time:'14:15',cups:undefined})
    expect(coffeeSummary([{time:'14:00',label:'Decaf coffee'}])).toBeUndefined()
  })
  it('links coffee markers and reports conflicting event evidence even with a manual time',()=>{
    const [run]=demo().runs
    const late=[{time:'15:00',label:'Coffee',amount:'1 cup'}]
    const index=run.schedule.indexOf('B')
    const original=run.logs[index]
    const updated=linkDrinks(original,run.markers,late,true)
    expect(updated.values).toMatchObject({cups:1,lastCoffee:'15:00'})
    const manual=linkDrinks(original,run.markers,late,false)
    expect(manual.values).toEqual(original.values)
    expect(days({...run,logs:[manual]},[])[index].deviations).toEqual([expect.stringMatching('conflicts')])
  })
  it('suggests typed markers and detects overlaps and insufficient power',()=>{
    const lab=demo()
    const p={...lab.runs[0],markers:[],pairs:2,effect:2,pairedSd:100,start:lab.runs[1].start}
    const kinds=suggestions(p).map(s=>s.marker.kind)
    expect(kinds).toEqual(expect.arrayContaining(['number','boolean','time','choice']))
    const notes=audit(p,lab,0).join(' ')
    expect(notes).toMatch(/80%/)
    expect(notes).toMatch(/Overlaps/)
    expect(notes).toMatch(/Limited baseline/)
    expect(safety('Look directly at the sun')).toMatch(/Never look directly/)
    expect(safety('Medication changes')).toMatch(/clinician/)
  })
  it('scopes local answers to the selected run and omits daily logs from cloud context',()=>{
    const lab=demo()
    const [coffee,light,completed]=lab.runs
    coffee.logs[0].note='A private observation'
    expect(localAnswer(coffee,lab,'How much power?')).toMatch(/Estimated power/)
    expect(localAnswer(light,lab,'What do I track today?')).toMatch(/Outdoor daylight/)
    expect(localAnswer(coffee,lab,'Any deviations?')).toMatch(/13:15/)
    expect(localAnswer(completed,lab,'What are my results?')).toMatch(/14 complete pair/)
    const context=JSON.stringify(chatContext(coffee,lab))
    expect(context).not.toContain('private observation')
    expect(context).not.toContain('Fitbit replay')
    expect(context).not.toContain('13:15')
  })
})

describe('Optional AI bridge with no external traffic',()=>{
  async function request(env:Record<string,string>,args:{method?:string;origin?:string;consent?:boolean;host?:string;input?:string}={}) {
    const handler=assistant(env)
    const req={
      method:args.method||'POST',
      headers:{host:args.host??'localhost:4317',origin:args.origin??'http://localhost:4317',
        'x-selflab-consent':args.consent===false?'no':'yes','content-type':'application/json'},
      setEncoding(){},
      async *[Symbol.asyncIterator](){yield args.input??JSON.stringify({mode:'review',context:{question:'Does a break change focus?'}})}
    } as unknown as IncomingMessage
    const result={status:0,body:''}
    const res={writeHead(code:number){result.status=code},end(body:string){result.body=body}} as unknown as ServerResponse
    await handler(req,res)
    return result
  }
  const fake={SELFLAB_OPENAI_KEY:'integration-test-placeholder'}
  it('blocks unconfigured, nonlocal and unconsented traffic before making a request',async()=>{
    const fetch=vi.fn()
    vi.stubGlobal('fetch',fetch)
    expect((await request({},{})).status).toBe(503)
    expect((await request(fake,{host:'lab.example'})).status).toBe(503)
    expect((await request(fake,{origin:'https://other.example'})).status).toBe(403)
    expect((await request(fake,{consent:false})).status).toBe(403)
    expect((await request(fake,{input:'a'.repeat(20001)})).status).toBe(413)
    expect(fetch).not.toHaveBeenCalled()
  })
  it('validates structured responses and returns no server credentials',async()=>{
    const answer={text:'Check the setting.',markers:[]}
    const fetch=vi.fn().mockResolvedValue(Response.json({output:[{content:[{type:'output_text',text:JSON.stringify(answer)}]}]}))
    vi.stubGlobal('fetch',fetch)
    const result=await request(fake)
    expect(result.status).toBe(200)
    expect(JSON.parse(result.body)).toEqual(answer)
    expect(result.body).not.toContain(fake.SELFLAB_OPENAI_KEY)
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({store:false,text:{format:{type:'json_schema',strict:true}}})
  })
  it('filters incomplete choice lists and rejects malformed replies in the browser adapter',async()=>{
    const fetch=vi.fn()
      .mockResolvedValueOnce(Response.json({text:'Compare similar workdays.',markers:[
        {name:'Noise',kind:'choice',choices:['Loud','Loud'],unit:'',reason:'Duplicate options'},
        {name:'Interrupted',kind:'boolean',choices:[],unit:'',reason:'Check interruptions'}
      ]}))
      .mockResolvedValueOnce(Response.json({text:null}))
    vi.stubGlobal('fetch',fetch)
    const review=await remote('review',{})
    expect(review.suggestions).toHaveLength(1)
    expect(review.suggestions[0].marker.name).toBe('Interrupted')
    await expect(remote('chat',{})).rejects.toThrow()
  })
})
