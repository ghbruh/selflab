import {ArrowLeft, ArrowRight, Download, MessageSquareText, Printer} from 'lucide-react'
import {useLab} from '../context'
import {days, report} from '../engine'
import type {Estimate, Report, Run} from '../model'
import {dateLabel, number, reading} from './format'

function PValue({value}:{value?:number}){
  return <>{value===undefined?'—':value<.001?'< 0.001':value.toPrecision(3)}</>
}
function interval(e:Estimate){
  return e.lower===undefined||e.upper===undefined?'—':number(e.lower)+' to '+number(e.upper)
}
function Conclusion({result,run}:{result:Report;run:Run}){
  if(run.replay)return <p>Sample replay. SelfLab assigned conditions to historical Fitbit data for this demonstration. The comparison cannot test your hypothesis.</p>
  if(!result.n)return <p>No complete pairs yet. Each pair needs a value for {run.primary.name} under both A and B.</p>
  if(run.status==='active')return <p>This estimate can change as you add observations. The hypothesis test becomes available when you finish the run.</p>
  if(result.p===undefined||result.lower===undefined||result.upper===undefined)return <p>The data do not support an estimate of uncertainty. Treat this difference as descriptive only.</p>
  const meaningful=result.lower>=run.effect||result.upper<=-run.effect
  return <p>{result.p<.05?'The paired test found evidence of a difference between A and B.':'The paired test found insufficient evidence of a difference between A and B.'} {meaningful?'The entire confidence interval reaches or exceeds the target change in one direction.':result.lower>-run.effect&&result.upper<run.effect?'The confidence interval lies inside your target thresholds.':'The interval includes both smaller and larger changes than your target.'}</p>
}
function EffectRange({result,run}:{result:Report;run:Run}){
  const {lower,upper,effect}=result
  if(lower===undefined||upper===undefined||effect===undefined) return null
  const max=Math.max(Math.abs(lower),Math.abs(upper),run.effect)*1.12
  const pos=(v:number)=>50+(v/max*50)+'%'
  return <div className="sl-effect-plot" role="img" aria-label={'Estimated change '+number(effect)+', 95% confidence interval '+interval(result)+', target magnitude '+number(run.effect)}>
    <div className="sl-plot-line">
      <span className="sl-plot-band" style={{left:pos(-run.effect),right:pos(-run.effect)}}/>
      <span className="sl-plot-zero"/>
      <span className="sl-ci" style={{left:pos(lower),right:pos(-upper)}}/>
      <span className="sl-center" style={{left:pos(effect)}}/>
    </div>
    <div className="sl-plot-scale"><span>{number(-max,1)}</span><span>0</span><span>{number(max,1,true)}</span></div>
    <div className="sl-legend"><span>95% confidence interval</span><span>Below target · ±{reading(run.effect,run.primary)}</span></div>
  </div>
}

export function ReportView({run}:{run:Run}){
  const {lab,go,chat,exportRun}=useLab()
  const result=report(run,lab.observations)
  const series=days(run,lab.observations)
  const active=run.status==='active'
  const unit=run.primary.unit
  return <article className="sl-report">
    <button className="sl-link sl-back" onClick={()=>go('reports')}><ArrowLeft size={16}/>Reports</button>
    <div className="sl-pagehead">
      <div>
        <div className="eyebrow sl-date">{active?'Preliminary report':'Experiment report'}{run.simulated&&' · Simulated'}</div>
        <h1>{run.name}</h1><p className="sl-sub">{run.question}</p>
      </div>
      <div className="sl-actions">
        <button className="btn" onClick={()=>exportRun(run)}><Download size={16}/>Export CSV</button>
        <button className="btn primary" onClick={()=>chat(run)}><MessageSquareText size={17}/>Discuss results</button>
      </div>
    </div>
    <div className="sl-report-grid">
      <section className="panel sl-outcome">
        <div className="sl-section-head"><h2 className="section-title">{run.primary.name}</h2><span className="badge">B − A</span></div>
        <div className="sl-readout"><strong>{number(result.effect,2,true)} <small>{unit}</small></strong><span className="eyebrow">Mean paired change</span></div>
        <Conclusion result={result} run={run}/>
        <EffectRange result={result} run={run}/>
        <div className="sl-comparison">
          {(['A','B'] as const).map(arm=><div key={arm}>
            <span className={'sl-arm is-'+arm}>{arm}</span>
            <div><strong>{reading(arm==='A'?result.meanA:result.meanB,run.primary)}</strong>
            <p>{arm==='A'?run.a:run.b}</p></div>
          </div>)}
        </div>
      </section>
      <section className="sl-protocol panel">
        <h2 className="section-title">Hypothesis test</h2>
        <p className="sl-small">Two-sided paired t test · α = 0.05</p>
        <dl className="sl-protocol-list">
          <div><dt>Complete pairs</dt><dd>{result.n} / {run.pairs}</dd></div>
          <div><dt>Target change</dt><dd>{reading(run.effect,run.primary)}</dd></div>
          <div><dt>95% interval</dt><dd>{interval(result)}</dd></div>
          <div><dt>p-value</dt><dd>{active?'Pending':<PValue value={result.p}/>}</dd></div>
          <div><dt>Days with deviations</dt><dd>{series.filter(d=>d.deviations.length).length}</dd></div>
          <div><dt>Check-ins</dt><dd>{run.logs.length} / {series.length}</dd></div>
        </dl>
        <button className="sl-link" onClick={()=>go('run',run.id)}>Review experiment <ArrowRight size={16}/></button>
      </section>
      <section className="sl-protocol panel">
        <h2 className="section-title">Adherence check</h2>
        <p className="sl-small">The main analysis keeps the original assignments. The second estimate uses only pairs with confirmed routines, all required markers and no recorded deviations.</p>
        <table><thead><tr><th>Pairs</th><th>Count</th><th>B − A</th><th>95% interval</th></tr></thead>
          <tbody>{[result,result.sensitivity].map((e,i)=><tr key={i}><td>{i?'Adherent':'All complete'}</td><td>{e.n}</td><td>{number(e.effect,2,true)}</td><td>{interval(e)}</td></tr>)}</tbody>
        </table>
      </section>
      <section className="sl-protocol panel">
        <h2 className="section-title">Exploratory correlations</h2>
        <p className="sl-small">Pearson correlation with {run.primary.name}. These associations do not show cause and effect.</p>
        {result.correlations.length?<table>
          <thead><tr><th>Marker</th><th>Days</th><th>r</th></tr></thead>
          <tbody>{result.correlations.map(c=><tr key={c.marker.id}><td>{c.marker.name}</td><td>{c.n}</td><td>{number(c.r,2,true)}</td></tr>)}</tbody>
        </table>:<p className="sl-small">No eligible markers. Add varying numeric or yes/no measurements on at least five days with outcomes.</p>}
      </section>
    </div>
    <section className="panel sl-notes">
      <h2 className="section-title">How to read these results</h2>
      <ul>{result.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul>
      <p className="sl-small">Started {dateLabel(run.start,true)}{run.finished?' · Finished '+dateLabel(run.finished.slice(0,10),true):''}</p>
    </section>
    <div className="sl-actions">
      <button className="btn" onClick={()=>go('design',run.id)}>Run again <ArrowRight size={16}/></button>
      <button className="btn ghost" onClick={()=>window.print()}><Printer size={16}/>Print report</button>
    </div>
  </article>
}
