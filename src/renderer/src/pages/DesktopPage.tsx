import { useSourceChoice, sourceChoices } from '../components/PanelSourceChoice'
import { connectionGroup } from '../lib/pickerConnections'
import { MIN_PANEL_WIDTH, MIN_PANEL_HEIGHT } from '../../../shared/panelBounds'
import { PanelResizeEdges } from '../components/PanelResizeEdges'
import { BulkPanelAppearance, PanelBulkTools } from '../components/PanelBulkTools'
import { copyPanels, usePanelClipboard } from '../lib/panelClipboard'
import { CatalogTagEditor, CatalogTagLabels, usePanelTags, type CatalogTagCard } from '../components/CatalogTagEditor'
import { cardTags, catalogTagNames } from '../lib/catalogTags'
import { brightnessSizes } from '../../../shared/brightness'
import { requiresWindowsPanel, resetDesktopPanelAppearance } from '../../../shared/page-panel-sources'
import { databaseDisplay, type DatabaseDisplay } from '../../../shared/database-display'
import { desktopTitleLayout } from '../../../shared/panel-layout'
import { LayoutViewContext, ModeSwitch } from '../components/ModeSwitch'
import { canonicalPanelSource, desktopPanelConfig, patchPanelPresentation, linkedPanel, editLinkedPanel, openPanelSource, panelSourceKey, panelSources, type NamedPanel, type WidgetSource } from '../lib/widgetSources'
import { PanelSourcePicker } from '../components/PanelSourcePicker'
import { categoryRank, desktopAvailability, missingPanelHint } from '../lib/panelAvailability'
import { isWorkflowType } from '../lib/workflowBlocks'
import { openView } from '../store'
import { insertPanelCategory } from '../components/NamedSources'
import { confirmAction } from '../lib/confirmation'
import { scheduledSwitch, switchRules, WEEKDAYS } from '../lib/workspaceSchedule'
import type { WorkspaceSwitchRule } from '../types'
import { panelFamily } from '../../../shared/panel-families'
import { joinedPanelEdges } from '../../../shared/panel-joins'
import { combineDesktopPanels, desktopJoinStyle, desktopPanelStyle, moveStackPanel, panelDisplay, resetDesktopPanelPosition, samePanelStack, setStackControls, showStackPanel, stackDesktopPanels, stackMembers, syncStackPosition, unstackDesktopPanel, visibleDesktopPanels } from '../lib/desktop'
import { useEffect, useMemo, useRef, useState } from 'react'
import { NewWorkspace } from '../components/NewWorkspace'
import { act, getData, toast, useData } from '../store'
import type { DeskWidget, PanelPlacement, WidgetStyle, WidgetType } from '../types'
import { api, type DisplayInfo, isDesktop } from '../lib/api'
import { activePanels, panelInWorkspace, addDesktopWidget, applyDesktopLook, desktopPanelCopy, desktopPanelName, panelSize, pasteDesktopPanels, patchDesk, removeSpace, runCommand, setDeskEditing, switchSpace, useDesk } from '../lib/desktop'
import { currentAppWorkspace, desktopSpaceName, desktopSpaces } from '../lib/workspaces'
import { widgetClass, widgetVars } from '../lib/widgetStyle'
import { WidgetBody, WIDGETS, widgetDef, widgetTitle } from '../components/Widgets'
import { PanelBody } from '../components/PanelBody'
import { activePanelMode } from '../../../shared/panel-families'
import { desktopDetailsFor, desktopDetailTokens } from '../lib/desktopPanelDetails'
import { PanelRange } from '../components/PanelControls'
import { PanelSettingsTabs, TitleField, WidgetConfigFields, Field } from '../components/WidgetConfig'
import { Button, Menu, MenuButton, Modal, Popover, PreferenceGroup, Segmented, SourceSelect, Toggle } from '../components/ui'
import { gridAppearance, gridInterval, gridMode, gridOrigin, gridPattern, snapPanel, resizePanel, type PanelDragMode, type GridAppearance, type GridOrigin } from '../../../shared/desktop-grid'
import { uid } from '../lib/util'
import { Glyph, Icon } from '../components/Icon'
import { initialConfig } from './DashboardPage'
import { DesktopPanelAppearancePage, openLook } from './AppearancePage'

type Rect = { x: number; y: number; width: number; height: number }

function useDisplays(): DisplayInfo[] {
  const [list, setList] = useState<DisplayInfo[]>([])
  useEffect(() => {
    let alive = true
    const load = (): void => { api.displays().then((l) => { if (alive) setList(l.filter(d => d.bounds.width > 0 && d.bounds.height > 0 && d.workArea.width > 0 && d.workArea.height > 0)) }).catch(() => {}) }
    load()
    const id = setInterval(load, 5000)
    return () => { alive = false; clearInterval(id) }
  }, [])
  return list
}

function rectOf(w: DeskWidget, displays: DisplayInfo[]): Rect {
  if (w.w > 0 && w.h > 0) return { x: w.x, y: w.y, width: w.w, height: w.h }
  const d = displays.find((x) => x.id === w.config.displayId) ?? displays.find((x) => !x.primary) ?? displays[0]
  return d ? d.workArea : { x: 0, y: 0, width: 800, height: 600 }
}

function setGridOrigin(origin: GridOrigin): void {
  const next = gridOrigin(origin)
  act(d => {
    const previous = d.desktop.gridOrigin
    if (previous?.x !== next.x || previous?.y !== next.y) d.desktop.gridOrigin = next
  }, { key: 'desktop-grid-origin' })
}

function mapWorkArea(rect: Rect, displays: DisplayInfo[], fallback: Rect): Rect {
  let area = displays.find(d => d.primary)?.workArea ?? fallback
  let bestOverlap = 0
  for (const display of displays) {
    const b = display.bounds
    const width = Math.min(b.x + b.width, rect.x + rect.width) - Math.max(b.x, rect.x)
    const height = Math.min(b.y + b.height, rect.y + rect.height) - Math.max(b.y, rect.y)
    const overlap = Math.max(0, width) * Math.max(0, height)
    if (overlap > bestOverlap) { bestOverlap = overlap; area = display.workArea }
  }
  return area
}

/** Miniature of all screens with every widget; drag to move, drag a border to resize. */
function ScreenMap({ widgets, displays, selected, bulkSelected, onSelect, readOnly, movingGrid, canArrange = !readOnly }: { readOnly?: boolean; canArrange?: boolean; movingGrid?: boolean; widgets: DeskWidget[]; displays: DisplayInfo[]; selected: string | null; bulkSelected?: string[]; onSelect: (id: string) => void }): JSX.Element {
  const data = useData(d => d)
  const ref = useRef<HTMLDivElement>(null)
  const gridDrag = useRef<{ id: number; x: number; y: number; origin: GridOrigin }>()
  const [width, setWidth] = useState(640)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const box = useMemo(() => {
    if (!displays.length) return { x: 0, y: 0, width: 1920, height: 1080 }
    const xs = displays.flatMap((d) => [d.bounds.x, d.bounds.x + d.bounds.width])
    const ys = displays.flatMap((d) => [d.bounds.y, d.bounds.y + d.bounds.height])
    return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }
  }, [displays])
  const k = Math.min(Math.max(1,width - 24) / box.width, 340 / box.height)
  const origin = gridOrigin(data.desktop.gridOrigin)
  const gridSize = gridInterval(data.desktop.grid, 6 / k)
  const drawGrid = !readOnly && movingGrid
  const map = useRef<HTMLDivElement>(null)
  const [stackTarget, setStackTarget] = useState<string | null>(null)
  const px = (r: Rect): React.CSSProperties => ({ left: (r.x - box.x) * k, top: (r.y - box.y) * k, width: r.width * k, height: r.height * k })
  const snapAt = (rect: Rect, step: number, panel: DeskWidget, mode: PanelDragMode) => {
    const area = mapWorkArea(rect, displays, box)
    const neighbors = widgets.filter(w => w.id !== panel.id && !samePanelStack(w, panel) && !w.hidden && (!panel.group || w.group !== panel.group))
    const next = snapPanel(rect, area, neighbors.map(w => rectOf(w, displays)), origin, step, mode)
    return { ...next, right: next.x + next.width, bottom: next.y + next.height }
  }

  const drag = (e: React.PointerEvent, w: DeskWidget, mode: PanelDragMode): void => {
    if (readOnly || e.button !== 0 || !e.isPrimary) return
    if (!canArrange) { onSelect(w.id); return }
    e.preventDefault()
    e.stopPropagation()
    onSelect(w.id)
    const start = rectOf(w, displays)
    const sx = e.clientX
    const sy = e.clientY
    const mates=widgets.filter(panel=>panel.id===w.id || (w.group && panel.group===w.group && !panel.hidden))
    const el = e.currentTarget as HTMLElement
    let dropOn: string | null = null
    let moved = false
    try { el.setPointerCapture(e.pointerId) } catch { /* A pointer can already be released. */ }
    const move = (ev: PointerEvent): void => {
      if (ev.pointerId !== e.pointerId || !useDesk.getState().editing) return
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return
      moved = true
      const step = data.desktop.snap && !ev.altKey ? data.desktop.grid : 1
      const dx = Math.round((ev.clientX - sx) / k)
      const dy = Math.round((ev.clientY - sy) / k)
      if (mode==='move') {
        const bounds = map.current?.getBoundingClientRect()
        const target = bounds && !ev.altKey && !movingGrid && w.w > 0 && w.h > 0 && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8
          ? visibleDesktopPanels(widgets).find(candidate => {
            if (candidate.w <= 0 || candidate.h <= 0 || candidate.space !== w.space || samePanelStack(candidate, w) || mates.some(mate => mate.id === candidate.id)) return false
            const x = (ev.clientX - bounds.left) / k + box.x
            const y = (ev.clientY - bounds.top) / k + box.y
            const insetX = candidate.w * 0.22
            const insetY = candidate.h * 0.22
            return x > candidate.x + insetX && x < candidate.x + candidate.w - insetX &&
              y > candidate.y + insetY && y < candidate.y + candidate.h - insetY
          })
          : undefined
        dropOn = target?.id ?? null
        setStackTarget(dropOn)
        const p = snapAt({ ...start, x: start.x + dx, y: start.y + dy }, step, w, mode)
        act(d=>{for (const panel of d.desktop.widgets) {
          const origin=mates.find(item=>item.id===panel.id)
          if (origin) {panel.x=origin.x+p.x-start.x;panel.y=origin.y+p.y-start.y;syncStackPosition(d.desktop.widgets, panel)}
        }},{key:'deskmap:'+w.id})
        return
      }
      const snapped = snapAt(resizePanel(start, dx, dy, mode, MIN_PANEL_WIDTH, MIN_PANEL_HEIGHT), step, w, mode)
      const size = resizePanel(snapped, 0, 0, mode, MIN_PANEL_WIDTH, MIN_PANEL_HEIGHT)
      patchDesk(w.id, (x) => {
        x.x = size.x; x.y = size.y; x.w = size.width; x.h = size.height
      }, 'deskmap:' + w.id)
    }
    const up = (event: PointerEvent): void => {
      if (event.pointerId !== e.pointerId) return
      if (event.type === 'pointerup') move(event)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      el.removeEventListener('lostpointercapture', up)
      setStackTarget(null)
      if (event.type === 'pointerup' && !event.altKey && dropOn) {
        stackDesktopPanels(dropOn, w.id)
        onSelect(dropOn)
      }
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('lostpointercapture', up)
  }

  function keyPanel(e:React.KeyboardEvent,w:DeskWidget):void {
    if(readOnly)return
    if (e.key === 'Delete' && canArrange) { e.preventDefault(); e.stopPropagation(); removePanel(w.id); return }
    if(e.key==='Enter' || e.key===' '){e.preventDefault();onSelect(w.id);return}
    if(!canArrange || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return
    e.preventDefault()
    onSelect(w.id)
    const distance=e.altKey?1:data.desktop.snap?data.desktop.grid:1
    const dx=e.key==='ArrowLeft'?-distance:e.key==='ArrowRight'?distance:0
    const dy=e.key==='ArrowUp'?-distance:e.key==='ArrowDown'?distance:0
    const fit=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n))
    const r=rectOf(w,displays)
    const snapped = e.shiftKey ? snapAt({ ...r, width: r.width + dx, height: r.height + dy }, distance, w, 'resize')
      : snapAt({ ...r, x: r.x + dx, y: r.y + dy }, distance, w, 'move')
    if(e.shiftKey)patchDesk(w.id,panel=>{
        if(dx)panel.w=fit(snapped.right-r.x,MIN_PANEL_WIDTH,box.x+box.width-r.x)
        if(dy)panel.h=fit(snapped.bottom-r.y,MIN_PANEL_HEIGHT,box.y+box.height-r.y)
    },'deskmap:'+w.id)
    else {
      const moveX=dx ? fit(snapped.x,box.x,box.x+box.width-r.width)-r.x : 0
      const moveY=dy ? fit(snapped.y,box.y,box.y+box.height-r.height)-r.y : 0
      act(d=>{for(const panel of d.desktop.widgets)if(panel.id===w.id || (w.group && panel.group===w.group && !panel.hidden && widgets.some(item=>item.id===panel.id))){
        panel.x+=moveX;panel.y+=moveY;syncStackPosition(d.desktop.widgets, panel)
      }},{key:'deskmap:'+w.id})
    }
  }

  return (
    <div className="monitor-map">
    {displays.length > 0 && <div className="monitor-list" aria-label="Monitors">
      {displays.map((display, index) => {
        const hidden = data.desktop.hiddenDisplays?.includes(display.id) ?? false
        const label = `Display ${index + 1}${display.primary ? ' · Main' : ''}`
        return readOnly ? <span key={display.id}>{label}</span> : <button type="button" key={display.id} className="btn btn-sm"
          aria-pressed={hidden} aria-label={`${hidden ? 'Show' : 'Hide'} panels on Display ${index + 1}`}
          onClick={() => act(d => {
            const ids = new Set(d.desktop.hiddenDisplays ?? [])
            if (ids.has(display.id)) ids.delete(display.id)
            else ids.add(display.id)
            d.desktop.hiddenDisplays = [...ids]
          })}><Icon name={hidden ? 'eye-off' : 'monitor'} size={13} />{label}{hidden && <span className="muted"> · Panels hidden</span>}</button>
      })}
    </div>}
    <div className="screen-map" ref={ref}>
      <div className="screen-map-inner" ref={map} style={{ width: box.width * k, height: box.height * k }}>
        {displays.map(d => (
          <div key={d.id} className={`screen-tile ${d.primary ? 'primary' : ''}`} style={px(d.bounds)}
            data-panels-hidden={data.desktop.hiddenDisplays?.includes(d.id) || undefined} />
        ))}
        {drawGrid && (displays.length ? displays.map(d => d.workArea) : [box]).map((area, i) => (
          <div key={i} className="screen-map-grid" aria-hidden style={{
            ...px(area), ...gridPattern(gridAppearance(data.desktop.gridAppearance), gridSize * k, origin.x * k, origin.y * k)
          }} />
        ))}
        {visibleDesktopPanels(widgets).map((w) => {
          const r = rectOf(w, displays)
          const count = stackMembers(w, widgets).length
          const display = panelDisplay(w, displays)
          return (
            <div key={w.id} className={`map-widget ${(bulkSelected ? bulkSelected.includes(w.id) : selected === w.id) ? 'active' : ''} ${w.hidden ? 'hidden' : ''}`}
              style={{...px(r),...desktopJoinStyle(joinedPanelEdges(w,widgets),6)}} role={readOnly?undefined:'button'} tabIndex={readOnly?undefined:0} aria-label={desktopPanelName(w,data)} onKeyDown={e=>keyPanel(e,w)} onPointerDown={(e) => drag(e, w, 'move')} title={desktopPanelName(w,data)}
              aria-pressed={bulkSelected?.includes(w.id)}
              data-stack-target={stackTarget === w.id || undefined}
              data-monitor-hidden={!!display && data.desktop.hiddenDisplays?.includes(display.id) || undefined}>
              <Icon name={widgetDef(w.type).icon} size={Math.max(10, Math.min(18, r.height * k * 0.4))} />
              {count > 1 && <span className="map-stack-count" aria-label={count + ' stacked panels'}>{count}</span>}
              {stackTarget === w.id && <span className="map-stack-drop">Drop to stack</span>}
              {canArrange && selected === w.id && <PanelResizeEdges onDrag={(event, edge) => drag(event, w, edge)} />}
            </div>
          )
        })}
        {movingGrid && <button type="button" className="map-grid-drag" aria-label="Drag or use arrow keys to move the grid"
          onPointerDown={e => {
            if (e.button !== 0) return
            try { e.currentTarget.setPointerCapture(e.pointerId) } catch { return }
            gridDrag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, origin }
          }}
          onPointerMove={e => {
            const start = gridDrag.current
            if (start?.id !== e.pointerId) return
            setGridOrigin({ x: start.origin.x + (e.clientX - start.x) / k, y: start.origin.y + (e.clientY - start.y) / k })
          }}
          onLostPointerCapture={() => { gridDrag.current = undefined }}
          onKeyDown={e => {
            const step = e.shiftKey ? data.desktop.grid : 1
            if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
            e.preventDefault()
            setGridOrigin({ x: origin.x + (e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0),
              y: origin.y + (e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0) })
          }} />}
      </div>
    </div>
    </div>
  )
}

