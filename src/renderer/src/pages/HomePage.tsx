import { useContext } from 'react'
import { LayoutViewContext } from '../components/ModeSwitch'
import { useEffect, useState } from 'react'
import type { Connection, HomeProfile, Page } from '../types'
import { openPage, openView, toast, updatePage, useData } from '../store'
import { api } from '../lib/api'
import { addDays, today, uid } from '../lib/util'
import { useCalendarEvents, useFeed } from '../lib/connections'
import { imageFromFile } from '../components/Blocks'
import { DashboardPage } from './DashboardPage'
import { Button, Segmented } from '../components/ui'

const names={morning:'Morning plan',photos:'Photo rotation',shutdown:'Evening shutdown',recent:'Pick up where you left off',scratch:'Private scratchpad',notice:'Household notice',memory:'Daily memory',weekend:'Hobbies and work feeds',panels:'Panels'} as const
type Section=keyof typeof names
type Mode='school'|'work'|'off'
const modes:Record<Mode,string>={school:'School',work:'Work',off:'Day off'}
const defaults:Record<Mode,Section[]>={school:['morning','recent','photos','shutdown','scratch','notice','memory','weekend','panels'],work:['morning','recent','shutdown','scratch','notice','memory','weekend','panels'],off:['photos','notice','memory','recent','scratch','morning','weekend','panels']}
const sections=Object.keys(names) as Section[]

function HomeFeed({connection}:{connection:Connection}){
  const {result}=useFeed(connection.id)
  return <section className="doc-tool-dialog">
    <button className="link" onClick={()=>openView('@connections')}>{connection.name}</button>
    {result?.items?.filter(item=>item.url).slice(0,4).map(item=>
      <button className="link" key={item.id} onClick={()=>void api.openExternal(item.url).catch(()=>toast('Could not open link.'))}>{item.title}</button>)}
  </section>
}

