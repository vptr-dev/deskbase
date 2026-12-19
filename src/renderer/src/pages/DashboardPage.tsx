import { useSourceChoice } from '../components/PanelSourceChoice'
import { connectionGroup } from '../lib/pickerConnections'
import { resizePanel, type ResizeEdge } from '../../../shared/desktop-grid'
import { PanelResizeEdges } from '../components/PanelResizeEdges'
import { BulkPanelAppearance, PanelBulkTools } from '../components/PanelBulkTools'
import { copiedPanelConfig, copyPanels, usePanelClipboard, type PanelCopy } from '../lib/panelClipboard'
import { requiresWindowsPanel } from '../../../shared/page-panel-sources'
import { panelLayout } from '../../../shared/panel-layout'
import { categoryRank, desktopAvailability, missingPanelHint } from '../lib/panelAvailability'
import { isWorkflowType, workflowFields } from '../lib/workflowBlocks'
import { CatalogTagLabels, usePanelTags } from '../components/CatalogTagEditor'
import { panelFamily } from '../../../shared/panel-families'
import { confirmAction } from '../lib/confirmation'
import { insertPanelCategory } from '../components/NamedSources'
import { WidgetActionHost } from '../components/WidgetActionHost'
import { PanelBody } from '../components/PanelBody'
import { useEffect, useMemo, useRef, useState } from 'react'
import { act, toast, updatePage, useData, openView } from '../store'
import type { Widget, WidgetStyle, WidgetType } from '../types'
import { groupsOf } from '../components/PanelKit'
import { type AnyWidget, flatBlocks, WIDGETS, WidgetBody, widgetDef, widgetTitle } from '../components/Widgets'
import { Field, PanelAppearanceFields, PanelSettingsTabs, TitleField, WidgetConfigFields } from '../components/WidgetConfig'
import { Button, Modal, Segmented, useDoc } from '../components/ui'
import { Icon } from '../components/Icon'
import { isDesktop } from '../lib/api'
import { uid } from '../lib/util'
import { fullStyle, surfaceMaterial, widgetClass, widgetVars } from '../lib/widgetStyle'
import { addDesktopWidget } from '../lib/desktop'
import { canEditPanelSource, canonicalPanelSource, editLinkedPanel, linkedPanel, linkedPanelConfig, openPanelSource, panelSources, patchPanelPresentation, type WidgetSource } from '../lib/widgetSources'
import { PanelSourcePicker } from '../components/PanelSourcePicker'

const overlap = (a: Widget, b: Widget): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** Push widgets that overlap the moved one further down until nothing overlaps. */
function settle(list: Widget[], movedId: string): void {
  const moved = list.find((w) => w.id === movedId)
  if (!moved) return
  const queue = [moved]
  for (let guard = 0; queue.length && guard < 500; guard++) {
    const a = queue.shift()!
    for (const b of list) {
      if (b !== a && b !== moved && overlap(a, b)) { b.y = a.y + a.h; queue.push(b) }
    }
  }
}

function freeSpot(list: Widget[], w: number, h: number, cols: number): { x: number; y: number } {
  for (let y = 0; y < 200; y++) {
    for (let x = 0; x + w <= cols; x++) {
      const probe = { id: '', type: 'note' as WidgetType, x, y, w, h, config: {} }
      if (!list.some((o) => overlap(o, probe))) return { x, y }
    }
  }
  return { x: 0, y: Math.max(0, ...list.map((o) => o.y + o.h)) }
}

const patchWidget = (pageId: string, id: string, fn: (w: Widget) => void, key?: string): void =>
  act((d) => { const w = d.pages[pageId]?.widgets?.find((x) => x.id === id); if (w) fn(w) }, { key })

function reflowPanels(widgets: Widget[], columns: number): void {
  const placed: Widget[] = []
  for (const widget of [...widgets].sort((a, b) => a.y - b.y || a.x - b.x)) {
    widget.w = Math.min(widget.w, columns)
    widget.x = Math.min(widget.x, columns - widget.w)
    if (placed.some(other => overlap(widget, other))) Object.assign(widget, freeSpot(placed, widget.w, widget.h, columns))
    placed.push(widget)
  }
}

function closeDashboardGaps(pageId: string): void {
  let moved = false
  act(data=>{
    const page = data.pages[pageId]
    if (!page?.widgets || page.locked || page.deletedAt) return
    const bottom: number[] = []
    for (const panel of [...page.widgets].sort((a,b)=>a.y-b.y || a.x-b.x)) {
      let y = 0
      for (let x=panel.x; x<panel.x+panel.w; x++) y = Math.max(y,bottom[x] ?? 0)
      if (panel.y !== y) { panel.y = y; moved = true }
      for (let x=panel.x; x<panel.x+panel.w; x++) bottom[x] = y+panel.h
    }
  })
  if (moved) toast('Gaps closed',{undo:true})
  else toast('Panels are already aligned to the top')
}

