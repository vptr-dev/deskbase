import { Meter, isMeter } from './DataMeters'
import type { CSSProperties, ReactNode } from 'react'
import { brightnessLooks, brightnessMethod, brightnessMethods, brightnessMonitorIds, brightnessPercent, brightnessShapes, type BrightnessLook, type BrightnessMethod, type MonitorBrightness } from '../../../shared/brightness'
import { changeBrightness, clearDimming, refreshBrightness, useBrightnessMonitors } from '../lib/brightness'
import { Button, Ring, Toggle } from './ui'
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
  software:'Dims the screen with a click-through layer. Backlight settings stay at their current level.'
}

function Field({ label, children }: { label: string; children: ReactNode }): JSX.Element {
  return <div className="brightness-field"><span className="muted small">{label}</span>{children}</div>
}

export function BrightnessFields({ cfg, set }: { cfg: Record<string, any>; set: (key: string, value: unknown) => void }): JSX.Element {
  const method = brightnessMethod(cfg.method)
  const { monitors, loaded, error } = useBrightnessMonitors(method)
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
      {method==='software' && <Button small kind="ghost" icon="restore" onClick={()=>void clearDimming()}>Clear software dimming</Button>}
    </div>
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

export function LevelControl({ name, value, mixed, look, showName, disabled, onChange, label='brightness' }: {
  name: string; value: number; mixed?: boolean; look: BrightnessLook; showName: boolean; disabled: boolean; onChange: (percent: number) => void; label?: string
}): JSX.Element {
  const level = mixed ? 'Mixed' : value + '%'
  const range = (vertical = false): JSX.Element => <input
    className={'brightness-range'+(vertical?' is-vertical':'')} type="range" min="0" max="100" value={value} disabled={disabled}
    aria-label={name+' '+label} aria-valuetext={mixed?'Mixed levels':level} onChange={event=>onChange(event.target.valueAsNumber)}
  />
  const nudge = (direction: number): JSX.Element => <Button small icon={direction<0?'minus':'plus'}
    title={(direction<0?'Lower ':'Raise ')+name+' '+label} disabled={disabled || (!mixed && (direction<0?value===0:value===100))}
    onClick={()=>onChange(brightnessPercent(value+direction*5))}
  />
  return <div className="brightness-control" data-look={look} style={{'--brightness-fill':value+'%'} as CSSProperties}>
    {showName && <span className="brightness-name ellipsis" title={name}>{name}</span>}
    {isMeter(look) ? <div className="level-meter">
      {nudge(-1)}<Meter shape={look} text={level} fraction={mixed ? 0 : value/100}/>{nudge(1)}
      {range()}
    </div> : look==='dial' ? <div className="brightness-dial">
      {nudge(-1)}<Ring value={value/100} size={58} stroke={5}><strong className="brightness-value">{level}</strong></Ring>{nudge(1)}
    </div> : look==='stepper' ? <div className="brightness-stepper">{nudge(-1)}<strong className="brightness-value">{level}</strong>{nudge(1)}</div> :
      look==='presets' || look==='segments' ? <><strong className="brightness-value">{level}</strong><div className="brightness-levels">
        {(look==='presets'?[25,50,75,100]:[10,25,40,55,70,85,100]).map(percent=><button type="button" key={percent}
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
  const selected = brightnessMonitorIds(cfg,method)
  const detected = data.monitors.filter(monitor => selected === null || selected.includes(monitor.id))
  const sampleCount = selected?.length === 1 ? 1 : 2
  const monitors = preview && !detected.length ? demo.slice(0,sampleCount) : detected
  const available = monitors.filter(monitor=>monitor.percent !== null)
  const displayed = (monitor: MonitorBrightness): number => data.pending[monitor.id]?.percent ?? monitor.percent ?? 0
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
      look={look} showName={cfg.names!==false} disabled={!!preview} onChange={percent=>changeBrightness(method,available.map(monitor=>monitor.id),percent)} /> :
      available.map(monitor=><LevelControl key={monitor.id} name={monitor.name} value={displayed(monitor)} mixed={false} look={look}
        showName={cfg.names!==false} disabled={!!preview} onChange={percent=>changeBrightness(method,[monitor.id],percent)} />))}
    {!available.length && <div className="brightness-status muted small" role="status"><Icon name="sun" size={17} />{status}
      {data.loaded && !preview && (method==='auto' || method==='windows') && <Button small onClick={()=>void api.systemControls.open('display')}>Display settings</Button>}</div>}
    {method==='software' && !preview && data.monitors.some(monitor=>(data.pending[monitor.id]?.percent ?? monitor.percent ?? 100)<100) &&
      <div className="brightness-status"><Button small kind="ghost" icon="restore" onClick={()=>void clearDimming()}>Clear dimming</Button></div>}
    {!preview && !!available.length && (data.error || detected.length>available.length || (selected && selected.length>detected.length)) &&
      <div className="brightness-status muted small" role="status">{data.error ?? 'Some selected displays are unavailable.'}</div>}
  </div>
}