type Patch = (fn: (x: DeskWidget) => void, key?: string) => void

/** The panel drawn inside the app, the same way it looks on the desktop. */
function Preview({ w, st, patch, displays, max = 300, dimensions, fit = true }: {
  w: DeskWidget; st: WidgetStyle; patch: Patch; displays: DisplayInfo[]; max?: number; fit?: boolean; dimensions?: { width: number; height: number }
}): JSX.Element {
  const d = useData((x) => x)
  const preview = useRef<HTMLDivElement>(null)
  useEffect(()=>{if(preview.current)applyDesktopLook(preview.current,st,!!d.settings.efficientPanels,d.settings.reduceMotion)},[st,d.settings.efficientPanels,d.settings.reduceMotion])
  const [width, setWidth] = useState(max)
  useEffect(() => {
    const element = preview.current
    if (!element || !fit) return
    const observer = new ResizeObserver(([entry]) => { if (entry) setWidth(Math.max(1, entry.contentRect.width)) })
    observer.observe(element)
    return () => observer.disconnect()
  }, [fit])
  const r = dimensions || rectOf(w, displays)
  const k = fit ? Math.min(1, Math.min(width, max) / r.width, 240 / r.height) : 1
  const link = w.config.deskLink as WidgetSource | undefined
  const title = (link ? desktopPanelName(w,d) : widgetTitle(w,d,true)) || (st.desktopDetails?.headerMark ? widgetDef(w.type).name : '')
  const source = link ? linkedPanel(d, link) : undefined
  const type = source?.type ?? w.type
  const config = source ? desktopPanelConfig(source, w) : w.config
  const heading = desktopTitleLayout(config.panelLayout, w.config)
  return (
    <div className="desk-preview" ref={preview}>
      <div className="desk-preview-frame" style={{ width: r.width * k, height: r.height * k }}>
        <div className="desk-preview-scale" style={{ width: r.width, height: r.height, transform: `scale(${k})` }}>
        <div className={`dw preview wt-${type} ${widgetClass(st)}`} data-theme={st.theme === 'auto' ? undefined : st.theme} style={widgetVars(st)} data-desktop-details={desktopDetailTokens(activePanelMode(type,config,true), st.desktopDetails)}>
          {st.header && title && heading.title !== 'hidden' && <div className="dw-head" data-position={heading.title} data-align={heading.titleAlign}>{st.desktopDetails?.headerMark==='icon' && <Icon name={widgetDef(type).icon} size={14}/>}<span className="widget-title ellipsis">{title}</span></div>}
          <PanelBody desktop config={config}><DesktopPanelContent w={w} patch={patch} /></PanelBody>
        </div>
        </div>
      </div>
    </div>
  )
}

function ResizablePanelPreview({w,st,patch,displays}: {w:DeskWidget;st:WidgetStyle;patch:Patch;displays:DisplayInfo[]}): JSX.Element {
  const actual = rectOf(w,displays)
  const box = useRef<HTMLDivElement>(null)
  const [size,setSize] = useState({width:Math.min(360,actual.width),height:Math.min(260,actual.height)})
  useEffect(()=>{
    if (!box.current) return
    const observer=new ResizeObserver(([entry])=>{
      if (!entry) return
      const next={width:Math.round(entry.contentRect.width),height:Math.round(entry.contentRect.height)}
      if (next.width && next.height) setSize(old=>next.width===old.width&&next.height===old.height?old:next)
    })
    observer.observe(box.current)
    return ()=>observer.disconnect()
  },[])
  const reset = ():void => {
    if (!box.current) return
    box.current.style.removeProperty('width')
    box.current.style.removeProperty('height')
  }
  return <div className="resize-panel-preview">
    <div className="row between wrap gap-xs">
      <output className="muted small" aria-label="Preview size">{size.width} × {size.height} px</output>
      <Button small kind="ghost" onClick={reset}>Reset preview size</Button>
      <Button small disabled={w.locked||w.w<=0||w.h<=0||!!w.config.stackId} onClick={()=>patch(panel=>{panel.w=size.width;panel.h=size.height})}>Apply preview size</Button>
    </div>
    <div className="resize-preview-box" ref={box} aria-label="Resizable panel preview"
      style={{'--preview-width':Math.min(360,actual.width)+'px','--preview-height':Math.min(260,actual.height)+'px'} as React.CSSProperties}>
      <div className="resize-preview-body" ref={node=>{if(node)node.inert=true}}><Preview w={w} st={st} patch={patch} displays={displays} dimensions={size} fit={false}/></div>
    </div>
  </div>
}

function DesktopPanelContent({ w, patch }: { w: DeskWidget; patch: Patch }): JSX.Element {
  const data = useData(d => d)
  const link = w.config.deskLink as WidgetSource | undefined
  const source = link ? linkedPanel(data, link) : undefined
  if (link && !source) return <div className="w-missing">Source unavailable</div>
  const patchConfig = (edit: (config: Record<string, any>) => void, key?: string): void => {
    if (link) act(d => editLinkedPanel(d, link, edit), { key })
    else patch(widget => edit(widget.config), key)
  }
  return <WidgetBody desktop preview w={source ? { ...w, ...source, config: desktopPanelConfig(source, w) } : w} databaseDisplay={w.config.databaseDisplay} patchConfig={patchConfig}
    setConfig={(key, value) => patchConfig(config => { config[key] = value }, 'dcfg:' + w.id + key)} />
}