/** Widget picker grouped by kind. Used by dashboards and the desktop. */
function WidgetGallery({ pageId, onPick, selectedType }: { pageId:string; onPick: (type: WidgetType) => void; selectedType?: WidgetType }): JSX.Element {
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState('All')
  const { tagsFor, matches, tagProps, controls } = usePanelTags(WIDGETS)
  const term = query.trim().toLowerCase()
  const [services, showServices] = useState(false)
  const data = useData(d => d)
  const eligible = useMemo(() => desktopAvailability(data, pageId), [data, pageId])
  const catalog = WIDGETS.filter(w => (insertPanelCategory(w)==='Connections')===services &&
    (services || isWorkflowType(w.type) || eligible(w.type)))
  const groupFor = (w: typeof WIDGETS[number]) => services ? connectionGroup(w.type, eligible) : insertPanelCategory(w)
  const categories=[...new Set(catalog.map(groupFor))].sort((a,b)=>categoryRank(a)-categoryRank(b))
  const available=catalog.filter(w=>{
    const text=[w.type,w.name,w.desc,insertPanelCategory(w),panelFamily(w.type,false)?.name,...tagsFor(w.type)].join(' ').toLowerCase()
    return (scope==='All'||scope===groupFor(w)) && matches(w.type) &&
      term.split(/\s+/).every(word=>text.includes(word))
  }).sort((a,b)=>a.name.localeCompare(b.name))
  return <div className="widget-gallery-groups">
    <div className="picker-tabs">{['Panels','Connections'].map((name,index)=><button key={name} aria-pressed={services===!!index} onClick={()=>{ showServices(!!index);setScope('All');setQuery('') }}>{name}</button>)}</div>
    <div className="row gap-sm widget-gallery-search">
      <input className="input grow" type="search" aria-label="Find a panel" placeholder="Find a panel" value={query} onChange={e=>setQuery(e.target.value)}/>
    </div>
    <div className="row gap-sm wrap gallery-scope">
      <select className="input input-sm" aria-label="Category" value={scope} onChange={e=>setScope(e.target.value)}>
        <option value="All">All categories</option>{categories.map(name=><option key={name}>{name}</option>)}
      </select>
      {controls}
    </div>
    {!available.length && <p className="muted">{(!services && missingPanelHint(WIDGETS,eligible,query)) || 'No matching panels.'}</p>}
    {categories.map(name=>{
      const group=available.filter(w=>groupFor(w)===name)
      return group.length>0 && <section className="picker-section" key={name}>
        <h3 className="section-label">{name}</h3>
        <div className="widget-gallery">{group.map(w=><button key={w.type} {...tagProps(w)} className="widget-pick glass" aria-pressed={selectedType===w.type} onClick={()=>name==='Not connected' ? openView('@connections') : onPick(w.type)}>
          <span className="widget-pick-icon"><Icon name={w.icon} size={17}/></span>
          <span className="strong">{w.name}</span><span className="muted small">{w.desc}{requiresWindowsPanel(w.type)?' · Windows':''}</span>
          {!!tagsFor(w.type).length && <CatalogTagLabels tags={tagsFor(w.type)} />}
        </button>)}</div>
      </section>
    })}
  </div>
}

/** Sensible first settings for a new widget of a type. */
export function initialConfig(type: WidgetType, d: import('../types').AppData, exclude?: string): Record<string, any> {
  const def = widgetDef(type)
  const config: Record<string, any> = { ...(def.config ?? {}) }
  const live = Object.values(d.pages).filter((x) => !x.deletedAt && !x.rowOf && !x.template && !x.view?.desktopPanelSources && !x.view?.folder && x.id !== exclude)
  if (isWorkflowType(type)) config.fields = workflowFields(type)
  if (type === 'tasks' || type === 'quickadd') config.pageId = (live.find(p => p.type === 'tasks') ?? live.find(p=>['board','project'].includes(p.type)))?.id
  if (type==='mood-board') {
    const board=panelSources(d,()=> '').find(item=>item.type===type && item.source.block)
    if (board) { config.pageId=board.source.page; config.blockId=board.source.id }
  }
  if (type==='page') config.pageId=live[0]?.id
  if (type==='sections') config.pageId=live.find(p=>p.type==='doc' && groupsOf(flatBlocks(p.blocks)).length)?.id
  if (type==='table') config.pageId=live.find(p=>p.type==='doc' && flatBlocks(p.blocks).some(b=>b.type==='table' && b.rows?.length))?.id
  if (type === 'tasks') config.filter = 'all'
  if (type === 'reading' || type === 'workout' || type === 'wishlist' || type === 'study' || type === 'list') config.pageId = live.find(p => p.type === type)?.id
  if (type === 'tracker') config.metricId = Object.values(d.metrics).find(m => live.some(p => p.id === m.pageId))?.id
  if (type === 'value' || type === 'progress') config.valueId = Object.values(d.values).sort((a, b) => a.order - b.order)[0]?.id ?? null
  if (type === 'database') config.dbId = live.find((x) => x.type === 'database')?.id ?? null
  if (type === 'dbchart') { const db = live.find((x) => x.type === 'database'); config.dbId = db?.id ?? null; config.by = (db?.db?.props.find((p) => p.type === 'status') ?? db?.db?.props.find((p) => p.type === 'select'))?.id ?? null }
  if (type === 'dashboard') config.pageId = live.find((x) => x.type === 'dashboard')?.id ?? null
  if (type === 'pageview' || type === 'checklist') {
    const withTodos = live.filter((x) => x.type === 'doc' && flatBlocks(x.blocks).some((b) => b.type === 'todo'))
    config.pageId = (withTodos.find((x) => x.source) ?? withTodos[0] ?? live.find((x) => x.type === 'doc'))?.id ?? null
  }
  return config
}

