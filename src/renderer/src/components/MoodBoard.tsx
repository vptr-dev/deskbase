import { useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { accentHex, boardCard, boardOptions, boardStrings, boardTitle, boardUrl, isMoodBoard, wrapBoardAngle } from '../../../shared/mood-board'
import type { Block, BoardString, MoodBoardSettings, StudioEntry } from '../types'
import { api } from '../lib/api'
import { uid } from '../lib/util'
import { toast, useData } from '../store'
import { findBlock, imageFromFile } from './Blocks'
import { Button, Empty } from './ui'
import { Icon } from './Icon'
import { openPanelSource } from '../lib/widgetSources'

type Edit = (change:(block:Block)=>void)=>void
type Geometry = ReturnType<typeof boardCard>
const cardKinds = ['note','image','swatch','link','heading'] as const
const label = (value:string):string => value[0].toUpperCase()+value.slice(1)
const kindOf = (entry:StudioEntry): NonNullable<StudioEntry['kind']> => cardKinds.find(kind=>kind===entry.kind) ?? (entry.image?'image':entry.color?'swatch':'note')

export function MoodBoardPanel({ pageId, blockId, preview, layout, notes = true, openButton = true }: {
  pageId:string; blockId:string; preview?:boolean; layout?:string; notes?:boolean; openButton?:boolean
}): JSX.Element {
  const page=useData(data=>data.pages[pageId])
  const block=page&&!page.deletedAt?findBlock(page.blocks,blockId):undefined
  if(!block||!isMoodBoard(block))return <Empty icon="layout-grid" title="Mood board unavailable" />
  const openSource = preview || !openButton ? undefined : () => openPanelSource({page:pageId,id:blockId,block:true},true)
  if (layout==='strip') return <BoardStrip key={block.id} block={block} openSource={openSource} notes={notes}/>
  const display: Block = layout === 'canvas' || layout === 'gallery' ? { ...block, moodBoard: { ...boardOptions(block), layout } } : block
  return <MoodBoard block={display} locked compact openSource={openSource} />
}

function BoardStrip({block,openSource,notes}:{block:Block;openSource?:()=>void;notes:boolean}):JSX.Element {
  const [selection,select]=useState('')
  const entries=block.entries ?? []
  const active=entries.find(entry=>entry.id===selection) ?? entries[0]
  if (!active) return <Empty icon="layout-grid" title="No cards on this board"/>
  const url=boardUrl(active.url)
  return <div className="board-strip">
    <div className="board-strip-picks" role="group" aria-label="Board cards">
      {entries.map((entry,index)=><button type="button" key={entry.id} aria-pressed={entry===active}
        aria-label={entry.title || 'Card '+(index+1)} onClick={()=>select(entry.id)}>
        {entry.image ? <img src={entry.image} alt="" loading="lazy"/> :
          accentHex(entry.color) ? <span style={{backgroundColor:entry.color}}/> : <Icon name={entry.url?'link':'file-text'} size={15}/>}
      </button>)}
    </div>
    <article className="board-strip-preview">
      {active.image && <img src={active.image} alt=""/>}
      <div>
        {active.title && <strong>{active.title}</strong>}
        {active.tag && <small className="muted">{active.tag}</small>}
        {notes && active.notes && <p>{active.notes}</p>}
        {url && <button type="button" className="link small" onClick={()=>void api.openExternal(url)}>Open link</button>}
      </div>
    </article>
    {openSource && <Button small kind="ghost" icon="external" onClick={openSource}>Open board</Button>}
  </div>
}

const presets: Record<string,MoodBoardSettings> = {
  canvas:{layout:'canvas',surface:'dots',shape:'rounded',snap:false,ratings:false,showStrings:true},
  pegboard:{layout:'canvas',surface:'cork',shape:'pinned',snap:true,ratings:false,showStrings:true},
  reference:{layout:'gallery',surface:'plain',shape:'rounded',snap:false,ratings:true,showStrings:true}
}
const pointAngle=(x:number,y:number,cx:number,cy:number):number=>Math.atan2(y-cy,x-cx)*180/Math.PI

export function MoodBoard({block,locked,compact,set,extract,openSource}: {block:Block;locked?:boolean;compact?:boolean;set?:Edit;extract?:(image:string)=>Promise<string[]>;openSource?:()=>void}): JSX.Element {
  const entries=block.entries??[]
  const prefs=boardOptions(block)
  const strings=boardStrings(block.boardStrings,entries)
  const [selected,select]=useState('')
  const [tag,setTag]=useState('')
  const [settings,showSettings]=useState(false)
  const [layers,showLayers]=useState(true)
  const [connecting,setConnecting]=useState(false)
  const [from,setFrom]=useState('')
  const [activeString,selectString]=useState('')
  const [draft,setDraft]=useState<{id:string;geometry:Geometry}>()
  const canvas=useRef<HTMLDivElement>(null)
  const drag=useRef<{id:string;pointer:number;x:number;y:number;rect:DOMRect;original:Geometry;geometry:Geometry;kind:'move'|'resize'|'rotate'}>()
  const item=entries.find(entry=>entry.id===selected)
  const tags=[...new Set(entries.map(entry=>entry.tag).filter((value):value is string=>!!value))].sort()
  const edit=locked?undefined:set
  const patch=(id:string,fields:Partial<StudioEntry>):void=>edit?.(board=>{const current=board.entries?.find(entry=>entry.id===id);if(current)Object.assign(current,fields)})
  const update=(value:Partial<MoodBoardSettings>):void=>edit?.(board=>{board.moodBoard={...boardOptions(board),...value}})
  const updateString=(id:string,fields:Partial<BoardString>):void=>edit?.(board=>{
    const string=board.boardStrings?.find(value=>value.id===id)
    if(string)Object.assign(string,fields)
  })
  const connect=(to:string):void=>{
    if(!from || !entries.some(entry=>entry.id===from)){setFrom(to);return}
    if(from===to){setFrom('');return}
    const existing=strings.find(line=>(line.from===from&&line.to===to)||(line.from===to&&line.to===from))
    const id=existing?.id??uid()
    if(!existing)edit?.(board=>{(board.boardStrings??=[]).push({id,from,to})})
    selectString(id);setFrom('');setConnecting(false)
  }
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
  const begin=(event:PointerEvent<HTMLElement>,entry:StudioEntry,kind:'move'|'resize'|'rotate'):void=>{
    if(!edit||entry.pinned||prefs.layout!=='canvas'||event.button!==0||!canvas.current)return
    event.stopPropagation();event.preventDefault();select(entry.id)
    const original=boardCard(entry)
    drag.current={id:entry.id,pointer:event.pointerId,x:event.clientX,y:event.clientY,rect:canvas.current.getBoundingClientRect(),original,geometry:original,kind}
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const move=(event:PointerEvent<HTMLElement>):void=>{
    const active=drag.current
    if(!active||active.pointer!==event.pointerId)return
    const dx=(event.clientX-active.x)*100/active.rect.width,dy=(event.clientY-active.y)*100/active.rect.height
    const start=active.original
    let geometry:Geometry
    if(active.kind==='rotate'){
      const cx=active.rect.left+active.rect.width*(start.x+start.width/2)/100
      const cy=active.rect.top+active.rect.height*(start.y+start.height/2)/100
      const angle=start.angle+pointAngle(event.clientX,event.clientY,cx,cy)-pointAngle(active.x,active.y,cx,cy)
      geometry={...start,angle:wrapBoardAngle(event.shiftKey?Math.round(angle/15)*15:angle)}
    }else if(active.kind==='resize')geometry=boardCard({...start,width:Math.min(100-start.x,start.width+dx),height:Math.min(100-start.y,start.height+dy)})
    else geometry=boardCard({...start,x:start.x+dx,y:start.y+dy},prefs.snap)
    active.geometry=geometry;setDraft({id:active.id,geometry})
  }
  const finish=(event:PointerEvent<HTMLElement>,commit:boolean):void=>{
    const active=drag.current
    if(!active||active.pointer!==event.pointerId)return
    if(commit)patch(active.id,active.geometry)
    drag.current=undefined;setDraft(undefined)
  }
  const actions={onPointerMove:move,onPointerUp:(event:PointerEvent<HTMLElement>)=>finish(event,true),onPointerCancel:(event:PointerEvent<HTMLElement>)=>finish(event,false),onLostPointerCapture:(event:PointerEvent<HTMLElement>)=>finish(event,false)}
  const reorder=(id:string,target:number):void=>edit?.(board=>{
    const at=board.entries?.findIndex(entry=>entry.id===id)??-1
    if(at<0||!board.entries)return
    const [card]=board.entries.splice(at,1)
    board.entries.splice(Math.max(0,Math.min(target,board.entries.length)),0,card)
  })
  const geometryOf=(entry:StudioEntry):Geometry=>draft?.id===entry.id?draft.geometry:boardCard(entry)
  const visibleEntries=entries.filter(entry=>!entry.hidden&&(!tags.includes(tag)||entry.tag===tag))
  const positioned=new Map(visibleEntries.map(entry=>[entry.id,geometryOf(entry)]))
  const cardName=(id:string):string=>entries.find(entry=>entry.id===id)?.title||'Untitled card'
  const lineSelected=strings.find(line=>line.id===activeString)
  const itemIndex=entries.findIndex(entry=>entry.id===selected)
  return <section className={'mood-board'+(compact?' is-compact':'')} aria-label={boardTitle(block)}>
    {openSource && <div className="row"><Button small kind="ghost" icon="arrow-up-right" onClick={openSource}>Open board in page</Button></div>}
    {edit && <><div className="row wrap gap-xs">
      <input className="input input-sm grow" aria-label="Board name" placeholder="Mood board" value={block.text} onChange={event=>edit(board=>{board.text=event.target.value})} />
      <Button small icon="settings" onClick={()=>showSettings(!settings)}>Board settings</Button>
    </div><div className="row wrap gap-xs">
      {(['note','swatch','link','heading'] as const).map(kind=><Button small key={kind} onClick={()=>add([{kind,...(kind==='swatch'?{color:'#739eb9'}:{})}])}>Add {kind}</Button>)}
      <label className="btn btn-sm">Add images<input className="mood-upload" type="file" accept="image/*" multiple onChange={event=>{void files(Array.from(event.target.files??[]));event.target.value=''}} /></label>
      <Button small icon="layers" onClick={()=>showLayers(!layers)}>{layers?'Hide layers':'Show layers'}</Button>
      {prefs.layout==='canvas' && <Button small icon="link" kind={connecting?'primary':'default'} disabled={visibleEntries.length<2&&!connecting}
        onClick={()=>{setConnecting(!connecting);setFrom('');if(!prefs.showStrings)update({showStrings:true})}}>{connecting?'Cancel connection':'Connect with string'}</Button>}
    </div></>}
    {connecting&&<div className="small muted" role="status">{from?'Select the second card':'Select the first card'}</div>}
    {edit && settings && <div className="mood-settings">
      <label>Apply preset<select className="input input-sm" value="" onChange={event=>{const preset=presets[event.target.value];if(preset)update(preset)}}>
        <option value="">Choose a preset</option><option value="canvas">Mood board</option><option value="pegboard">Pegboard</option><option value="reference">Reference sheet</option>
      </select></label>
      {([
        ['layout','Layout',['canvas','gallery']],['surface','Surface',['dots','grid','cork','plain']],
        ['ratio','Board shape',['wide','square','tall']],['shape','Card shape',['rounded','square','pinned']]
      ] as const).map(([key,title,options])=><label key={key}>{title}<select className="input input-sm" value={prefs[key]} onChange={event=>update({[key]:event.target.value})}>
        {options.map(option=><option key={option} value={option}>{label(option)}</option>)}</select></label>)}
      <label>Board tint<input type="color" value={prefs.tint??'#75818e'} onChange={event=>update({tint:event.target.value})} /></label>
      <label className="row gap-xs"><input type="checkbox" checked={prefs.snap} onChange={event=>update({snap:event.target.checked})} />Snap to grid</label>
      <label className="row gap-xs"><input type="checkbox" checked={prefs.captions} onChange={event=>update({captions:event.target.checked})} />Show image captions</label>
      <label className="row gap-xs"><input type="checkbox" checked={prefs.ratings} onChange={event=>update({ratings:event.target.checked})} />Show reference ratings</label>
      <label className="row gap-xs"><input type="checkbox" checked={prefs.showStrings} onChange={event=>update({showStrings:event.target.checked})} />Show strings on canvas</label>
      {prefs.tint && <Button small onClick={()=>update({tint:undefined})}>Reset tint</Button>}
    </div>}
    {tags.length>0 && <label className="mood-filter">Filter by tag<select className="input input-sm" value={tags.includes(tag)?tag:''} onChange={event=>setTag(event.target.value)}><option value="">All cards</option>{tags.map(name=><option key={name}>{name}</option>)}</select></label>}
    <div className={'mood-workspace'+(edit&&layers&&entries.length?' has-layers':'')}>
    <div className="mood-surface" ref={canvas} data-layout={prefs.layout} data-surface={prefs.surface} data-ratio={prefs.ratio} data-shape={prefs.shape}
      style={{'--mood-tint':prefs.tint} as CSSProperties}
      onDragOver={event=>{if(edit&&event.dataTransfer.types.includes('Files'))event.preventDefault()}}
      onDrop={event=>{if(!edit||!event.dataTransfer.files.length)return;event.preventDefault();event.stopPropagation();void files(Array.from(event.dataTransfer.files))}}>
      {!entries.length && <Empty icon="layout-grid" title="No cards yet" />}
      {prefs.layout==='canvas'&&prefs.showStrings&&strings.length>0&&<svg className="mood-strings" viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="Card strings" role="img">
        {strings.map(line=>{
          const a=positioned.get(line.from),b=positioned.get(line.to)
          if(!a||!b)return null
          return <line key={line.id} x1={a.x+a.width/2} y1={a.y+a.height/2} x2={b.x+b.width/2} y2={b.y+b.height/2}
            stroke={line.color??'var(--accent-ink)'} strokeWidth={line.id===activeString?3:2} strokeDasharray={line.dashed?'6 4':undefined} vectorEffect="non-scaling-stroke">
            <title>{line.label||cardName(line.from)+' → '+cardName(line.to)}</title></line>
        })}
      </svg>}
      {visibleEntries.map(entry=>{
        const visible=geometryOf(entry)
        const kind=kindOf(entry),url=boardUrl(entry.url)
        return <article key={entry.id} data-kind={kind} data-selected={edit&&(item?.id===entry.id||from===entry.id)} data-fit={entry.fit??'cover'}
          className="mood-card" style={{'--card-tint':accentHex(entry.color)?entry.color:undefined,...(prefs.layout==='canvas'?{
            left:visible.x+'%',top:visible.y+'%',width:visible.width+'%',height:visible.height+'%',rotate:visible.angle+'deg'
          }:undefined)} as CSSProperties}>
          {entry.image&&<img src={entry.image} alt={entry.title||''} draggable={false} />}
          {(kind!=='image'||prefs.captions||prefs.ratings) && <div className="mood-card-copy">
            {entry.title&&<strong>{entry.title}</strong>}{kind==='swatch'&&<span>{entry.color}</span>}
            {entry.notes&&<span>{entry.notes}</span>}{entry.tag&&<small>{entry.tag}</small>}
            {prefs.ratings&&<small>{entry.rating??0}/5{entry.credit?' · '+entry.credit:''}</small>}
            {url && <button className="link small" type="button" onClick={()=>void api.openExternal(url)}>Open link</button>}
          </div>}
          {edit&&connecting&&<button type="button" className="mood-connect-target" aria-label={'Connect '+cardName(entry.id)} onClick={()=>connect(entry.id)}><Icon name="link" size={15} /></button>}
          {edit && !connecting && <><button type="button" className="mood-card-handle" title={entry.pinned?'Select pinned card':'Drag or use arrow keys'} aria-label={'Select '+(entry.title||kind)}
            onClick={()=>select(entry.id)} onPointerDown={event=>begin(event,entry,'move')} {...actions}
            onKeyDown={event=>{const shift=event.shiftKey?5:2;const dx=event.key==='ArrowLeft'?-shift:event.key==='ArrowRight'?shift:0,
              dy=event.key==='ArrowUp'?-shift:event.key==='ArrowDown'?shift:0;if((dx||dy)&&!entry.pinned&&prefs.layout==='canvas'){event.preventDefault();event.stopPropagation();select(entry.id);patch(entry.id,boardCard({...entry,x:visible.x+dx,y:visible.y+dy},prefs.snap))}
              if(prefs.ratings&&/^[0-5]$/.test(event.key)){event.preventDefault();patch(entry.id,{rating:Number(event.key)})}}}><Icon name="grip-vertical" size={13}/></button>
          {!entry.pinned&&prefs.layout==='canvas'&&<>
            <button type="button" className="mood-card-rotate" title="Drag to rotate" aria-label={'Rotate '+cardName(entry.id)} onPointerDown={event=>begin(event,entry,'rotate')} {...actions}
              onClick={event=>{if(event.detail===0)patch(entry.id,{angle:wrapBoardAngle(visible.angle+15)})}}><Icon name="rotate-cw" size={13}/></button>
            <button type="button" className="mood-card-resize" aria-label="Resize card" onPointerDown={event=>begin(event,entry,'resize')} {...actions}><Icon name="maximize-2" size={12}/></button>
          </>}</>}
        </article>
      })}
    </div>
    {edit&&layers&&entries.length>0&&<aside className="mood-layers" aria-label="Layers">
      <strong>Layers</strong>
      {[...entries].reverse().map((entry,index)=><div className="mood-layer" key={entry.id} data-selected={selected===entry.id}>
        <button type="button" className="mood-layer-name ellipsis" disabled={connecting&&!positioned.has(entry.id)} onClick={()=>{
          if(connecting)connect(entry.id)
          else {select(entry.id);setTag('')}
        }}>{entry.title||label(kindOf(entry))}</button>
        <Button small kind="ghost" icon={entry.hidden?'eye-off':'eye'} title={(entry.hidden?'Show ':'Hide ')+cardName(entry.id)} onClick={()=>patch(entry.id,{hidden:!entry.hidden})} />
        <Button small kind="ghost" icon="up" title={'Raise '+cardName(entry.id)} disabled={index===0} onClick={()=>reorder(entry.id,entries.length-index)} />
        <Button small kind="ghost" icon="down" title={'Lower '+cardName(entry.id)} disabled={index===entries.length-1} onClick={()=>reorder(entry.id,entries.length-index-2)} />
      </div>)}
    </aside>}
    </div>
    {edit&&strings.length>0&&<details className="mood-string-list" open={!!lineSelected}>
      <summary>Strings ({strings.length})</summary>
      <div className="row gap-sm wrap"><select className="input input-sm" aria-label="Select string" value={activeString} onChange={event=>selectString(event.target.value)}>
        <option value="">Choose a string</option>{strings.map(line=><option value={line.id} key={line.id}>{line.label||cardName(line.from)+' → '+cardName(line.to)}</option>)}
      </select>{lineSelected&&<>
        <input className="input input-sm" aria-label="String label" placeholder="Label" value={lineSelected.label??''} onChange={event=>updateString(lineSelected.id,{label:event.target.value})}/>
        <input type="color" aria-label="String colour" value={lineSelected.color??'#b9444d'} onChange={event=>updateString(lineSelected.id,{color:event.target.value})}/>
        <label className="row gap-xs"><input type="checkbox" checked={!!lineSelected.dashed} onChange={event=>updateString(lineSelected.id,{dashed:event.target.checked})}/>Dashed</label>
        <Button small icon="x" onClick={()=>{edit(board=>{board.boardStrings=board.boardStrings?.filter(line=>line.id!==lineSelected.id)});selectString('')}}>Remove string</Button>
      </>}</div>
    </details>}
    {edit&&item&&<div className="mood-settings mood-inspector">
      <label>Title<input className="input input-sm" value={item.title} onChange={event=>patch(item.id,{title:event.target.value})}/></label>
      <label>Tag<input className="input input-sm" value={item.tag??''} onChange={event=>patch(item.id,{tag:event.target.value})}/></label>
      <label>Notes<textarea className="input input-sm" value={item.notes} onChange={event=>patch(item.id,{notes:event.target.value})}/></label>
      <label>Link<input className="input input-sm" type="url" value={item.url??''} onChange={event=>patch(item.id,{url:event.target.value})}/></label>
      <label>Source credit<input className="input input-sm" value={item.credit??''} onChange={event=>patch(item.id,{credit:event.target.value})}/></label>
      <label>Card colour<input type="color" value={accentHex(item.color)?item.color:'#739eb9'} onChange={event=>patch(item.id,{color:event.target.value})}/></label>
      {item.image&&<label>Image fit<select className="input input-sm" value={item.fit??'cover'} onChange={event=>patch(item.id,{fit:event.target.value==='contain'?'contain':'cover'})}><option value="cover">Crop to card</option><option value="contain">Fit inside</option></select></label>}
      {prefs.ratings&&<label>Rating (0–5)<input type="number" className="input input-sm" min={0} max={5} value={item.rating??0} onChange={event=>{if(Number.isFinite(event.target.valueAsNumber))patch(item.id,{rating:Math.max(0,Math.min(5,Math.round(event.target.valueAsNumber)))})}}/></label>}
      {prefs.layout==='canvas' && (['width','height','angle'] as const).map(key=><label key={key}>{key==='angle'?'Rotation (°)':label(key)}<input type="number" className="input input-sm" min={key==='angle'?-180:8} max={key==='angle'?180:100} value={Math.round(boardCard(item)[key])} disabled={item.pinned} onChange={event=>{
        if(Number.isFinite(event.target.valueAsNumber))patch(item.id,boardCard({...item,[key]:event.target.valueAsNumber}))}}/></label>)}
      <div className="row wrap gap-xs mood-inspector-actions">
        <Button small onClick={()=>patch(item.id,{pinned:!item.pinned})}>{item.pinned?'Unpin position':'Pin position'}</Button>
        <Button small disabled={itemIndex===entries.length-1} onClick={()=>reorder(item.id,entries.length-1)}>Bring to front</Button><Button small disabled={itemIndex===0} onClick={()=>reorder(item.id,0)}>Send to back</Button>
        {prefs.layout==='canvas'&&<Button small disabled={item.pinned} onClick={()=>patch(item.id,{angle:0})}>Reset rotation</Button>}
        <Button small onClick={()=>add([{...item,id:uid(),pinned:false,x:boardCard(item).x+3,y:boardCard(item).y+3}])}>Duplicate</Button>
        {item.image&&extract&&<Button small onClick={async()=>{try{add((await extract(item.image!)).map(color=>({kind:'swatch',color,title:color,credit:item.credit||item.title})))}catch{toast('Could not extract colours.')}}}>Extract palette</Button>}
        <Button small kind="danger" onClick={()=>{edit(board=>{board.entries=board.entries?.filter(entry=>entry.id!==item.id);board.boardStrings=board.boardStrings?.filter(line=>line.from!==item.id&&line.to!==item.id)});select('')}}>Remove card</Button>
      </div>
    </div>}
  </section>
}