function PagePanelChoices({ options, selected, choose, query = '' }: { options: NamedPanel[]; selected?: WidgetSource; choose: (choice: NamedPanel) => void; query?: string }): JSX.Element {
  const settings = useData(d => d.settings.catalogTags)
  const [tag, setTag] = useState('')
  const [exclude,setExclude]=useState(false)
  const [editor, setEditor] = useState<{ card?: CatalogTagCard } | null>(null)
  const entries = options.map(item => {
    const key = item.source.pageView ? 'page:' + item.source.id : 'source:' + (item.source.block ? 'block:' : 'panel:') + item.source.id
    const fallbackKey = item.connectionId ? 'connection:' + item.connectionId : undefined
    return { item, tags: cardTags(settings, key, item.tags, fallbackKey), card: { key, label: item.name, inherited: item.tags, fallbackKey } }
  })
  type Entry = typeof entries[number]
  const tags = catalogTagNames(settings, entries.flatMap(entry => entry.tags))
  const selectedTag = tag === 'untagged' || tags.some(name => 'tag:' + name === tag) ? tag : ''
  const pages = new Map<string, Entry[]>()
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  for (const entry of entries) {
    const { item } = entry
    const matched = selectedTag==='untagged' ? !entry.tags.length : entry.tags.some(name=>'tag:'+name===selectedTag)
    if (selectedTag && matched===exclude) continue
    const text = [item.name, item.pageName, widgetDef(item.type).name, ...entry.tags].join(' ').toLowerCase()
    if (!terms.every(term => text.includes(term))) continue
    const id = item.source.page ?? item.pageName
    const items = pages.get(id) ?? []
    items.push(entry)
    pages.set(id, items)
  }
  const active = selected ? panelSourceKey(selected) : ''
  return <div className="page-panel-choices">
    <div className="row wrap gap-xs">
      <select className="input input-sm" aria-label="Filter page panels by tag" value={selectedTag} onChange={e => setTag(e.target.value)}>
        <option value="">All tags</option><option value="untagged">Untagged</option>
        {tags.map(name => <option key={name} value={'tag:' + name}>{name}</option>)}
      </select>
      {selectedTag && <Segmented small value={exclude?'hide':'only'} options={[{value:'only',label:'Only'},{value:'hide',label:'Hide'}]} onChange={value=>setExclude(value==='hide')}/>}
      <Button small kind="ghost" icon="tag" title="Manage tags" onClick={() => setEditor({})} />
    </div>
    {[...pages].map(([pageId, items]) => <details key={pageId} open={!!terms.length || !!selectedTag || items.some(({ item }) => item.key === active) || undefined}>
      <summary><Icon name="file-text" size={15} /><span className="grow ellipsis">{items[0].item.pageName}</span></summary>
      {items.map(({ item, card, tags: itemTags }) => <button key={item.key} type="button" className={'page-panel-choice' + (item.key === active ? ' active' : '')}
        onClick={() => choose(item)} aria-pressed={item.key === active} aria-keyshortcuts="Shift+F10 ContextMenu"
        onContextMenu={e => { e.preventDefault(); e.stopPropagation(); setEditor({ card }) }}
        onKeyDown={e => { if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); setEditor({ card }) } }}>
        <Icon name={widgetDef(item.type).icon} size={14} />
        <span className="grow min0"><span className="d-block ellipsis">{item.name}</span>
          {!!itemTags.length && <span className="catalog-card-tags"><CatalogTagLabels tags={itemTags} /></span>}
        </span><span className="muted small">{item.source.whole ? 'Page' : widgetDef(item.type).name}</span>
      </button>)}
    </details>)}
    {!pages.size && <span className="muted small">{options.length ? 'No panels match your filters.' : 'Add a page to pick its panels here.'}</span>}
    {editor && <CatalogTagEditor names={tags} card={editor.card} close={() => setEditor(null)} />}
  </div>
}

/** Title and the settings of what the panel shows. */
function ContentFields({ w, patch }: { w: DeskWidget; patch: Patch }): JSX.Element {
  const data = useData(d => d)
  const spaces = data.desktop.spaces
  const [choosing, setChoosing] = useState(false)
  const link = w.config.deskLink as WidgetSource | undefined
  const origin = link && canonicalPanelSource(data,link)
  const source = link ? linkedPanel(data, link) : undefined
  const owner = origin?.page ? data.pages[origin.page] : undefined
  const choices = useMemo(()=>choosing ? panelSources(data,panel=>widgetTitle(panel,data)?.trim() || widgetDef(panel.type).name)
    .filter(choice=>{const root=canonicalPanelSource(data,choice.source);return !isWorkflowType(choice.type) && root && (root.page!==null || root.id!==w.id)}) : [],[data,choosing,w.id])
  const panel = source ? { ...source, config: desktopPanelConfig(source,w) } : w
  const edit = (recipe: (config: Record<string, any>) => void, key?: string): void => {
    if (!link) { patch(widget => recipe(widget.config), key); return }
    if (!source) return
    if (origin?.pageView) {
      patch(widget => patchPanelPresentation(source.config,widget.config,config=>{
        const fixed=['pageId','dbId','calendarSourceIds']
        const original=fixed.map(name=>config[name])
        recipe(config)
        fixed.forEach((name,index)=>{if(original[index]===undefined)delete config[name];else config[name]=original[index]})
      }),key)
    } else if (!owner?.locked) act(d => editLinkedPanel(d, link, recipe), { key })
  }
  return <>
    {!link && <TitleField w={w} setTitle={(t) => patch((x) => { x.title = t }, 'dtitle:' + w.id)} />}
    <div className="form-grid">
      {link && <Field label="Linked source" sub={source ? owner?.view?.desktopPanelSources || !owner ? 'Saved on the desktop' : owner.title : 'Source unavailable'}>
        <div className="row wrap gap-sm">
          <Button small icon="link" onClick={() => setChoosing(true)}>Change source</Button>
          {origin && <Button small kind="ghost" icon="external" onClick={() => openPanelSource(origin)}>Open original</Button>}
        </div>
        {choosing && <PanelSourcePicker initialOpen onDismiss={()=>setChoosing(false)} source={link} options={choices} choose={choice => {
          const data = getData()
          const selected = canonicalPanelSource(data,choice.source)
          if (!selected || selected.page===null && selected.id===w.id) return
          patch(widget => {
            widget.type = choice.type
            widget.config.deskLink = selected
            delete widget.config.presentation
            delete widget.config.sourceView
            delete widget.title
          })
        }} />}
      </Field>}
    </div>
    {source && !owner?.view?.desktopPanelSources && <p className="panel-link-note">
      {origin?.pageView ? 'Content options apply to this desktop view.' : owner?.locked ? 'The source page is locked.' : 'Content changes sync to all placements.'}
    </p>}
    {(!link || source && (origin?.pageView || !owner?.locked)) && <WidgetConfigFields key={panel.id} desktop fixedSource={!!origin?.pageView} section="content" w={panel}
      set={(name, value) => edit(config => { config[name] = value }, 'dcfg:' + w.id + name)}
      patch={recipe => edit(config => {
        const draft = { ...panel, config }
        recipe(draft)
        if (draft.config !== config) {
          for (const key of Object.keys(config)) if (!Object.hasOwn(draft.config, key)) delete config[key]
          Object.assign(config, draft.config)
        }
      })} />}
    <PreferenceGroup label="Show in other desktop layouts">
      <div className="form-grid panel-form">
        <Field label="Show in every layout"><Toggle checked={!!w.config.pinnedEverywhere} onChange={v=>patch(x=>{x.config.pinnedEverywhere=v})}/></Field>
        {!w.config.pinnedEverywhere && spaces.some(s => s.id !== w.space && !s.archived) && <Field label="Also show in">
          <div className="row wrap gap-sm">{spaces.filter(s=>s.id!==w.space && !s.archived).map(s=><label key={s.id}>
            <input type="checkbox" checked={panelInWorkspace(w,s.id)} onChange={e=>patch(x=>{
              const ids: string[]=Array.isArray(x.config.visibleInSpaces)?x.config.visibleInSpaces:[]
              x.config.visibleInSpaces=e.target.checked?[...new Set([...ids,s.id])]:ids.filter(id=>id!==s.id)
            })}/> {desktopSpaceName(data.desktop, s)}
          </label>)}</div>
        </Field>}
      </div>
    </PreferenceGroup>
  </>
}

/** This panel's own look on top of the shared panel style (set in Appearance). */
function PointerFields({ w, patch }: { w: DeskWidget; patch: Patch }): JSX.Element {
  const c = w.config
  const pages = useData(d => d.pages)
  const passThrough = useData(d => d.desktop.passThrough) || c.clickThrough
  const update = (key: string, value: string | number) => patch(panel => {
    if (value === '') delete panel.config[key]
    else panel.config[key] = value
  }, 'pointer:' + w.id + key)
  return <PreferenceGroup label="Pointer actions" description="When you move away or middle-click">
    <div className="form-grid desktop-pointer">
      {passThrough && <p className="small muted">Pointer actions pause while clicks pass through this panel.</p>}
      <Field label="When the pointer leaves" layout>
        <select className="input input-sm" value={c.pointerAway ?? ''} onChange={e => update('pointerAway',e.target.value)}>
          <option value="">Keep visible</option><option value="dim">Dim panel</option><option value="cover">Hide content until hover</option>
        </select>
      </Field>
      {c.pointerAway === 'dim' && <Field label="Dimmed opacity" layout>
        <PanelRange label="Dimmed opacity" min={15} max={95} step={5} unit="%" value={c.awayOpacity ?? 45} change={n => update('awayOpacity', n)} />
      </Field>}
      {c.pointerAway && <Field label="Delay" layout>
        <Segmented small value={c.awayDelay ?? 1} options={[{value:0,label:'None'},{value:1,label:'1s'},{value:3,label:'3s'},{value:5,label:'5s'}]} onChange={n => update('awayDelay', n)} />
      </Field>}
      <Field label="Middle-click" layout>
        <select className="input input-sm" value={c.middleAction ?? ''} onChange={e => update('middleAction',e.target.value)}>
          <option value="">Default</option><option value="app">Show Deskbase</option><option value="page">Open a page</option>
          <option value="settings">Open panel settings</option><option value="edit">Enter desktop Edit mode</option>
        </select>
      </Field>
      {c.middleAction === 'page' && <Field label="Destination page" layout>
        <SourceSelect label="Destination page" value={c.middlePage ?? ''} placeholder={c.middlePage ? 'Page unavailable. Choose another' : 'Choose a page'}
          options={Object.values(pages).filter(p => !p.deletedAt && !p.template && !p.rowOf && !p.view?.desktopPanelSources)
            .map(p => ({ value: p.id, label: p.title || 'Untitled', detail: p.parentId ? pages[p.parentId]?.title : undefined }))
            .sort((a,b) => a.label.localeCompare(b.label))}
          onChange={id => update('middlePage', id)} />
      </Field>}
    </div>
  </PreferenceGroup>
}

