import { Trace } from './PanelInstruments'
import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { blankPerformance, rankedApps, type RankKey, type PerformanceReading } from '../../../shared/performance'
import { isMeter, Readouts, type Reading } from './DataMeters'

type Config = Record<string,any>
const memory = (mib:number) => mib>=1024 ? (mib/1024).toFixed(1)+' GiB' : Math.round(mib)+' MiB'
const percent = (n:number) => Number(Math.min(n,100).toFixed(1))+'%'
export const metrics:Record<RankKey,string>={ram:'RAM',cpu:'CPU',gpu:'GPU',vram:'VRAM'}

export function rankMetrics(value:unknown):RankKey[]{
  const all=Object.keys(metrics) as RankKey[]
  const chosen=Array.isArray(value)?all.filter(key=>value.includes(key)):all
  return chosen.length?chosen:all
}

type GraphicsReading = Pick<PerformanceReading, 'cards' | 'engines' | 'dedicated' | 'shared'>

export function usePerformance(gpu:boolean, refresh=5, historySize=0,enabled=true) {
  const [reading,update] = useState<PerformanceReading>()
  const [ready,mark] = useState(false)
  const [history,record] = useState<(GraphicsReading & {at:number})[]>([])
  useEffect(()=>{
    if(!enabled)return
    let active=true
    let timer:ReturnType<typeof setTimeout>
    let initial=true
    record([])
    async function poll() {
      const result=await api.performanceReading(gpu).catch(blankPerformance)
      if (!active) return
      update(result)
      if (historySize) {
        const {cards, engines, dedicated, shared} = result
        record(samples => [...samples.slice(1-historySize), {cards, engines, dedicated, shared, at:Date.now()}])
      }
      if (!initial) mark(true)
      timer=setTimeout(poll,initial ? 1200 : Math.max(2,Math.min(10,refresh))*1000)
      initial=false
    }
    void poll()
    return ()=>{active=false;clearTimeout(timer)}
  },[gpu,refresh,historySize,enabled])
  return {reading,ready,history}
}

export function AppUsage({cfg,preview,set}:{cfg:Config;preview?:boolean;set?:(key:string,value:unknown)=>void}):JSX.Element {
  const {reading,ready}=usePerformance(false,cfg.refresh,0,!preview)
  const shown=rankMetrics(cfg.rankMetrics)
  const [selection,select]=useState<RankKey>()
  useEffect(()=>select(undefined),[cfg.rankBy,cfg.rankSwitch])
  const metric:RankKey = selection&&shown.includes(selection)?selection:shown.includes(cfg.rankBy)?cfg.rankBy:shown[0]??'ram'
  const grouped=cfg.groupApps!==false
  const memoryMode=metric==='ram'||metric==='vram'
  const exclusion=[cfg.excludeApps,...(Array.isArray(cfg.rankHidden)?cfg.rankHidden:[])].filter(Boolean).join(',')
  const sample=preview?[{name:'Editor',pid:1,ram:920,cpu:12,gpu:2,vram:80},{name:'Browser',pid:2,ram:640,cpu:6,gpu:8,vram:128}]:reading?.apps??[]
  const rows=rankedApps(sample,metric,grouped,cfg.showOnly ?? '',exclusion).slice(0,Math.max(1,Math.min(20,Number(cfg.rowCount)||5)))
  const max=cfg.relativeBars!==false || memoryMode ? (rows[0]?.[metric] || 1) : 100
  const supported=reading?.apps.some(row=>row[metric]!=null)
  const message=!reading || (!ready && !supported) ? 'Measuring usage…' : !supported ? metrics[metric]+' readings unavailable.' : 'No apps match your filters.'
  return <div className="pk resource-panel" data-density={cfg.rankDensity??'normal'}>

    {cfg.rankSwitch!==false ? <div role="group" className="resource-tabs" aria-label="Rank apps by">
      {shown.map(key=><button type="button" key={key} aria-pressed={metric===key} disabled={preview} onClick={()=>select(key)}>{metrics[key]}</button>)}
    </div> : <strong>Top apps · {metrics[metric]}</strong>}
    {!rows.length && <div className="small muted pad" role="status">{message}</div>}
    <div className="resource-list" data-look={cfg.rankLook ?? 'bars'}>
      {rows.map((row,i)=>{
        const value=row[metric] ?? 0
        const label=row.name+(grouped?'':' · '+row.pid)
        return <div key={grouped?row.name:row.pid} className="resource-row" title={label}>
          {cfg.rankNumbers!==false && <small>{String(i+1).padStart(2,'0')}</small>}
          <span className="ellipsis">{label}</span><b>{memoryMode?memory(value):percent(value)}</b>
          {(cfg.rankColumns||cfg.metricExpanded)&&<small className="resource-secondary">{shown.filter(key=>key!==metric&&row[key]!=null).map(key=>metrics[key]+' '+(key==='ram'||key==='vram'?memory(row[key]!):percent(row[key]!))).join(' · ')}</small>}
          {cfg.rankHideButtons&&set&&!preview&&<button type="button" className="btn btn-sm resource-hide" title={'Hide '+row.name} onClick={()=>set('rankHidden',[...new Set([...(Array.isArray(cfg.rankHidden)?cfg.rankHidden:[]),row.name])])}>Hide</button>}
          {cfg.rankLook!=='plain' && <div className="resource-track"><i style={{width:Math.min(100,value/max*100)+'%'}}/></div>}
        </div>
      })}
    </div>
  </div>
}

