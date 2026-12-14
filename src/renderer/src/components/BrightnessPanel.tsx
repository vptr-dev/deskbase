import { Meter, isMeter } from './DataMeters'
import { useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { SOFTWARE_BRIGHTNESS_MAX, brightnessLooks, brightnessMethod, brightnessMethods, brightnessMonitorIds, brightnessPercent, brightnessShapes, type BrightnessLook, type BrightnessMethod, type MonitorBrightness } from '../../../shared/brightness'
import { changeBrightness, clearDimming, refreshBrightness, useBrightnessMonitors } from '../lib/brightness'
import { Button, Toggle } from './ui'
import { Icon } from './Icon'
import { api } from '../lib/api'

export const controlStyleLabels: Record<BrightnessLook, string> = {
  slider: 'Horizontal slider', vertical: 'Vertical slider', dial: 'Dial', segments: 'Segments', stepper: 'Step buttons', presets: 'Presets', disk:'Disk', gauge:'Gauge', matrix:'Tiles', ridge:'Equalizer', capsule:'Capsule', column:'Column', 'segment-ring':'Segment ring'
}
const demo: MonitorBrightness[] = [
  { id: 'preview-1', name: 'Display 1', percent: 68, kind:'internal' },
  { id: 'preview-2', name: 'Display 2', percent: 42, kind:'external' }
]
const lookOf = (value: unknown): BrightnessLook => brightnessLooks.find(look => look === value) ?? 'slider'
const methodLabels: Record<BrightnessMethod,string> = {
  auto:'Automatic', windows:'Windows brightness', ddc:'Direct DDC/CI', software:'Software dimming'
}
const methodDescriptions: Record<BrightnessMethod,string> = {
  auto:'Uses Windows brightness for built-in displays and monitor controls for external displays.',
  windows:'Uses the brightness control reported by the built-in display.',
  ddc:'Sends the brightness command directly to compatible monitors. Enable DDC/CI in the monitor’s menu.',
  software:'Uses a click-through layer to dim or brighten content while keeping the current backlight setting.'
}

function Field({ label, children }: { label: string; children: ReactNode }): JSX.Element {
  return <div className="brightness-field"><span className="muted small">{label}</span>{children}</div>
}

function useBoostDisplays(cfg:Record<string,any>, method:BrightnessMethod, read:boolean) {
  const state=useBrightnessMonitors('software',read && method!=='software' && cfg.softwareBoost===true)
  const chosen=brightnessMonitorIds(cfg,'software')
  const id=chosen?.[0] ?? (chosen===null && state.monitors.length===1 ? state.monitors[0].id : '')
  const displays=state.monitors.filter(monitor=>method==='software' ? chosen===null||chosen.includes(monitor.id) : monitor.id===id)
  const boosted=displays.filter(monitor=>(state.pending[monitor.id]?.percent ?? monitor.percent ?? 100)>100)
  return {state,id,displays,boosted}
}

export function BrightnessFields({ cfg, set }: { cfg: Record<string, any>; set: (key: string, value: unknown) => void }): JSX.Element {
  const method = brightnessMethod(cfg.method)
  const { monitors, loaded, error } = useBrightnessMonitors(method)
  const boost=useBoostDisplays(cfg,method,true)
  const boostId = useId()
  const selected = brightnessMonitorIds(cfg,method)
  const known = new Set(monitors.map(monitor => monitor.id))
  const missing = loaded && !error ? selected?.filter(id => !known.has(id)) ?? [] : []
  const updateMonitors = (ids?:string[]):void => {
    if (method==='auto') set('monitorIds',ids)
    else set('methodMonitorIds',{...cfg.methodMonitorIds,[method]:ids})
  }
  const toggle = (id: string, checked: boolean): void => {
    const ids = selected ?? monitors.map(monitor => monitor.id)
    updateMonitors(checked ? [...new Set([...ids,id])] : ids.filter(value => value !== id))
  }
  return <>
    <Field label="Control method">
      <select className="input" aria-label="Brightness control method" value={method} onChange={event=>set('method',brightnessMethod(event.target.value))}>
        {brightnessMethods.map(value=><option key={value} value={value}>{methodLabels[value]}</option>)}
      </select>
      <span className="muted small">{methodDescriptions[method]}</span>
    </Field>
    <Field label="Monitors">
      <select className="input input-sm" aria-label="Monitor selection" value={selected === null ? 'all' : 'selected'} onChange={event=>updateMonitors(event.target.value==='all' ? undefined : monitors.filter(monitor=>monitor.percent!==null).map(monitor=>monitor.id))}>
        <option value="all">All connected</option><option value="selected">Choose monitors</option>
      </select>
    </Field>
    <div className="brightness-monitor-picker">
      {monitors.map(monitor => <label className="row gap-sm" key={monitor.id}>
        {selected !== null && <input type="checkbox" checked={selected.includes(monitor.id)} onChange={event => toggle(monitor.id,event.target.checked)} />}
        <span className="grow min0">{monitor.name}</span><span className="muted small">{monitor.percent===null ? 'Unavailable' : method==='software' ? `${monitor.percent}%` : monitor.kind==='internal' ? 'Built-in' : 'External'}</span>
      </label>)}
      {missing.map((id,index) => <label key={id} className="row gap-sm"><input type="checkbox" checked onChange={() => toggle(id,false)} /><span className="muted">Disconnected display {index+1}</span></label>)}
      {!monitors.length && <div className="muted small">{error ?? (loaded ? 'No displays detected.' : 'Detecting displays…')}</div>}
      <Button small kind="ghost" icon="refresh" onClick={() => void refreshBrightness(method,true)}>Refresh monitors</Button>
      {method==='software' && <Button small kind="ghost" icon="restore" onClick={()=>void clearDimming()}>Reset software brightness</Button>}
    </div>
    <Field label="Extra brightness">
      <div className="row gap-sm">
        <label htmlFor={boostId}>Allow up to {SOFTWARE_BRIGHTNESS_MAX}%</label>
        <Toggle id={boostId} checked={cfg.softwareBoost===true} onChange={enabled=>{
          if (!enabled && boost.boosted.length) changeBrightness('software',boost.boosted.map(monitor=>monitor.id),100)
          set('softwareBoost',enabled?true:undefined)
        }}/>
      </div>
      <span className="muted small">Brightens with a light layer. Higher levels soften contrast.</span>
    </Field>
    {method!=='software' && cfg.softwareBoost===true && <Field label="Boost display">
      <select className="input" aria-label="Display for software boost" value={boost.displays.length?boost.id:''}
        onChange={event=>{
          if(boost.boosted.length)changeBrightness('software',boost.boosted.map(monitor=>monitor.id),100)
          set('methodMonitorIds',{...cfg.methodMonitorIds,software:event.target.value?[event.target.value]:[]})
        }}>
        <option value="">Choose a display</option>
        {boost.state.monitors.map(monitor=><option value={monitor.id} key={monitor.id}>{monitor.name}</option>)}
      </select>
    </Field>}
    <Field label="Controls">
      <select className="input input-sm" aria-label="Brightness controls" value={cfg.mode==='group'?'group':'separate'} onChange={event => set('mode',event.target.value)}>
        <option value="separate">One per monitor</option><option value="group">Adjust together</option>
      </select>
    </Field>
    <Field label="Style">
      <select className="input input-sm" aria-label="Brightness style" value={lookOf(cfg.look)} onChange={event => set('look',event.target.value)}>
        {brightnessLooks.map(look => <option key={look} value={look}>{controlStyleLabels[look]}</option>)}
      </select>
    </Field>
    <Field label="Shape">
      <select className="input input-sm" aria-label="Control shape" value={cfg.shape ?? 'rounded'} onChange={event => set('shape',event.target.value)}>
        {brightnessShapes.map(shape => <option key={shape} value={shape}>{shape[0].toUpperCase()+shape.slice(1)}</option>)}
      </select>
    </Field>
    <Field label="Show monitor names"><Toggle checked={cfg.names!==false} onChange={value=>set('names',value)} /></Field>
  </>
}

function LevelDial({value, max, label, level, disabled, onChange}: {
  value:number; max:number; label:string; level:string; disabled?:boolean; onChange:(value:number)=>void
}): JSX.Element {
  const drag = useRef<{id:number;x:number;y:number;start:number;latest:number}|null>(null)
  const [draft, setDraft] = useState<number>()
  const display = brightnessPercent(draft ?? value,max)
  const fill = display / max
  function finish(event: React.PointerEvent<HTMLDivElement>): void {
    const active = drag.current
    if (!active || active.id !== event.pointerId) return
    drag.current = null
    if (active.latest !== active.start) onChange(active.latest)
    setDraft(undefined)
  }
  return <div className="instrument-dial" role="slider" tabIndex={disabled ? -1 : 0}
    aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={display}
    aria-valuetext={draft === undefined ? level : draft+'%'} aria-disabled={disabled}
    style={{'--dial-turn':(-135+fill*270)+'deg'} as CSSProperties}
    onPointerDown={event=>{
      if (disabled || event.button !== 0 || drag.current) return
      event.preventDefault()
      event.currentTarget.focus({preventScroll:true})
      event.currentTarget.setPointerCapture(event.pointerId)
      drag.current={id:event.pointerId,x:event.clientX,y:event.clientY,start:display,latest:display}
    }}
    onPointerMove={event=>{
      const active=drag.current
      if (!active || active.id !== event.pointerId) return
      const next=brightnessPercent(active.start + (event.clientX-active.x + active.y-event.clientY)/1.6,max)
      if (next!==active.latest) { active.latest=next; setDraft(next) }
    }}
    onPointerUp={finish} onLostPointerCapture={finish}
    onPointerCancel={()=>{drag.current=null;setDraft(undefined)}}
    onKeyDown={event=>{
      const increments:Record<string,number>={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1,PageDown:-10,PageUp:10}
      const amount=increments[event.key]
      if (disabled || amount === undefined && !['Home','End'].includes(event.key)) return
      event.preventDefault()
      event.stopPropagation()
      onChange(event.key==='Home'?0:event.key==='End'?max:brightnessPercent(display+amount,max))
    }}>
    <svg className="instrument-scale" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="45" pathLength="100" transform="rotate(135 50 50)" strokeDasharray="75 100" className="instrument-track"/>
      <circle cx="50" cy="50" r="45" pathLength="100" transform="rotate(135 50 50)" strokeDasharray={(fill*75)+' 100'} className="instrument-progress"/>
    </svg>
    <span className="instrument-knob"><span className="instrument-pointer"/></span>
    <strong className="instrument-value">{draft === undefined ? level : draft+'%'}</strong>
  </div>
}

export function LevelControl({ name, value, mixed, look, showName, disabled, onChange, max=100, label='brightness' }: {
  name: string; value: number; max?:number; mixed?: boolean; look: BrightnessLook; showName: boolean; disabled: boolean; onChange: (percent: number) => void; label?: string
}): JSX.Element {
  const level = mixed ? 'Mixed' : value + '%'
  const bounded=brightnessPercent(value,max)
  const fill=bounded/max
  const range = (vertical = false): JSX.Element => <input
    className={'brightness-range'+(vertical?' is-vertical':'')} type="range" min="0" max={max} value={bounded} disabled={disabled}
    aria-label={name+' '+label} aria-valuetext={mixed?'Mixed levels':level} onChange={event=>onChange(event.target.valueAsNumber)}
  />
  const nudge = (direction: number): JSX.Element => <Button small icon={direction<0?'minus':'plus'}
    title={(direction<0?'Lower ':'Raise ')+name+' '+label} disabled={disabled || (!mixed && (direction<0?bounded===0:bounded===max))}
    onClick={()=>onChange(brightnessPercent(bounded+direction*5,max))}
  />
  return <div className="brightness-control" data-look={look} style={{'--brightness-fill':fill*100+'%'} as CSSProperties}>
    {showName && <span className="brightness-name ellipsis" title={name}>{name}</span>}
    {isMeter(look) ? <div className="level-meter">
      {nudge(-1)}<Meter shape={look} text={level} fraction={mixed ? 0 : fill}/>{nudge(1)}
      {range()}
    </div> : look==='dial' ? <div className="brightness-dial">
      {nudge(-1)}<LevelDial label={name+' '+label} value={bounded} max={max} level={level} disabled={disabled} onChange={onChange}/>{nudge(1)}
    </div> : look==='stepper' ? <div className="brightness-stepper">{nudge(-1)}<strong className="brightness-value">{level}</strong>{nudge(1)}</div> :
      look==='presets' || look==='segments' ? <><strong className="brightness-value">{level}</strong><div className="brightness-levels">
        {[...(look==='presets'?[25,50,75,100]:[10,25,40,55,70,85,100]),...(max>100?[max]:[])].map(percent=><button type="button" key={percent}
          title={name+' at '+percent+'%'} aria-label={name+' at '+percent+'%'} aria-pressed={!mixed && value===percent}
          data-filled={!mixed && (look==='segments'?value>=percent:value===percent)} disabled={disabled} onClick={()=>onChange(percent)}>
          {look==='presets'?percent:<span aria-hidden />}
        </button>)}
      </div></> : <><strong className="brightness-value">{level}</strong>{range(look==='vertical')}</>}
  </div>
}

export function BrightnessPanel({ cfg, preview }: { cfg: Record<string, any>; preview?: boolean }): JSX.Element {
  const method = brightnessMethod(cfg.method)
  const data = useBrightnessMonitors(method,!preview)
  const boost=useBoostDisplays(cfg,method,!preview)
  const selected = brightnessMonitorIds(cfg,method)
  const detected = data.monitors.filter(monitor => selected === null || selected.includes(monitor.id))
  const sampleCount = selected?.length === 1 ? 1 : 2
  const monitors = preview && !detected.length ? demo.slice(0,sampleCount) : detected
  const available = monitors.filter(monitor=>monitor.percent !== null)
  const displayed = (monitor: MonitorBrightness): number => data.pending[monitor.id]?.percent ?? monitor.percent ?? 0
  const max = method==='software' && cfg.softwareBoost===true ? SOFTWARE_BRIGHTNESS_MAX : 100
  const boostTargets=method==='software'?available:boost.displays
  const boosted=method==='software'?available.some(monitor=>displayed(monitor)>100):boost.boosted.length>0
  const group = cfg.mode === 'group'
  const value = available.length ? Math.round(available.reduce((total,monitor)=>total+displayed(monitor),0)/available.length) : 0
  const look = lookOf(cfg.look)
  const shape = brightnessShapes.find(shape=>shape===cfg.shape) ?? 'rounded'
  const unavailable = method==='ddc' ? 'No displays responded to DDC/CI.' : method==='windows' ? 'Windows brightness is unavailable on these displays.' :
    method==='software' ? 'No screens are available to dim.' : 'No displays support brightness control. Try Software dimming in panel settings.'
  const status = !data.loaded ? 'Detecting displays…' : selected?.length === 0 ? 'Choose a monitor in panel settings.' :
    data.error ?? (selected && !detected.length ? 'Selected monitors are disconnected.' : unavailable)
  return <div className="brightness-panel" data-shape={shape} data-look={look} data-group={group}>
    {available.length>0 && (group ? <LevelControl name="Selected monitors" value={value} mixed={available.some(monitor=>displayed(monitor)!==value)}
      look={look} max={max} showName={cfg.names!==false} disabled={!!preview} onChange={percent=>changeBrightness(method,available.map(monitor=>monitor.id),percent)} /> :
      available.map(monitor=><LevelControl key={monitor.id} name={monitor.name} value={displayed(monitor)} mixed={false} look={look} max={max}
        showName={cfg.names!==false} disabled={!!preview} onChange={percent=>changeBrightness(method,[monitor.id],percent)} />))}
    {!available.length && <div className="brightness-status muted small" role="status"><Icon name="sun" size={17} />{status}
      {data.loaded && !preview && (method==='auto' || method==='windows') && <Button small onClick={()=>void api.systemControls.open('display')}>Display settings</Button>}</div>}
    {cfg.softwareBoost===true && <div className="brightness-status">
      <button type="button" className="btn btn-sm" disabled={!!preview || !boostTargets.length} aria-pressed={boosted}
        onClick={()=>changeBrightness('software',boostTargets.map(monitor=>monitor.id),boosted?100:SOFTWARE_BRIGHTNESS_MAX)}>
        <Icon name="sun" size={14}/>{boosted?'Turn off boost':'Boost brightness'}
      </button>
      {!preview && method!=='software' && !boostTargets.length && <small className="muted">Choose a boost display in settings.</small>}
    </div>}
    {method==='software' && !preview && data.monitors.some(monitor=>(data.pending[monitor.id]?.percent ?? monitor.percent ?? 100)!==100) &&
      <div className="brightness-status"><Button small kind="ghost" icon="restore" onClick={()=>void clearDimming()}>Reset software brightness</Button></div>}
    {!preview && !!available.length && (data.error || detected.length>available.length || (selected && selected.length>detected.length)) &&
      <div className="brightness-status muted small" role="status">{data.error ?? 'Some selected displays are unavailable.'}</div>}
    {!preview && method!=='software' && cfg.softwareBoost===true && boost.state.error &&
      <div className="brightness-status muted small" role="status">{boost.state.error}</div>}
  </div>
}