function PanelDetailFields({ type, style, set }: { type: WidgetType; style: WidgetStyle; set: (patch: Partial<WidgetStyle>) => void }): JSX.Element | null {
  const controls = desktopDetailsFor(type)
  if (!controls.length) return null
  return <>{[false, true].map(common => {
    const group = controls.filter(control => (control.types === 'all') === common)
    if (!group.length) return null
    return <PreferenceGroup key={String(common)} label={common ? 'Title and controls' : widgetDef(type).name + ' appearance'}>
    <div className="form-grid desktop-panel-details">
      {group.map(({ key, label, options }) => <Field key={key} label={label}>
        <select className="input input-sm" value={style.desktopDetails?.[key] ?? ''} onChange={event => {
          const details = { ...style.desktopDetails }
          if (event.target.value) details[key] = event.target.value
          else delete details[key]
          set({ desktopDetails: details })
        }}>
          <option value="">Default</option>
          {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select>
      </Field>)}
    </div>
  </PreferenceGroup>
  })}</>
}

function PanelAppearanceSettings({ w, patch, onAppearance }: { w: DeskWidget; patch: Patch; onAppearance: (button: HTMLButtonElement) => void }): JSX.Element {
  const data = useData(d=>d)
  const link = w.config.deskLink as WidgetSource | undefined
  const source = link ? linkedPanel(data,link) : undefined
  const config = source ? desktopPanelConfig(source,w) : w.config
  const style = desktopPanelStyle(w,data)
  return <div className="desktop-panel-appearance-settings">
    <button type="button" className="open-panel-appearance" onClick={event=>onAppearance(event.currentTarget)}>
      <Icon name="palette" size={19}/>
      <span><strong>Basic appearance</strong><small>Surface, colors, corners, text and spacing</small></span>
      <Icon name="right" size={16}/>
    </button>
    <PanelDetailFields type={activePanelMode(source?.type ?? w.type,config,true)} style={style}
      set={changes=>patch(panel=>{panel.style={...panel.style,...changes}},'dstyle:'+w.id)}/>
  </div>
}

function DesktopAppearanceEditor({ panel, displays, patch, onBack, draft }: {
  panel: DeskWidget
  displays: DisplayInfo[]
  patch: Patch
  onBack: () => void
  draft?: boolean
}): JSX.Element {
  const data = useData(d=>d)
  return <DesktopPanelAppearancePage name={desktopPanelName(panel,data)}
    style={desktopPanelStyle(panel,data,true)} own={panel.style}
    set={changes=>patch(item=>{item.style={...item.style,...changes}},'dstyle:'+panel.id)}
    onBack={onBack} onReset={()=>patch(resetDesktopPanelAppearance)} draft={draft}
    canReset={Object.keys(panel.style).some(key=>key!=='desktopDetails') ||
      !!panel.config.deskLink && panel.config.followDesktopAppearance !== true}
    preview={<ResizablePanelPreview key={panel.id} w={panel} st={desktopPanelStyle(panel,data)} displays={displays} patch={patch}/>}/>
}

function DesktopLayoutFields({ w, patch }: { w: DeskWidget; patch: Patch }): JSX.Element {
  const data = useData(d=>d)
  const st = desktopPanelStyle(w, data)
  const link=w.config.deskLink as WidgetSource | undefined
  const source=link && linkedPanel(data,link)
  const panel = source ? { ...source, config: desktopPanelConfig(source, w) } : w
  const edit=(recipe:(cfg:Record<string,any>)=>void):void=>{
    if (!link) { patch(x => recipe(x.config)); return }
    patch(x => {
      const before = { ...panel.config }
      const after = structuredClone(before)
      recipe(after)
      const overrides = { ...x.config.presentation }
      const changes = (previous: Record<string, any>, next: Record<string, any>): Record<string, any> => Object.fromEntries(
        Object.entries(next).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(previous[key]))
      )
      const updated = changes(before, after)
      if (Object.hasOwn(updated, 'panelLayout')) {
        const layout = changes(source?.config.panelLayout ?? {}, after.panelLayout ?? {})
        if (Object.keys(layout).length) overrides.panelLayout = layout
        else delete overrides.panelLayout
        delete updated.panelLayout
      }
      if (updated.panelModes) {
        const modes = { ...overrides.panelModes }
        for (const [mode, config] of Object.entries(updated.panelModes)) {
          modes[mode] = { ...modes[mode], ...changes(before.panelModes?.[mode] ?? {}, config as Record<string, any>) }
        }
        updated.panelModes = modes
      }
      Object.assign(overrides, updated)
      if (Object.keys(overrides).length) x.config.presentation = overrides
      else delete x.config.presentation
    })
  }
  const display = databaseDisplay(w.config.databaseDisplay)
  const dbViews = panel.type === 'database' ? data.pages[panel.config.dbId]?.db?.views ?? [] : []
  const setDisplay = (next: Partial<DatabaseDisplay>): void => patch(widget => {
    widget.config.databaseDisplay = { ...databaseDisplay(widget.config.databaseDisplay), ...next }
  })
  return <>
    <PointerFields w={w} patch={patch} />
    {!!link && (w.config.presentation || w.config.titlePosition || w.config.titleAlign) &&
      <Button small kind="ghost" onClick={() => patch(x => {
        delete x.config.presentation
        delete x.config.titlePosition
        delete x.config.titleAlign
      })}>Use page layout settings</Button>}
    <div className="form-grid">
      {st.header && <Field label="Title position"><Segmented small value={w.config.titlePosition ?? 'source'}
        onChange={position => patch(x => { if (position === 'source') delete x.config.titlePosition; else x.config.titlePosition = position })}
        options={[{ value:'source',label:link ? 'Follow page' : 'Default' },{ value:'top',label:'Top' },{ value:'bottom',label:'Bottom' },{ value:'hidden',label:'Hidden' }]} /></Field>}
      {st.header && w.config.titlePosition !== 'hidden' && <Field label="Title alignment"><Segmented small value={w.config.titleAlign ?? 'source'}
        onChange={alignment => patch(x => { if (alignment === 'source') delete x.config.titleAlign; else x.config.titleAlign = alignment })}
        options={[{ value:'source',label:link ? 'Follow page' : 'Default' },{ value:'left',label:'Left' },{ value:'center',label:'Centre' },{ value:'right',label:'Right' }]} /></Field>}
      {panel.type === 'database' && <>
        <Field label="Display">
          <Segmented small value={display.mode} onChange={mode => setDisplay({ mode })} options={[
            { value:'inline', label:'Always show' }, { value:'collapsed', label:'Start collapsed' }, { value:'on-click', label:'Open on click' }
          ]} />
        </Field>
        {!!dbViews.length && <Field label="Database view">
          <select className="input input-sm" aria-label="Database view" value={dbViews.some(view => view.id === display.viewId) ? display.viewId : ''} onChange={e => setDisplay({ viewId: e.target.value || undefined })}>
            <option value="">Use source view</option>
            {dbViews.map(view => <option key={view.id} value={view.id}>{view.name}</option>)}
          </select>
        </Field>}
        <Field label="Compact rows"><Toggle checked={display.compact} onChange={compact => setDisplay({ compact })} /></Field>
        <Field label="Show database toolbar"><Toggle checked={!display.hideToolbar} onChange={shown => setDisplay({ hideToolbar: !shown })} /></Field>
      </>}
      {(panel.type==='brightness'||panel.type==='volume') && <Field label="Footprint"><div className="row wrap gap-xs">
        {brightnessSizes.map(size=><Button small key={size.name} onClick={()=>patch(item=>{item.w=size.width;item.h=size.height})}>{size.name}</Button>)}
      </div></Field>}
    </div>
      {(!link || source) &&
        <WidgetConfigFields desktop fixedSource={!!link?.pageView} section="layout" w={panel} set={(key,value)=>edit(c=>{c[key]=value})}
          patch={recipe=>edit(c=>{const draft={...panel,config:c};recipe(draft);if(draft.config!==c)Object.assign(c,draft.config)})}/>}
      {link && source?.type==='mood-board' && <Button small kind="ghost" onClick={()=>openPanelSource(link)}>Open board layout</Button>}
  </>
}

function WorkspaceDestination({ w, displays }: { w: DeskWidget; displays: DisplayInfo[] }) {
  const desk = useData(d=>d.desktop)
  const [target,setTarget] = useState('')
  const [follow,setFollow] = useState(false)
  function movePanel(): void {
    if (!desk.spaces.some(s=>s.id===target && !s.archived)) return
    act(d => {
      const panel = d.desktop.widgets.find(item => item.id === w.id)
      if (!panel) return
      for (const item of stackMembers(panel, d.desktop.widgets)) { item.space = target; item.group = null }
    })
    if(follow) switchSpace(target)
    setTarget('')
  }
  return <details className="workspace-destination"><summary>Move to another workspace</summary>
    <select className="input" aria-label="Destination workspace" value={target} onChange={e=>setTarget(e.target.value)}>
      <option value="">Choose workspace</option>
      {desk.spaces.filter(s=>s.id!==w.space && !s.archived).map(s=><option key={s.id} value={s.id}>{desktopSpaceName(desk, s)}</option>)}
    </select>
    {target && <><ScreenMap widgets={desk.widgets.filter(p=>panelInWorkspace(p,target) && !p.hidden)} displays={displays} selected={null} onSelect={()=>{}} readOnly/>
      <label><input type="checkbox" checked={follow} onChange={e=>setFollow(e.target.checked)}/> Follow panel</label>
      <Button small onClick={movePanel}>{w.config.stackId ? 'Move stack' : 'Move panel'}</Button></>}
  </details>
}

function WorkspaceSchedule(): JSX.Element {
  const desktop = useData(d => d.desktop)
  const space = desktop.spaces.find(s => s.id === desktop.active)!
  const rules = switchRules(space)
  const set = (edit: (rules: WorkspaceSwitchRule[]) => WorkspaceSwitchRule[]): void => act(d => {
    const current = d.desktop.spaces.find(s => s.id === space.id)
    if (!current) return
    current.switchRules = edit(switchRules(current))
    delete current.switchAt
  })
  const [now, clock] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => clock(Date.now()), 30000)
    return () => clearInterval(timer)
  }, [])
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const zones = [...new Set([localZone, 'UTC', ...Intl.supportedValuesOf('timeZone'), ...rules.flatMap(rule => rule.zone ? [rule.zone] : [])])]
  const next = desktop.schedulePaused ? undefined : scheduledSwitch(desktopSpaces(desktop), now, now + 8 * 86400000)
  return <>
    <p className="muted small">Switch desktop layouts on selected days while this app workspace is active.</p>
    <div className="row gap-sm wrap">
      <Button small onClick={() => act(d => { d.desktop.schedulePaused = !d.desktop.schedulePaused })}>{desktop.schedulePaused ? 'Resume all schedules' : 'Pause all schedules'}</Button>
      <Button small disabled={!rules.length} onClick={() => act(d => {
        const target = d.desktop.spaces.find(s => s.id === space.id)
        if (target) target.switchPaused = !target.switchPaused
      })}>{space.switchPaused ? 'Resume this workspace' : 'Pause this workspace'}</Button>
    </div>
    <label className="row gap-xs"><input type="checkbox" checked={desktop.scheduleCatchUp === true}
      onChange={e => act(d => { d.desktop.scheduleCatchUp = e.target.checked })} />Catch up after sleep or startup</label>
    <p className="small" role="status">{next ? 'Next switch: ' + next.space.name + ' · ' + new Date(next.at).toLocaleString() : desktop.schedulePaused ? 'All schedules paused' : 'No upcoming switch'}</p>
    {rules.map(rule => <div key={rule.id} className="workspace-rule">
      <div className="row gap-sm wrap">
        <input className="input input-sm" type="time" aria-label="Switch time" value={rule.time}
          onChange={e => { const time = e.target.value; if (time) set(items => items.map(item => item.id === rule.id ? { ...item, time } : item)) }} />
        <select className="input input-sm" aria-label="Schedule time zone" value={rule.zone ?? ''}
          onChange={e => { const zone = e.target.value || undefined; set(items => items.map(item => item.id === rule.id ? { ...item, zone } : item)) }}>
          <option value="">Local time ({localZone})</option>{zones.map(zone => <option key={zone}>{zone}</option>)}
        </select>
        <Button small kind="ghost" icon="trash" title="Delete switch time" onClick={() => confirmAction({
          title: 'Delete switch time?', message: 'This removes one scheduled switch for ' + space.name + '.', action: 'Delete schedule',
          confirm: () => set(items => items.filter(item => item.id !== rule.id))
        })} />
      </div>
      <div className="row wrap gap-xs" role="group" aria-label="Switch weekdays">
        {WEEKDAYS.map((label, day) => <button type="button" className="chip-btn" key={label} aria-pressed={rule.days.includes(day)}
          onClick={() => set(items => items.map(item => item.id === rule.id ? {
            ...item, days: item.days.includes(day) ? item.days.filter(n => n !== day) : [...item.days, day]
          } : item))}>{label}</button>)}
      </div>
    </div>)}
    <Button small icon="plus" onClick={() => set(items => [...items, { id: uid(), time: '09:00', days: [1, 2, 3, 4, 5] }])}>Add switch time</Button>
  </>
}

