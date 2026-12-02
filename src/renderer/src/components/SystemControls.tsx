import { useEffect, useRef, useState } from 'react'
import { brightnessLooks, brightnessShapes } from '../../../shared/brightness'
import { systemSettings, type AudioLevel, type SystemSetting, type WifiState } from '../../../shared/system-controls'
import { api } from '../lib/api'
import { toast } from '../store'
import { Button, Toggle } from './ui'
import { Icon } from './Icon'
import { controlStyleLabels, LevelControl } from './BrightnessPanel'
import { Field } from './WidgetConfig'

const accessible: SystemSetting[] = ['accessibility','text','magnifier','filters','contrast','effects','narrator','captions','hearing','mono','keyboard','pointer','mouse','cursor','speech','eye']
const network: SystemSetting[] = ['wifi','networks','airplane','bluetooth','hotspot','vpn','ethernet']
const controls: SystemSetting[] = ['display','nightlight','sound','mixer',...network,...accessible]
const isSetting = (value: unknown): value is SystemSetting => typeof value==='string' && Object.hasOwn(systemSettings,value)
const chosen = (value: unknown, fallback: SystemSetting[]): SystemSetting[] => Array.isArray(value)?[...new Set(value.filter(isSetting))]:fallback
const open = async (id:SystemSetting): Promise<void> => {
  if (!await api.systemControls.open(id).catch(()=>false)) toast('Windows could not open '+systemSettings[id]+'.',{kind:'error'})
}

export function SystemFields({ type,cfg,set }: { type:string; cfg:Record<string,any>; set:(key:string,value:unknown)=>void }): JSX.Element {
  if (type==='volume') return <>
    <Field label="Device"><select aria-label="Device" className="input" value={cfg.direction==='input'?'input':'output'} onChange={event=>set('direction',event.target.value)}><option value="output">Default output</option><option value="input">Default microphone</option></select></Field>
    <Field layout label="Style"><select aria-label="Style" className="input" value={cfg.look ?? 'slider'} onChange={event=>set('look',event.target.value)}>{brightnessLooks.map(look=><option key={look} value={look}>{controlStyleLabels[look]}</option>)}</select></Field>
    <Field layout label="Shape"><select aria-label="Shape" className="input" value={cfg.shape ?? 'rounded'} onChange={event=>set('shape',event.target.value)}>{brightnessShapes.map(shape=><option key={shape} value={shape}>{shape}</option>)}</select></Field>
    <Field layout label="Mixer shortcut"><Toggle checked={cfg.mixer!==false} onChange={value=>set('mixer',value)} /></Field>
  </>
  const wifi = type==='wifi'
  const options = wifi?network:controls
  const selected = chosen(cfg.shortcuts,wifi?['wifi','networks','airplane']:['text','magnifier','filters','contrast','narrator','captions','keyboard','pointer'])
  return <>
    <Field layout label="Layout"><select aria-label="Layout" className="input" value={cfg.layout==='list'?'list':'grid'} onChange={event=>set('layout',event.target.value)}><option value="grid">Grid</option><option value="list">List</option></select></Field>
    {wifi && <Field layout label="Show network name"><Toggle checked={cfg.name!==false} onChange={value=>set('name',value)} /></Field>}
    <Field label="Shortcuts"><div className="system-shortcut-settings">{options.map(id=><label className="row gap-xs" key={id}><input type="checkbox" checked={selected.includes(id)}
      onChange={event=>set('shortcuts',event.target.checked?[...selected,id]:selected.filter(key=>key!==id))} />{systemSettings[id]}</label>)}</div></Field>
  </>
}

function Shortcuts({ ids, list, disabled }: { ids:SystemSetting[]; list:boolean; disabled?:boolean }): JSX.Element {
  return <div className={'system-shortcuts'+(list?' list':'')}>{ids.length?ids.map(id=><Button small key={id} disabled={disabled} onClick={()=>void open(id)}>{systemSettings[id]}</Button>):<span className="muted small">Choose shortcuts in panel settings.</span>}</div>
}