export function HomePage({page}:{page:Page}){
  const viewing = useContext(LayoutViewContext) || !!page.locked
  const data=useData(d=>d)
  const home=page.home || {}
  const day=today(),tomorrow=addDays(day,1)
  const weekend=[0,6].includes(new Date().getDay())
  const mode:Mode=!home.mode || home.mode==='automatic' ? weekend?'off':home.weekdayMode || 'work' : home.mode
  const order=(home.layouts?.[mode] || defaults[mode]).filter(id=>sections.includes(id as Section)) as Section[]
  const [edit,setEdit]=useState(false)
  const [hideScratch,setScratch]=useState(true)
  const [photo,setPhoto]=useState(0)
  const [busy,setBusy]=useState(false)
  const [viewDay,setViewDay]=useState(day)
  const [check,setCheck]=useState('')
  const [scrim,setScrim]=useState(false)
  const [expanded,expand]=useState<Record<string,boolean>>({})
  const events=useCalendarEvents()
  const grids=page.blocks.filter(b=>b.type==='tool' && b.ref).map(b=>data.pages[b.ref!])
    .filter(p=>p?.type==='dashboard' && !p.deletedAt)
  const connections=(data.connections || []).filter(c=>home.workConnections?.includes(c.id))
  const hobbies=Object.values(data.pages).filter(p=>!p.deletedAt && home.hobbyPages?.includes(p.id))
  const reading=home.reading?.page ? data.pages[home.reading.page] : undefined
  const photos=home.photos?.filter(x=>!home.excludedPhotos?.includes(x.name)) || []
  const change=(fn:(h:HomeProfile)=>void)=>updatePage(page.id,p=>{if(!p.deletedAt)fn(p.home??={})})
  const dueTasks=Object.values(data.tasks).filter(t=>!t.archived && data.pages[t.pageId] && !data.pages[t.pageId].deletedAt && !!t.due && t.due<=day)
  const openTasks=dueTasks.filter(t=>!t.done)
  const next=events.filter(e=>e.start===tomorrow).sort((a,b)=>a.at-b.at)[0]
  const recent=data.recent.flatMap(id=>id!==page.id && data.pages[id] && !data.pages[id].deletedAt?[data.pages[id]]:[]).slice(0,8)
  const done=!!home.shutdown?.length && home.shutdown.every(t=>t.day===day)
  const completed=(id:Section)=>id==='shutdown'?done:id==='morning' && !!dueTasks.length && !openTasks.length
  useEffect(()=>{
    if(photos.length<2)return
    const timer=setInterval(()=>setPhoto(i=>i+1),20_000)
    return ()=>clearInterval(timer)
  },[photos.length])
  useEffect(()=>{
    const hide=(e:KeyboardEvent)=>{if(e.altKey && e.shiftKey && e.key.toLowerCase()==='p'){setScratch(true);setScrim(true)}}
    window.addEventListener('keydown',hide);return ()=>window.removeEventListener('keydown',hide)
  },[])
  async function photosFrom(selected: FileList|null) {
    if(!selected||busy)return
    setBusy(true)
    const queue=Array.from(selected).filter(file=>/image\/(jpeg|png|webp|gif)/i.test(file.type)).slice(0,32)
    const result:NonNullable<HomeProfile['photos']>=[]
    for(const file of queue)try{result.push({name:file.webkitRelativePath||file.name,data:await imageFromFile(file)})}catch{ /* skip unreadable images */ }
    if(result.length){change(h=>{h.photos=result});setPhoto(0)}
    else toast('No readable pictures in the selected folder.')
    setBusy(false)
  }
  function toggleLink(field:'hobbyPages'|'workConnections',id:string,checked:boolean):void {
    change(h=>{const list=h[field] || [];h[field]=checked?[...new Set([...list,id])]:list.filter(key=>key!==id)})
  }
  function toggleSection(section:Section):void {
    change(h=>{(h.layouts??={})[mode]=order.includes(section)?order.filter(x=>x!==section):[...order,section]})
  }
  function moveSection(section:Section,offset:number):void {
    const index=order.indexOf(section)
    if(index<0||index+offset<0||index+offset>=order.length)return
    const next=[...order]
    next.splice(index+offset,0,next.splice(index,1)[0])
    change(h=>{(h.layouts??={})[mode]=next})
  }
  function body(section:Section){
    switch(section){
      case 'panels': return grids.map(grid=><DashboardPage key={grid.id} pageId={grid.id} />)
      case 'weekend': return <div className="doc-tool-dialog">
        {mode==='off' ? hobbies.map(p=><button className="link" key={p.id} onClick={()=>openPage(p.id)}>{p.title || 'Untitled'}</button>)
          : connections.map(c=><HomeFeed key={c.id} connection={c}/>)}
      </div>
      case 'morning': return <div className="doc-tool-dialog">
        <strong>{modes[mode]}</strong>
        <span>{openTasks.length} open {openTasks.length===1?'task':'tasks'} due</span>
        {openTasks.slice(0,5).map(t=><button key={t.id} className="link" onClick={()=>openPage(t.pageId)}>{t.title}</button>)}
      </div>
      case 'photos': return <div className="doc-tool-dialog">
        {!!photos.length && <img className="home-rotation" src={photos[photo%photos.length].data} alt={photos[photo%photos.length].name}/>}
        <div className="row gap-xs wrap"><label className="btn btn-sm">{busy?'Reading pictures…':'Choose photo folder'}
          <input type="file" {...{webkitdirectory:''}} multiple accept="image/*" disabled={busy} onChange={e=>void photosFrom(e.target.files)}/>
        </label>{photos.length>1 && <Button small onClick={()=>setPhoto(i=>i+1)}>Next photo</Button>}</div>
        {!!home.photos?.length && <details><summary>Exclude individual photos</summary>{home.photos.map(p=><label className="row gap-xs" key={p.name}>
          <input type="checkbox" checked={!!home.excludedPhotos?.includes(p.name)} onChange={e=>change(h=>{const list=h.excludedPhotos || [];h.excludedPhotos=e.target.checked?[...new Set([...list,p.name])]:list.filter(name=>name!==p.name)})}/> {p.name}
        </label>)}</details>}
      </div>
      case 'shutdown': return <div className="doc-tool-dialog">
        <span>Tomorrow’s first appointment · {next?[(next.allDay?'All day':next.time),next.title].filter(Boolean).join(' '):'None scheduled'}</span>
        {home.shutdown?.map(t=><div className="row gap-xs" key={t.id}><label><input type="checkbox" checked={t.day===day} onChange={e=>change(h=>{const row=h.shutdown?.find(x=>x.id===t.id);if(row)row.day=e.target.checked?day:undefined})}/> {t.text}</label>
          <Button small title={'Remove '+t.text} onClick={()=>change(h=>{h.shutdown=h.shutdown?.filter(x=>x.id!==t.id)})}>Remove</Button></div>)}
        <form className="row gap-xs" onSubmit={e=>{e.preventDefault();if(!check.trim())return;change(h=>{(h.shutdown??=[]).push({id:uid(),text:check.trim()})});setCheck('')}}>
          <input className="input input-sm" aria-label="Shutdown task" value={check} onChange={e=>setCheck(e.target.value)}/><Button small type="submit" disabled={!check.trim()}>Add item</Button>
        </form>
      </div>
      case 'recent': return <div className="doc-tool-dialog">
        {recent.map(p=><div className="row gap-sm wrap" key={p.id}><button className="link" onClick={()=>openPage(p.id)}>{p.title || 'Untitled'}</button>
          {p.widgets?.slice(0,4).map(w=><button key={w.id} className="chip-btn" onClick={()=>{
            openPage(p.id)
            requestAnimationFrame(()=>{
              const panel=document.querySelector<HTMLElement>('[data-panel-id="'+CSS.escape(w.id)+'"]')
              if(!panel)return
              panel.tabIndex=-1
              panel.focus()
            })
          }}>{w.title || w.type}</button>)}</div>)}
      </div>
      case 'scratch': return <div className="doc-tool-dialog"><Button small onClick={()=>{if(scrim)setScrim(false);setScratch(!hideScratch)}}>{hideScratch?'Reveal private note':'Hide private note'}</Button>
        {!hideScratch && !scrim && <textarea className="input" aria-label="Private scratchpad" value={home.scratch || ''} onChange={e=>change(h=>{h.scratch=e.target.value})}/>}
      </div>
      case 'notice': return <div className="doc-tool-dialog">
        {!edit && home.notice && home.notice.until>=day && <p>{home.notice.text}</p>}
        {(edit || !home.notice || home.notice.until<day) && <>
          <label>Notice<textarea className="input" value={home.notice?.until && home.notice.until<day?'':home.notice?.text || ''} onChange={e=>change(h=>{h.notice={text:e.target.value,until:h.notice?.until && h.notice.until>=day?h.notice.until:day}})}/></label>
          <label>Expires after<input className="input" type="date" value={home.notice?.until || day} onChange={e=>change(h=>{h.notice={text:h.notice?.text || '',until:e.target.value}})}/></label>
        </>}
      </div>
      case 'memory': return <div className="doc-tool-dialog"><label>Memory date<input className="input" type="date" value={viewDay} onChange={e=>setViewDay(e.target.value)}/></label>
        <textarea className="input" aria-label="Daily memory" disabled={!viewDay} value={home.memory?.[viewDay] || ''} onChange={e=>change(h=>{(h.memory??={})[viewDay]=e.target.value})}/>
        {!!viewDay && Object.keys(home.memory || {}).filter(key=>key!==viewDay && key.slice(5)===viewDay.slice(5)).sort().reverse().map(key=><div key={key}>{key} · {home.memory![key]}</div>)}
      </div>
    }
  }
  const profile=home.reading
  return <div className={'home-hub doc-tool-dialog'+(profile?.active?' reading-'+profile.style+' font-'+profile.font:'')} aria-label="Home">
    <div className="row between wrap gap-sm"><Segmented small value={home.mode || 'automatic'} onChange={value=>change(h=>{h.mode=value})}
      options={[{value:'automatic',label:'Automatic'},{value:'school',label:'School'},{value:'work',label:'Work'},{value:'off',label:'Day off'}]}/>
      {!viewing && <Button small onClick={()=>setEdit(!edit)}>{edit?'Hide layout settings':'Layout settings'}</Button>}
    </div>
    {edit && !viewing && <details open className="lab-section"><summary>Layout for {modes[mode]}</summary>
      <div className="doc-tool-dialog"><label>Automatic weekdays<select className="input" value={home.weekdayMode || 'work'} onChange={e=>change(h=>{h.weekdayMode=e.target.value==='school'?'school':'work'})}><option value="school">School</option><option value="work">Work</option></select></label>
        <details><summary>Choose hobby pages and work feeds</summary>
          <div className="doc-tool-dialog">
            {Object.values(data.pages).filter(p=>p.id!==page.id && !p.deletedAt && !p.template && !p.rowOf).map(p=>
              <label key={p.id}><input type="checkbox" checked={!!home.hobbyPages?.includes(p.id)} onChange={e=>toggleLink('hobbyPages',p.id,e.target.checked)}/> {p.title || 'Untitled'}</label>)}
            {(data.connections || []).map(c=><label key={c.id}><input type="checkbox" checked={!!home.workConnections?.includes(c.id)} onChange={e=>toggleLink('workConnections',c.id,e.target.checked)}/> {c.name}</label>)}
          </div>
        </details>
        {sections.map(section=><div key={section} className="row gap-xs wrap"><label><input type="checkbox" checked={order.includes(section)} onChange={()=>toggleSection(section)}/> {names[section]}</label>
          {order.includes(section) && <Button small title={'Move '+names[section]+' earlier'} disabled={order.indexOf(section)===0} onClick={()=>moveSection(section,-1)}>Earlier</Button>}
        </div>)}
      </div>
    </details>}
    <details className="lab-section"><summary>Quiet reading scene</summary><div className="doc-tool-dialog">
      <label><input type="checkbox" checked={!!profile?.active} onChange={e=>change(h=>{h.reading={style:'paper',font:'serif',...h.reading,active:e.target.checked}})}/> Enable reading scene</label>
      <div className="purchase-budget"><label>Reading page<select className="input" value={profile?.page || ''} onChange={e=>change(h=>{h.reading={style:'paper',font:'serif',active:false,...h.reading,page:e.target.value}})}>
        <option value="">None</option>{Object.values(data.pages).filter(p=>p.id!==page.id && !p.deletedAt && p.type==='doc').map(p=><option key={p.id} value={p.id}>{p.title || 'Untitled'}</option>)}
      </select></label><label>Background<select className="input" value={profile?.style || 'paper'} onChange={e=>change(h=>{h.reading={font:'serif',active:false,...h.reading,style:e.target.value as 'paper'|'dark'|'soft'}})}>
        <option value="paper">Paper</option><option value="dark">Dark</option><option value="soft">Soft blue</option>
      </select></label><label>Typeface<select className="input" value={profile?.font || 'serif'} onChange={e=>change(h=>{h.reading={style:'paper',active:false,...h.reading,font:e.target.value==='serif'?'serif':'system'}})}>
        <option value="serif">Serif</option><option value="system">System</option>
      </select></label></div>
      <details><summary>Hide sections while reading</summary>{order.map(id=><label className="row gap-xs" key={id}><input type="checkbox" checked={profile?.hidden?.includes(id) || false} onChange={e=>change(h=>{
        const current:NonNullable<HomeProfile['reading']>=h.reading || {style:'paper',font:'serif',active:false}
        h.reading={...current,hidden:e.target.checked?[...current.hidden ?? [],id]:current.hidden?.filter(key=>key!==id)}
      })}/> {names[id]}</label>)}</details>
    </div></details>
    {profile?.active && reading && !reading.deletedAt && <article className="reading-body"><h2>{reading.title}</h2>{reading.blocks.filter(b=>b.text).slice(0,100).map(b=><p key={b.id}>{b.text}</p>)}</article>}
    {order.filter(id=>edit || (id!=='panels' || !!grids.length) && (id!=='weekend' || (mode==='off'?!!hobbies.length:!!connections.length))).filter(id=>!profile?.active || !profile.hidden?.includes(id)).map(id=><details className="lab-section" key={id}
      open={expanded[id] ?? !completed(id)} onToggle={e=>{if(e.currentTarget.open!==(expanded[id] ?? !completed(id)))expand(old=>({...old,[id]:e.currentTarget.open}))}}><summary>{names[id]}{completed(id)?' · Done':''}</summary>
      {body(id)}
    </details>)}
  </div>
}
