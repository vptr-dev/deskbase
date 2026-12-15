import { ListOverview, ReadingShelf, StudyReviewPanel, WorkoutSessions } from './CollectionPanels'
import { isWorkflowType } from '../lib/workflowBlocks'
import { isSystemPanel } from '../../../shared/system-controls'
import { RenameSource } from './RenameSource'
import { CalendarSources } from './CalendarSources'
import { Button, SourceSelect } from './ui'
import { sourceNameTaken, unusedName } from '../lib/pageNames'
import { useState } from 'react'
import { act, openPage, useData } from '../store'
import type { PageType, WidgetType } from '../types'
import { newPage, typeInfo } from '../lib/defaults'
import { uid } from '../lib/util'
import { ListTracker, StudyDeck, WorkoutLog } from '../pages/ListsAndStudy'
import type { AnyWidget } from './Widgets'

const types: Partial<Record<WidgetType,PageType>> = {
  tasks:'tasks',quickadd:'tasks',agenda:'tasks',week:'tasks',calendar:'calendar',deadlines:'tasks',stat:'tasks',activity:'tasks',chart:'tasks',
  goals:'goals',habits:'habits',list:'list',reading:'reading',workout:'workout',study:'study',wishlist:'wishlist',checklist:'doc',table:'doc',pageview:'doc',sections:'doc',
  database:'database',dbchart:'database',tracker:'tracker',dashboard:'dashboard',page:'doc',progress:'database'
}
export const panelUsesNamedSource = (type: WidgetType): boolean => !!types[type] || type === 'value'
export type PanelCategory = 'Page data' | 'Utilities' | 'Connections' | 'Custom workflows'
export function panelCategory(type: WidgetType, group: string): PanelCategory {
  if (group === 'Connections' || ['events', 'feed', 'github', 'mail', 'todoist'].includes(type)) return 'Connections'
  if (isWorkflowType(type)) return 'Custom workflows'
  return panelUsesNamedSource(type) ? 'Page data' : 'Utilities'
}
export function insertPanelCategory(panel: { type: WidgetType; group: string }): string {
  if (['mood-board','image'].includes(panel.type)) return 'Creativity'
  if (['goals','habits'].includes(panel.type)) return 'Goals and habits'
  if (['button','note','text'].includes(panel.type)) return 'Utilities'
  if (panelCategory(panel.type, panel.group) === 'Connections') return 'Connections'
  if (isSystemPanel(panel.type) || ['cpu','ram','disk','network','system','app-usage','gpu','battery','screen-time'].includes(panel.type)) return 'System and devices'
  if (['game-launcher','app-launcher','launcher','search','shortcuts'].includes(panel.type)) return 'Launchers and search'
  if (['text','note','panel-toggle','desktop-mode','workspaces'].includes(panel.type)) return 'Display and workspace'
  if (['clock', 'worldclock', 'timer', 'stopwatch', 'focus', 'countdown'].includes(panel.type)) return 'Clocks and timers'
  if (['list', 'checklist', 'tasks', 'week', 'calendar', 'agenda', 'quickadd'].includes(panel.type)) return 'Planning'
  if (['value', 'database', 'dbchart', 'chart', 'table', 'stat'].includes(panel.type)) return 'Data and sources'
  if (['moon','daylight','weather'].includes(panel.type)) return 'Weather and sky'
  if (['word-definition','image','quote','media'].includes(panel.type)) return 'Media and reference'
  if (isWorkflowType(panel.type)) return 'Workflow presets'
  if (panel.group === 'Track') return 'Tracking'
  if (panel.group === 'Plan') return 'Planning'
  if (panel.group === 'Work' || panel.group === 'Blocks') return 'Workspace tools'
  return 'Utilities'
}

const aggregateWidgets = new Set<WidgetType>(['week','agenda','calendar','activity','deadlines','stat','chart'])
const hasOwnDataSource = (w: AnyWidget): boolean =>
  (w.type === 'chart' && ['value', 'metric', 'focus'].includes(w.config.source)) ||
  (w.type === 'stat' && ['focusToday', 'rows'].includes(w.config.stat))
