import { isDesktopOnlyPanel } from '../../../shared/page-panel-sources'
import { panelLayout } from '../../../shared/panel-layout'
import { groupPanelChoices, panelFamily } from '../../../shared/panel-families'
import { isWorkflowType } from '../lib/workflowBlocks'
import { confirmAction } from '../lib/confirmation'
import { panelCategory, panelUsesNamedSource, type PanelCategory } from '../components/NamedSources'
import { WidgetActionHost } from '../components/WidgetActionHost'
import { PanelBody } from '../components/PanelBody'
import { useEffect, useRef, useState } from 'react'
import { act, toast, updatePage, useData } from '../store'
import type { Widget, WidgetStyle, WidgetType } from '../types'
import { type AnyWidget, WIDGETS, WidgetBody, widgetDef, widgetTitle } from '../components/Widgets'
import { PanelAppearanceFields, PanelSettingsTabs, TitleField, WidgetConfigFields } from '../components/WidgetConfig'
import { Button, Modal, Segmented, useDoc } from '../components/ui'
import { Icon } from '../components/Icon'
import { isDesktop } from '../lib/api'
import { uid } from '../lib/util'
import { fullStyle, surfaceMaterial, widgetClass, widgetVars } from '../lib/widgetStyle'
import { addDesktopWidget } from '../lib/desktop'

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

