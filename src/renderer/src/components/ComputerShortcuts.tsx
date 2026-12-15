import { useState } from 'react'
import { api } from '../lib/api'
import { uid } from '../lib/util'
import { Icon } from './Icon'
import { Button } from './ui'
import {Field} from './WidgetConfig'

type Shortcut={id:string;name:string;kind:'target'|'powershell';value:string}
type Config=Record<string,any>
function items(config:Config):Shortcut[]{
  return Array.isArray(config.computerShortcuts)?config.computerShortcuts.filter((item:Shortcut)=>
    typeof item?.id==='string'&&typeof item.name==='string'&&typeof item.value==='string'&&['target','powershell'].includes(item.kind)).slice(0,40):[]
}
export function ComputerShortcuts({config,preview}:{config:Config;preview?:boolean}):JSX.Element {
  const [status,setStatus]=useState('')
  const [busy,setBusy]=useState<string>()
  const entries=items(config)
  async function open(item:Shortcut):Promise<void>{
    if(preview||busy||!item.value.trim())return
    setStatus('')
    setBusy(item.id)
    try{
      const opened=await(item.kind==='powershell'?api.launcherFiles.runPowerShell(item.value):api.launch(item.value))
      if(!opened&&item.kind==='target')setStatus('Could not open '+item.name+'.')
    }catch{setStatus('Could not start '+item.name+'.')}
    finally{setBusy(undefined)}
  }
  return <div className="computer-shortcuts" data-style={config.shortcutLayout??'grid'}>
    {!entries.length&&<small className="muted">Add files, folders or commands in panel settings.</small>}
    {entries.map(item=><button type="button" className="btn computer-shortcut" title={item.name} key={item.id}
      disabled={preview||!!busy||!item.value.trim()} onClick={()=>void open(item)}>
      <Icon name={item.kind==='powershell'?'terminal':'folder'} size={17}/><span className="ellipsis">{item.name||'Shortcut'}</span>
    </button>)}
    {status&&<small className="muted" role="status">{status}</small>}
  </div>
}
export function ComputerShortcutFields({config,set}:{config:Config;set:(key:string,value:unknown)=>void}):JSX.Element {
  const list=items(config)
  const [expanded,setExpanded]=useState<string>()
  const patch=(id:string,change:Partial<Shortcut>):void=>set('computerShortcuts',list.map(item=>item.id===id?{...item,...change}:item))
  return <>
    <Field label="Layout" layout><select className="input" value={config.shortcutLayout??'grid'} onChange={event=>set('shortcutLayout',event.target.value)}>
      <option value="grid">Grid</option><option value="list">List</option>
    </select></Field>
    <Field label="Shortcuts" sub="Files and links open directly. PowerShell commands ask before running.">
      <div className="computer-shortcut-editor">
        {list.map((item,index)=><details key={item.id} open={expanded===item.id}>
          <summary onClick={event=>{event.preventDefault();setExpanded(expanded===item.id?undefined:item.id)}}>{item.name||'Shortcut '+(index+1)}</summary>
          <label>Name<input className="input" value={item.name} maxLength={100} onChange={event=>patch(item.id,{name:event.target.value})}/></label>
          <label>Type<select className="input" value={item.kind} onChange={event=>patch(item.id,{kind:event.target.value==='powershell'?'powershell':'target',value:''})}>
            <option value="target">File, folder, app or website</option><option value="powershell">PowerShell command</option>
          </select></label>
          {item.kind==='powershell'?<label>Command<textarea className="input" rows={3} value={item.value} maxLength={6000} onChange={event=>patch(item.id,{value:event.target.value})}/></label>:
            <><label>Path or URL<input className="input" value={item.value} maxLength={2048} onChange={event=>patch(item.id,{value:event.target.value})}/></label>
              <div className="row wrap gap-xs">{(['file','folder'] as const).map(mode=><Button key={mode} small icon="folder" onClick={()=>{
                void api.launcherFiles.pick(mode).then(path=>{if(path)patch(item.id,{value:path})})
              }}>Choose {mode}</Button>)}</div></>}
          <Button small kind="ghost" icon="trash" onClick={()=>set('computerShortcuts',list.filter(entry=>entry.id!==item.id))}>Remove shortcut</Button>
        </details>)}
        <Button small icon="plus" disabled={list.length>=40} onClick={()=>{const id=uid();setExpanded(id);set('computerShortcuts',[...list,{id,name:'New shortcut',kind:'target',value:''}])}}>Add shortcut</Button>
      </div>
    </Field>
  </>
}
