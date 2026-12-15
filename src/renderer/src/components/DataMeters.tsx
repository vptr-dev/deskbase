import { useId, useRef, useState, type ReactNode } from 'react'

export const meterShapes = [
  {value:'disk',label:'Disk'}, {value:'gauge',label:'Gauge'},
  {value:'matrix',label:'Tiles'}, {value:'ridge',label:'Equalizer'},
  {value:'capsule',label:'Capsule'}, {value:'column',label:'Column'}, {value:'segment-ring',label:'Segment ring'}
]
export const isMeter = (value:unknown):boolean => meterShapes.some(shape=>shape.value===value)
export type Reading = {label:string; fraction:number; text:string; detail?:string; hot?:boolean}

const radial = new Set(['dial','disk','gauge','segment-ring'])
const clamp = (value:number,min:number,max:number):number => Math.max(min,Math.min(max,value))
type MeterDrag = {id:number;start:number;last:number|null;amount:number;cx:number;cy:number;width:number;height:number;vertical:boolean}

export function DirectMeter({shape,value,min=0,max=100,step=1,label,disabled,sensitivity=1,format,onChange,children}:{
  shape:string;value:number;min?:number;max?:number;step?:number;label:string;disabled?:boolean;sensitivity?:number
  format?:(value:number)=>string;onChange:(value:number)=>void;children:(value:number)=>ReactNode
}):JSX.Element {
  const drag=useRef<MeterDrag|null>(null)
  const [draft,setDraft]=useState<number>()
  const displayed=clamp(draft??value,min,max)
  const circular=radial.has(shape)
  const position=(event:React.PointerEvent,active:MeterDrag):number=>circular
    ? Math.atan2(event.clientX-active.cx,active.cy-event.clientY)
    : active.vertical ? -event.clientY : event.clientX
  const quantize=(n:number,origin=value):number=>clamp(Number((origin+Math.round((n-origin)/step)*step).toFixed(8)),min,max)
  const finish=(commit:boolean):void=>{
    if(!drag.current)return
    const {start,amount}=drag.current
    drag.current=null
    if(commit && amount!==0){
      const next=quantize(start+amount,start)
      if(next!==start)onChange(next)
    }
    setDraft(undefined)
  }
  return <div className="direct-meter" role="slider" tabIndex={disabled?-1:0} aria-label={label}
    aria-valuemin={min} aria-valuemax={max} aria-valuenow={displayed} aria-valuetext={format?.(displayed)} aria-disabled={disabled}
    data-widget-action={disabled?undefined:'Adjust '+label}
    onPointerDown={event=>{
      if(disabled || event.button!==0 || drag.current)return
      const box=event.currentTarget.getBoundingClientRect()
      const vertical=shape==='column'
      const active:MeterDrag={id:event.pointerId,start:displayed,last:null,amount:0,
        cx:box.left+box.width/2,cy:box.top+box.height/2,width:box.width,height:box.height,vertical}
      if(!circular || Math.hypot(event.clientX-active.cx,event.clientY-active.cy)>=5)active.last=position(event,active)
      drag.current=active
      event.currentTarget.focus({preventScroll:true})
      event.currentTarget.setPointerCapture(event.pointerId)
    }} onPointerMove={event=>{
      const active=drag.current
      if(!active || active.id!==event.pointerId)return
      if(circular && Math.hypot(event.clientX-active.cx,event.clientY-active.cy)<5){active.last=null;return}
      const next=position(event,active)
      const delta=active.last===null?0:next-active.last
      active.last=next
      const advance=circular?Math.atan2(Math.sin(delta),Math.cos(delta))/(Math.PI*1.5):delta/Math.max(48,active.vertical?active.height:active.width)
      active.amount=clamp(active.start+active.amount+advance*(max-min)*sensitivity,min,max)-active.start
      setDraft(quantize(active.start+active.amount,active.start))
    }} onPointerUp={event=>{if(event.pointerId===drag.current?.id)finish(true)}}
    onLostPointerCapture={event=>{if(event.pointerId===drag.current?.id)finish(false)}}
    onPointerCancel={event=>{if(event.pointerId===drag.current?.id)finish(false)}}
    onKeyDown={event=>{
      if(disabled)return
      const change:Record<string,number>={ArrowLeft:-step,ArrowDown:-step,ArrowRight:step,ArrowUp:step,PageDown:-10*step,PageUp:10*step}
      if(!(event.key in change)&&event.key!=='Home'&&event.key!=='End')return
      event.preventDefault()
      event.stopPropagation()
      onChange(event.key==='Home'?min:event.key==='End'?max:quantize(displayed+change[event.key]))
    }}>{children(displayed)}</div>
}

