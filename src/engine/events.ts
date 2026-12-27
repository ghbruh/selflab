import type {DayLog, Marker} from '../model'

type Events = NonNullable<DayLog['events']>

export function coffeeSummary(events:Events) {
  // An explicit beverage name matters. Do not interpret general notes or an
  // unknown volume in milliliters as a number of cups.
  const drinks=events.filter(e=>/^(coffee|espresso|latte|cappuccino|americano|cold brew)$/i.test(e.label.trim()) && !!e.time)
  if(!drinks.length)return
  const servings=drinks.map(e=>{
    const match=/^(\d+(?:\.\d+)?)\s*(?:cups?)?$/i.exec(e.amount?.trim()??'')
    return match?Number(match[1]):NaN
  })
  const cups=servings.reduce((sum,value)=>sum+value,0)
  return {
    time:drinks.map(d=>d.time).sort().at(-1)!,
    cups:Number.isFinite(cups)?cups:undefined
  }
}

export function linkDrinks(log:DayLog, markers:Marker[], events:Events, sync:boolean):DayLog {
  const values={...log.values}
  if(sync){
    const summary=coffeeSummary(events)
    for(const marker of markers){
      if(marker.id==='lastCoffee'&&marker.kind==='time'){
        if(summary)values.lastCoffee=summary.time
        else delete values.lastCoffee
      }
      if(marker.id==='cups'&&marker.kind==='number'){
        if(summary?.cups!=null)values.cups=summary.cups
        else delete values.cups
      }
    }
  }
  return {...log,events,values,syncCoffee:sync}
}