function graphicsReadings(reading:GraphicsReading, cfg:Config, adapter:number, includeAllEngines=false):Reading[] {
  const {cards,engines,dedicated,shared}=reading
  const card=cards[adapter] ?? cards[0]
  const allEngines=Object.entries(engines).sort((a,b)=>b[1]-a[1])
  const usage=card?.load ?? (allEngines.length ? allEngines[0][1] : null)
  const items:Reading[]=[]
  if (cfg.gpuEngines) {
    const enginesToShow = includeAllEngines ? allEngines : allEngines.slice(0,cfg.engineCount ?? 4)
    for (const [label,load] of enginesToShow) {
      items.push({label:label.replace(/([a-z])([A-Z])/g,'$1 $2'),fraction:load/100,text:percent(load)})
    }
  } else {
    if (usage!=null && cfg.gpuLoad!==false) items.push({label:card?.load!=null?'GPU load':'Busiest engine',fraction:usage/100,text:percent(usage)})
    const used=card?.used ?? dedicated
    if (used!=null && cfg.gpuMemory!==false) items.push({label:card?.total?'VRAM':'Dedicated',fraction:card?.total ? used/card.total : NaN,text:memory(used),detail:card?.total?'of '+memory(card.total):undefined})
    if (shared!=null && (cfg.gpuShared ?? cfg.metricExpanded)) items.push({label:'Shared · all GPUs',fraction:NaN,text:memory(shared)})
    if (card?.temperature!=null && cfg.gpuTemp!==false) items.push({label:'Temperature',fraction:card.temperature/100,text:card.temperature+'°C',hot:card.temperature>=(cfg.tempWarning ?? 80)})
    if (card?.watts!=null && (cfg.gpuWatts ?? cfg.metricExpanded)) items.push({label:'Power',fraction:NaN,text:Math.round(card.watts)+' W'})
    if (card?.fan!=null && (cfg.gpuFan ?? cfg.metricExpanded)) items.push({label:'Fan',fraction:card.fan/100,text:percent(card.fan)})
  }
  return items
}

export function GraphicsPanel({cfg}:{cfg:Config}):JSX.Element {
  const sampleCount = cfg.look==='history' ? Math.max(5, Math.min(60, Number(cfg.gpuSamples) || 20)) : 0
  const {reading,ready,history}=usePerformance(true,cfg.refresh,sampleCount)
  const [adapter,select]=useState(0)
  if (!reading) return <div className="small muted pad">Reading GPU…</div>
  const { cards } = reading
  const card = cards[adapter] ?? cards[0]
  const items = graphicsReadings(reading,cfg,adapter)
  const samples = history.map(sample => new Map(graphicsReadings(sample,cfg,adapter,true).map(row => [row.label,row.fraction])))
  const heading=cfg.gpuEngines?'Engines · all GPUs':card?.name ?? 'Windows GPU counters'
  return <div className="pk graphics-panel">
    {!cfg.gpuEngines && cards.length>1 ?
      <select className="input input-sm" aria-label="GPU" value={cards.indexOf(card)} onChange={event=>select(Number(event.target.value))}>
        {cards.map((gpu,i)=><option key={i} value={i}>{i+1} · {gpu.name}</option>)}
      </select> : cfg.gpuName!==false && <strong className="ellipsis" title={heading}>{heading}</strong>}
    {!items.length ? <div className="small muted pad">{ready?'No readings available for this selection.':'Sampling graphics activity…'}</div> :
      isMeter(cfg.look) ? <Readouts items={items} shape={cfg.look} columns={cfg.meterColumns}/> :
      <div className="resource-list" data-graphics-layout={cfg.look}>{items.map(row=>{
        const values = samples.map(sample=>sample.get(row.label)).filter((value):value is number=>Number.isFinite(value))
        return <div className="resource-row" key={row.label} data-hot={row.hot}>
          <span title={row.label}>{row.label}</span>
          <b title={[row.text,row.detail].filter(Boolean).join(' ')}>{row.text}{row.detail && <small> {row.detail}</small>}</b>
          {Number.isFinite(row.fraction) && (sampleCount && values.length>1 ?
            <Trace values={values.map(value=>Math.min(100,value*100))}/> :
            <div className="resource-track"><i style={{width:Math.min(100,row.fraction*100)+'%'}}/></div>)}
        </div>
      })}</div>}
  </div>
}
