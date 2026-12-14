import { useState } from 'react'

export function officeWindow(hour:number, start=9, end=17):boolean {
  return start===end || (start<end ? hour>=start && hour<end : hour>=start || hour<end)
}

export function ArcClock({now,time,date,city,cycle}:{now:Date;time:string;date:string;city:string;cycle:string}):JSX.Element {
  const hour=cycle==='hour'
  const fraction=hour ? (now.getMinutes()+now.getSeconds()/60)/60 : (now.getHours()+now.getMinutes()/60)/24
  const angle=Math.PI*(1+fraction)
  return <div className="pk instrument-clock">
    <svg viewBox="0 0 250 139" role="img" aria-label={[city,time,date].filter(Boolean).join(' · ')}>
      <path d="M15 121 A110 110 0 0 1 235 121" fill="none" stroke="currentColor" opacity=".13" strokeWidth="4" strokeLinecap="round"/>
      <path d="M15 121 A110 110 0 0 1 235 121" fill="none" stroke="var(--accent-ink)" pathLength="100" strokeDasharray={fraction*100+' 100'} strokeWidth="4" strokeLinecap="round"/>
      {Array.from({length:hour?61:49},(_,i)=>{
        const count=hour?60:48
        const a=Math.PI*(1+i/count), r=i%(hour?5:4)===0?91:97
        return <line key={i} x1={125+102*Math.cos(a)} y1={121+102*Math.sin(a)} x2={125+r*Math.cos(a)} y2={121+r*Math.sin(a)}
          stroke="currentColor" strokeWidth="1.5" opacity={r===91 ? 0.7 : 0.25}/>
      })}
      <circle cx={125+110*Math.cos(angle)} cy={121+110*Math.sin(angle)} r="5" fill="var(--fg)" stroke="var(--accent-ink)" strokeWidth="2"/>
      <text textAnchor="middle" x="125" y="56" fontSize="10" fontWeight="650" fill="var(--accent-ink)" letterSpacing="1.4">{Math.floor(fraction*100)}% OF {hour?'HOUR':'DAY'}</text>
      <text textAnchor="middle" x="125" y="99" fontSize={time.length>9?24:time.length>6?32:44} fontWeight="600" fill="currentColor" letterSpacing="-1.4">{time}</text>
      <text textAnchor="middle" x="125" y="122" fontSize="11" fill="currentColor">{[city,date].filter(Boolean).join(' · ').slice(0,31)}</text>
    </svg>
  </div>
}

export function Trace({values,scale}:{values:number[];scale?:boolean}):JSX.Element {
  const low=scale?Math.min(...values):0
  const high=scale?Math.max(...values):100
  const path=values.map((v,i)=> (i?'L':'M') + (i*100/Math.max(1,values.length-1)).toFixed(2)+','+
    (high===low?20:36-32*(v-low)/(high-low)).toFixed(2)).join(' ')
  return <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden className="instrument-trace">
    <path d="M0 4H100 M0 20H100 M0 36H100" stroke="currentColor" strokeOpacity=".16" vectorEffect="non-scaling-stroke"/>
    {values.length>1 && <>
      <path d={path+' L100 40 H0Z'} fill="currentColor" opacity=".12"/>
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
    </>}
  </svg>
}

export type ForecastPoint={t:string;temp:number;rain?:number;icon:string}
export function ForecastTrend({items,rain,threshold}:{items:ForecastPoint[];rain:boolean;threshold:number}):JSX.Element {
  const [index,setIndex]=useState(0)
  const points=items.filter(item=>Number.isFinite(item.temp))
  if (!points.length) return <div className="muted small">Hourly forecast unavailable</div>
  const current=points[index] ?? points[0]
  const wet=points.find(item=>item.rain!=null && item.rain>=threshold)
  return <div className="forecast-trend">
    <div className="trend-readout"><strong>{current.t} · {Math.round(current.temp)}°</strong>
      {rain && current.rain!=null && <span>{current.rain}% rain</span>}
    </div>
    <div className="trend-plot">
      <Trace values={points.map(item=>item.temp)} scale/>
      {points.map((item,i)=><button type="button" key={i} aria-pressed={item===current} aria-label={item.t+' · '+Math.round(item.temp)+'°'}
        title={item.t+' · '+Math.round(item.temp)+'°'+(rain && item.rain!=null?' · '+item.rain+'% rain':'')}
        onClick={()=>setIndex(i)} onPointerEnter={e=>{if(e.pointerType==='mouse')setIndex(i)}} onFocus={()=>setIndex(i)}>
        {rain && item.rain!=null && <i style={{height:item.rain+'%'}}/>}
      </button>)}
    </div>
    <div className="trend-scale"><span>{points[0].t}</span>
      {rain && wet && <strong>Rain ≥ {threshold}% · {wet.t}</strong>}
      <span>{points[points.length-1].t}</span>
    </div>
  </div>
}