export function Meter({shape,fraction,text}:Pick<Reading,'fraction'|'text'> & {shape:string}):JSX.Element {
  const id = useId()
  const value = Number.isFinite(fraction) ? Math.max(0,Math.min(1,fraction)) : 0
  const size = Math.min(25, (shape==='gauge'?94:119) / Math.max(1, text.length))
  const color = 'var(--meter-accent,var(--accent-ink))'
  const disk = shape==='disk'
  const horizontal = ['matrix', 'ridge', 'capsule'].includes(shape)
  const segmented = shape === 'segment-ring'
  const column = shape === 'column'
  const y = 95 - value*90
  return <svg className="data-meter" data-shape={shape} aria-label={text} role="img" viewBox="0 0 112 100">
    {shape==='capsule' ? <>
      <defs><clipPath id={id}><rect x="4" y="23" width="104" height="27" rx="13.5"/></clipPath></defs>
      <rect x="4" y="23" width="104" height="27" rx="13.5" fill={color} opacity=".15"/>
      <rect x="4" y="23" width={104*value} height="27" fill={color} clipPath={'url(#'+id+')'}/>
      {[0,.25,.5,.75,1].map(p=><path key={p} d={'M'+(4+104*p)+' 56v6'} stroke="currentColor" strokeOpacity=".62"/>)}
    </> : column ? <>
      <defs><clipPath id={id}><rect x="18" y="8" width="27" height="84" rx="10"/></clipPath></defs>
      <rect x="18" y="8" width="27" height="84" rx="10" fill={color} opacity=".15"/>
      <rect x="18" y={92-84*value} width="27" height={84*value} fill={color} clipPath={'url(#'+id+')'}/>
      {[0,.25,.5,.75,1].map(p=><path key={p} d={'M9 '+(92-84*p)+'h5'} stroke="currentColor" strokeOpacity=".62"/>)}
    </> : segmented ? <g fill="none" stroke={color} strokeWidth="7" strokeLinecap="round">
      {Array.from({length:24},(_,i)=><circle key={i} cx="56" cy="50" r="43" pathLength="120" strokeDasharray="2 118"
        transform={'rotate('+(i*15-90)+' 56 50)'} opacity={i<Math.round(24*value)?1:.16}/>)}
    </g> : disk ? <>
      <defs><clipPath id={id}><circle cx="56" cy="50" r="45"/></clipPath></defs>
      <circle cx="56" cy="50" r="48" stroke={color} fill="none" strokeWidth="1" opacity=".48"/>
      <g clipPath={'url(#'+id+')'}>
        <circle cx="56" cy="50" r="45" fill="currentColor" opacity=".07"/>
        <rect x="10" y={y} width="92" height={95-y} fill={color} opacity=".34"/>
        <path d={'M10 '+y+'h92'} stroke={color} strokeWidth="1.8"/>
        {[20,30,40,50,60,70,80].map(mark=><path key={mark} d={'M11 '+mark+'h7 M94 '+mark+'h7'} stroke="currentColor" opacity=".6"/>)}
      </g>
    </> : horizontal ? <g fill={color}>
      {shape==='matrix' ? Array.from({length:50},(_,i)=><rect key={i} x={2+11*(i%10)} y={47-11*Math.floor(i/10)} width="9" height="9" rx="1.8" opacity={i<Math.round(value*50)?1:.15}/>) :
        Array.from({length:22},(_,i)=><rect key={i} x={1+5*i} y={50-2*i} width="3.6" height={10+2*i} rx="1.6" opacity={i<Math.round(value*22)?1:.16}/>)}
    </g> : <>
      <g transform="rotate(135 56 52)" fill="none" stroke={color} strokeWidth="8" strokeLinecap="round">
        <circle cx="56" cy="52" r="44" pathLength="100" strokeDasharray="75 100" opacity=".16"/>
        {value>0 && <circle cx="56" cy="52" r="44" pathLength="100" strokeDasharray={75*value+' 100'}/>}
      </g>
      {Array.from({length:11},(_,i)=><path key={i} d={i%2===0?'M56 15v6':'M56 15v3'} transform={'rotate('+(i*27-135)+' 56 52)'} stroke="currentColor" strokeOpacity=".6" strokeWidth="1.3"/>)}
      <path d="M53 24L56 16L59 24Z" fill={color} transform={'rotate('+(value*270-135)+' 56 52)'}/>
    </>}
    <text className="meter-value" x={column ? 79 : 56} y={horizontal ? 82 : disk || segmented || column ? 51 : 55} dominantBaseline="central" textAnchor="middle" style={{fontSize:`calc(${column?Math.min(24,80/Math.max(1,text.length)):size}px * var(--meter-text-scale,1))`}} fontWeight="650" fill="currentColor" letterSpacing="-.6"
      stroke={disk?'var(--bg)':'none'} strokeWidth=".6" paintOrder="stroke">{text}</text>
  </svg>
}

