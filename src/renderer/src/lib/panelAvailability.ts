import type { AppData, WidgetType } from '../types'
import { isWorkflowType } from './workflowBlocks'
import { isService } from '../../../shared/services'
import { isMoodBoard } from '../../../shared/mood-board'

export const categoryOrder = ['Utilities','System and devices','Launchers and search','Clocks and timers','Weather and sky',
  'Display and workspace','Creativity','Media and reference','Planning','Goals and habits','Tracking','Workspace tools','Data and sources','Connections','Workflow presets']

export function categoryRank(name:string):number {
  const index = categoryOrder.indexOf(name)
  return index < 0 ? categoryOrder.length : index
}

// Eligibility applies to new standalone panels only. Existing placements and
// linked page panels must remain available for editing and recovery.
export function desktopAvailability(data:AppData) {
  const pages = Object.values(data.pages).filter(p=>!p.deletedAt && !p.template && !p.rowOf && !p.view?.desktopPanelSources)
  const ids = new Set(pages.map(p=>p.id))
  const kinds = new Set<string>(pages.map(p=>p.type))
  const connected = new Set<string>(data.connections.filter(c=>!c.off).map(c=>c.kind))
  const blocks = new Set<string>()
  const placed = new Set<string>()
  let table=false, sections=false
  let dated = false
  for (const p of pages) {
    for (const w of p.widgets ?? []) placed.add(w.type)
    let heading=false
    const visit = (items:typeof p.blocks) => {
      for (const b of items) {
        if (p.type==='doc') {
          if (b.type==='table' && b.rows?.length) table=true
          if (['toggle','h1','h2','h3','tabs'].includes(b.type)) heading=true
          if (heading && b.type==='todo') sections=true
        }
        blocks.add(b.type)
        if (b.type === 'panel' && b.panelType) placed.add(b.panelType)
        if (isMoodBoard(b)) blocks.add('mood-board')
        if (b.type==='todo' && /@\d{4}-\d\d-\d\d/.test(b.text)) dated = true
        for (const column of b.cols ?? []) visit(column)
      }
    }
    visit(p.blocks)
  }
  const planner = ['tasks','board','project'].some(key=>kinds.has(key))
  const agenda = planner || dated || connected.has('calendar') || Object.values(data.tasks).some(t=>ids.has(t.pageId) && !t.archived && t.due)
  const tracking = ['habits','goals','aims','tracker'].some(key=>kinds.has(key)) || Object.keys(data.values).length>0
  return (type:WidgetType):boolean => {
    if (isWorkflowType(type)) return false
    if (type==='quickadd' || type==='tasks') return planner
    if (type==='mood-board') return blocks.has(type)
    if (isService(type)) return connected.has(type) || (type==='youtube' && kinds.has('mediaqueue'))
    switch(type) {
      case 'feed': return connected.has('rss')
      case 'events': return connected.has('calendar')
      case 'mail': case 'github': case 'todoist': return connected.has(type)
      case 'week': case 'agenda': case 'deadlines': return agenda || placed.has(type)
      case 'list': case 'reading': case 'study': case 'workout': case 'wishlist': case 'habits': case 'dashboard': return kinds.has(type)
      case 'goals': return kinds.has(type) || kinds.has('aims') || Object.values(data.goals).some(g=>ids.has(g.pageId))
      case 'table': return table
      case 'sections': return sections
      case 'database': case 'dbchart': return kinds.has('database')
      case 'value': case 'progress': return Object.keys(data.values).length>0
      case 'tracker': return Object.values(data.metrics).some(m=>ids.has(m.pageId))
      case 'pageview': case 'checklist': return kinds.has('doc')
      case 'page': case 'recent': return pages.length>0
      case 'chart': case 'stat': case 'activity': return agenda || tracking || placed.has(type)
      case 'panel-toggle': return data.desktop.widgets.some(w=>w.type!=='panel-toggle')
      default: return true
    }
  }
}
