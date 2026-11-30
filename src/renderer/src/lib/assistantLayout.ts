import { isDesktopLauncher } from '../../../shared/desktop-launcher'
import { availablePageTitle } from './pageNames'
import type { AiAction, AssistantPanelEdit } from '../../../shared/ai-core'
import { WIDGETS, widgetDef } from '../components/Widgets'
import { initialConfig } from '../pages/DashboardPage'
import { act, getData, updatePage } from '../store'
import type { AppData, ButtonAction, Page, PageType, Widget, WidgetType } from '../types'
import { buttonTargets } from '../components/ButtonActions'
import { newView, VIEW_TYPES } from './db'
import { newPage, PAGE_TYPES } from './defaults'
import { uid } from './util'

function namedPage(d:AppData, name:unknown):Page|undefined {
  if(typeof name!=='string' || !name.trim())return undefined
  const exact=Object.hasOwn(d.pages,name)?d.pages[name]:undefined
  if(exact && !exact.deletedAt && !exact.template)return exact
  const matches=Object.values(d.pages).filter(p=>!p.deletedAt&&!p.template&&p.title.trim().toLowerCase()===name.trim().toLowerCase())
  return matches.length===1?matches[0]:undefined
}
const bounded=(value:unknown,base:number,low:number,high:number):number=>
  typeof value==='number' && Number.isFinite(value)?Math.max(low,Math.min(high,Math.round(value))):base

function configure(data:AppData, type:WidgetType, panel:AssistantPanelEdit, prior:Record<string,any>|undefined, exclude:string):Record<string,any>|null {
  const config = {...(prior || initialConfig(type,data,exclude))}
  if(panel.source){
    const source=namedPage(data,panel.source)
    if(type==='tracker'){
      const metric=Object.values(data.metrics).find(m=>m.id===panel.source || m.pageId===source?.id || m.name.toLowerCase()===panel.source!.toLowerCase())
      if(!metric)return null
      config.metricId=metric.id
    } else if(type==='value' || type==='progress'){
      const value=Object.values(data.values).find(v=>v.id===panel.source || v.name.toLowerCase()===panel.source!.toLowerCase())
      if(!value)return null
      config.valueId=value.id
    } else {
      if(!source || source.id===exclude)return null
      if(['database','dbchart','table'].includes(type)){
        if(source.type!=='database')return null
        config.dbId=source.id
      } else if(['tasks','agenda','week','calendar','habits'].includes(type)){
        if(!['tasks','board','project','calendar','habits'].includes(source.type))return null
        config.sourcePageId=source.id
        config.pageId=source.id
      } else {
        const expectsType=['study','reading','wishlist','workout','list','dashboard'].includes(type)
        if(expectsType && source.type!==type)return null
        config.pageId=source.id
      }
    }
  }
  if(panel.config?.count!=null)config.count=bounded(panel.config.count,8,1,100)
  if(type==='timer' && panel.config?.minutes!=null)config.minutes=bounded(panel.config.minutes,25,1,1440)
  if(typeof panel.config?.filter==='string' && panel.config.filter.length<=80)config.filter=panel.config.filter
  if(typeof panel.config?.mode==='string' && panel.config.mode.length<=40)config.mode=panel.config.mode
  if(['text','heading','note'].includes(type) && typeof panel.config?.text==='string')config.text=panel.config.text.slice(0,8000)
  return config
}

function collision(w:Widget, other:Widget):boolean {
  return w.x<other.x+other.w && w.x+w.w>other.x && w.y<other.y+other.h && w.y+w.h>other.y
}

function panelGrid(page:Page,data:AppData):Page|undefined {
  if(page.type==='dashboard')return page
  return page.children.map(id=>data.pages[id]).find(p=>p?.type==='dashboard'&&!p.deletedAt&&page.blocks.some(b=>b.type==='tool'&&b.ref===p.id))
}

export function assistantPageDetails(p:Page,d:AppData):string {
  const widgets=panelGrid(p,d)?.widgets || []
  const details=widgets.length?['Panels with editable ids:',...widgets.slice(0,40).map(w=>'- ['+w.id+'] '+(w.title || w.type)+' ('+w.type+' at '+w.x+','+w.y+')')]:[]
  if(p.db)details.push('Views: '+p.db.views.map(view=>view.name+' ['+view.id+']').join(', '),
    'Properties: '+p.db.props.map(prop=>prop.name+' ('+prop.type+')').join(', '))
  if(p.type==='doc')details.push('Editable text blocks:',...Array.from(buttonTargets(p.blocks)).filter(b=>b.text).slice(0,30).map(b=>'- ['+b.id+'] '+b.text.slice(0,90)))
  return details.length?'\n'+details.join('\n'):''
}