/** Widget picker grouped by kind. Used by dashboards and the desktop. */
export function WidgetGallery({ onPick, extra }: { onPick: (type: WidgetType) => void; extra?: JSX.Element }): JSX.Element {
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<'All' | PanelCategory>('All')
  const [family, setFamily] = useState('')
  const term = query.trim().toLowerCase()
  const available = WIDGETS.filter(widget => widget.type !== 'dashboard' && widget.type !== 'mood-board' && widget.type !== 'reading' && !isDesktopOnlyPanel(widget.type) &&
    (!isWorkflowType(widget.type)||widget.type==='custom-tracker') &&
    (scope === 'All' || scope === panelCategory(widget.type, widget.group)) &&
    (widget.name + ' ' + widget.desc + ' ' + (panelFamily(widget.type,false)?.name ?? '')).toLowerCase().includes(term))
  const grouped = groupPanelChoices(available,false)
  const selected=grouped.find(group=>group.key===family)
  const groups = [...new Set(grouped.map(group=>group.items[0].group))]
  return (
    <div className="widget-gallery-groups">
      {extra}
      <div className="row gap-sm widget-gallery-search">
        <input className="input input-sm grow" type="search" aria-label="Find a panel" placeholder="Find a panel" value={query} onChange={event => {setQuery(event.target.value);setFamily('')}} />
      </div>
      <Segmented small value={scope} onChange={value=>{setScope(value);setFamily('')}} options={[
        ...(['All', 'Page data', 'Utilities', 'Connections', 'Custom workflows'] as const).map(value => ({ value, label: value }))
      ]} />
      {!groups.length && <p>No matching panels.</p>}
      {selected ? <div className="panel-family-level">
        <header className="panel-family-header"><Button small kind="ghost" icon="left" title="Back to all panels" onClick={()=>setFamily('')}/><h3>{selected.name}</h3></header>
        <div className="widget-gallery">{selected.items.map(item=><button key={item.type} className="widget-pick glass" onClick={()=>onPick(item.type)}>
          <span className="widget-pick-icon"><Icon name={item.icon} size={18}/></span>
          <span className="strong">{item.name}</span><span className="muted small">{item.desc}</span>
        </button>)}</div>
      </div> : groups.map((g) => (
        <div key={g}>
          <div className="section-label">{g}</div>
          <div className="widget-gallery">
            {grouped.filter(group=>group.items[0].group===g).map(group=>(
              <button key={group.key} className="widget-pick glass" onClick={()=>group.items.length===1?onPick(group.items[0].type):setFamily(group.key)}>
                <span className="widget-pick-icon"><Icon name={group.items[0].icon} size={18} /></span>
                <span className="strong">{group.items.length===1?group.items[0].name:group.name}</span>
                <span className="muted small">{group.items.length===1?group.items[0].desc:group.desc}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

/** Sensible first settings for a new widget of a type. */
export function initialConfig(type: WidgetType, d: import('../types').AppData, exclude?: string): Record<string, any> {
  const def = widgetDef(type)
  const config: Record<string, any> = { ...(def.config ?? {}) }
  const live = Object.values(d.pages).filter((x) => !x.deletedAt && !x.rowOf && !x.template && x.id !== exclude)
  if (type === 'tasks' || type === 'quickadd') config.pageId = live.find(p => p.type === 'tasks')?.id
  if (type === 'tasks') config.filter = 'all'
  if (type === 'reading' || type === 'workout' || type === 'wishlist' || type === 'study' || type === 'list') config.pageId = live.find(p => p.type === type)?.id
  if (type === 'tracker') config.metricId = Object.values(d.metrics).find(m => live.some(p => p.id === m.pageId))?.id
  if (type === 'value' || type === 'progress') config.valueId = Object.values(d.values).sort((a, b) => a.order - b.order)[0]?.id ?? null
  if (type === 'database') config.dbId = live.find((x) => x.type === 'database')?.id ?? null
  if (type === 'dbchart') { const db = live.find((x) => x.type === 'database'); config.dbId = db?.id ?? null; config.by = (db?.db?.props.find((p) => p.type === 'status') ?? db?.db?.props.find((p) => p.type === 'select'))?.id ?? null }
  if (type === 'dashboard') config.pageId = live.find((x) => x.type === 'dashboard')?.id ?? null
  if (type === 'pageview' || type === 'checklist') {
    const withTodos = live.filter((x) => x.type === 'doc' && x.blocks.some((b) => b.type === 'todo'))
    config.pageId = (withTodos.find((x) => x.source) ?? withTodos[0] ?? live.find((x) => x.type === 'doc'))?.id ?? null
  }
  return config
}

export const NEEDS_SETUP: WidgetType[] = ['reading','workout','list', 'study', 'tracker', 'wishlist', 'button', 'value', 'progress', 'database', 'countdown', 'page', 'text', 'image']

function AddWidgetDialog({ pageId, onClose }: { pageId: string; onClose: () => void }): JSX.Element {
  const cols = useData(d => d.pages[pageId]?.view?.cols ?? 12)
  const d = useData(data => data)
  const [draft, setDraft] = useState<Widget | null>(null)
  const makeDraft = (type: WidgetType): Widget => {
    const def = widgetDef(type)
    return {id:uid(),type,x:0,y:0,w:Math.min(def.w,cols),h:def.h,config:initialConfig(type,d,pageId),style:{}}
  }
  const add = (widget: Widget, configure = false): void => {
    act(data => {
      const page = data.pages[pageId]
      if (!page || page.locked || page.deletedAt) return
      const widgets = page.widgets ??= []
      widgets.push({...widget,...freeSpot(widgets,widget.w,widget.h,cols)})
    })
    onClose()
    if (configure) setTimeout(() => window.dispatchEvent(new CustomEvent('desk:panel-settings', { detail: widget.id })), 50)
  }
  const pick = (type: WidgetType): void => {
    const widget = makeDraft(type)
    if (panelUsesNamedSource(type)) setDraft(widget)
    else add(widget, NEEDS_SETUP.includes(type))
  }
  const patch = (fn:(widget:AnyWidget)=>void):void => setDraft(current => {
    if (!current) return null
    const next = structuredClone(current)
    fn(next)
    return next
  })
  return (
    <Modal onClose={onClose} width={760} className={draft ? 'panel-settings' : undefined} title={draft ? widgetDef(draft.type).name : 'Add a panel'}>
      <div className="modal-body">
        {draft ? <WidgetConfigFields w={draft} selfPageId={pageId} set={(key,value) => patch(x => { x.config[key]=value })} patch={patch}/>
          : <WidgetGallery onPick={pick}/>}
      </div>
      {draft && <div className="modal-foot"><Button onClick={() => setDraft(null)}>Back</Button><div className="spacer"/>
        <Button kind="primary" onClick={() => add(draft)}>Add panel</Button></div>}
    </Modal>
  )
}

function WidgetSettings({ pageId, w, onClose }: { pageId: string; w: Widget; onClose: () => void }): JSX.Element {
  const [tab, setTab] = useState<'content' | 'layout' | 'style'>('content')
  const patch = (fn: (x: AnyWidget & { style?: Partial<WidgetStyle> }) => void, key?: string): void => patchWidget(pageId, w.id, fn as (x: Widget) => void, key)
  const st = fullStyle(DASH_STYLE, w.style, 'auto')
  return (
    <Modal onClose={onClose} width={860} title={widgetDef(w.type).name + ' settings'} className="panel-settings">
      <div className="modal-body">
        <PanelSettingsTabs value={tab} onChange={setTab} />
        {tab !== 'style' ? <>
          {tab === 'content' && <TitleField w={w} setTitle={(t) => patch((x) => { x.title = t }, 'wtitle:' + w.id)} />}
          <WidgetConfigFields w={w} section={tab} selfPageId={pageId} set={(k, v) => patch((x) => { x.config[k] = v }, 'wcfg:' + w.id + k)} patch={(fn) => patch(fn)} />
        </> : (
          <PanelAppearanceFields style={st} inherit={w.style} set={(p) => patch((x) => { x.style = { ...(x.style ?? {}), ...p } }, 'wstyle:' + w.id)} />
        )}
      </div>
      <div className="modal-foot">
        <Button kind="ghost" icon="trash" onClick={() => removeDashboardPanel(pageId, w.id, onClose)}>Remove</Button>
        {isDesktop && <Button kind="ghost" icon="monitor" onClick={() => { addDesktopWidget(w.type, { config: { deskLink: { page: pageId, id: w.id } } }); onClose() }}>Link to desktop</Button>}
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
  useListen(id => { if (editing) setSettingsFor(id) })
  useEffect(() => {
    if (!editing) { setAdding(false); setSettingsFor(null) }
  }, [editing])
  if (!page) return <div />
  const widgets = page.widgets ?? []

  const startDrag = (e: React.PointerEvent, w: Widget, mode: 'move' | 'resize'): void => {
    if (e.button !== 0 || !e.isPrimary) return
    e.preventDefault()
    e.stopPropagation()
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
      cur = mode === 'move'
        ? { ...cur, x: Math.max(0, Math.min(cols - w.w, w.x + dx)), y: Math.max(0, w.y + dy) }
        : { ...cur, w: Math.max(1, Math.min(cols - w.x, w.w + dx)), h: Math.max(1, w.h + dy) }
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
      act((dd) => {
        const list = dd.pages[pageId]?.widgets
        const t = list?.find((x) => x.id === w.id)
        if (!list || !t) return
        Object.assign(t, { x: cur.x, y: cur.y, w: cur.w, h: cur.h })
        settle(list, t.id)
      })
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
    <div className={`dash ${editing ? 'editing' : ''} ${bare ? 'bare' : ''}`}>
      {editing && (
        <div className="dash-toolbar">
            <Button small kind="primary" icon="plus" onClick={() => setAdding(true)}>Add panel</Button>
            <span className="muted small">Columns</span>
            <Segmented small value={cols} onChange={(v) => updatePage(pageId, (p) => { p.view = { ...(p.view ?? {}), cols: v }; reflowPanels(p.widgets ?? [], v) })} options={[8, 12, 16, 20, 24].map((n) => ({ value: n, label: String(n) }))} />
            <label className="muted small" htmlFor={`dashboard-row-${pageId}`}>Row height</label>
            <input id={'dashboard-row-' + pageId} type="range" min={48} max={120} value={rowH} onChange={(e) => updatePage(pageId, (p) => { p.view = { ...(p.view ?? {}), rowH: Number(e.target.value) } }, 'rowh:' + pageId)} />
            <label className="row gap-xs small">Spacing
              <select className="input input-sm" value={gap} onChange={e => updatePage(pageId, p => { (p.view ??= {}).dashboardGap = Number(e.target.value) })}>
                <option value={6}>Compact</option><option value={12}>Regular</option><option value={20}>Spacious</option>
              </select>
            </label>

        </div>
      )}
      {widgets.length === 0 && editing ? (
        <button className="dash-empty glass" onClick={() => setAdding(true)}>
          <Icon name="layout" size={22} /><span>Add your first panel</span>
        </button>
      ) : (
        <div ref={gridRef} className="dash-grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, ${rowH}px)`, gap }}>
          {drag && <div aria-hidden className="dash-drop-target" style={{ gridColumn: drag.x + 1 + ' / span ' + drag.w, gridRow: drag.y + 1 + ' / span ' + drag.h }} />}
          {widgets.map((w) => {
            const g = drag?.id === w.id ? drag : w
            const title = widgetTitle(w, d)
            const st = fullStyle(DASH_STYLE, w.style, auto)
            const layout = panelLayout(w.config.panelLayout)
            return (
              <WidgetActionHost key={w.id} data-panel-id={w.id} widget={w} name={widgetTitle(w,d) || widgetDef(w.type).name} source={{page:pageId,id:w.id}}
                tabIndex={editing ? 0 : undefined} onKeyDown={e => {
                  if (editing && e.key === 'Delete' && e.target === e.currentTarget) {
                    e.preventDefault()
                    removeDashboardPanel(pageId, w.id)
                  }
                }}
                resetTimer={() => patchWidget(pageId,w.id,x => { x.config.endsAt = null; x.config.left = null })}
                layoutReadOnly={!editing}
                globalActions={editing ? [{ label: 'Duplicate panel', icon: 'copy', onClick: () => updatePage(pageId,p => {
                  const copy = structuredClone(w)
                  copy.id = uid(); copy.y = Math.max(0,...(p.widgets ?? []).map(v => v.y + v.h)); (p.widgets ??= []).push(copy)
                }) }] : []}
                className={`widget wt-${w.type} ${widgetClass(st)} ${drag?.id === w.id ? 'dragging' : ''}`} style={{ ...widgetVars(st), gridColumn: `${g.x + 1} / span ${g.w}`, gridRow: `${g.y + 1} / span ${g.h}` }}>
                {((title && st.header && layout.title !== 'hidden') || editing) && (
                  <div className="widget-head" data-position={layout.title} data-align={layout.titleAlign} onPointerDown={editing ? (e) => startDrag(e, w, 'move') : undefined}>
                    {editing && <Icon name="grip" size={14} className="muted" />}
                    <span className="widget-title ellipsis">{layout.title !== 'hidden' && title}</span>
                    {editing && <>
                      <button className="icon-btn" title="Panel settings" onPointerDown={(e) => e.stopPropagation()} onClick={() => setSettingsFor(w.id)}><Icon name="settings" size={14} /></button>
                    </>}
                  </div>
                )}
                <PanelBody config={w.config}><WidgetBody w={w} patchConfig={edit=>patchWidget(pageId,w.id,x=>edit(x.config))}
                  setConfig={(k, v) => patchWidget(pageId, w.id, (x) => { x.config[k] = v }, 'wcfg:' + w.id + k)} /></PanelBody>
                {editing && <span className="widget-resize" title="Resize" onPointerDown={(e) => startDrag(e, w, 'resize')}><Icon name="resize" size={12} /></span>}
              </WidgetActionHost>
            )
          })}
        </div>
      )}
      {editing && adding && <AddWidgetDialog pageId={pageId} onClose={() => setAdding(false)} />}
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