function WorkspaceOptions({ displays, expanded }: { displays: DisplayInfo[]; expanded?:boolean }) {
  const desk = useData(d=>d.desktop)
  const pages = useData(d=>d.pages)
  const [name,setName] = useState('')
  const [pick,setPick] = useState('')
  const space = desk.spaces.find(s=>s.id===desk.active)!
  const otherLayouts = desktopSpaces(desk).filter(s => s.id !== space.id)
  const archived = desk.spaces.filter(s => s.workspaceId === space.workspaceId && s.archived)
  const layout = space.arrangements?.find(a=>a.id===pick)
  const positions = new Map(desk.widgets.filter(w=>w.space===space.id && !w.config.pinnedEverywhere).map(w=>[w.id,w]))
  const changed = Object.entries(layout?.positions ?? {}).filter(([id,p])=>{
    const w=positions.get(id)
    return w && (w.x!==p.x || w.y!==p.y || w.w!==p.w || w.h!==p.h)
  })
  function saveArrangement(): void {
    const label=name.trim()
    if(!label)return
    const arrangement={id:space.arrangements?.find(a=>a.name===label)?.id || uid(),name:label,
      positions:Object.fromEntries([...positions].map(([id,{x,y,w,h}])=>[id,{x,y,w,h}]))}
    act(d=>{const s=d.desktop.spaces.find(s=>s.id===space.id);if(s)s.arrangements=[...s.arrangements?.filter(a=>a.name!==label) ?? [],arrangement]})
    setPick(arrangement.id);setName('')
  }
  function restore(items: [string,PanelPlacement][]): void {
    act(d=>{for(const w of d.desktop.widgets){const p=items.find(([id])=>id===w.id)?.[1];if(p && w.space===space.id) { Object.assign(w,p); syncStackPosition(d.desktop.widgets, w) }}})
  }
  return <details className="workspace-options" open={expanded}><summary>Desktop workspace settings</summary>
    <div className="workspace-options-grid">
      <section><h4>Desktop workspace</h4>
      <div className="form-grid">
      <Field label="Name"><input className="input input-sm" aria-label="Workspace name" value={space.name} onChange={e => {
        const value = e.target.value
        act(d => { const target = d.desktop.spaces.find(item => item.id === space.id); if (target) target.name = value })
      }} /></Field>
      <Field label="Landing page" sub="Used when you return to this app workspace with this layout selected."><select className="input input-sm" aria-label="Workspace landing page" value={space.landingPage || ''} onChange={e=>act(d=>{d.desktop.spaces.find(s=>s.id===space.id)!.landingPage=e.target.value||undefined})}>
        <option value="">None</option>{Object.values(pages).filter(p=>!p.deletedAt&&!p.rowOf).map(p=><option key={p.id} value={p.id}>{p.title||'Untitled'}</option>)}
      </select></Field>
      <Field label="Quiet hours">
        <input className="input input-sm" type="time" aria-label="Quiet hours start" value={space.quietFrom || ''} onChange={e=>act(d=>{d.desktop.spaces.find(s=>s.id===space.id)!.quietFrom=e.target.value||undefined})}/>
        <input className="input input-sm" type="time" aria-label="Quiet hours end" value={space.quietUntil || ''} onChange={e=>act(d=>{d.desktop.spaces.find(s=>s.id===space.id)!.quietUntil=e.target.value||undefined})}/>
      </Field>
      {desk.workspaces.length > 1 && <Field label="Move to app workspace" sub={!otherLayouts.length ? 'Keep at least one layout in this app workspace.' : undefined}>
        <select className="input input-sm" aria-label="Move to app workspace" value="" disabled={!otherLayouts.length} onChange={e => {
          const workspaceId = e.target.value
          if (!workspaceId || !otherLayouts.length) return
          act(({ desktop }) => {
            desktop.spaces.find(s => s.id === space.id)!.workspaceId = workspaceId
            desktop.active = otherLayouts[0].id
            desktop.workspaces.find(w => w.id === space.workspaceId)!.lastDesktop = desktop.active
          })
          useDesk.setState({ selected: null })
        }}>
          <option value="">Choose workspace</option>
          {desk.workspaces.filter(w => w.id !== space.workspaceId).map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
      </Field>}
      <Field label="Manage layout"><div className="row gap-sm">
        <Button small disabled={!otherLayouts.length} onClick={() => {
          if (!otherLayouts.length) return
          act(({ desktop }) => {
            desktop.spaces.find(s => s.id === space.id)!.archived = true
            desktop.active = otherLayouts[0].id
            desktop.workspaces.find(w => w.id === space.workspaceId)!.lastDesktop = desktop.active
          })
          useDesk.setState({ selected: null })
        }}>Archive</Button>
      </div></Field>
      {!!archived.length && <Field label="Archived workspaces">{archived.map(s => <div key={s.id} className="row gap-sm">
        <Button small onClick={() => act(d => { const archived = d.desktop.spaces.find(x => x.id === s.id); if (archived) archived.archived = false })}>Restore {s.name}</Button>
        <Button small kind="ghost" icon="trash" title={`Delete ${s.name}`} onClick={() => removeSpace(s.id)} />
      </div>)}</Field>}
      </div></section>
      <section><h4>Scheduled switching</h4><WorkspaceSchedule /></section>
      <section><h4>Panel arrangements</h4>
      <p className="muted small">Save panel positions for a display setup and compare them before restoring.</p>
      <div className="form-grid">
      <Field label="Save panel arrangement"><input className="input input-sm" aria-label="Arrangement name" placeholder="Laptop or External monitor" value={name} onChange={e=>setName(e.target.value)} />
        <Button small disabled={!name.trim() || !positions.size} onClick={saveArrangement}>Save arrangement</Button>
      </Field>
      {!!space.arrangements?.length && <Field label="Compare with current"><select className="input input-sm" aria-label="Saved arrangement" value={layout?.id || ''} onChange={e=>setPick(e.target.value)}>
        <option value="">Pick an arrangement</option>{space.arrangements.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
      </select></Field>}
      {layout && <><ScreenMap displays={displays} widgets={[...positions.values()].filter(w=>layout.positions[w.id]).map(w=>({...w,...layout.positions[w.id]}))} selected={null} onSelect={()=>{}} readOnly/>
        <div className="row wrap gap-sm"><Button small disabled={!changed.length} onClick={()=>restore(changed)}>Restore moved panels ({changed.length})</Button>
          <Button small onClick={() => confirmAction({
          title: 'Delete saved arrangement?', message: 'Remove "' + layout.name + '" from this workspace?', action: 'Delete arrangement',
          confirm: () => act(d => {
            const target = d.desktop.spaces.find(s => s.id === space.id)
            if (target) target.arrangements = target.arrangements?.filter(a => a.id !== layout.id)
          })
        })}>Remove arrangement</Button>
        </div>
        {changed.map(([id,p])=><Field key={id} label={desktopPanelName(positions.get(id)!)}><Button small onClick={()=>restore([[id,p]])}>Restore panel</Button></Field>)}
      </>}
      </div></section>
    </div>
  </details>
}

function PlaceFields({ w, displays }: { w: DeskWidget; displays: DisplayInfo[] }): JSX.Element {
  const data=useData(d=>d)
  const neighbors = visibleDesktopPanels(activePanels(data.desktop)).filter(panel => panel.id !== w.id && !samePanelStack(w, panel) && (!w.group || w.group !== panel.group))
  const link=w.config.deskLink as WidgetSource|undefined
  const source=link ? linkedPanel(data,link) : w
  const savedButton=w.type!=='button' ? source?.config.footerButton : undefined
  const [movingButton,setMovingButton]=useState(false)
  const r = rectOf(w, displays)
  const set = (k: string, v: any): void => patchDesk(w.id, (x) => { x.config[k] = v }, 'dcfg:' + w.id + k)
  const num = (k: 'x' | 'y' | 'w' | 'h', v: number): void => patchDesk(w.id, (x) => {
    if (x.w <= 0 || x.h <= 0) { x.x = r.x; x.y = r.y; x.w = r.width; x.h = r.height }
    x[k] = k === 'w' ? Math.max(MIN_PANEL_WIDTH, v) : k === 'h' ? Math.max(MIN_PANEL_HEIGHT, v) : v
  }, 'dnum:' + w.id + k)
  return (
    <div className="form-grid">
      {w.group && (
        <Field label="Group" sub="Moves together with the panels it was combined with">
          <Button small kind="ghost" icon="ungroup" onClick={() => runCommand(w.id, 'ungroup')}>Separate</Button>
        </Field>
      )}
      {!!neighbors.length && <Field label="Combine with a panel"><SourceSelect label="Combine with a panel" value=""
        options={neighbors.map(panel=>({value:panel.id,label:desktopPanelName(panel,data)}))} onChange={id=>combineDesktopPanels(w.id,id)}/></Field>}
      {savedButton && <Button small kind="ghost" disabled={movingButton} icon="layers" onClick={async()=>{
        setMovingButton(true)
        try{
          const id=await addDesktopWidget('button',{x:r.x,y:r.y+r.height,space:w.space,config:structuredClone(savedButton),style:{header:false}})
          combineDesktopPanels(w.id,id)
          if(link)act(d=>editLinkedPanel(d,link,c=>{delete c.footerButton}))
          else patchDesk(w.id,panel=>{delete panel.config.footerButton})
        }finally{setMovingButton(false)}
      }}>Move saved button to its own panel</Button>}
      <WorkspaceDestination w={w} displays={displays}/>
      <Field label="Clickable" sub="Turn off to pass clicks to the desktop in View mode"><Toggle checked={!w.config.clickThrough} onChange={v => set('clickThrough', !v)} /></Field>
      <Field label="Reset"><Button small icon="refresh" onClick={() => void resetDesktopPanelPosition(w.id)}>Reset position</Button></Field>
      <Field label="Position">
        <div className="panel-number-pair">
          <PanelCoordinate label="X" value={r.x} save={value => num('x', value)} />
          <PanelCoordinate label="Y" value={r.y} save={value => num('y', value)} />
        </div>
      </Field>
      <Field label="Size">
        <div className="panel-number-pair">
          <PanelCoordinate label="Width" min={MIN_PANEL_WIDTH} value={r.width} save={value => num('w', value)} />
          <PanelCoordinate label="Height" min={MIN_PANEL_HEIGHT} value={r.height} save={value => num('h', value)} />
        </div>
      </Field>
      {displays.length > 0 && (
        <Field label="Screen">
          {displays.map((dp, i) => (
            <Button key={dp.id} small kind="ghost" onClick={() => patchDesk(w.id, (x) => {
              const a = dp.workArea
              const ww = Math.min(r.width, a.width - 48)
              const hh = Math.min(r.height, a.height - 48)
              x.w = ww; x.h = hh; x.x = Math.round(a.x + (a.width - ww) / 2); x.y = Math.round(a.y + (a.height - hh) / 2)
            })}>{`${i + 1}${dp.primary ? ' (main)' : ''}`}</Button>
          ))}
          <Button small kind="ghost" icon="expand" onClick={() => {
            const dp = displays.find((x) => r.x >= x.bounds.x && r.x < x.bounds.x + x.bounds.width) ?? displays[0]
            patchDesk(w.id, (x) => { const a = dp.workArea; x.x = a.x + 12; x.y = a.y + 12; x.w = a.width - 24; x.h = a.height - 24 })
          }}>Fill screen</Button>
        </Field>
      )}
    </div>
  )
}

/** Settings of one panel, opened right under its row. */
function PanelCoordinate({ label, value, min, save }: { label: string; value: number; min?: number; save: (n: number) => void }): JSX.Element {
  return <label>{label}<input className="input input-sm" type="number" min={min} key={Math.round(value)}
    defaultValue={Math.round(value)} onKeyDown={event => {
      if (event.key === 'Enter') event.currentTarget.blur()
      if (event.key === 'Escape') { event.currentTarget.value = String(Math.round(value)); event.currentTarget.blur() }
    }} onBlur={event => {
      const field = event.currentTarget
      const next = Number.isFinite(field.valueAsNumber) ? Math.max(min ?? -Infinity, Math.round(field.valueAsNumber)) : Math.round(value)
      field.value = String(next)
      if (next !== Math.round(value)) save(next)
    }} /></label>
}

function Inspector({ w, displays, editing, onAppearance, appearanceOpen }: { w: DeskWidget; displays: DisplayInfo[]; editing: boolean; onAppearance: (id:string, button:HTMLButtonElement)=>void; appearanceOpen?:boolean }): JSX.Element {
  const [tab, setTab] = useState<'content' | 'layout' | 'style' | 'place' | 'stack'>('content')
  const [preview, setPreview] = useState(true)
  const data = useData(d => d)
  const patch: Patch = (fn, key) => patchDesk(w.id, fn, key)
  return (
    <div className="desk-inspector" data-preview={preview}>
      <div className="desk-inspector-preview">
        <div className="panel-preview-heading">
          {editing ? <Button small kind="ghost" icon={preview ? 'eye-off' : 'eye'} expanded={preview}
            onClick={() => setPreview(value => !value)}>{preview ? 'Hide preview' : 'Show preview'}</Button> : <strong>Preview</strong>}
        </div>
        {preview && !appearanceOpen && <>
          <LayoutViewContext.Provider value={!editing}><ResizablePanelPreview key={w.id} w={w} st={desktopPanelStyle(w,data)} patch={patch} displays={displays}/></LayoutViewContext.Provider>
        </>}
      </div>
      {editing && <div className="desk-inspector-fields">
        <PanelSettingsTabs desktop value={tab} onChange={setTab} />
        {tab === 'content' && <ContentFields w={w} patch={patch} />}
        {tab === 'layout' && <DesktopLayoutFields w={w} patch={patch} />}
        {tab === 'style' && <>
          <PanelAppearanceSettings w={w} patch={patch} onAppearance={button=>onAppearance(w.id,button)} />
          <Button small kind="ghost" icon="layers" onClick={()=>confirmAction({
            title:'Use this look as the shared desktop style?',
            message:'Panels that use the shared style will pick up these appearance choices.',
            action:'Use as shared style',
            danger:false,
            confirm:()=>act(d=>{d.desktop.style={...d.desktop.style,...w.style}})
          })}>Use as shared desktop style</Button>
        </>}
        {tab === 'place' && <PlaceFields w={w} displays={displays} />}
        {tab === 'stack' && <StackSettings panel={w} />}
      </div>}
    </div>
  )
}

function StackSettings({ panel }: { panel: DeskWidget }): JSX.Element {
  const data = useData(d => d)
  const members = stackMembers(panel, data.desktop.widgets)
  const others = activePanels(data.desktop).filter(w => w.id !== panel.id && w.space === panel.space && w.w > 0 && !samePanelStack(w, panel))
  return <section className="panel-stack-settings">
    <h3>Panel stack</h3>
    {members.length > 1 && <>
      <div className="stack-members">{members.map((member, index) => {
        const name = desktopPanelName(member, data)
        return <div className="stack-member" key={member.id}>
          <button className="stack-member-name" type="button" title="Show this panel" disabled={member.hidden}
            aria-current={member.config.stackFront ? 'true' : undefined} onClick={() => showStackPanel(member.id)}>
            <Icon name={member.config.stackFront ? 'eye' : widgetDef(member.type).icon} size={15} /><span className="ellipsis">{name}</span>
          </button>
          <button type="button" className="icon-btn" aria-label={`Move ${name} earlier`} disabled={index === 0} onClick={() => moveStackPanel(member.id, -1)}><Icon name="chevron-up" size={14} /></button>
          <button type="button" className="icon-btn" aria-label={`Move ${name} later`} disabled={index === members.length - 1} onClick={() => moveStackPanel(member.id, 1)}><Icon name="chevron-down" size={14} /></button>
          <button type="button" className="icon-btn" aria-label={`Remove ${name} from stack`} onClick={() => unstackDesktopPanel(member.id)}><Icon name="x" size={14} /></button>
        </div>
      })}</div>
      <div className="form-grid">
        <Field label="Switcher position"><Segmented small value={panel.config.stackControls ?? 'right'}
          options={['left', 'right', 'top', 'bottom'].map(value => ({ value, label: value[0].toUpperCase() + value.slice(1) }))}
          onChange={value => setStackControls(panel.id, 'stackControls', value)} /></Field>
        <Field label="Scroll to switch panels" sub="Scroll over the switcher or a part of the panel without scrollable content."><Toggle checked={panel.config.stackWheel !== false} onChange={value => setStackControls(panel.id, 'stackWheel', value)} /></Field>
      </div>
    </>}
    {panel.w > 0 && !!others.length && <SourceSelect label="Add panel to stack" value="" placeholder="Add panel to stack"
      options={others.map(w => ({ value: w.id, label: desktopPanelName(w, data) }))} onChange={id => stackDesktopPanels(panel.id, id)} />}
  </section>
}

function removePanel(id: string): void {
  runCommand(id, 'remove')
}

function PanelRow({ w, open, displays, editing, onAppearance, appearanceOpen, onChoose }: { onChoose?: (event?:Pick<React.MouseEvent,'ctrlKey'|'metaKey'|'shiftKey'>)=>void; w: DeskWidget; open: boolean; displays: DisplayInfo[]; editing: boolean; onAppearance:(id:string,button:HTMLButtonElement)=>void; appearanceOpen?:boolean }): JSX.Element {
  const data = useData((d) => d)
  const [menu,setMenu] = useState<{x:number;y:number}|null>(null)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { if (open) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [open])
  const title = desktopPanelName(w,data)
  const def = widgetDef(w.type)
  const stop = (fn: () => void) => (e: React.MouseEvent): void => { e.stopPropagation(); fn() }
  return (
    <div ref={ref} className={`desk-entry ${open ? 'open' : ''} ${w.hidden ? 'is-hidden' : ''}`}>
      <div className="desk-item" role="button" tabIndex={0} aria-expanded={open} aria-keyshortcuts="Shift+F10 ContextMenu"
        onContextMenu={event=>{event.preventDefault();setMenu({x:event.clientX,y:event.clientY})}} onKeyDown={e => {
        if (e.target !== e.currentTarget) return
        if (e.key === 'Delete') { e.preventDefault(); e.stopPropagation(); removePanel(w.id); return }
        if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
          e.preventDefault()
          const box=e.currentTarget.getBoundingClientRect()
          setMenu({x:box.left,y:box.bottom})
          return
        }
        if (!['Enter', ' '].includes(e.key)) return
        e.preventDefault()
        if(onChoose)onChoose(e);else useDesk.setState({ selected: open ? null : w.id })
      }} onClick={event=>onChoose?onChoose(event):useDesk.setState({ selected: open ? null : w.id })}>
        <span className="widget-pick-icon sm"><Icon name={def.icon} size={15} /></span>
        <span className="grow min0">
          <span className="ellipsis d-block">{title || def.name}</span>
          {title && title !== def.name && <span className="muted small ellipsis d-block">{def.name}</span>}
        </span>
        <span className="desk-item-actions">
          <button className="icon-btn" title="Panel settings" aria-label={`Settings for ${title || def.name}`} onClick={stop(() => useDesk.setState({ selected:w.id, customizing:true }))}><Icon name="settings" size={14}/></button>
          <button className="icon-btn" title={w.hidden ? 'Show' : 'Hide'} onClick={stop(() => patchDesk(w.id, (x) => { x.hidden = !x.hidden }))}><Icon name={w.hidden ? 'eyeOff' : 'eye'} size={14} /></button>
          {editing && <button className="icon-btn" title="Reset position" aria-label={'Reset position of '+title} onClick={stop(()=>void resetDesktopPanelPosition(w.id))}><Icon name="restore" size={14}/></button>}
          {editing && <button className="icon-btn" title="Duplicate" onClick={stop(() => runCommand(w.id, 'duplicate'))}><Icon name="copy" size={14} /></button>}
          <button className="icon-btn danger" aria-label={`Remove ${title || def.name}`} title="Remove panel (Delete)" onClick={stop(() => removePanel(w.id))}><Icon name="trash" size={14} /></button>
        </span>
        <Icon name="chevron-down" size={14} className={`desk-chev muted ${open ? 'open' : ''}`} />
      </div>
      {open && <Inspector key={w.id} w={w} displays={displays} editing={editing} onAppearance={onAppearance} appearanceOpen={appearanceOpen} />}
      {menu && <Popover anchor={menu} onClose={()=>setMenu(null)}><Menu autoFocus onClose={()=>setMenu(null)} items={[
        {label:'Panel settings',icon:'settings',onClick:()=>useDesk.setState({ selected:w.id,customizing:true })},
        {label:w.hidden?'Show panel':'Hide panel',icon:w.hidden?'eye':'eyeOff',onClick:()=>patchDesk(w.id,panel=>{panel.hidden=!panel.hidden})},
        {label:'Remove panel',icon:'trash',danger:true,onClick:()=>removePanel(w.id)}
      ]}/></Popover>}
    </div>
  )
}

// ---------- adding panels ----------

type Cat = 'Page panels' | ReturnType<typeof insertPanelCategory>
const SIZES = [{ value: 0.75, label: 'Small' }, { value: 1, label: 'Medium' }, { value: 1.35, label: 'Large' }]

function draftOf(type: WidgetType, scale: number): DeskWidget {
  const [w, h] = panelSize(type)
  return { id: 'draft', type, config: initialConfig(type, getData()), style: {}, x: 0, y: 0, w: Math.round(w * scale), h: Math.round(h * scale), layer: 'desktop', space: getData().desktop.active, createdAt: Date.now() } as DeskWidget
}

/** Choose a page source or standalone utility and set up its desktop placement. */
function AddPanel({ onClose }: { onClose: () => void }): JSX.Element {
  const displays = useDisplays()
  const [q, setQ] = useState('')
  const data=useData(d=>d)
  const eligible = useMemo(() => desktopAvailability(data), [data])
  const catalog = useMemo(() => {
    return WIDGETS.filter(w => eligible(w.type) || insertPanelCategory(w)==='Connections').sort((a,b) =>
      categoryRank(insertPanelCategory(a)) - categoryRank(insertPanelCategory(b)) || a.name.localeCompare(b.name))
  }, [eligible])
  const categories = [...new Set(catalog.map(insertPanelCategory))].filter(group=>group!=='Connections')
  const [cat, setCat] = useState<Cat>('All panels')
  const [choosingSource, setChoosingSource] = useState<WidgetType | null>(null)
  const categoryNames = ['All panels','Connections','Page panels',...categories]
  const changeCategory = (id:Cat):void => {
    setCat(id); setDraft(null); setChoosingSource(null); setError('')
  }
  const { tagsFor, matches, tagProps, controls } = usePanelTags(catalog)
  const [scale, setScale] = useState(1)
  const [screen, setScreen] = useState<number | undefined>(undefined)
  const [tab, setTab] = useState<'content' | 'layout' | 'style'>('content')
  const [draft, setDraft] = useState<DeskWidget | null>(null)
  const [draftAppearance,setDraftAppearance] = useState(false)
  const draftAppearanceTrigger = useRef<HTMLButtonElement | null>(null)
  const [count, setCount] = useState(0)
  const [adding,setAdding] = useState(false)
  const [error,setError] = useState('')
  const pending = useRef(false)
  const patch: Patch = edit => setDraft(current => {
    if (!current) return null
    const copy = structuredClone(current)
    edit(copy)
    return copy
  })
  const term = q.trim().toLowerCase()
  const sourceItems = useMemo(() => {
    // A page panel and its desktop mirrors share one source.
    const seen = new Set<string>()
    return panelSources(data, panel=>widgetTitle(panel,data)?.trim() || widgetDef(panel.type).name)
      .filter(item => {
        if (isWorkflowType(item.type)) return false
        const origin = canonicalPanelSource(data, item.source)
        if (!origin) return false
        const key = panelSourceKey(origin)
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
  }, [data])
  const available = catalog.filter(w => {
    const tags = tagsFor(w.type)
    const text = [w.type,w.name,w.desc,insertPanelCategory(w),panelFamily(w.type,true)?.name,...tags].join(' ').toLowerCase()
    return matches(w.type) && term.split(/\s+/).every(word=>text.includes(word))
  })
  const list = cat==='All panels' ? available.filter(w=>insertPanelCategory(w)!=='Connections') : available.filter(w => insertPanelCategory(w) === cat)
  const link = draft?.config.deskLink as WidgetSource | undefined
  const selectedSource = link && sourceItems.find(item=>item.key===panelSourceKey(link))
  const sourcesFor = (type: WidgetType) => sourceItems.filter(item => item.type === type &&
    (item.source.page !== null || cat === 'Page panels'))
  const matching = draft ? sourcesFor(draft.type) : []
  const showDraft = draft && (cat !== 'Page panels' || !!selectedSource)
  const [baseWidth,baseHeight] = draft ? panelSize(draft.type) : [0,0]
  const sizePreset = SIZES.find(({value})=>draft?.w===Math.round(baseWidth*value) && draft?.h===Math.round(baseHeight*value))?.value ?? 0

  const fromSource = (item:NamedPanel):DeskWidget => ({
    ...draftOf(item.type, scale), config:{deskLink:item.source}
  })
  const pickSource = (item:NamedPanel):void => { setDraft(fromSource(item)); setTab('content'); setError('') }
  const draftFor = (type:WidgetType):DeskWidget => {
    const sources = sourcesFor(type)
    const source = type==='mood-board' ? sources.find(item=>item.source.block) :
      ['tasks','list','reading','workout','study','wishlist','database','dashboard','pageview','goals','habits'].includes(type) ? sources[0] : undefined
    return source ? fromSource(source) : draftOf(type, scale)
  }
  const sourceChoice = useSourceChoice()
  const pick = (type:WidgetType):void => {
    const multiple = sourcesFor(type).length > 1
    setChoosingSource(multiple ? type : null)
    setDraft(null)
    if (!multiple) {
      const next=draftFor(type)
      if (next.config.deskLink) setDraft(next)
      else sourceChoice.request(type, config=>setDraft({...next,config:{...next.config,...config}}))
    }
    setTab('content')
    setError('')
  }
  const resize = (k: number): void => {
    if (!draft) return
    setScale(k)
    const [w,h]=panelSize(draft.type)
    patch(x=>{x.w=Math.max(MIN_PANEL_WIDTH,Math.round(w*k));x.h=Math.max(MIN_PANEL_HEIGHT,Math.round(h*k))})
  }
  const add = async (d: DeskWidget, close: boolean): Promise<void> => {
    if (pending.current) return
    if (!d.config.deskLink && !desktopAvailability(getData())(d.type)) {
      setError('This view needs a source. Choose an existing panel or set up its source first.')
      return
    }
    const origin = d.config.deskLink && canonicalPanelSource(getData(),d.config.deskLink)
    if (d.config.deskLink && !origin) { setError('This source is unavailable. Choose another panel.'); return }
    const { id: _id, x: _x, y: _y, createdAt: _c, space: _s, ...init } = d
    if (origin) init.config = {...init.config,deskLink:origin}
    pending.current=true
    setAdding(true)
    setError('')
    try {
      const id = await addDesktopWidget(d.type, init, screen)
      setCount(n => n + 1)
      if (close) { useDesk.setState({ selected: id }); onClose() }
    } catch {
      setError('The panel could not be added. Try again.')
    } finally {
      pending.current=false
      setAdding(false)
    }
  }
  return (
    <Modal onClose={onClose} width={1080} className="add-panel panel-settings" title="Add a panel">
      {sourceChoice.dialog}
      {draftAppearance && draft && <DesktopAppearanceEditor panel={draft} displays={displays} patch={patch} draft onBack={()=>{
        setDraftAppearance(false)
        requestAnimationFrame(()=>draftAppearanceTrigger.current?.focus())
      }}/>}
      <div className="add-panel-layout" hidden={draftAppearance}>
        <nav className="add-panel-cats">
          <div className="add-panel-search"><Icon name="search" size={14} /><input autoFocus type="search" className="input-bare" aria-label="Search panels" placeholder="Search panels" value={q} onChange={e=>{setQ(e.target.value);changeCategory(cat)}} /></div>
          <select className="input compact-categories" aria-label="Panel category" value={cat} onChange={e=>changeCategory(e.target.value as Cat)}>
            {categoryNames.map(id=><option key={id} value={id}>{id==='Page panels'?'Link existing':id}</option>)}
          </select>
          {categoryNames.map(id => (
            <button key={id} aria-pressed={cat===id} className={cat===id?'active':''} onClick={()=>changeCategory(id)}>
              <Icon name={id==='Page panels'?'link':catalog.find(w=>insertPanelCategory(w)===id)?.icon ?? 'shapes'} size={14}/>
              <span className="grow">{id==='Page panels'?'Link existing':id}</span>
              <span className="muted small">{id==='Page panels'?sourceItems.length:id==='All panels'?available.filter(w=>insertPanelCategory(w)!=='Connections').length:available.filter(w=>insertPanelCategory(w)===id).length}</span>
            </button>
          ))}
        </nav>
        <div className="add-panel-list" key={cat}>
          {cat === 'Page panels' ? <PagePanelChoices options={sourceItems} selected={link} choose={pickSource} query={q} /> : <>
            <div className="row between wrap gap-xs gallery-scope">
              <strong>{cat}</strong>
              {controls}
            </div>
            {(cat==='Connections'?['Connected','Not connected']:categories).map(group=>{
              const choices=list.filter(w=>(cat==='Connections' ? connectionGroup(w.type, eligible) : insertPanelCategory(w))===group)
              if (!choices.length) return null
              return <section key={group} className="picker-section">
                {(cat==='All panels'||cat==='Connections') && <h3 className="section-label">{group}</h3>}
                <div className="widget-gallery">{choices.map(w=>
                  <button key={w.type} type="button" {...tagProps(w)} className="widget-pick glass" aria-pressed={choosingSource===w.type || (!!showDraft && draft?.type===w.type)}
                    onClick={()=>{if(group==='Not connected'){onClose();openView('@connections')} else pick(w.type)}} onDoubleClick={()=>{if(group!=='Not connected' && sourcesFor(w.type).length<2 && sourceChoices(w.type,data).length<2)void add(draftFor(w.type),true)}}>
                    <span className="widget-pick-icon"><Icon name={w.icon} size={17}/></span>
                    <span className="strong">{w.name}</span><span className="muted small">{group==='Not connected'?'Set up connection':w.desc}</span>
                    {!!tagsFor(w.type).length && <CatalogTagLabels tags={tagsFor(w.type)} />}
                  </button>)}</div>
              </section>
            })}
            {!list.length && <p className="muted small add-panel-none">{missingPanelHint(WIDGETS,eligible,q) || 'No matching panels. Try another category or filter.'}</p>}
          </>}
        </div>
        <div className="add-panel-setup">
          {choosingSource ? <div className="source-decision">
            <h3>{widgetDef(choosingSource).name}</h3>
            <p className="muted small">Choose which source to keep in sync.</p>
            {sourcesFor(choosingSource).map(item=><button key={item.key} className="page-panel-choice" onClick={()=>{
              setChoosingSource(null); pickSource(item)
            }}><Icon name="link" size={15}/><span><strong>{item.name}</strong>{item.name!==item.pageName && <small>{item.pageName}</small>}</span></button>)}
            {choosingSource!=='mood-board' && <Button small kind="ghost" onClick={()=>{
              setDraft(draftOf(choosingSource,scale)); setChoosingSource(null)
            }}>Use independent settings</Button>}
          </div> : !showDraft ? <p className="muted small">Choose a panel to preview it.</p> : <>
          <div className="add-panel-preview-title"><strong>{selectedSource?.name || widgetDef(draft.type).name}</strong><span className="muted small">{draft.w} × {draft.h} px</span></div>
          <ResizablePanelPreview key={draft.type} w={draft} st={desktopPanelStyle(draft,data)} patch={patch} displays={displays}/>
          <PanelSettingsTabs value={tab} onChange={setTab} />
          <div className="add-panel-fields">
            {tab==='layout' && <div className="form-grid panel-form add-panel-dimensions">
              <Field label="Size preset"><Segmented small value={sizePreset} onChange={resize} options={SIZES} /></Field>
              {displays.length > 1 && (
                <Field label="Screen">
                  <Segmented small value={screen ?? -1} onChange={(v) => setScreen(v === -1 ? undefined : v)} options={[{ value: -1, label: 'Main' }, ...displays.filter((x) => !x.primary).map((x) => ({ value: x.id, label: String(displays.indexOf(x) + 1) }))]} />
                </Field>
              )}
              <PanelCoordinate label="Width (px)" min={MIN_PANEL_WIDTH} value={draft.w} save={value=>patch(panel=>{panel.w=value})}/>
              <PanelCoordinate label="Height (px)" min={MIN_PANEL_HEIGHT} value={draft.h} save={value=>patch(panel=>{panel.h=value})}/>
            </div>}
            {tab === 'content' ? <>
              {!!matching.length && <Field label="Source"><SourceSelect label="Panel source" value={selectedSource?.key ?? 'independent'}
                options={[
                  ...(draft.type === 'mood-board' || cat === 'Page panels' ? [] : [{value:'independent', label:'Independent settings'}]),
                  ...matching.map(item=>({value:item.key,label:item.name,detail:item.pageName}))
                ]}
                onChange={key=>{
                  const item=matching.find(option=>option.key===key)
                  patch(panel=>{
                    const { presentation, followDesktopAppearance } = panel.config
                    panel.config = item ? {deskLink:item.source, presentation, followDesktopAppearance}
                      : {...initialConfig(panel.type,data), ...presentation, followDesktopAppearance}
                  })
                  setError('')
                }}/></Field>}
              {link ? <p className="panel-link-note">Content follows the source. Layout and style apply here.</p>
                : <ContentFields w={draft} patch={patch} />}
            </> : tab==='layout' ? <DesktopLayoutFields w={draft} patch={patch}/> :
              <PanelAppearanceSettings w={draft} patch={patch} onAppearance={button=>{draftAppearanceTrigger.current=button;setDraftAppearance(true)}}/>}
          </div>
          {error && <p className="danger small" role="alert">{error}</p>}
          <div className="row gap-sm add-panel-go">
            {count > 0 && <span className="muted small" role="status">{count} added</span>}
            <div className="spacer" />
            <Button small kind="ghost" disabled={adding} icon="plus" onClick={() => { void add(draft, false) }}>Add and keep open</Button>
            <Button small kind="primary" disabled={adding} icon="check" onClick={() => { void add(draft, true) }}>Add to desktop</Button>
          </div>
          </>}
        </div>
      </div>
    </Modal>
  )
}

export function DesktopPage(): JSX.Element {
  const desk = useData((d) => d.desktop)
  const [creating, setCreating] = useState(false)
  const [movingGrid, setMovingGrid] = useState(false)
  const [desktopOptions,setDesktopOptions]=useState<'workspace'|'grid'|null>(null)
  const selectionAnchor=useRef<string>()
  const [bulkIds,setBulkIds] = useState<string[] | null>(null)
  const [bulkAppearance,setBulkAppearance] = useState(false)
  const [appearanceId,setAppearanceId] = useState<string | null>(null)
  const appearanceTrigger = useRef<HTMLButtonElement | null>(null)
  const clipboard = usePanelClipboard(state=>state.panels)
  const selected = useDesk((s) => s.selected)
  const editing = useDesk((s) => s.editing)
  const [workspaceMenu, setWorkspaceMenu] = useState<{id:string;x:number;y:number} | null>(null)
  const customizing = useDesk(s => !!s.customizing)
  const displays = useDisplays()
  const adding = useDesk((s) => !!s.adding)
  const setAdding = (v: boolean): void => useDesk.setState({ adding: v })
  const panels = activePanels(desk)
  const activePanel = panels.find(w => w.id === selected)
  const appearancePanel = panels.find(w=>w.id===appearanceId)
  const openAppearance = (id:string, button:HTMLButtonElement):void=>{
    appearanceTrigger.current=button
    setAppearanceId(id)
  }
  const closeAppearance = ():void=>{
    setAppearanceId(null)
    requestAnimationFrame(()=>appearanceTrigger.current?.focus())
  }
  useEffect(()=>{if(appearanceId && !appearancePanel)setAppearanceId(null)},[appearanceId,appearancePanel])
  const picked = (bulkIds ?? []).flatMap(id=>panels.find(panel=>panel.id===id) ?? [])
  const reference = picked[0]
  const referenceDisplay = reference && panelDisplay(reference,displays)
  const canArrangeBulk = picked.length>1 && picked.every(panel=>!panel.locked && !panel.group && !panel.config.stackId && panel.w>0 && panel.h>0)
  const canAlignBulk = canArrangeBulk && picked.every(panel=>panelDisplay(panel,displays)?.id===referenceDisplay?.id)
  const toggleBulk = (id:string):void=>setBulkIds(ids=>ids?.includes(id) ? ids.filter(value=>value!==id) : [...ids ?? [],id])
  const chooseRow=(id:string,event?:Pick<React.MouseEvent,'ctrlKey'|'metaKey'|'shiftKey'>):void=>{
    const anchor=selectionAnchor.current??selected
    if(editing&&event?.shiftKey&&anchor){
      const first=panels.findIndex(panel=>panel.id===anchor)
      const last=panels.findIndex(panel=>panel.id===id)
      if(first>=0&&last>=0){
        const range=panels.slice(Math.min(first,last),Math.max(first,last)+1).map(panel=>panel.id)
        setBulkIds(current=>event.ctrlKey||event.metaKey?[...new Set([...(current??[]),...range])]:range)
        return
      }
    }
    selectionAnchor.current=id
    if(editing&&(event?.ctrlKey||event?.metaKey||bulkIds)){
      if(bulkIds===null&&selected&&selected!==id)setBulkIds([selected,id]);else toggleBulk(id)
      return
    }
    useDesk.setState({selected:selected===id?null:id})
  }
  const editBulk = (edit:(panel:DeskWidget)=>void):void=>{
    if (!editing || picked.length<2) return
    const ids = new Set(picked.map(panel=>panel.id))
    act(data=>{for (const panel of activePanels(data.desktop)) if (ids.has(panel.id)) edit(panel)})
    toast(`${ids.size} panels updated`,{undo:true})
  }
  const applyGeometry = (mode:'left'|'top'|'size'):void=>{
    if (!reference || !canArrangeBulk || mode!=='size' && !canAlignBulk) return
    editBulk(panel=>{
      const area = panelDisplay(panel,displays)?.workArea
      if (mode==='size') {
        panel.w = area ? Math.min(reference.w,area.width) : reference.w
        panel.h = area ? Math.min(reference.h,area.height) : reference.h
      } else if (mode==='left') panel.x = reference.x
      else panel.y = reference.y
      if (area) {
        panel.x = Math.max(area.x,Math.min(panel.x,area.x+area.width-panel.w))
        panel.y = Math.max(area.y,Math.min(panel.y,area.y+area.height-panel.h))
      }
    })
  }
  const showScreenGrid = gridMode(desk.screenGrid)
  const grid = gridAppearance(desk.gridAppearance)
  const setGrid = (change: Partial<GridAppearance>): void => act(d => { d.desktop.gridAppearance = gridAppearance({ ...grid, ...change }) }, { key: Object.keys(change).map(k => 'desktop-grid-' + k).join(':') })
  useEffect(() => { if (!editing) setMovingGrid(false); setBulkIds(null); setBulkAppearance(false) }, [editing,desk.active])
  const copySelection = ():void=>copyPanels((picked.length ? picked : activePanel ? [activePanel] : []).map(desktopPanelCopy))
  const pasteSelection = ():void=>{void pasteDesktopPanels(clipboard).catch(()=>toast('Could not paste panels.',{kind:'error'}))}
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement
      if (e.defaultPrevented || e.key !== 'Delete' || adding || movingGrid || bulkIds ||
        !t.closest('.page-desktop') || t.closest('input, textarea, select, [contenteditable="true"]')) return
      const id = useDesk.getState().selected
      if (id && getData().desktop.widgets.some((x) => x.id === id)) { e.preventDefault(); removePanel(id) }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [adding, movingGrid, bulkIds])
  return (
    <>
    {appearancePanel && <DesktopAppearanceEditor key={appearancePanel.id} panel={appearancePanel} displays={displays}
      patch={(edit,key)=>patchDesk(appearancePanel.id,edit,key)} onBack={closeAppearance}/>}
    <div className="page full page-desktop" hidden={!!appearancePanel} data-mode={editing ? "edit" : "view"} onKeyDown={event=>{
      const target = event.target as HTMLElement
      if (!editing || event.defaultPrevented || !event.currentTarget.contains(target) || target.closest('input, select, textarea, [contenteditable]') || !(event.ctrlKey || event.metaKey)) return
      if(event.key.toLowerCase()==='c' && (picked.length || activePanel)) {event.preventDefault();copySelection()}
      if(event.key.toLowerCase()==='v' && clipboard.length) {event.preventDefault();pasteSelection()}
    }}>
      <div className="page-header row between">
        <h1 className="page-title static">Desktop</h1>
        <div className="row wrap gap-sm">
          <Button small kind="ghost" icon={customizing ? 'left' : 'settings'} onClick={() => useDesk.setState({ customizing: !customizing })}>{customizing ? 'Back to desktop' : 'Customize'}</Button>
          <ModeSwitch scope="Desktop" editing={editing} onChange={setDeskEditing} />
        </div>
      </div>
      <div className="space-tabs" role="group" aria-label="Desktop workspaces">
        {desk.workspaces.length > 1 && <span className="muted small">{currentAppWorkspace(desk).name}</span>}
        {desktopSpaces(desk).map((s) => (
          <button key={s.id} onContextMenu={e=>{e.preventDefault(); e.stopPropagation(); setWorkspaceMenu({id:s.id,x:e.clientX,y:e.clientY})}} aria-pressed={s.id === desk.active} className={`space-tab ${s.id === desk.active ? 'active' : ''}`} onClick={() => switchSpace(s.id)}>
            {s.icon && <Glyph value={s.icon} color={s.iconColor} size={14} />}
            <span>{s.name}</span>
            <span className="space-tab-count">{desk.widgets.filter((w) => panelInWorkspace(w,s.id) && !w.hidden).length}</span>
          </button>
        ))}
        <button className="space-tab add" aria-label="New desktop workspace" title="New desktop workspace" onClick={() => setCreating(true)}><Icon name="plus" size={14} /></button>
        {workspaceMenu && <Popover anchor={workspaceMenu} onClose={()=>setWorkspaceMenu(null)}>
          <Menu autoFocus onClose={()=>setWorkspaceMenu(null)} items={[{ label:'Delete desktop workspace', icon:'trash', danger:true, onClick:()=>removeSpace(workspaceMenu.id) }]}/>
        </Popover>}
      </div>
      {customizing ? <section className="desktop-customizer">
        <aside className="desktop-customizer-list">
          <div className="row between gap-sm"><strong>Customize</strong><Button small kind="ghost" icon="palette" title="Shared panel style" onClick={() => openLook('desktop')} /></div>
          {panels.map(w => <button key={w.id} type="button" className={'page-panel-choice' + (w.id === activePanel?.id ? ' active' : '')} onClick={() => useDesk.setState({ selected: w.id })}>
            <Icon name={widgetDef(w.type).icon} size={15} /><span className="ellipsis">{desktopPanelName(w)}</span>
          </button>)}
        </aside>
        {activePanel ? <div className="desktop-customizer-main">
          <div className="row between gap-sm wrap"><h2>{desktopPanelName(activePanel)}</h2><Button small icon="trash" onClick={()=>removePanel(activePanel.id)}>Remove panel</Button></div>
          <Inspector key={activePanel.id} w={activePanel} displays={displays} editing onAppearance={openAppearance} appearanceOpen={!!appearancePanel} />
        </div> : <div className="muted">{panels.length ? 'Select a panel to customize it.' : 'Add a panel to this workspace to customize it.'}</div>}
      </section> : <>
      <div className="desk-toolbar">
        {editing && <>
          <button type="button" className="btn btn-sm" aria-expanded={desktopOptions==='workspace'} onClick={()=>setDesktopOptions(value=>value==='workspace'?null:'workspace')}>Workspace settings</button>
          <button type="button" className="btn btn-sm" aria-expanded={desktopOptions==='grid'} onClick={()=>setDesktopOptions(value=>value==='grid'?null:'grid')}>Desktop grid</button>
        </>}
        <label className="desk-switch"><span>Wallpaper refresh</span><Toggle id="desktop-wallpaper-refresh" checked={!!desk.animatedWallpaper} onChange={value=>act(d=>{d.desktop.animatedWallpaper=value})}/></label>
        <label className="desk-switch"><span>Panel clicks</span><Toggle checked={!desk.passThrough} onChange={value=>act(d=>{d.desktop.passThrough=!value})}/></label>
        <label className="desk-switch"><span>Show on desktop</span><Toggle checked={desk.enabled} onChange={value=>act(d=>{d.desktop.enabled=value})}/></label>
      {editing && <PanelBulkTools selecting={bulkIds!==null} count={picked.length} canPaste={!!clipboard.length}
        onToggle={()=>setBulkIds(ids=>ids ? null : [])} onAll={()=>setBulkIds(panels.map(panel=>panel.id))} onClear={()=>setBulkIds([])}
        onCopy={copySelection} onPaste={pasteSelection} actions={[
          {label:'Edit appearance',icon:'palette',onClick:()=>setBulkAppearance(true)},
          {label:'Match first panel’s size',icon:'resize',disabled:!canArrangeBulk,onClick:()=>applyGeometry('size')},
          {label:'Align left',icon:'alignLeft',disabled:!canAlignBulk,onClick:()=>applyGeometry('left')},
          {label:'Align top',icon:'arrowUp',disabled:!canAlignBulk,onClick:()=>applyGeometry('top')}
        ]}/>}
      </div>
      {!isDesktop && <div className="field-note"><Icon name="info" size={13} /> Panels open on your Windows desktop in the installed app. Here you can set them up and preview them.</div>}
      {editing && <>
        {desktopOptions==='workspace'&&<WorkspaceOptions key={desk.active} displays={displays} expanded/>}
        <details className="desktop-grid-toolbar" open={desktopOptions==='grid'||movingGrid||undefined}>
          <summary><Icon name="grid" size={15} /> Desktop grid <span className="muted small">{showScreenGrid === 'off' ? 'Hidden' : showScreenGrid === 'edit' ? 'While editing' : 'Always visible'}</span></summary>
          <div className="desktop-grid-controls">
            <div className="grid-sample" aria-hidden style={gridPattern(grid, gridInterval(desk.grid, 12), 0, 0)} />
            <div className="form-grid">
              <Field label="Show grid"><select className="input input-sm" value={showScreenGrid} onChange={e => act(d => { d.desktop.screenGrid = gridMode(e.target.value) })}>
                <option value="off">Off</option><option value="edit">While editing</option><option value="always">Always</option>
              </select></Field>
              <Field label="Colour"><Segmented small value={grid.color} onChange={color => setGrid({ color })} options={[{ value: 'black', label: 'Black' }, { value: 'white', label: 'White' }]} /></Field>
              <Field label="Transparency"><input type="range" aria-label="Grid transparency" min={0} max={95} value={100 - grid.opacity} onChange={e => setGrid({ opacity: 100 - Number(e.target.value) })} /><span className="muted small">{100 - grid.opacity}%</span></Field>
              <Field label="Size"><input type="range" aria-label="Grid size" min={1} max={64} value={desk.grid}
                onChange={e => { const gridSize = Number(e.target.value); act(d => { d.desktop.grid = gridSize }, { key: 'desktop-grid' }) }} /><span className="muted small">{desk.grid}</span></Field>
              <Field label="Grid lines"><Toggle checked={grid.lines} onChange={lines => setGrid({ lines })} /></Field>
              <Field label="Snap"><Toggle checked={desk.snap} onChange={snap => act(d => { d.desktop.snap = snap })} /></Field>
            </div>
          </div>
          <div className="row wrap gap-sm desk-grid-actions">
            <Button small icon={movingGrid ? 'check' : 'move'} onClick={() => setMovingGrid(on => !on)}>{movingGrid ? 'Done moving grid' : 'Move grid'}</Button>
            <Button small kind="ghost" onClick={() => setGridOrigin({ x: 0, y: 0 })}>Reset origin</Button>
          </div>
        </details>
        <small className="muted" data-help>{movingGrid ? 'Drag the monitor map or use arrow keys to move the grid on every screen.'
          : 'Drag a panel to move it or a border to resize it. Drop onto another panel to stack. Hold Alt for free placement.'}</small>
      </>}
      <h2 className="desktop-section-title">Displays</h2>
      <ScreenMap widgets={panels} displays={displays} selected={selected} bulkSelected={bulkIds ?? undefined} canArrange={editing && !bulkIds} movingGrid={editing && movingGrid && !bulkIds} onSelect={id=>bulkIds ? toggleBulk(id) : useDesk.setState({ selected:id })} />
      {editing&&<Button kind="primary" className="desktop-add-panel" icon="plus" onClick={()=>setAdding(true)}>Add panel</Button>}
      <div className="desktop-list-heading"><h2 className="desktop-section-title">Panels in this workspace</h2>
        {editing&&<small className="muted" data-help>Ctrl-click to select, Shift-click for a range</small>}</div>
      <div className="desk-list">
        {panels.length === 0 && editing && (
          <button className="dash-empty glass" onClick={() => setAdding(true)}>
            <Icon name="monitor" size={22} /><span>Put your first panel on the desktop</span>
          </button>
        )}
        {bulkIds ? panels.map(w=><button type="button" className="panel-bulk-choice" key={w.id} role="checkbox" aria-checked={bulkIds.includes(w.id)} onClick={event=>chooseRow(w.id,event)}>
          <Icon name={bulkIds.includes(w.id)?'checkSquare':'square'} size={15}/><Icon name={widgetDef(w.type).icon} size={15}/><span>{desktopPanelName(w)}</span>
        </button>) : panels.map(w=><PanelRow key={w.id} w={w} open={selected===w.id} displays={displays} editing={editing} onChoose={event=>chooseRow(w.id,event)} onAppearance={openAppearance} appearanceOpen={!!appearancePanel}/>)}
      </div>
      </>}
      {editing && adding && <AddPanel onClose={() => setAdding(false)} />}
      {editing && bulkAppearance && reference && picked.length>1 && <BulkPanelAppearance desktop count={picked.length} style={desktopPanelStyle(reference,getData())}
        onClose={()=>setBulkAppearance(false)} onApply={style=>{editBulk(panel=>{panel.style={...panel.style,...style}});setBulkAppearance(false)}}/>}
      {creating && <NewWorkspace close={() => setCreating(false)} />}
    </div>
    </>
  )
}
