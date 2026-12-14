import type { AppData, WidgetType } from '../types'
import { datedRows } from './db'
import { isWorkflowType } from './workflowBlocks'
import { isService } from '../../../shared/services'
import { isMoodBoard } from '../../../shared/mood-board'

export const categoryOrder = ['Utilities','System and devices','Launchers and search','Clocks and timers','Weather and sky',
  'Display and workspace','Creativity','Media and reference','Planning','Goals and habits','Tracking','Workspace tools','Data and sources','Connections','Workflow presets']

export function categoryRank(name:string):number {
  const index = categoryOrder.indexOf(name)
  return index < 0 ? categoryOrder.length : index
}

// Only gate new views. Existing placements remain editable for recovery.
export function desktopAvailability(data:AppData, excludeDashboard?:string) {
  const pages = Object.values(data.pages).filter(p=>!p.deletedAt && !p.template && !p.rowOf && !p.view?.desktopPanelSources && !p.view?.folder && !(p.type==='dashboard' && p.id===excludeDashboard))
  const ids = new Set(pages.map(p=>p.id))
  const kinds = new Set<string>(pages.map(p=>p.type))
  const connected = new Set<string>(data.connections.filter(c=>!c.off).map(c=>c.kind))
  const blocks = new Set<string>()
  let table=false, sections=false, checklist=false
  let dated = false
  for (const p of pages) {
    let heading=false
    const visit = (items:typeof p.blocks) => {
      for (const b of items) {
        if (p.type==='doc') {
          if (b.type==='todo') checklist=true
          if (b.type==='table' && b.rows?.length) table=true
          if (b.type==='tabs' || (['toggle','h1','h2','h3'].includes(b.type) && b.text.trim())) heading=true
          if (heading && b.type==='todo') sections=true
        }
        blocks.add(b.type)
        if (isMoodBoard(b)) blocks.add('mood-board')
        if (b.type==='todo' && !b.checked && /@\d{4}-\d\d-\d\d/.test(b.text)) dated = true
        for (const column of b.cols ?? []) visit(column)
      }
    }
    visit(p.blocks)
  }
  const planner = ['tasks','board','project'].some(key=>kinds.has(key))
  const scheduled = planner || Object.values(data.tasks).some(t=>ids.has(t.pageId) && !t.archived && !t.done && t.due)
  const due = scheduled || (kinds.has('database') && datedRows(data.pages).some(row=>ids.has(row.dbId) && !row.done))
  const agenda = due || dated || connected.has('calendar')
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
      case 'week': return scheduled || kinds.has('habits')
      case 'agenda': return agenda
      case 'deadlines': return due || data.countdowns.some(item=>item.date)
      case 'list': case 'reading': case 'study': case 'workout': case 'wishlist': case 'habits': case 'dashboard': return kinds.has(type)
      case 'goals': return kinds.has(type) || kinds.has('aims') || Object.values(data.goals).some(g=>ids.has(g.pageId))
      case 'table': return table
      case 'sections': return sections
      case 'database': case 'dbchart': return kinds.has('database')
      case 'value': case 'progress': return Object.keys(data.values).length>0
      case 'tracker': return Object.values(data.metrics).some(m=>ids.has(m.pageId))
      case 'pageview': return kinds.has('doc')
      case 'checklist': return checklist
      case 'page': case 'recent': return pages.length>0
      case 'chart': case 'stat': case 'activity': return scheduled || tracking || data.focus.length>0
      case 'panel-toggle': return data.desktop.widgets.some(w=>w.type!=='panel-toggle')
      default: return true
    }
  }
}

const requirements: Partial<Record<WidgetType,string>> = {
  tasks:'Create a task planner, project or board.', quickadd:'Create a task planner, project or board.',
  agenda:'Add a planner, dated task, checklist item or database row, or connect a calendar.',
  week:'Add a planner, habit page or scheduled task.',
  deadlines:'Add a planner, deadline, scheduled task or dated database row.',
  'mood-board':'Create a mood board on a page first.',
  value:'Create a tracked value in Values.', progress:'Create a tracked value in Values.',
  database:'Create a database on a page.', dbchart:'Create a database on a page.',
  checklist:'Add a to-do to a page.', table:'Add a table to a page.',
  sections:'Add a heading, toggle or tab with a to-do below it.',
  pageview:'Create a document page.', page:'Create a page.', recent:'Create a page.',
  tracker:'Add a measurement to a tracker.', 'panel-toggle':'Add another desktop panel first.',
  chart:'Add tasks, tracking data or a focus session.', stat:'Add tasks, tracking data or a focus session.',
  activity:'Add tasks, tracking data or a focus session.',
  dashboard:'Create a separate dashboard.', list:'Create a custom list on a page.',
  reading:'Create a reading list.', workout:'Create a workout log.', study:'Create a study deck.',
  wishlist:'Create a wishlist.', habits:'Create a habits page.', goals:'Create a goals page.'
}

// Search can explain a missing choice without mixing disabled cards into the catalog.
export function missingPanelHint(items: readonly {type:WidgetType; name:string}[], eligible:(type:WidgetType)=>boolean, query:string):string {
  const normalize = (text:string) => text.toLowerCase().replace(/[^a-z0-9]/g,'')
  const term = normalize(query)
  if (term.length < 2) return ''
  const item = items.find(w => requirements[w.type] && !eligible(w.type) &&
    (normalize(w.name).includes(term) || normalize(w.type)===term))
  return item ? item.name + ' — ' + requirements[item.type] : ''
}