export function VolumePanel({ cfg,preview }: { cfg:Record<string,any>; preview?:boolean }): JSX.Element {
  const direction = cfg.direction==='input'?'input':'output'
  const [reading,setReading] = useState<AudioLevel|null>(preview?{percent:64,muted:false}:null)
  const [loaded,setLoaded] = useState(preview ?? false)
  const [failed,setFailed] = useState(false)
  const pending = useRef<ReturnType<typeof setTimeout>>()
  const epoch = useRef(0)
  useEffect(()=>{
    if (preview) return
    let live=true
    const refresh=async()=>{
      const stamp=epoch.current
      const result=await api.systemControls.audio(direction).catch(()=>null)
      if(live && stamp===epoch.current){setReading(result);setLoaded(true)}
    }
    void refresh()
    const timer=setInterval(()=>{if(!pending.current)void refresh()},10_000)
    return ()=>{live=false;epoch.current++;clearInterval(timer);clearTimeout(pending.current);pending.current=undefined}
  },[direction,preview])
  const update=(percent?:number,muted?:boolean)=>{
    const stamp=++epoch.current
    setReading(prior=>prior?{percent:percent??prior.percent,muted:muted??prior.muted}:prior)
    clearTimeout(pending.current)
    pending.current=setTimeout(async()=>{
      const result=await api.systemControls.audio(direction,percent,muted).catch(()=>null)
      if(stamp===epoch.current){pending.current=undefined;setFailed(!result);if(result)setReading(result)}
    },160)
  }
  return <div className="system-panel">
    {reading ? <>
      <div className="volume-control" data-shape={cfg.shape ?? 'rounded'}><LevelControl name={direction==='input'?'Microphone':'Output'} label="volume" value={reading.percent}
        look={brightnessLooks.find(look=>look===cfg.look)??'slider'} showName disabled={!!preview} onChange={value=>update(value,reading.muted)} /></div>
      <div className="row wrap gap-xs"><Button small disabled={!!preview} icon={reading.muted?'volume-x':'volume-2'} onClick={()=>update(reading.percent,!reading.muted)}>{reading.muted?'Unmute':'Mute'}</Button>
        {cfg.mixer!==false && <Button small disabled={!!preview} onClick={()=>void open('mixer')}>Mixer</Button>}</div>
    </>:<div className="muted small" role="status">{loaded?'Default audio device unavailable.':'Reading default audio device…'}</div>}
    {failed && <span className="muted small" role="status">Windows could not change the audio level.</span>}
  </div>
}

export function NetworkControls({ cfg,preview,wifi }: { cfg:Record<string,any>; preview?:boolean; wifi?:boolean }): JSX.Element {
  const [state,setState]=useState<WifiState|null>(preview?{available:true,status:'Connected',name:'Home network'}:null)
  const [loaded,setLoaded]=useState(!!preview)
  useEffect(()=>{
    if(!wifi||preview)return
    let live=true
    const refresh=async()=>{const value=await api.systemControls.wifi().catch(()=>null);if(live){setLoaded(true);setState(value)}}
    void refresh()
    const timer=setInterval(()=>void refresh(),15_000)
    return ()=>{live=false;clearInterval(timer)}
  },[wifi,preview])
  const ids=chosen(cfg.shortcuts,wifi?['wifi','networks','airplane']:['text','magnifier','filters','contrast','narrator','captions','keyboard','pointer'])
  return <div className="system-panel">
    {wifi && <div className="row gap-sm"><Icon name="wifi" size={20} /><div className="min0"><strong>{state?.status ?? (loaded?'Wi-Fi status unavailable':'Checking Wi-Fi…')}</strong>
      {cfg.name!==false && state?.name && <div className="muted small ellipsis">{state.name}</div>}</div></div>}
    <Shortcuts ids={ids} list={cfg.layout==='list'} disabled={preview} />
  </div>
}