export function addDashboardPanel(pageId: string, source: WidgetSource): boolean {
  let added = false
  act(data => {
    const page = data.pages[pageId]
    const origin = canonicalPanelSource(data,source)
    const panel = origin && linkedPanel(data,origin)
    if (!page || page.type!=='dashboard' || page.locked || page.deletedAt || !origin || !panel || (origin.pageView && origin.page===pageId)) return
    const cols = page.view?.cols ?? 12
    const width = Math.min(widgetDef(panel.type).w,cols)
    const height = widgetDef(panel.type).h
    const items = page.widgets ??= []
    items.push({id:uid(),type:panel.type,w:width,h:height,...freeSpot(items,width,height,cols),config:{panelLink:origin}})
    added = true
  })
  return added
}

function AddWidgetDialog({ pageId, onClose }: { pageId: string; onClose: () => void }): JSX.Element {
  const cols = useData(d => d.pages[pageId]?.view?.cols ?? 12)
  const d = useData(data => data)
  const [draft, setDraft] = useState<Widget | null>(null)
  const [linking,setLinking] = useState(false)
  const [tab, setTab] = useState<'content'|'layout'|'style'>('content')
  const previewStyle = fullStyle(DASH_STYLE,draft?.style,surfaceMaterial(d.settings.look,false))
  const previewTitle = draft && widgetTitle(draft,d)
  const previewLayout = panelLayout(draft?.config.panelLayout)
  const makeDraft = (type: WidgetType): Widget => {
    const def = widgetDef(type)
    return {id:uid(),type,x:0,y:0,w:Math.min(def.w,cols),h:def.h,config:initialConfig(type,d,pageId),style:{}}
  }
  const add = (widget: Widget): void => {
    act(data => {
      const page = data.pages[pageId]
      if (!page || page.locked || page.deletedAt) return
      const widgets = page.widgets ??= []
      const columns = page.view?.cols ?? 12
      const width = Math.min(columns,widget.w)
      widgets.push({...widget,w:width,...freeSpot(widgets,width,widget.h,columns)})
    })
    onClose()
  }
  const sourceChoice=useSourceChoice()
  const pick = (type:WidgetType):void => sourceChoice.request(type,config=>{
    const next = makeDraft(type)
    Object.assign(next.config,config)
    setDraft(next)
    setTab('content')
  },pageId)
  const patch = (fn:(widget:AnyWidget)=>void):void => setDraft(current => {
    if (!current) return null
    const next = structuredClone(current)
    fn(next)
    return next
  })
  return (
    <Modal onClose={onClose} width={1060} className="panel-settings" title="Add a panel">
      {sourceChoice.dialog}
      <div className="panel-add-link"><Button small kind="ghost" icon="link" onClick={()=>setLinking(true)}>Link an existing panel</Button></div>
      <div className="modal-body dashboard-panel-picker">
        <WidgetGallery pageId={pageId} onPick={pick} selectedType={draft?.type}/>
        <aside className="dashboard-panel-setup">
          {draft ? <>
            <strong>{widgetDef(draft.type).name}</strong>
            <div key={draft.type} className="panel-picker-preview resize-preview-box" aria-label="Resizable panel preview" style={{'--preview-width':'360px','--preview-height':'190px'} as React.CSSProperties}>
              <div className="resize-preview-body" ref={node=>{if(node)node.inert=true}}>
              <div className={`widget wt-${draft.type} ${widgetClass(previewStyle)}`} data-theme={previewStyle.theme === 'auto' ? undefined : previewStyle.theme} style={widgetVars(previewStyle)}>
                {previewTitle && previewStyle.header && previewLayout.title !== 'hidden' && <div className="widget-head" data-position={previewLayout.title} data-align={previewLayout.titleAlign}><span className="widget-title ellipsis">{previewTitle}</span></div>}
                <PanelBody config={draft.config}><WidgetBody w={draft} preview setConfig={()=>{}}/></PanelBody>
              </div>
              </div>
            </div>
            <PanelSettingsTabs value={tab} onChange={setTab}/>
            {tab==='layout' && <DashboardPanelSize panel={draft} columns={cols} save={(key,value)=>setDraft(current=>current && {...current,[key]:value})}/>}
            {tab==='style' ? <PanelAppearanceFields style={fullStyle(DASH_STYLE,draft.style)} inherit={draft.style}
              set={value=>setDraft(current=>current && {...current,style:{...current.style,...value}})}/>
              : <WidgetConfigFields key={draft.id} section={tab} w={draft} selfPageId={pageId} set={(key,value) => patch(x => { x.config[key]=value })} patch={patch}/>}
          </> : <p className="muted">Choose a panel to preview it here.</p>}
        </aside>
      </div>
      {draft && <div className="modal-foot"><div className="spacer"/>
        <Button kind="primary" onClick={() => add(draft)}>Add panel</Button></div>}
      {linking && <PanelSourcePicker initialOpen onDismiss={()=>setLinking(false)}
        options={panelSources(d,panel=>widgetTitle(panel,d) || widgetDef(panel.type).name)
          .filter(choice=>!(choice.source.page===pageId && choice.source.pageView))}
        choose={choice=>{if(addDashboardPanel(pageId,choice.source))onClose()}}/>}
    </Modal>
  )
}

