import { useState } from 'react'
import type { AppData, WidgetType } from '../types'
import { getData } from '../store'
import { isMoodBoard, boardTitle } from '../../../shared/mood-board'
import { pagePath } from '../lib/widgetSources'
import { groupsOf } from './PanelKit'
import { flatBlocks } from './Widgets'
import { CatalogBrowser } from './CatalogBrowser'
import { Modal } from './ui'

type Config = Record<string, unknown>
type Choice = { name:string; detail?:string; config:Config }

// Creation stays one click when there is only one possible source.
export function sourceChoices(type:WidgetType, data:AppData, exclude?:string):Choice[] {
  if (type==='value' || type==='progress') return Object.values(data.values).map(v=>({name:v.name,config:{valueId:v.id}}))
  if (!['tasks','quickadd','mood-board','dashboard','database','dbchart','pageview','page','checklist','sections','table','tracker','list','reading','study','workout','wishlist','goals','habits'].includes(type)) return []
  const pages=Object.values(data.pages).filter(p=>!p.deletedAt && !p.template && !p.rowOf && !p.view?.folder && !p.view?.desktopPanelSources && p.id!==exclude)
  if (type==='mood-board') return pages.flatMap(page=>flatBlocks(page.blocks).filter(isMoodBoard).map(block=>({
    name:boardTitle(block),detail:pagePath(data.pages,page.id),config:{pageId:page.id,blockId:block.id}
  })))
  if (type==='tracker') {
    const live=new Set(pages.map(p=>p.id))
    return Object.values(data.metrics).filter(m=>live.has(m.pageId)).map(m=>({name:m.name,detail:pagePath(data.pages,m.pageId),config:{metricId:m.id}}))
  }
  return pages.filter(p=>{
    switch(type){
      case 'quickadd': case 'tasks': return ['tasks','project','board'].includes(p.type)
      case 'database': case 'dbchart': return p.type==='database'
      case 'pageview': return p.type==='doc'
      case 'page': return true
      case 'checklist': return p.type==='doc' && flatBlocks(p.blocks).some(b=>b.type==='todo')
      case 'sections': return p.type==='doc' && groupsOf(flatBlocks(p.blocks)).length>0
      case 'table': return p.type==='doc' && flatBlocks(p.blocks).some(b=>b.type==='table' && b.rows?.length)
      case 'list': case 'reading': case 'study': case 'workout': case 'wishlist': case 'dashboard': case 'goals': case 'habits': return p.type===type
      default: return false
    }
  }).map(p=>({
    name:p.title || 'Untitled', detail:p.parentId ? pagePath(data.pages,p.parentId) : undefined,
    config:type==='dbchart' ? {dbId:p.id, by:(p.db?.props.find(prop=>prop.type==='status') ?? p.db?.props.find(prop=>prop.type==='select'))?.id ?? null}
      : type==='database' ? {dbId:p.id} : {pageId:p.id}
  }))
}

export function useSourceChoice() {
  const [pending,setPending]=useState<{choices:Choice[]; apply:(config:Config)=>void} | null>(null)
  const request=(type:WidgetType,apply:(config:Config)=>void,exclude?:string):void=>{
    const choices=sourceChoices(type,getData(),exclude)
    if (choices.length<2) apply(choices[0]?.config ?? {})
    else setPending({choices,apply})
  }
  const dialog=pending && <Modal title="Choose a source" width={540} onClose={()=>setPending(null)} className="source-choice-dialog">
    <CatalogBrowser groups={['Sources']} focusSearch searchLabel="Find a source" empty="No matching sources."
      items={pending.choices.map((item,index)=>({id:String(index),group:'Sources',icon:'link',label:item.name,description:item.detail,
        choose:()=>{setPending(null);pending.apply(item.config)}}))}/>
  </Modal>
  return {request,dialog}
}
