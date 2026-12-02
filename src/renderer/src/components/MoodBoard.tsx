import { useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { accentHex, boardCard, boardSettings, boardUrl, isMoodBoard } from '../../../shared/mood-board'
import type { Block, MoodBoardSettings, StudioEntry } from '../types'
import { api } from '../lib/api'
import { uid } from '../lib/util'
import { toast, useData } from '../store'
import { findBlock, imageFromFile } from './Blocks'
import { Button, Empty } from './ui'

type Edit = (change:(block:Block)=>void)=>void
type Geometry = ReturnType<typeof boardCard>
const cardKinds = ['note','image','swatch','link','heading'] as const
const label = (value:string):string => value[0].toUpperCase()+value.slice(1)
const kindOf = (entry:StudioEntry): NonNullable<StudioEntry['kind']> => cardKinds.find(kind=>kind===entry.kind) ?? (entry.image?'image':entry.color?'swatch':'note')

export function MoodBoardPanel({ pageId, blockId }: {pageId:string;blockId:string}): JSX.Element {
  const page=useData(data=>data.pages[pageId])
  const block=page&&!page.deletedAt?findBlock(page.blocks,blockId):undefined
  return block&&isMoodBoard(block)?<MoodBoard block={block} locked compact />:<Empty icon="layout-grid" title="Mood board unavailable" />
}

export function MoodBoard({block,locked,compact,set,extract}: {block:Block;locked?:boolean;compact?:boolean;set?:Edit;extract?:(image:string)=>Promise<string[]>}): JSX.Element {
  const entries=block.entries??[]
  const prefs=boardSettings(block.moodBoard)
  const [selected,select]=useState('')
  const [tag,setTag]=useState('')
  const [settings,showSettings]=useState(false)
  const [draft,setDraft]=useState<{id:string;geometry:Geometry}>()
  const canvas=useRef<HTMLDivElement>(null)
  const drag=useRef<{id:string;pointer:number;x:number;y:number;rect:DOMRect;original:Geometry;geometry:Geometry;resize:boolean}>()
  const item=entries.find(entry=>entry.id===selected)
  const tags=[...new Set(entries.map(entry=>entry.tag).filter((value):value is string=>!!value))].sort()
  const edit=locked?undefined:set
  const patch=(id:string,fields:Partial<StudioEntry>):void=>edit?.(board=>{const current=board.entries?.find(entry=>entry.id===id);if(current)Object.assign(current,fields)})
  const update=(value:Partial<MoodBoardSettings>):void=>edit?.(board=>{board.moodBoard={...board.moodBoard,...value}})
  const add=(fields:Partial<StudioEntry>[]):void=>{
    if(!fields.length||!edit)return
    const items=fields.map((value,index):StudioEntry=>{const n=entries.length+index;return {id:uid(),title:'',notes:'',x:3+n%4*24,y:3+Math.floor(n/4)%4*23,...value}})
    edit(board=>{(board.entries??=[]).push(...items)})
    setTag('');select(items[0].id)
  }
  const files=async(list:File[]):Promise<void>=>{
    const images=await Promise.all(list.filter(file=>file.type.startsWith('image/')).map(async file=>{
      try {return {image:await imageFromFile(file),title:file.name,kind:'image' as const}} catch {return null}
    }))
    const valid=images.filter(entry=>entry!==null)
    add(valid)
    if(valid.length!==list.length)toast('Some files could not be added as images.',{kind:'error'})
  }
  const begin=(event:PointerEvent<HTMLElement>,entry:StudioEntry,resize:boolean):void=>{
    if(!edit||entry.pinned||prefs.layout!=='canvas'||event.button!==0||!canvas.current)return
    event.stopPropagation();event.preventDefault();select(entry.id)
    const original=boardCard(entry)
    drag.current={id:entry.id,pointer:event.pointerId,x:event.clientX,y:event.clientY,rect:canvas.current.getBoundingClientRect(),original,geometry:original,resize}
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const move=(event:PointerEvent<HTMLElement>):void=>{
    const active=drag.current
    if(!active||active.pointer!==event.pointerId)return
    const dx=(event.clientX-active.x)*100/active.rect.width,dy=(event.clientY-active.y)*100/active.rect.height
    const start=active.original
    const geometry=active.resize?boardCard({...start,width:Math.min(100-start.x,start.width+dx),height:Math.min(100-start.y,start.height+dy)}):
      boardCard({...start,x:start.x+dx,y:start.y+dy},prefs.snap)
    active.geometry=geometry;setDraft({id:active.id,geometry})
  }
  const finish=(event:PointerEvent<HTMLElement>,commit:boolean):void=>{
    const active=drag.current
    if(!active||active.pointer!==event.pointerId)return
    if(commit)patch(active.id,active.geometry)
    drag.current=undefined;setDraft(undefined)
  }
  const actions={onPointerMove:move,onPointerUp:(event:PointerEvent<HTMLElement>)=>finish(event,true),onPointerCancel:(event:PointerEvent<HTMLElement>)=>finish(event,false),onLostPointerCapture:(event:PointerEvent<HTMLElement>)=>finish(event,false)}
  const reorder=(id:string,front:boolean):void=>edit?.(board=>{
    const at=board.entries?.findIndex(entry=>entry.id===id)??-1
    if(at<0||!board.entries)return
    const [card]=board.entries.splice(at,1)
    if(front)board.entries.push(card);else board.entries.unshift(card)
  })
  return <section className={'mood-board'+(compact?' is-compact':'')} aria-label={block.text||'Mood board'}>
    {edit && <><div className="row wrap gap-xs">
      <input className="input input-sm grow" aria-label="Board name" placeholder="Mood board" value={block.text} onChange={event=>edit(board=>{board.text=event.target.value})} />
      <Button small icon="settings" onClick={()=>showSettings(!settings)}>Board settings</Button>
    </div><div className="row wrap gap-xs">
      {(['note','swatch','link','heading'] as const).map(kind=><Button small key={kind} onClick={()=>add([{kind,...(kind==='swatch'?{color:'#739eb9'}:{})}])}>Add {kind}</Button>)}
      <label className="btn btn-sm">Add images<input className="mood-upload" type="file" accept="image/*" multiple onChange={event=>{void files(Array.from(event.target.files??[]));event.target.value=''}} /></label>
    </div></>}
    {edit && settings && <div className="mood-settings">
      {([
        ['layout','Layout',['canvas','gallery']],['surface','Surface',['dots','grid','cork','plain']],
        ['ratio','Board shape',['wide','square','tall']],['shape','Card shape',['rounded','square','pinned']]
      ] as const).map(([key,title,options])=><label key={key}>{title}<select className="input input-sm" value={prefs[key]} onChange={event=>update({[key]:event.target.value})}>
        {options.map(option=><option key={option} value={option}>{label(option)}</option>)}</select></label>)}
      <label>Board tint<input type="color" value={prefs.tint??'#75818e'} onChange={event=>update({tint:event.target.value})} /></label>
      <label className="row gap-xs"><input type="checkbox" checked={prefs.snap} onChange={event=>update({snap:event.target.checked})} />Snap to grid</label>
      <label className="row gap-xs"><input type="checkbox" checked={prefs.captions} onChange={event=>update({captions:event.target.checked})} />Show image captions</label>
      {prefs.tint && <Button small onClick={()=>update({tint:undefined})}>Reset tint</Button>}
    </div>}
    {tags.length>0 && <label className="mood-filter">Filter by tag<select className="input input-sm" value={tags.includes(tag)?tag:''} onChange={event=>setTag(event.target.value)}><option value="">All cards</option>{tags.map(name=><option key={name}>{name}</option>)}</select></label>}
    <div className="mood-surface" ref={canvas} data-layout={prefs.layout} data-surface={prefs.surface} data-ratio={prefs.ratio} data-shape={prefs.shape}
      style={{'--mood-tint':prefs.tint} as CSSProperties}
      onDragOver={event=>{if(edit&&event.dataTransfer.types.includes('Files'))event.preventDefault()}}
      onDrop={event=>{if(!edit||!event.dataTransfer.files.length)return;event.preventDefault();event.stopPropagation();void files(Array.from(event.dataTransfer.files))}}>
      {!entries.length && <Empty icon="layout-grid" title="No cards yet" />}
      {entries.filter(entry=>!tags.includes(tag)||entry.tag===tag).map(entry=>{
        const visible=draft?.id===entry.id?draft.geometry:boardCard(entry)
        const kind=kindOf(entry),url=boardUrl(entry.url)
        return <article key={entry.id} data-kind={kind} data-selected={edit&&item?.id===entry.id} data-fit={entry.fit??'cover'}
          className="mood-card" style={{'--card-tint':accentHex(entry.color)?entry.color:undefined,...(prefs.layout==='canvas'?{
            left:visible.x+'%',top:visible.y+'%',width:visible.width+'%',height:visible.height+'%',rotate:visible.angle+'deg'
          }:undefined)} as CSSProperties}>
          {entry.image&&<img src={entry.image} alt={entry.title||''} draggable={false} />}
          {(kind!=='image'||prefs.captions) && <div className="mood-card-copy">
            {entry.title&&<strong>{entry.title}</strong>}{kind==='swatch'&&<span>{entry.color}</span>}
            {entry.notes&&<span>{entry.notes}</span>}{entry.tag&&<small>{entry.tag}</small>}
            {url && <button className="link small" type="button" onClick={()=>void api.openExternal(url)}>Open link</button>}
          </div>}
          {edit && <><button type="button" className="mood-card-handle" title={entry.pinned?'Select pinned card':'Drag or use arrow keys'} aria-label={'Select '+(entry.title||kind)}
            onClick={()=>select(entry.id)} onPointerDown={event=>begin(event,entry,false)} {...actions}
            onKeyDown={event=>{const shift=event.shiftKey?5:2;const dx=event.key==='ArrowLeft'?-shift:event.key==='ArrowRight'?shift:0,
              dy=event.key==='ArrowUp'?-shift:event.key==='ArrowDown'?shift:0;if((dx||dy)&&!entry.pinned&&prefs.layout==='canvas'){event.preventDefault();event.stopPropagation();select(entry.id);patch(entry.id,boardCard({...entry,x:visible.x+dx,y:visible.y+dy},prefs.snap))}}}>⋮⋮</button>
          {!entry.pinned&&prefs.layout==='canvas'&&<button type="button" className="mood-card-resize" aria-label="Resize card" onPointerDown={event=>begin(event,entry,true)} {...actions}>◢</button>}</>}
        </article>
      })}
    </div>
    {edit&&item&&<div className="mood-settings mood-inspector">
      <label>Title<input className="input input-sm" value={item.title} onChange={event=>patch(item.id,{title:event.target.value})}/></label>
      <label>Tag<input className="input input-sm" value={item.tag??''} onChange={event=>patch(item.id,{tag:event.target.value})}/></label>
      <label>Notes<textarea className="input input-sm" value={item.notes} onChange={event=>patch(item.id,{notes:event.target.value})}/></label>
      <label>Link<input className="input input-sm" type="url" value={item.url??''} onChange={event=>patch(item.id,{url:event.target.value})}/></label>
      <label>Source credit<input className="input input-sm" value={item.credit??''} onChange={event=>patch(item.id,{credit:event.target.value})}/></label>
      <label>Card colour<input type="color" value={accentHex(item.color)?item.color:'#739eb9'} onChange={event=>patch(item.id,{color:event.target.value})}/></label>
      {item.image&&<label>Image fit<select className="input input-sm" value={item.fit??'cover'} onChange={event=>patch(item.id,{fit:event.target.value==='contain'?'contain':'cover'})}><option value="cover">Crop to card</option><option value="contain">Fit inside</option></select></label>}
      {prefs.layout==='canvas' && (['width','height','angle'] as const).map(key=><label key={key}>{label(key)}<input type="number" className="input input-sm" min={key==='angle'?-45:8} max={key==='angle'?45:100} value={Math.round(boardCard(item)[key])} disabled={item.pinned} onChange={event=>{
        if(Number.isFinite(event.target.valueAsNumber))patch(item.id,boardCard({...item,[key]:event.target.valueAsNumber}))}}/></label>)}
      <div className="row wrap gap-xs mood-inspector-actions">
        <Button small onClick={()=>patch(item.id,{pinned:!item.pinned})}>{item.pinned?'Unpin position':'Pin position'}</Button>
        <Button small onClick={()=>reorder(item.id,true)}>Move forward</Button><Button small onClick={()=>reorder(item.id,false)}>Send back</Button>
        <Button small onClick={()=>add([{...item,id:uid(),pinned:false,x:boardCard(item).x+3,y:boardCard(item).y+3}])}>Duplicate</Button>
        {item.image&&extract&&<Button small onClick={async()=>{try{add((await extract(item.image!)).map(color=>({kind:'swatch',color,title:color,credit:item.credit||item.title})))}catch{toast('Could not extract colours.')}}}>Extract palette</Button>}
        <Button small kind="danger" onClick={()=>{edit(board=>{board.entries=board.entries?.filter(entry=>entry.id!==item.id)});select('')}}>Remove card</Button>
      </div>
    </div>}
  </section>
}