function DashboardPanelSize({panel,columns,save}: {panel:Widget;columns:number;save:(key:'w'|'h',size:number)=>void}):JSX.Element {
  return <div className="form-grid panel-form">{(['w','h'] as const).map(key=>{
    const label = key==='w' ? 'Width in columns' : 'Height in rows'
    const max = key==='w' ? columns : Math.max(panel.h,50)
    return <Field key={key} label={label}><input className="input" type="number" min={1} max={max} aria-label={label} key={panel.id+':'+panel[key]} defaultValue={panel[key]}
      onKeyDown={event=>{
        if (event.key==='Escape') {event.stopPropagation();event.currentTarget.value=String(panel[key]);event.currentTarget.blur()}
        if (event.key==='Enter') event.currentTarget.blur()
      }}
      onBlur={event=>{
        const value = event.currentTarget.valueAsNumber
        const size = Number.isFinite(value) ? Math.max(1,Math.min(max,Math.round(value))) : panel[key]
        event.currentTarget.value=String(size)
        if (size!==panel[key]) save(key,size)
      }}/></Field>
  })}</div>
}

function WidgetSettings({ pageId, w, onClose }: { pageId: string; w: Widget; onClose: () => void }): JSX.Element {
  const [showPreview,setShowPreview]=useState(false)
  const data = useData(d=>d)
  const [tab, setTab] = useState<'content' | 'layout' | 'style'>('content')
  const [choosing,chooseSource] = useState(false)
  const link = w.config.panelLink as WidgetSource | undefined
  const source = link && linkedPanel(data,link)
  const rendering = source ? { ...w, ...source, title:w.title ?? source.title, config:linkedPanelConfig(source,w) } : w
  const patch = (fn: (x: AnyWidget & { style?: Partial<WidgetStyle> }) => void, key?: string): void => patchWidget(pageId, w.id, fn as (x: Widget) => void, key)
  const st = fullStyle({ ...DASH_STYLE,...source?.style }, w.style, 'auto')
  const editFields = (recipe:(panel:AnyWidget)=>void):void => {
    if (!link) { patch(recipe); return }
    if (!source) return
    const edit = (config:Widget['config']):void => {
      const draft = {...rendering,config}
      recipe(draft)
      if (draft.config!==config) {
        for (const key of Object.keys(config)) if (!Object.hasOwn(draft.config,key)) delete config[key]
        Object.assign(config,draft.config)
      }
    }
    if (tab==='layout') patch(placement=>patchPanelPresentation(source.config,placement.config,edit))
    else if (canonicalPanelSource(data,link)?.pageView) {
      patch(placement=>{
        const config = {...source.config,...placement.config.sourceView}
        edit(config)
        placement.config.sourceView=Object.fromEntries(Object.entries(config).filter(([key,value])=>
          !['pageId','dbId','calendarSourceIds'].includes(key) && JSON.stringify(value)!==JSON.stringify(source.config[key])))
      })
    } else act(d=>editLinkedPanel(d,link,edit))
  }
  const pageView = !!(link && canonicalPanelSource(data,link)?.pageView)
  const canEdit = !link || !!source && (tab==='layout' || pageView || canEditPanelSource(data,link))
  return (
    <Modal onClose={onClose} width={860} title={widgetDef(rendering.type).name + ' settings'} className="panel-settings">
      <div className="modal-body">
        <PanelSettingsTabs value={tab} onChange={setTab} />
        {tab==='layout'&&<Button small kind="ghost" expanded={showPreview} onClick={()=>setShowPreview(value=>!value)}>{showPreview?'Hide preview':'Show resizable preview'}</Button>}
        {tab==='layout'&&showPreview&&<div className="panel-picker-preview resize-preview-box" aria-label="Resizable panel preview" style={{'--preview-width':'360px','--preview-height':'190px'} as React.CSSProperties}>
          <div className="resize-preview-body" ref={node=>{if(node)node.inert=true}}><div className={`widget wt-${rendering.type} ${widgetClass(st)}`} style={widgetVars(st)}>
            <PanelBody config={rendering.config}><WidgetBody w={rendering} preview setConfig={()=>{}}/></PanelBody>
          </div></div>
        </div>}
        {tab !== 'style' ? <>
          {tab === 'content' && <TitleField w={w} setTitle={(t) => patch((x) => { x.title = t }, 'wtitle:' + w.id)} />}
          {tab==='content' && link && <div className="panel-link-card">
            <span>{!source ? 'Linked source unavailable' : pageView ? 'Linked page · Content options apply here' : 'Linked panel · Content edits sync to all placements'}</span>
            <div className="row wrap gap-xs">
              {source && <Button small kind="ghost" icon="external" onClick={()=>openPanelSource(canonicalPanelSource(data,link) ?? link)}>Open original</Button>}
              <Button small icon="link" onClick={()=>chooseSource(true)}>Change source</Button>
            </div>
          </div>}
          {!canEdit && source && <p className="muted small">The source page is locked. Layout and appearance can be changed here.</p>}
          {canEdit && <WidgetConfigFields w={tab==='content' && source && !pageView ? source : rendering} section={tab} fixedSource={pageView}
            selfPageId={pageId} set={(key,value)=>editFields(panel=>{panel.config[key]=value})} patch={editFields}/>}
          {tab==='layout' && link && w.config.presentation && <Button small kind="ghost" onClick={()=>patch(panel=>{delete panel.config.presentation})}>Use source layout</Button>}
          {tab==='layout' && <DashboardPanelSize panel={w} columns={data.pages[pageId]?.view?.cols ?? 12}
            save={(key,size)=>placePanel(pageId,w.id,(panel,cols)=>({...panel,[key]:size,x:key==='w'?Math.min(panel.x,cols-size):panel.x}))}/>}
        </> : (
          <PanelAppearanceFields style={st} inherit={w.style} set={(p) => patch((x) => { x.style = { ...(x.style ?? {}), ...p } }, 'wstyle:' + w.id)} />
        )}
      </div>
      {choosing && <PanelSourcePicker initialOpen onDismiss={()=>chooseSource(false)} source={link}
        options={panelSources(data,panel=>widgetTitle(panel,data) || widgetDef(panel.type).name).filter(choice=>{
          const origin=canonicalPanelSource(data,choice.source)
          return origin && !(origin.page===pageId && (origin.pageView || origin.id===w.id))
        })}
        choose={choice=>{
          const origin=canonicalPanelSource(data,choice.source)
          if (origin) patch(panel=>{panel.type=choice.type;panel.config={panelLink:origin}})
        }}/>}
      <div className="modal-foot">
        <Button kind="ghost" icon="trash" onClick={() => removeDashboardPanel(pageId, w.id, onClose)}>Remove</Button>
        {isDesktop && !link && !isWorkflowType(w.type) && <Button kind="ghost" icon="monitor" onClick={() => { void addDesktopWidget(w.type, { config: { deskLink: { page: pageId, id: w.id } } }); onClose() }}>Link to desktop</Button>}
        {tab === 'style' && Object.keys(w.style ?? {}).length > 0 && <Button kind="ghost" onClick={() => patch((x) => { x.style = {} })}>Reset style</Button>}
        <div className="spacer" />
        <Button kind="primary" onClick={onClose}>Done</Button>
      </div>
    </Modal>
  )
}

