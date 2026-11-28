import { useMemo, useState } from 'react'
import { updatePage, toast } from '../store'
import type { MediaQueueData, MediaQueueItem, Page } from '../types'
import { api } from '../lib/api'
import { emptyQueue, saveMedia, timestampUrl, webAddress } from '../lib/mediaQueue'
import { today, uid } from '../lib/util'
import { Button } from '../components/ui'

const monthAgo=()=>Date.now()-30*86400_000
const min=(seconds?:number)=>seconds==null?'Unknown duration':Math.ceil(seconds/60)+' min'
function transcriptLines(text:string){
  const stamp=/^\s*(?:(\d{1,3}):)?(\d{1,2}):(\d{2})(?:[.,]\d+)?\s+(.+)/
  const lines=text.split(/\r?\n/)
  const result:{seconds:number;text:string}[]=[]
  for(let i=0;i<lines.length;i++){
    const match=lines[i].match(stamp)
    if(!match)continue
    const seconds=Number(match[1] || 0)*3600+Number(match[2])*60+Number(match[3])
    if(match[4].startsWith('-->')){
      const cue:string[]=[]
      while(i+1<lines.length && lines[i+1].trim() && !stamp.test(lines[i+1]))cue.push(lines[++i].trim())
      if(cue.length)result.push({seconds,text:cue.join(' ').replace(/<[^>]*>/g,'')})
    } else result.push({seconds,text:match[4]})
  }
  return result
}
export function visibleMedia(data:MediaQueueData,older=false):MediaQueueItem[]{
  const words=(data.spoilerWords || '').toLowerCase().split(/[,\n]/).map(w=>w.trim()).filter(Boolean)
  const hide=!!data.spoilerUntil && data.spoilerUntil>=today()
  return data.entries.filter(e=>(!older || (!e.watched && e.savedAt<=monthAgo())) && (!hide || !words.some(w=>e.title.toLowerCase().includes(w))))
}
export function MediaQueuePage({page,compact=false}:{page:Page;compact?:boolean}){
  const data=page.mediaQueue || emptyQueue()
  const [url,setUrl]=useState('')
  const [title,setTitle]=useState('')
  const [older,setOlder]=useState(false)
  const [limit,setLimit]=useState('')
  const [planned,setPlanned]=useState<string[]|null>(null)
  const [editing,setEditing]=useState('')
  const [note,setNote]=useState('')
  const [at,setAt]=useState('')
  const [query,setQuery]=useState('')
  const change=(fn:(d:MediaQueueData)=>void)=>updatePage(page.id,p=>fn(p.mediaQueue??=emptyQueue()))
  const patch=(id:string,fields:Partial<MediaQueueItem>)=>change(d=>{const item=d.entries.find(e=>e.id===id);if(item)Object.assign(item,fields)})
  const view=visibleMedia(data,older)
  const seen=new Map<string,number>()
  const backlog=view.filter(item=>{
    if(!data.podcastLimit || item.topic.toLowerCase()!=='podcast')return true
    const source=item.source || 'Podcasts'
    const n=seen.get(source) || 0
    if(n>=data.podcastLimit)return false
    seen.set(source,n+1);return true
  })
  const items=planned?planned.flatMap(id=>backlog.find(e=>e.id===id) || []):backlog
  const active=items.find(item=>item.id===editing)
  const transcript=useMemo(()=>active?.transcript ? transcriptLines(active.transcript):[],[active?.transcript])
  const open=(item:MediaQueueItem,seconds=item.resume || 0)=>void api.openExternal(timestampUrl(item.url,seconds)).catch(()=>toast('Could not open link.'))
  return <section className="media-queue doc-tool-dialog">
    <form className="row gap-xs wrap" onSubmit={e=>{
      e.preventDefault()
      const address=webAddress(url)
      if(!address)return
      saveMedia({url:address,title:title.trim()||new URL(address).hostname,source:'',topic:''},page.id);setUrl('');setTitle('')
    }}>
      <input className="input input-sm" type="url" aria-label="Media link" placeholder="Video, episode or article link" value={url} onChange={e=>setUrl(e.target.value)}/>
      <input className="input input-sm" aria-label="Media title" placeholder="Title" value={title} onChange={e=>setTitle(e.target.value)}/>
      <Button small type="submit" disabled={!webAddress(url)}>Save link</Button>
    </form>
    <details><summary>Queue options</summary><div className="doc-tool-dialog">
      <label>Hide spoiler keywords<textarea className="input" value={data.spoilerWords || ''} placeholder="Comma-separated keywords" onChange={e=>change(d=>{d.spoilerWords=e.target.value})}/></label>
      <label>Hide spoilers through<input className="input" type="date" value={data.spoilerUntil || ''} onChange={e=>change(d=>{d.spoilerUntil=e.target.value})}/></label>
      <label>Podcast episodes per show<input className="input input-sm" type="number" min="1" max="100" placeholder="Unlimited" value={data.podcastLimit ?? ''} onChange={e=>change(d=>{d.podcastLimit=e.target.value?Math.max(1,Math.min(100,Math.round(+e.target.value||1))):undefined})}/></label>
      <div className="row gap-xs wrap"><label><input type="checkbox" checked={older} onChange={e=>{setOlder(e.target.checked);setPlanned(null)}}/> Unwatched for 30 days</label>
        <label>Available minutes<input className="input input-sm w-80" type="number" min="1" value={limit} onChange={e=>setLimit(e.target.value)}/></label>
        <Button small disabled={!(Number(limit)>0)} onClick={()=>{
          let seconds=Number(limit)*60
          const picked=[]
          for(const item of backlog){
            if(item.watched || !item.duration)continue
            const remaining=Math.max(1,item.duration-(item.resume || 0))
            if(remaining<=seconds){picked.push(item.id);seconds-=remaining}
          }
          setPlanned(picked)
        }}>Build timed queue</Button>{planned && <Button small onClick={()=>setPlanned(null)}>Clear timed queue</Button>}</div>
      <Button small disabled={!items.length} onClick={()=>void api.exportFile(items.map(e=>e.title+'\n'+timestampUrl(e.url,e.resume || 0)+'\n'+(e.notes || []).map(n=>n.at+'s · '+n.text).join('\n')).join('\n\n'),'media-queue.txt').catch(()=>toast('Could not save queue.'))}>Export ordered queue</Button>
    </div></details>
    {!compact && planned && !items.length && <p className="small muted">No unwatched entries with a known duration fit that interval.</p>}
    {items.map(item=><details key={item.id} className="lab-section" onToggle={e=>{if(e.currentTarget.open){setEditing(item.id);setNote('');setAt('');setQuery('')}}}>
      <summary>{item.title} · {min(item.duration)}{item.watched?' · Watched':''}</summary>
      <div className="doc-tool-dialog">
        <div className="row gap-sm wrap">
          <Button small onClick={()=>open(item)}>{item.resume?'Resume at '+item.resume+'s':'Open link'}</Button>
          <label><input type="checkbox" checked={!!item.watched} onChange={e=>patch(item.id,{watched:e.target.checked})}/> Watched or read</label>
        </div>
        <div className="purchase-budget">
          <label>Source or podcast show<input className="input" value={item.source} onChange={e=>patch(item.id,{source:e.target.value})}/></label>
          <label>Topic<input className="input" placeholder="Podcast, Study, Projects…" value={item.topic} onChange={e=>patch(item.id,{topic:e.target.value})}/></label>
          <label>Duration (minutes)<input className="input" type="number" min="0" step="any" value={item.duration==null?'':item.duration/60} onChange={e=>patch(item.id,{duration:e.target.value?Math.max(0,Math.round(Number(e.target.value)*60)):undefined})}/></label>
          <label>Resume at (seconds)<input className="input" type="number" min="0" value={item.resume ?? ''} onChange={e=>patch(item.id,{resume:e.target.value?Math.max(0,Math.round(Number(e.target.value))):undefined})}/></label>
        </div>
        <div className="row gap-xs wrap"><input className="input input-sm w-80" type="number" aria-label="Note timestamp in seconds" min="0" value={editing===item.id?at:''} onFocus={()=>setEditing(item.id)} onChange={e=>setAt(e.target.value)}/>
          <input className="input input-sm" aria-label="Timestamped note" value={editing===item.id?note:''} onFocus={()=>setEditing(item.id)} onChange={e=>setNote(e.target.value)}/>
          <Button small disabled={editing!==item.id||!note.trim()||+at<0} onClick={()=>{patch(item.id,{notes:[...item.notes ?? [],{id:uid(),at:Math.round(+at || 0),text:note.trim()}]});setNote('');setAt('')}}>Add note</Button></div>
        {(item.notes || []).map(n=><button className="link" key={n.id} onClick={()=>open(item,n.at)}>{n.at}s · {n.text}</button>)}
        <details><summary>Local transcript</summary>
          <label>Transcript text file<input type="file" accept=".txt,.vtt,.srt,text/plain" onChange={async e=>{
            const file=e.target.files?.[0]
            if(!file)return
            if(file.size>200000){toast('Choose a transcript smaller than 200 KB.');return}
            try{patch(item.id,{transcript:await file.text()})}catch{toast('Could not read transcript.')}
          }}/></label>
          {item.transcript && <><input className="input input-sm" type="search" aria-label="Search transcript" onFocus={()=>setEditing(item.id)} value={editing===item.id?query:''} onChange={e=>setQuery(e.target.value)}/>
            {editing===item.id && query.trim() && <div className="media-transcript-results">
              {transcript.filter(line=>line.text.toLowerCase().includes(query.toLowerCase())).slice(0,50).map((line,i)=><button className="menu-item" key={i} onClick={()=>open(item,line.seconds)}>{line.seconds}s · {line.text}</button>)}
              {!transcript.length && <pre>{item.transcript.split(/\r?\n/).filter(line=>line.toLowerCase().includes(query.toLowerCase())).slice(0,50).join('\n')}</pre>}
            </div>}</>}
        </details>
        <Button small onClick={()=>{change(d=>{d.entries=d.entries.filter(e=>e.id!==item.id)});toast('Removed from queue',{undo:true})}}>Remove from queue</Button>
      </div>
    </details>)}
  </section>
}