export const usesAggregateSources = (w: AnyWidget): boolean => aggregateWidgets.has(w.type) && !hasOwnDataSource(w)
function createSource(type: PageType, title: string, prepare?: (page: import('../types').Page) => void): string | undefined {
  let id: string | undefined
  act(d => {
    if (!title.trim() || sourceNameTaken(d.pages, type, title)) return
    const page = newPage(type, title.trim())
    prepare?.(page)
    d.pages[page.id] = page
    d.rootOrder.push(page.id)
    id = page.id
  })
  return id
}
export function NamedToolWidget({type,id,setId,shortcut,settings}:{type:'study'|'list'|'reading'|'workout';id?:string;setId:(id:string)=>void;shortcut?:string;settings:Record<string,any>}):JSX.Element {
  const pages=useData(d=>d.pages)
  const [name,setName]=useState('')
  const p=id?pages[id]:Object.values(pages).find(p=>p.type===type&&!p.deletedAt)
  if(p&&!p.deletedAt&&p.type===type) {
    if (settings.toolLayout==='shelf' && type==='reading') return <div className="w-scroll"><ReadingShelf key={p.id} page={p} amount={Math.min(1000,Math.max(1,Number(settings.readingStep)||10))}/></div>
    if (settings.toolLayout==='overview' && type==='list') return <div className="w-scroll"><ListOverview key={p.id} page={p} showFields={settings.listOverviewFields!==false}/></div>
    if (settings.toolLayout==='sessions' && type==='workout') return <div className="w-scroll"><WorkoutSessions key={p.id} page={p} comparison={settings.workoutComparison!==false}/></div>
    if (settings.toolLayout==='review' && type==='study') return <div className="w-scroll"><StudyReviewPanel key={p.id} page={p} showNext={settings.studyShowNext!==false}/></div>
    return <div className="w-scroll named-tool-panel" data-shortcut-position={shortcut}>
    {shortcut && shortcut !== 'hidden' && <Button small kind="ghost" className="named-tool-link" icon="external" onClick={() => openPage(p.id)}>Open {p.title || 'source page'}</Button>}
    {type==='workout'?<WorkoutLog key={p.id} page={p}/>:type==='study'?<StudyDeck key={p.id} page={p}/>:<ListTracker key={p.id} page={p}/>}
  </div>
  }
  const taken = sourceNameTaken(pages, type, name)
  const sources = Object.values(pages).filter(page => page.type === type && !page.deletedAt && !page.template && !page.rowOf)
    .sort((a,b) => a.title.localeCompare(b.title))
  const sourceLabel = typeInfo(type).name
  return <div className="named-source-recovery">
    {id && <span className="small muted">{pages[id]?.deletedAt ? 'The source page is in Trash.' : 'The source page is unavailable.'}</span>}
    {!!sources.length && <SourceSelect label="Choose an existing source" placeholder="Choose an existing source" value="" onChange={setId}
      options={sources.map(page => ({value:page.id,label:page.title || sourceLabel}))} />}
    <form className="source-create" onSubmit={e => {e.preventDefault();const created=createSource(type,name);if(created)setId(created)}}>
      <input aria-label="Source name" className="input input-sm" value={name} placeholder={'New ' + sourceLabel.toLowerCase() + ' name'} onChange={e=>setName(e.target.value)}/>
      <button className="btn btn-sm" disabled={!name.trim() || taken}>Create</button>
      {taken && <small className="source-error" role="status">This name is already in use.</small>}
    </form>
  </div>
}