function removeDashboardPanel(pageId: string, id: string, done?: () => void): void {
  confirmAction({
    title: 'Remove dashboard panel?',
    message: 'This removes the panel and its custom settings from this dashboard.',
    action: 'Remove panel',
    confirm: () => {
      act(d => {
        const page = d.pages[pageId]
        if (page?.widgets && !page.locked) page.widgets = page.widgets.filter(x => x.id !== id)
      })
      done?.()
      toast('Panel removed', { undo: true })
    }
  })
}

/** Dashboard cards default to in-app glass. */
const DASH_STYLE: Partial<WidgetStyle> = { material: 'auto', opacity: 60, radius: 20, padding: 14, header: true }
type GridPosition = Pick<Widget, 'x' | 'y' | 'w' | 'h'>
type GridGesture = 'move' | ResizeEdge

function dashboardPosition(w: GridPosition, mode: GridGesture, dx: number, dy: number, cols: number): GridPosition {
  if (mode === 'move') return { w:w.w, h:w.h, x: Math.max(0, Math.min(cols - w.w, w.x + dx)), y: Math.max(0, w.y + dy) }
  const rect = resizePanel({ x:w.x, y:w.y, width:w.w, height:w.h },
    mode.includes('w') ? Math.max(-w.x, dx) : Math.min(cols - w.x - w.w, dx),
    mode.includes('n') ? Math.max(-w.y, dy) : dy, mode, 1, 1)
  return { x:rect.x, y:rect.y, w:rect.width, h:rect.height }
}

function placePanel(pageId: string, id: string, geometry: (panel: Widget, columns: number) => GridPosition): void {
  act(data => {
    const page = data.pages[pageId]
    if (!page || page.locked || page.deletedAt) return
    const list = page.widgets
    const panel = list?.find(w => w.id === id)
    if (!list || !panel) return
    const position = geometry(panel, page.view?.cols ?? 12)
    if (panel.x === position.x && panel.y === position.y && panel.w === position.w && panel.h === position.h) return
    Object.assign(panel, {x:position.x, y:position.y, w:position.w, h:position.h})
    settle(list,id)
  })
}