export function editAssistantView(a:Extract<AiAction,{type:'edit_view'}>):boolean {
  const page=namedPage(getData(),a.page)
  if(!page?.db || page.locked)return false
  const db=page.db
  const matches=db.views.filter(v=>v.id===a.view || v.name===a.view)
  const existing=matches.length===1?matches[0]:undefined
  const kind=VIEW_TYPES.find(v=>v.type===a.kind)?.type
  if((a.view ? !existing : !kind) || (a.kind && !kind))return false
  const group=a.groupBy ? db.props.find(p=>(p.name===a.groupBy || p.id===a.groupBy) && ['status','select'].includes(p.type)):null
  const date=a.date ? db.props.find(p=>(p.name===a.date || p.id===a.date) && p.type==='date'):null
  if(a.groupBy && !group || a.date && !date)return false
  const view={...(existing || newView(kind!,db))}
  if(kind)view.type=kind
  if(typeof a.name==='string' && a.name.trim())view.name=a.name.trim().slice(0,100)
  if(group)view.groupBy=group.id
  if(date)view.dateProp=date.id
  updatePage(page.id,p=>{
    if(existing)p.db!.views=p.db!.views.map(v=>v.id===existing.id?view:v)
    else p.db!.views.push(view)
  })
  return true
}

export function editAssistantBlock(a:Extract<AiAction,{type:'edit_block'}>):boolean {
  const page=namedPage(getData(),a.page)
  if(!page || page.type!=='doc' || page.locked || typeof a.text!=='string')return false
  const editable=['p','h1','h2','h3','bullet','number','quote','todo','toggle','toggle-h1','toggle-h2','toggle-h3','callout','code']
  if(!Array.from(buttonTargets(page.blocks)).some(b=>b.id===a.id && editable.includes(b.type)))return false
  updatePage(page.id,p=>{
    const target=Array.from(buttonTargets(p.blocks)).find(b=>b.id===a.id)
    if(target)target.text=a.text.slice(0,16000)
  })
  return true
}

export function editAssistantRoutine(a:Extract<AiAction,{type:'set_routine'}>):boolean {
  const data=getData()
  const page=namedPage(data,a.page)
  if(!page || page.locked || !Array.isArray(a.steps) || !a.steps.length || a.steps.length>12)return false
  const steps:ButtonAction[]=[]
  for(const item of a.steps){
    if(!item || !['task','addValue','setValue','toggle','page'].includes(item.kind))return false
    const source=namedPage(data,item.page)
    const step:ButtonAction={kind:item.kind,target:''}
    if(item.when && ['weekday','weekend','travel'].includes(item.when))step.when=item.when
    if(item.kind==='task'){
      if(!source || source.locked || !['tasks','board','project'].includes(source.type) || typeof item.title!=='string' || !item.title.trim())return false
      step.pageId=source.id
      step.title=item.title.trim().slice(0,180)
    }else if(item.kind==='page'){
      if(!source)return false
      step.target=source.id
    }else if(item.kind==='toggle'){
      if(!source || source.locked || !Array.from(buttonTargets(source.blocks)).some(b=>b.id===item.target && b.type.startsWith('toggle')))return false
      step.pageId=source.id
      step.target=item.target!
    }else{
      const values=Object.values(data.values).filter(v=>v.id===item.target || v.name===item.target)
      if(values.length!==1)return false
      step.target=values[0].id
      if(typeof item.amount==='number' && Number.isFinite(item.amount))step.amount=item.amount
    }
    steps.push(step)
  }
  const action={...steps[0],then:steps.slice(1)}
  const label=typeof a.title==='string' && a.title.trim()?a.title.trim().slice(0,100):'Run routine'
  const grid=panelGrid(page,data)
  if(a.panel){
    if(!grid || grid.locked)return false
    const panel=grid.widgets?.find(w=>w.id===a.panel)
    if(!panel || !['timer','button'].includes(panel.type) || panel.type==='timer' && steps.some(s=>s.kind==='page'))return false
    updatePage(grid.id,p=>{
      const w=p.widgets!.find(w=>w.id===panel.id)!
      if(w.type==='timer')w.config.onFinish=action
      else{w.config.action=action;w.config.label=label}
    })
    return true
  }
  if(!editAssistantLayout({type:'edit_layout',page:page.id,panels:[{kind:'button',title:label}]}))return false
  const current=getData()
  const target=panelGrid(current.pages[page.id],current)!
  updatePage(target.id,p=>{const w=p.widgets!.at(-1)!;w.config={...w.config,action,label}})
  return true
}

