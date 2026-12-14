import { useState } from 'react'
import { addDays, today } from '../lib/util'

export function SeriesPlot({kind,values,accent}:{kind:string;values:number[];accent?:string}):JSX.Element {
  const [index,select]=useState<number>()
  if (!values.length) return <span className="small muted">No readings yet.</span>
  const current = index===undefined ? values.length-1 : Math.min(index,values.length-1)
  const max=Math.max(0,...values), min=Math.min(0,...values)
  const step=100/values.length
  const y=(v:number)=>94-88*(v-min)/(max-min || 1)
  const color=accent || 'var(--accent-ink)'
  const date=(i:number)=>addDays(today(),i-values.length+1)
  const path=values.map((value,i)=>i ? 'H'+step*i+'V'+y(value) : 'M0 '+y(value)).join('')+'H100'
  return <div className="series-plot">
    <div className="series-area" onMouseLeave={()=>select(undefined)}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        <path d={'M0 '+y(0)+'H100'} stroke="currentColor" strokeOpacity=".35" vectorEffect="non-scaling-stroke"/>
        {kind==='steps' && <>
          <path d={path+'V'+y(0)+'H0Z'} fill={color} opacity=".14"/>
          <path d={path} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke"/>
        </>}
      </svg>
      {values.map((value,i)=><button type="button" key={i} aria-label={date(i)+' · '+value}
        aria-pressed={current===i} tabIndex={current===i?0:-1}
        onKeyDown={e=>{
          if (e.key!=='ArrowLeft' && e.key!=='ArrowRight') return
          e.preventDefault()
          const next=e.key==='ArrowLeft'?e.currentTarget.previousElementSibling:e.currentTarget.nextElementSibling
          if (next instanceof HTMLButtonElement) next.focus()
        }} onFocus={()=>select(i)} onClick={()=>select(i)} onPointerEnter={()=>select(i)}
        style={{color:value<0?'var(--danger)':color}}>
        {kind==='stems' && <i style={{top:Math.min(y(0),y(value))+'%',height:Math.abs(y(0)-y(value))+'%'}}/>}
        {(kind==='stems' || i===current) && <b style={{top:y(value)+'%'}}/>}
      </button>)}
    </div>
    <div className="series-caption"><span>{date(current)}</span><strong>{Number(values[current].toFixed(3)).toLocaleString()}</strong></div>
  </div>
}