export function Readouts({shape,items,columns=0}:{shape:string;items:Reading[];columns?:number}):JSX.Element {
  const showDetails=items.some(item=>!!item.detail)
  return <div className="pk readout-board">
    <div className="readout-grid" style={columns ? {gridTemplateColumns:'repeat('+Math.min(items.length,columns)+',minmax(0,1fr))'} : undefined}>
      {items.map((reading,i)=><div key={i} className="readout-cell" data-hot={!!reading.hot}>
        {Number.isFinite(reading.fraction) ? <Meter {...reading} shape={shape}/> : <b className="meter-plain meter-value">{reading.text}</b>}
        <strong className="meter-label">{reading.label}</strong>
        {showDetails && <small className="meter-detail">{reading.detail || '\u00a0'}</small>}
      </div>)}
    </div>
  </div>
}

export function OrbitClock({now,time,caption,seconds,day}:{now:Date;time:string;caption:string;seconds:boolean;day:boolean}):JSX.Element {
  const second=seconds?now.getSeconds()/60:0
  const minute=(now.getMinutes()+second)/60
  const span=day?24:12
  const fractions=[(now.getHours()%span+minute)/span,minute,...(seconds?[second]:[])]
  return <div className="pk orbit-clock">
    <svg viewBox="0 0 200 200" role="img" aria-label={[time,caption].filter(Boolean).join(' · ')}>
      {Array.from({length:60},(_,i)=><path key={i} d={i%5===0?'M100 1v6':'M100 1v2.5'} transform={'rotate('+i*6+' 100 100)'} stroke="currentColor" strokeOpacity={i%5===0 ? .8 : .32} strokeWidth="1.5"/>)}
      {fractions.map((part,i)=>{
        const radius=85-i*11
        const stroke=i===0?'var(--accent-ink)':i===1?'currentColor':'var(--muted)'
        return <g key={i} transform="rotate(-90 100 100)" fill="none" stroke={stroke} strokeWidth={i===2?2:7}>
          <circle cx="100" cy="100" r={radius} opacity=".12"/>
          <circle cx="100" cy="100" r={radius} pathLength="100" strokeDasharray={part*100+' 100'} strokeLinecap="round"/>
          <circle cx={100+radius*Math.cos(part*Math.PI*2)} cy={100+radius*Math.sin(part*Math.PI*2)} r={i===2?2:3.5} fill={stroke} strokeWidth="1"/>
        </g>
      })}
      <text x="100" y={caption?107:111} fill="currentColor" textAnchor="middle" fontWeight="650" fontSize={Math.min(37,189/time.length)} letterSpacing="-1">{time}</text>
      {caption && <text x="100" y="128" fill="currentColor" textAnchor="middle" fontSize={Math.min(12,183/caption.length)}>{caption}</text>}
    </svg>
  </div>
}

// Keep the time and date readable on a wide panel with very little height.
export function TimelineClock({ now, time, caption }: {now:Date;time:string;caption:string}): JSX.Element {
  const position = (now.getHours() * 60 + now.getMinutes()) / 1440
  return <div className="pk timeline-clock">
    <div className="timeline-clock-heading">
      <time>{time}</time>
      {caption && <span>{caption}</span>}
    </div>
    <div className="timeline-clock-scale" aria-label="Progress through the day">
      <div className="timeline-clock-track" aria-hidden="true">
        <span style={{width:position*100+'%'}}/>
      </div>
      <div className="timeline-clock-labels" aria-hidden="true">
        <span>00</span><span>06</span><span>12</span><span>18</span><span>24</span>
      </div>
    </div>
  </div>
}