/** The widget grid. `bare` hides editing chrome (desktop widget window). */
export function DashboardGrid({ pageId, bare, layoutReadOnly }: { pageId: string; bare?: boolean; layoutReadOnly?: boolean }): JSX.Element {
  const page = useData((d) => d.pages[pageId])
  const d = useData((x) => x)
  // A dashboard pinned to the desktop follows the panels' surface, inside the app the app's.
  const auto = surfaceMaterial(d.settings.look, useDoc() !== document)
  const editing = !bare && !layoutReadOnly && !page?.locked
  const cols: number = page?.view?.cols ?? 12
  const rowH: number = page?.view?.rowH ?? 76
  const gap = page?.view?.dashboardGap ?? 12
  const gridRef = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; w: number; h: number } | null>(null)
  const cancelDrag = useRef<(() => void) | null>(null)
  useEffect(() => () => cancelDrag.current?.(), [pageId, editing])
  const [settingsFor, setSettingsFor] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [bulkIds,setBulkIds] = useState<string[] | null>(null)
  const [bulkAppearance,setBulkAppearance] = useState(false)
  const clipboard = usePanelClipboard(state=>state.panels)
  useListen(id => { if (editing) setSettingsFor(id) })
  useEffect(() => {
    if (!editing) { setAdding(false); setSettingsFor(null) }
    setBulkIds(null); setBulkAppearance(false)
  }, [editing,pageId])
  if (!page) return <div />
  const widgets = page.widgets ?? []
  const picked = (bulkIds ?? []).flatMap(id=>widgets.find(widget=>widget.id===id) ?? [])
  const reference = picked[0]
  const selectPanel = (id:string):void=>setBulkIds(ids=>ids?.includes(id) ? ids.filter(value=>value!==id) : [...ids ?? [],id])
  const styleOf = (panel:Widget):WidgetStyle=>fullStyle({ ...DASH_STYLE,...(panel.config.panelLink && linkedPanel(d,panel.config.panelLink)?.style) },panel.style,auto)
  const copyOf = (panel:Widget):PanelCopy=>({type:panel.type,title:panel.title,config:panel.config,style:styleOf(panel),w:panel.w,h:panel.h,desktop:false})
  const paste = ():void=>{
    let count = 0
    act(data=>{
      const target = data.pages[pageId]
      if (!target || target.locked || target.deletedAt) return
      const items = target.widgets ??= []
      const columns = target.view?.cols ?? 12
      for (const panel of clipboard) {
        const config = copiedPanelConfig(panel,false)
        const link = config.panelLink as WidgetSource | undefined
        const source = link && linkedPanel(data,link)
        if (link?.pageView && link.page===pageId || (source?.type ?? panel.type)==='dashboard' && (source?.config ?? config).pageId===pageId) continue
        const def = widgetDef(panel.type)
        const w = Math.max(1,Math.min(columns,panel.desktop ? def.w : panel.w))
        const h = Math.max(1,panel.desktop ? def.h : panel.h)
        items.push({id:uid(),type:panel.type,title:panel.title,config,style:{...panel.style},w,h,...freeSpot(items,w,h,columns)})
        count++
      }
    })
    if (count===clipboard.length) toast(`${count} ${count===1 ? 'panel' : 'panels'} pasted`,{undo:true})
    else if (count) toast(`Pasted ${count} of ${clipboard.length} panels`,{undo:true})
    else toast('A dashboard cannot contain a copy of itself.')
  }
  const editBulk = (mode:'size'|'left'|'style',style?:Partial<WidgetStyle>):void=>{
    if (!editing || !reference || picked.length<2) return
    const ids = new Set(picked.map(panel=>panel.id))
    act(data=>{
      const page = data.pages[pageId]
      if (!page?.widgets || page.locked || page.deletedAt) return
      const columns = page.view?.cols ?? 12
      const ordered = [...page.widgets].sort((a,b)=>a.y-b.y || a.x-b.x)
      const anchor = Math.min(reference.x,columns-Math.max(...picked.map(panel=>panel.w)))
      const placed:Widget[] = []
      for (const panel of ordered) {
        if (ids.has(panel.id)) {
          if (mode==='style') panel.style={...panel.style,...style}
          if (mode==='size') {panel.w=Math.min(columns,reference.w);panel.h=reference.h;panel.x=Math.min(panel.x,columns-panel.w)}
          if (mode==='left') panel.x = Math.max(0,anchor)
        }
        if (mode!=='style') {
          let other = placed.find(candidate=>overlap(panel,candidate))
          while (other) {panel.y=other.y+other.h;other=placed.find(candidate=>overlap(panel,candidate))}
          placed.push(panel)
        }
      }
    })
    toast(`${ids.size} panels updated`,{undo:true})
  }

  const startDrag = (e: React.PointerEvent, w: Widget, mode: GridGesture): void => {
    if (e.button !== 0 || !e.isPrimary) return
    e.preventDefault()
    e.stopPropagation()
    if (mode==='move' && (bulkIds || e.shiftKey || e.ctrlKey || e.metaKey)) {selectPanel(w.id);return}
    const grid = gridRef.current
    if (!grid) return
    cancelDrag.current?.()
    const handle = e.currentTarget as HTMLElement
    const win = handle.ownerDocument.defaultView ?? window
    const pointer = e.pointerId
    try { handle.setPointerCapture(pointer) } catch { /* Window listeners also handle pointer release. */ }
    const cellW = (grid.clientWidth - gap * (cols - 1)) / cols + gap
    const cellH = rowH + gap
    const sx = e.clientX
    const sy = e.clientY
    let cur = { id: w.id, x: w.x, y: w.y, w: w.w, h: w.h }
    const move = (ev: PointerEvent): void => {
      if (ev.pointerId !== pointer) return
      const dx = Math.round((ev.clientX - sx) / cellW)
      const dy = Math.round((ev.clientY - sy) / cellH)
      cur = { id:w.id, ...dashboardPosition(w, mode, dx, dy, cols) }
      setDrag(cur)
    }
    const cancel = (): void => {
      win.removeEventListener('pointermove', move)
      win.removeEventListener('pointerup', up)
      win.removeEventListener('pointercancel', interrupted)
      win.removeEventListener('blur', cancel)
      win.removeEventListener('keydown', escape)
      handle.removeEventListener('lostpointercapture', interrupted)
      if (handle.hasPointerCapture(pointer)) handle.releasePointerCapture(pointer)
      cancelDrag.current = null
      setDrag(null)
    }
    const interrupted = (ev: PointerEvent): void => { if (ev.pointerId === pointer) cancel() }
    const escape = (ev: KeyboardEvent): void => { if (ev.key === 'Escape') cancel() }
    const up = (ev: PointerEvent): void => {
      if (ev.pointerId !== pointer) return
      cancel()
      if (cur.x === w.x && cur.y === w.y && cur.w === w.w && cur.h === w.h) return
      placePanel(pageId, w.id, () => cur)
    }
    cancelDrag.current = cancel
    setDrag(cur)
    win.addEventListener('pointermove', move)
    win.addEventListener('pointerup', up)
    win.addEventListener('pointercancel', interrupted)
    win.addEventListener('blur', cancel)
    win.addEventListener('keydown', escape)
    handle.addEventListener('lostpointercapture', interrupted)
  }

  const rows = Math.max(1, ...widgets.map((w) => (drag?.id === w.id ? drag.y + drag.h : w.y + w.h))) + (editing ? 2 : 0)
  const settingsWidget = widgets.find((w) => w.id === settingsFor)
  return (
    <div className={`dash ${editing ? 'editing' : ''} ${bare ? 'bare' : ''}`} onKeyDown={event=>{
      const target = event.target as HTMLElement
      if (!editing || event.defaultPrevented || !event.currentTarget.contains(target) || target.closest('input, select, textarea, [contenteditable]') || !(event.ctrlKey || event.metaKey)) return
      const panel = widgets.find(item=>item.id===target.closest<HTMLElement>('[data-panel-id]')?.dataset.panelId)
      if(event.key.toLowerCase()==='c' && (picked.length || panel)) {event.preventDefault();copyPanels((picked.length ? picked : [panel!]).map(copyOf))}
      if(event.key.toLowerCase()==='v' && clipboard.length) {event.preventDefault();paste()}
    }}>
      {editing && (
        <div className="dash-toolbar">
            <Button small kind="primary" icon="plus" onClick={() => setAdding(true)}>Add panel</Button>
            <details className="dashboard-layout-options">
            <summary><Icon name="sliders-horizontal" size={15}/> Layout</summary>
            <div className="dashboard-layout-fields">
            <span className="muted small">Columns</span>
            <Segmented small value={cols} onChange={(v) => updatePage(pageId, (p) => { p.view = { ...(p.view ?? {}), cols: v }; reflowPanels(p.widgets ?? [], v) })} options={[8, 12, 16, 20, 24].map((n) => ({ value: n, label: String(n) }))} />
            <label className="muted small" htmlFor={`dashboard-row-${pageId}`}>Row height</label>
            <input id={'dashboard-row-' + pageId} type="range" min={48} max={120} value={rowH} onChange={(e) => updatePage(pageId, (p) => { p.view = { ...(p.view ?? {}), rowH: Number(e.target.value) } }, 'rowh:' + pageId)} />
            <label className="row gap-xs small">Spacing
              <select className="input input-sm" value={gap} onChange={e => updatePage(pageId, p => { (p.view ??= {}).dashboardGap = Number(e.target.value) })}>
                <option value={6}>Compact</option><option value={12}>Regular</option><option value={20}>Spacious</option>
              </select>
            </label>
            {widgets.length > 0 && <Button small icon="arrow-up" onClick={()=>closeDashboardGaps(pageId)}>Close gaps</Button>}
            </div>
            </details>
        </div>
      )}
      {editing && <PanelBulkTools selecting={bulkIds!==null} count={picked.length} canPaste={!!clipboard.length}
        onToggle={()=>setBulkIds(ids=>ids ? null : [])} onAll={()=>setBulkIds(widgets.map(panel=>panel.id))} onClear={()=>setBulkIds([])}
        onCopy={()=>copyPanels(picked.map(copyOf))} onPaste={paste} actions={[
          {label:'Edit appearance',icon:'palette',onClick:()=>setBulkAppearance(true)},
          {label:'Match first panel’s size',icon:'resize',onClick:()=>editBulk('size')},
          {label:'Align left',icon:'alignLeft',onClick:()=>editBulk('left')}
        ]}/>}
      {editing && <span className="dashboard-key-hint small muted" id={'dashboard-keys-' + pageId}>Use arrow keys to move a focused panel. Hold Shift and use arrow keys to resize.</span>}
      {widgets.length === 0 && editing ? (
        <button className="dash-empty glass" onClick={() => setAdding(true)}>
          <Icon name="layout" size={22} /><span>Add your first panel</span>
        </button>
      ) : (
        <div ref={gridRef} className="dash-grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, ${rowH}px)`, gap }}>
          {drag && <div aria-hidden className="dash-drop-target" style={{ gridColumn: drag.x + 1 + ' / span ' + drag.w, gridRow: drag.y + 1 + ' / span ' + drag.h }} />}
          {[...widgets].sort((a,b)=>a.y-b.y || a.x-b.x).map((w) => {
            const g = drag?.id === w.id ? drag : w
            const link = w.config.panelLink as WidgetSource | undefined
            const source = link && linkedPanel(d,link)
            const view = source ? {...w,...source,title:w.title ?? source.title,config:linkedPanelConfig(source,w)} : w
            const title = widgetTitle(view, d) || (link ? widgetDef(view.type).name : '')
            const st = fullStyle({...DASH_STYLE,...source?.style}, w.style, auto)
            const layout = panelLayout(view.config.panelLayout)
            const editContent = (edit:(config:Widget['config'])=>void):void => {
              if (!link) patchWidget(pageId,w.id,panel=>edit(panel.config))
              else act(data=>editLinkedPanel(data,link,edit))
            }
            return (
              <WidgetActionHost key={w.id} data-panel-id={w.id} widget={view} name={title || widgetDef(view.type).name} source={{page:pageId,id:w.id}}
                namedSource={link && canonicalPanelSource(d,link)} patchConfig={link && !canEditPanelSource(d,link) ? undefined : editContent}
                data-theme={st.theme === 'auto' ? undefined : st.theme}
                aria-label={title || widgetDef(w.type).name} aria-describedby={editing ? 'dashboard-keys-' + pageId : undefined}
                tabIndex={editing ? 0 : undefined} onKeyDown={e => {
                  if (editing && e.target === e.currentTarget && !e.altKey && !e.ctrlKey && !e.metaKey &&
                    ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) {
                    e.preventDefault()
                    e.stopPropagation()
                    const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
                    const dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
                    placePanel(pageId, w.id, (panel, columns) => dashboardPosition(panel, e.shiftKey ? 'se' : 'move', dx, dy, columns))
                  }
                  if (editing && e.key === 'Delete' && e.target === e.currentTarget) {
                    e.preventDefault()
                    removeDashboardPanel(pageId, w.id)
                  }
                }}
                resetTimer={() => editContent(config => { config.endsAt = null; config.left = null })}
                layoutReadOnly={!editing}
                globalActions={editing ? [
                  {label:'Copy panel',icon:'copy',onClick:()=>copyPanels([copyOf(w)])},
                  {label:'Panel settings',icon:'settings',onClick:()=>setSettingsFor(w.id)},
                  {label:'Remove panel',icon:'trash',danger:true,onClick:()=>removeDashboardPanel(pageId,w.id)},
                  { label: 'Duplicate panel', icon: 'copy', onClick: () => updatePage(pageId,p => {
                  if(p.locked || p.deletedAt) return
                  const items = p.widgets ??= []
                  const copy = structuredClone(w)
                  const columns = p.view?.cols ?? 12
                  copy.w = Math.min(copy.w,columns)
                  items.push({...copy,id:uid(),...freeSpot(items,copy.w,copy.h,columns)})
                }) }] : []}
                data-bulk-selected={bulkIds?.includes(w.id) || undefined}
                className={`widget wt-${view.type} ${widgetClass(st)} ${drag?.id === w.id ? 'dragging' : ''}`} style={{ ...widgetVars(st), gridColumn: `${g.x + 1} / span ${g.w}`, gridRow: `${g.y + 1} / span ${g.h}` }}>
                {((title && st.header && layout.title !== 'hidden') || editing) && (
                  <div className="widget-head" data-position={layout.title} data-align={layout.titleAlign} onPointerDown={editing ? (e) => startDrag(e, w, 'move') : undefined}>
                    {editing && (bulkIds ? <input aria-label={`Select ${title || widgetDef(view.type).name}`} type="checkbox" checked={bulkIds.includes(w.id)}
                      onPointerDown={event=>event.stopPropagation()} onChange={()=>selectPanel(w.id)}/> : <Icon name="grip" size={14} className="muted" />)}
                    <span className="widget-title ellipsis">{st.header && layout.title !== 'hidden' && title}</span>
                  </div>
                )}
                <PanelBody config={view.config}>{link && !source ? <div className="w-missing">
                  <span>Linked source unavailable</span>{editing && <Button small onClick={()=>setSettingsFor(w.id)}>Choose another source</Button>}
                </div> : <WidgetBody w={view} patchConfig={editContent} setConfig={(key,value)=>editContent(config=>{config[key]=value})}/>}</PanelBody>
                {editing && !bulkIds && <PanelResizeEdges onDrag={(event, edge) => startDrag(event, w, edge)} />}
              </WidgetActionHost>
            )
          })}
        </div>
      )}
      {editing && adding && <AddWidgetDialog pageId={pageId} onClose={() => setAdding(false)} />}
      {editing && bulkAppearance && reference && picked.length>1 && <BulkPanelAppearance count={picked.length} style={styleOf(reference)}
        onClose={()=>setBulkAppearance(false)} onApply={style=>{editBulk('style',style);setBulkAppearance(false)}}/>}
      {editing && settingsWidget && <WidgetSettings pageId={pageId} w={settingsWidget} onClose={() => setSettingsFor(null)} />}
    </div>
  )
}

function useListen(fn: (id: string) => void): void {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    const h = (e: Event): void => ref.current((e as CustomEvent).detail)
    window.addEventListener('desk:panel-settings', h)
    return () => window.removeEventListener('desk:panel-settings', h)
  }, [])
}

export function DashboardPage({ pageId, layoutReadOnly }: { pageId: string; layoutReadOnly?: boolean }): JSX.Element {
  return <DashboardGrid pageId={pageId} layoutReadOnly={layoutReadOnly} />
}