export function editAssistantLayout(action:Extract<AiAction,{type:'edit_layout'}>):boolean {
  if(typeof action.page!=='string' || !action.page.trim() || !Array.isArray(action.panels) || action.panels.length<1 || action.panels.length>35)return false
  const data=getData()
  const target=namedPage(data,action.page)
  if(!target && (!action.create || Object.values(data.pages).some(p=>!p.deletedAt && p.title.toLowerCase()===action.page.trim().toLowerCase())))return false
  if(target && (target.locked || !['doc','dashboard','homehub'].includes(target.type)))return false
  const doc=target && (target.type==='doc' || target.type==='homehub')?target:undefined
  const existing=doc
    ? panelGrid(doc,data)
    : target
  if(existing?.locked)return false
  const grid=existing || newPage('dashboard',doc?doc.title+' panels':action.page.trim().slice(0,120),doc?.id ?? null)
  const columns=bounded(grid.view?.cols,12,1,24)
  const widgets=(grid.widgets || []).map(w=>({...w,config:{...w.config}}))
  for (const edit of action.panels) {
    if(!edit || typeof edit!=='object')return false
    const op=edit.action || 'add'
    if(!['add','configure','move','remove'].includes(op))return false
    const at=typeof edit.id==='string'?widgets.findIndex(w=>w.id===edit.id):-1
    const old=widgets[at]
    if(op!=='add' && !old)return false
    if(op==='remove'){widgets.splice(at,1);continue}
    const type=old?.type ?? WIDGETS.find(w=>w.type===edit.kind)?.type
    if(!type || isDesktopLauncher(type))return false
    const config=configure(data,type,edit,old?.config,grid.id)
    if(!config)return false
    if(doc && config.pageId===doc.id)return false
    const def=widgetDef(type)
    const w=bounded(edit.width,Math.min(columns,old?.w ?? def.w),1,columns)
    const h=bounded(edit.height,old?.h ?? def.h,1,40)
    const others=widgets.filter((_,i)=>i!==at || op==='add')
    const bottom=Math.max(0,...others.map(w=>w.y+w.h))
    const next:Widget={
      id:op==='add'?uid():old.id,type,config,
      x:bounded(edit.x,Math.min(old?.x || 0,columns-w),0,columns-w),
      y:bounded(edit.y,op==='add'?bottom:old.y,0,10000),w,h,
      title:typeof edit.title==='string'?edit.title.trim().slice(0,120):old?.title,
      style:edit.appearance?{...old?.style,padding:edit.appearance==='compact'?6:14}:old?.style
    }
    if(others.some(w=>collision(next,w)))next.y=bottom
    if(op==='add')widgets.push(next)
    else widgets[at]=next
  }
  act(d=>{
    if(!existing){
      d.pages[grid.id]=grid
      if(doc){
        const page=d.pages[doc.id]
        page.children.push(grid.id)
        if(page.home?.layouts){
          for(const layout of Object.values(page.home.layouts))if(layout && !layout.includes('panels'))layout.push('panels')
        }
        page.blocks.push({id:uid(),type:'tool',ref:grid.id,text:''})
      } else d.rootOrder.push(grid.id)
    }
    d.pages[grid.id].widgets=widgets
    d.pages[grid.id].updatedAt=Date.now()
  })
  return true
}

export function insertAssistantTool(action:Extract<AiAction,{type:'add_tool'}>):boolean {
  const data=getData()
  const doc=namedPage(data,action.page)
  const kind=PAGE_TYPES.find(x=>x.type===action.kind)?.type as PageType|undefined
  if(!doc || doc.type!=='doc' || doc.locked || !kind || kind==='doc')return false
  const link=namedPage(data,action.source)
  if(action.source && (!link || link.type!==kind))return false
  const source=link || newPage(kind,typeof action.title==='string'?action.title.trim().slice(0,120)||undefined:undefined,doc.id)
  act(d=>{
    const page=d.pages[doc.id]
    if(!link){source.title=availablePageTitle(d.pages,source);d.pages[source.id]=source;page.children.push(source.id)}
    const last=page.blocks.at(-1)
    const block={id:uid(),type:kind==='database'?'database' as const:'tool' as const,ref:source.id,text:''}
    page.blocks.splice(last?.type==='p'&&!last.text?page.blocks.length-1:page.blocks.length,0,block)
    page.updatedAt=Date.now()
  })
  return true
}
