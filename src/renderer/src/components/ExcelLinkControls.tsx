import {useEffect,useState} from 'react'
import { act } from '../store'
import { isDesktop,api } from '../lib/api'
import { uid } from '../lib/util'
import { Button } from './ui'

type Link={id:string;file:string}
type Workbook=NonNullable<Awaited<ReturnType<typeof api.excel.read>>>
const pending=new Map<string,Promise<number>>()
const revisions=new Map<string,string>()

function refresh(dbId:string,link:Link,force=false):Promise<number> {
  const previous=pending.get(link.id)
  if(previous)return previous
  const work=(async()=>{
    const workbook=await api.excel.read(link.file,force?undefined:revisions.get(link.id))
    if(!workbook)return 0
    const added=applyWorkbook(dbId,link,workbook)
    if(added<0)throw Error('Refresh paused. Open the linked database and unlock it to refresh.')
    revisions.set(link.id,workbook.revision)
    return added
  })().finally(()=>pending.delete(link.id))
  pending.set(link.id,work)
  return work
}

function applyWorkbook(dbId:string,link:Link,{values}:Workbook):number {
  const [header,...rows]=values
  const names=header?.map(cell=>cell.trim())??[]
  const keys=rows.map(row=>row[0]?.trim()??'')
  if(!names.length||names.some(name=>!name)||new Set(names.map(name=>name.toLowerCase())).size!==names.length)
    throw Error('The first row must contain distinct column names.')
  if(keys.some(key=>!key)||new Set(keys).size!==keys.length)
    throw Error('The first column must contain a unique, stable key for each row.')
  let count=-1
  act(data=>{
    const page=data.pages[dbId]
    if(!page?.db||page.deletedAt||page.locked||page.view?.excelLink?.id!==link.id)return
    count=0
    const db=page.db
    const props=names.slice(1).map(name=>{
      const existing=db.props.find(prop=>prop.type==='text'&&prop.name===name)
      if(existing)return existing.id
      const id=uid();db.props.push({id,type:'text',name});return id
    })
    const own=Object.values(data.pages).filter(row=>row.rowOf===dbId)
    const sources=new Map(own.filter(row=>row.view?.excelSource===link.id).map(row=>[row.view?.excelKey,row]))
    let order=own.reduce((max,row)=>Math.max(max,row.rowOrder??row.createdAt),-1)+1
    const now=Date.now()
    for(const [index,cells] of rows.entries()){
      const key=keys[index]
      const values=Object.fromEntries(props.map((prop,i)=>[prop,cells[i+1]??'']))
      const prior=sources.get(key)
      if(prior){
        if(prior.deletedAt)continue
        if(prior.title!==key||Object.entries(values).some(([id,value])=>prior.props?.[id]!==value)){
          prior.title=key;prior.props={...prior.props,...values};prior.updatedAt=now;count++
        }
      }else{
        const id=uid()
        data.pages[id]={id,type:'doc',title:key,parentId:null,icon:'',children:[],blocks:[],createdAt:now,updatedAt:now,
          rowOf:dbId,rowOrder:order++,props:values,view:{excelSource:link.id,excelKey:key}}
        count++
      }
    }
    if(count)page.updatedAt=now
  },{history:false})
  return count
}

export function ExcelLinkControls({dbId,link,enabled}:{dbId:string;link?:Link;enabled:boolean}):JSX.Element|null {
  const [busy,setBusy]=useState(false)
  const [status,setStatus]=useState('')
  function update(next?:Link):void {
    act(data=>{const page=data.pages[dbId];if(page?.db&&!page.locked&&!page.deletedAt){page.view??={};page.view.excelLink=next}})
  }
  useEffect(()=>{
    if(!enabled||!link||!isDesktop)return
    let active=true
    function tick():void {
      void refresh(dbId,link!).then(count=>{if(active)setStatus(count?count+' rows refreshed':'Up to date')})
        .catch(error=>{if(active)setStatus(error instanceof Error?error.message:'Could not refresh workbook')})
    }
    tick()
    const timer=setInterval(tick,15000)
    return ()=>{active=false;clearInterval(timer)}
  },[dbId,enabled,link])
  if(!isDesktop||!enabled)return null
  return <details className="excel-link">
    <summary>{link?'Linked Excel workbook':'Link Excel workbook'}</summary>
    <p className="muted small">Uses the first worksheet. Its first column is a unique row key. Deskbase reads saved changes while this database is open. Rows removed from Excel stay in Deskbase.</p>
    {link?<div className="row gap-xs wrap">
      <span className="small ellipsis" title={link.file}>{link.file.split(/[\\/]/).at(-1)}</span>
      <Button small disabled={busy} onClick={async()=>{
        setBusy(true)
        try{const count=await refresh(dbId,link,true);setStatus(count?count+' rows refreshed':'Up to date')}
        catch(error){setStatus(error instanceof Error?error.message:'Could not refresh workbook')}
        finally{setBusy(false)}
      }}>Refresh now</Button>
      <Button small kind="ghost" onClick={()=>{update();revisions.delete(link.id);setStatus('Workbook disconnected')}}>Disconnect</Button>
    </div>:<Button small disabled={busy} onClick={async()=>{
      setBusy(true)
      try{const file=await api.excel.choose();if(file){update({id:uid(),file});setStatus('Reading workbook…')}}
      catch{setStatus('Could not open the file picker')}
      finally{setBusy(false)}
    }}>Choose workbook</Button>}
    {status&&<small role="status">{status}</small>}
  </details>
}