export function NamedSourceFields({w,patch}:{w:AnyWidget;patch:(fn:(w:AnyWidget)=>void)=>void}):JSX.Element|null {
  const [name,setName]=useState(''),[adding,setAdding]=useState(false)
  const pages=useData(d=>d.pages)
  const [renaming, setRenaming] = useState(false)
  const c=w.config
  const taskPages:PageType[]=['tasks','board','project','calendar']
  const databaseCount=w.type==='stat'&&c.stat==='rows'
  const calendar = w.type === 'calendar'
  const type=databaseCount?'database':(w.type==='chart'&&c.source==='habits')||(w.type==='stat'&&c.stat==='habitsToday')?'habits':types[w.type]
  if (!type || (!databaseCount && hasOwnDataSource(w)) || (w.type==='progress'&&c.source!=='db')) return null
  const grouped=usesAggregateSources(w)
  const field=grouped?'sourcePageId':databaseCount||['database','dbchart','progress'].includes(w.type)?'dbId':'pageId'
  const ownPicker=grouped||['tasks','goals','habits','study','list','reading','workout'].includes(w.type)
  const allowed:PageType[]=w.type==='activity'?[...taskPages,'journal','habits','tracker']:w.type==='deadlines'?[...taskPages,'goals','database']:w.type==='week'?[...taskPages,'habits']:type==='tasks'?taskPages:[type]
  const bind=(id:string):void=>patch(x=>{if (calendar) {
    x.config.calendarSourceIds = [id]
    delete x.config.sourcePageId
    delete x.config.extraSources
    return
  }
    x.config[field]=id; if(field==='dbId'){x.config.viewId=null;x.config.by=null;x.config.prop=null}
    if(w.type==='table'){x.config.table=0;delete x.config.tableId}
    if(w.type==='tasks')delete x.config.taskViewId
  })
  const taken=sourceNameTaken(pages,type,name)
  const sources=Object.values(pages).filter(p => !p.deletedAt && !p.rowOf && !p.template && allowed.includes(p.type))
    .sort((a,b) => a.title.localeCompare(b.title))
  const selected = sources.find(p => p.id === c[field]) ?? (!c[field] && ['study','list','reading','workout','wishlist'].includes(w.type) ? sources[0] : undefined)
  return <div className="named-source">
    {calendar && <CalendarSources
      local={c.calendarSourceIds ?? ((c.sourcePageId || c.extraSources?.length) ?
        [...new Set<string>([c.sourcePageId, ...(c.extraSources ?? [])].filter(Boolean).flatMap(id => {
          const page = pages[id]
          return page?.type === 'calendar' ? [id, ...(page.view?.sourceIds ?? Object.keys(pages))] : [id]
        }))] : undefined)}
      feeds={c.calendarFeeds}
      setLocal={ids => patch(x => {
        x.config.calendarSourceIds = ids
        delete x.config.sourcePageId
        delete x.config.extraSources
      })}
      setFeeds={ids => patch(x => { x.config.calendarFeeds = ids })} />}
    {ownPicker && !calendar && <div className="source-field">
      <span>{w.type === 'tasks' ? 'Planner' : 'Source'}</span>
      <SourceSelect label={w.type === 'tasks' ? 'Planner' : 'Source'} value={c[field] ?? ''} onChange={bind} options={[
        { value: '', label: w.type === 'tasks' ? 'All planners' : grouped || ['goals','habits'].includes(w.type) ? 'All sources' : 'First ' + typeInfo(type).name.toLowerCase() },
        ...sources.map(p => ({value:p.id,label:p.title || 'Untitled',detail:sources.some(other => other.id !== p.id && other.title.trim().toLowerCase() === p.title.trim().toLowerCase())
          ? pages[p.parentId || '']?.title || typeInfo(p.type).name : undefined}))
      ]}/>
    </div>}
    {grouped && !calendar && <details><summary>Overlay more sources</summary>{Object.values(pages).filter(p=>!p.deletedAt&&!p.rowOf&&p.id!==c[field]&&allowed.includes(p.type)).map(p=><label key={p.id} className="row gap-sm"><input type="checkbox" checked={(c.extraSources??[]).includes(p.id)} onChange={e=>patch(x=>{const ids:string[]=x.config.extraSources??[];x.config.extraSources=e.target.checked?[...ids,p.id]:ids.filter(id=>id!==p.id)})}/>{p.title}</label>)}</details>}
    {selected && !selected.locked && <Button small kind="ghost" icon="edit" onClick={() => setRenaming(true)}>Rename source</Button>}
    {renaming && selected && <RenameSource key={selected.id} page={selected} onClose={() => setRenaming(false)} />}
    {adding?<form className="source-create" onSubmit={e=>{e.preventDefault();if(!name.trim() || sourceNameTaken(pages,type,name))return
      const p=newPage(type,name.trim());const metricId=uid()
      if(w.type==='table')p.blocks=[{id:uid(),type:'table',text:name.trim(),rows:[['Item','Amount'],['','']]}]
      let added=false
      act(d=>{
        if(sourceNameTaken(d.pages,type,name))return
        d.pages[p.id]=p;d.rootOrder.push(p.id)
        if(w.type==='tracker')d.metrics[metricId]={id:metricId,pageId:p.id,name:unusedName(name,Object.values(d.metrics).map(m=>m.name)),icon:'activity',unit:'',goal:null,direction:'none',color:'#468ca5',entries:[],aggregate:'sum',order:0}
        added=true
      })
      if(!added)return
      bind(p.id);if(w.type==='tracker')patch(x=>{x.config.metricId=metricId})
      setName('');setAdding(false)
    }}><input autoFocus className="input input-sm" aria-label="New source name" placeholder="Name" value={name} onChange={e=>setName(e.target.value)}/><button className="btn btn-sm" disabled={!name.trim() || taken}>Create</button><button className="btn btn-sm" type="button" onClick={()=>setAdding(false)}>Cancel</button>{taken && <small className="source-error" role="status">This name is already in use.</small>}</form>:
      <button type="button" className="link small" onClick={()=>setAdding(true)}>New named {w.type==='table'?'table':type==='tasks'?'planner':typeInfo(type).name.toLowerCase()}</button>}
  </div>
}
