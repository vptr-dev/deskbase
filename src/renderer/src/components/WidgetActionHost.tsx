import { createPortal } from 'react-dom'
import { DocContext } from './ui'
import { stylePanelMenu } from '../lib/desktop'
import { activePanelMode, editPanelMode, panelFamily, panelModeConfig } from '../../../shared/panel-families'
import { PanelViewPicker } from './PanelViewPicker'
import { taskQuickAddDefaults } from '../lib/quickAdd'
import { makeChecklistTask, openChecklistTask } from '../lib/checklistTasks'
import { saveMedia } from '../lib/mediaQueue'
import { useEffect, useRef, useState, type HTMLAttributes, type MouseEvent } from 'react'
import { act, getData, openPage, toast, useData } from '../store'
import type { Block, Page, Widget } from '../types'
import { isService } from '../../../shared/services'
import { loadFeed } from '../lib/connections'
import { api } from '../lib/api'
import { newPage } from '../lib/defaults'
import { canEditPanelSource, canonicalPanelSource, editLinkedPanel, ensureTaskPlanner, linkedPanel, openPanelSource, type WidgetSource } from '../lib/widgetSources'
import { openPanelLinks } from './PanelLinks'
import { widgetDef, widgetTitle } from './Widgets'
import { today, uid } from '../lib/util'
import { QuickAdd } from './TaskItems'
import { Icon } from './Icon'
import { Popover, useDoc, type MenuItem } from './ui'
import { WidgetItemMenu } from './widgetActionContext'

type Action = MenuItem & { form?: boolean }
type PageInsert = { label: string; type: Block['type']; block: () => Block }
const canInsertBlock = (page: Page, type: Block['type']): boolean =>
  !page.deletedAt && !page.template && !page.rowOf && (!page.locked || type==='quote') &&
  (type!=='widget' || (page.type!=='list' && page.type!=='reading'))
interface MenuState {
  anchor: { x: number; y: number }; title: string; item: Action[]; widget: Action[]
}
interface HostProps extends HTMLAttributes<HTMLDivElement> {
  'data-panel-id'?: string
  widget: Pick<Widget,'id'|'type'|'config'>; source?: WidgetSource; name: string
  globalActions?: Action[]; layoutReadOnly?: boolean; ownerPage?: string; desktopId?: string; resetTimer?: () => void
  namedSource?: WidgetSource
  patchConfig?: (edit: (config: Record<string, any>)=>void)=>void
}
function controlActions(root: HTMLElement, attribute: string): Action[] {
  const selector = '[' + attribute + ']'
  const controls = [...(root.matches(selector) ? [root] : []), ...Array.from(root.querySelectorAll<HTMLElement>(selector))]
  return controls.filter(el => el.closest('[data-widget-host]') === root.closest('[data-widget-host]')).map(el => ({
    label: el.getAttribute(attribute) || el.title || el.innerText.trim(), disabled: el.matches(':disabled'),
    onClick: () => { if (el.matches('input,textarea')) el.focus(); else el.click() }
  })).filter(a => a.label)
}

function Section({ label, actions, close }: { label: string; actions: Action[]; close: () => void }): JSX.Element | null {
  const available = actions.filter(a => !a.divider)
  if (!available.length) return null
  return <section className="widget-menu-section" role="group" aria-label={label}><div className="widget-menu-heading">{label}</div>
    {available.map((a,i) => <button key={i} type="button" role="menuitem" className={'menu-item' + (a.danger ? ' danger' : '')} aria-disabled={a.disabled || undefined} title={a.disabled ? a.hint || "Unavailable for this item" : undefined} onClick={() => { if(a.disabled)return; if (!a.form) close(); a.onClick?.() }}>
      <Icon name={a.checked ? 'check' : a.icon || 'chevron-right'} size={14} /><span className="menu-label">{a.label}{a.disabled && <small className="menu-unavailable">{a.hint || "Unavailable for this item"}</small>}</span></button>)}</section>
}

export function WidgetActionHost({ widget, source, namedSource, name, globalActions = [], layoutReadOnly, ownerPage, desktopId, resetTimer, patchConfig, children, ...host }: HostProps): JSX.Element {
  const desktop=!!desktopId
  const mode=activePanelMode(widget.type,widget.config,desktop)
  const w=mode===widget.type ? widget : {...widget,type:mode,config:panelModeConfig(widget.type,widget.config,mode)}
  const changeConfig=patchConfig ?? (source && canEditPanelSource(getData(),source)
    ? (edit:(config:Record<string,any>)=>void)=>act(data=>editLinkedPanel(data,source,edit))
    : undefined)
  const root = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const previous = useRef<HTMLElement | null>(null)
  const search = useRef({ prefix: '', time: 0 })
  const body = useRef<HTMLDivElement>(null)
  const doc = useDoc()
  const [more,setMore]=useState(false)
  const prefs=useData(d=>d.settings.panelMenus?.[w.type])
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [task, setTask] = useState<{ title: string; notes: string } | null>(null)
  const [insert, setInsert] = useState<PageInsert | null>(null)
  const [choosingView,setChoosingView]=useState(false)
  const [destination, setDestination] = useState('')
  const [query, setQuery] = useState('')
  const [newName, setNewName] = useState('')
  const pages = useData(d => d.pages)
  const close = (restore=true): void => {
    const open=opener.current
    const prior=previous.current
    setMenu(null); setTask(null); setInsert(null);setMore(false);setChoosingView(false)
    if(restore && open?.isConnected){
      if(!open.matches('a,button,input,textarea,select,[tabindex]'))open.tabIndex=-1
      open.focus({preventScroll:true})
    }else if(restore && prior?.isConnected)prior.focus({preventScroll:true})
  }
  const popup = useRef<{win:Window;key:string}|null>(null)
  const focus = (): Promise<unknown> => desktopId && !popup.current ? api.desk.focus(desktopId).catch(() => {}) : Promise.resolve()
  const openTask = (title = '', notes = ''): void => {
    setDestination(w.config.pageId || w.config.sourcePageId || ''); setTask({ title, notes })
  }
  const choosePage = (label: string, block: () => Block, type: Block['type']): void => {
    setQuery(''); setNewName(''); setInsert({ label, block, type })
  }
  const saveTo = (id?: string): void => {
    if (!insert) return
    const block = insert.block()
    if (layoutReadOnly && block.type === 'widget') return
    let saved=false
    act(d => {
      const p = id ? d.pages[id] : newPage('doc', newName.trim() || 'Untitled')
      if (!p || !canInsertBlock(p,block.type)) return
      if (!id) { d.pages[p.id] = p; d.rootOrder.push(p.id) }
      p.blocks.push(block); p.updatedAt = Date.now()
      saved=true
    })
    if(saved){close();toast('Added to page',{undo:true})}
    else toast('Choose an editable page.')

  }
  const copy = (text: string): void => {
    void doc.defaultView?.navigator.clipboard.writeText(text).then(() => toast('Copied')).catch(() => toast('Clipboard unavailable'))
  }
  const show = (e: MouseEvent, itemTitle = '', supplied: Action[] = []): void => {
    const el = e.target as HTMLElement
    const panel = root.current
    if (!panel || !panel.contains(el) || el.closest('[data-widget-host]') !== panel) return
    e.preventDefault(); e.stopPropagation()
    const item = el.closest<HTMLElement>('[data-widget-item]')
    const target = el.closest<HTMLElement>('button, input, textarea, select, a') || item || panel
    if(menu && el.closest('[data-widget-item]') && opener.current?.closest('[data-widget-item]')===item){close();return}
    if (menu && opener.current === target) { close(); return }
    previous.current = doc.activeElement as HTMLElement | null
    opener.current = target
    search.current = { prefix: '', time: 0 }
    setMore(false)
    const title = itemTitle || item?.dataset.widgetItem || ''
    const url = item?.dataset.itemUrl || ''
    const summary = item?.dataset.itemSummary || ''
    const rows: Action[] = supplied.filter(a => !(desktopId && a.label === 'Open'))
    const field = el.closest<HTMLInputElement | HTMLTextAreaElement>('input:not([type=password]),textarea')
    if (field && field.type !== 'checkbox') {
      itemTitle = 'Text'
      rows.push({label:'Copy text',icon:'copy',disabled:!field.value,hint:"This field is empty",onClick:() => {
        const a = field.selectionStart, b = field.selectionEnd
        copy(a !== null && b !== null && a !== b ? field.value.slice(a,b) : field.value)
      }})
    }
    if (item) {
      rows.push(...controlActions(item, 'data-item-action'))
      const check = item.querySelector<HTMLButtonElement>('button[role=checkbox]')
      if (check) rows.push({label: check.getAttribute('aria-checked') === 'true' ? 'Uncheck item' : 'Check item', icon:'check', onClick: () => check.click()})
    }
    if (url) rows.push({ label: 'Open original', icon: 'external', onClick: () => { void api.openExternal(url) } },
      ...(!desktop ? [{ label: 'Copy link', icon: 'link', onClick: () => copy(url) }] : []),
      { label: 'Save to media queue', icon:'bookmark', onClick:()=>{if(saveMedia({url,title:title || url,source:name,topic:''}))toast('Saved to media queue',{undo:true})} })
    if (title) {
      if (!desktop) rows.push({ label: 'Copy title', icon: 'copy', onClick: () => copy(title) })
      const checklistPage=item?.dataset.checklistPage
      const checklistId=item?.dataset.checklistId
      const taskId=item?.dataset.checklistTask
      if (checklistPage && checklistId) rows.push(taskId
        ? {label:'Open task planner',icon:'pageLink',onClick:()=>openChecklistTask(taskId)}
        : {label:'Make a task',icon:'square-check-big',onClick:()=>{
          if(makeChecklistTask(checklistPage,checklistId))toast('Added to Task planner',{undo:true})
        }})
      else if (!supplied.length) rows.push({ label: 'Make a task', form: true, icon: 'square-check-big', onClick: () => openTask(title, [summary,url].filter(Boolean).join('\n')) })
      if (!desktop) rows.push({ label: 'Save item to page', form: true, icon: 'file-plus', onClick: () => choosePage('Save item to page', () => url ? { id: uid(), type: 'bookmark', url, text: title, meta: { title, desc: summary } } : { id: uid(), type: 'p', text: [title,summary].filter(Boolean).join('\n') }, url ? 'bookmark' : 'p') })
    }
    const actions: Action[] = []
    const direct = w.config.pageId || w.config.dbId || w.config.sourcePageId ||
      (w.config.calendarSourceIds?.length === 1 ? w.config.calendarSourceIds[0] : undefined)
    const sourcePage = pages[direct || ownerPage || source?.page || '']
    const owner = sourcePage?.inlineTool && sourcePage.parentId ? pages[sourcePage.parentId] : sourcePage
    if (namedSource?.page && !pages[namedSource.page]?.deletedAt) actions.push({
      label:'Open original',icon:'external',onClick:()=>openPanelSource(namedSource,desktop)
    })
    else if (owner && !owner.deletedAt) actions.push({
      label: 'Open original', icon: 'external', onClick: () => {
        openPage(owner.id)
        if (desktopId) void api.showMain()
      }
    })
    if (w.type === 'tasks' || w.type === 'quickadd' || w.type === 'agenda' || w.type === 'week' || w.type === 'calendar')
      actions.push({ label: 'Add a task', form: true, icon: 'plus', onClick: () => openTask() })
    actions.push(...controlActions(panel, 'data-widget-action'))
    if (w.type === 'timer' && (changeConfig || resetTimer)) actions.push({ label: 'Reset timer', icon: 'rotate-ccw', onClick: () => {
      if (changeConfig) changeConfig(config=>editPanelMode(widget.type,config,mode,c=>{c.endsAt=null;c.left=null}))
      else resetTimer?.()
    } })
    if (changeConfig && panelFamily(widget.type,desktop)) actions.push({label:'Panel view',icon:'layout',form:true,onClick:()=>setChoosingView(true)})
    const kind = w.type === 'events' ? 'calendar' : w.type === 'feed' ? 'rss' : w.type
    if (isService(w.type) || ['events','feed','github','mail','todoist'].includes(w.type)) {
      const eligible = getData().connections.filter(c => !c.off && c.kind === (w.type==='feed'?'rss':kind))
      const multiple=w.type==='events' || w.type==='youtube' && w.config.mediaMode==='channels' || kind==='rss' && w.config.conns?.length
      const conns=w.type==='youtube' && w.config.mediaMode==='queue'?[]:multiple
        ? eligible.filter(c=>w.type==='youtube'? !w.config.conns || w.config.conns.includes(c.id):!w.config.conns?.length || w.config.conns.includes(c.id))
        : eligible.filter(c=>c.id===(w.config.conn && w.config.conn!=='first'?w.config.conn:eligible[0]?.id))
      if (conns.length) actions.push({ label: 'Refresh connection', icon: 'refresh', onClick: () => {
        void Promise.all(conns.map(c => loadFeed(c,true,w.type==='mail'?w.config.folder:undefined))).then(results => toast(results.every(r => r.ok) ? 'Connection refreshed' : results.find(r => !r.ok)?.error || 'Refresh failed'))
      } })
    }
    const content = !desktop && panel.querySelector<HTMLElement>('.dw-body, .widget-body')?.innerText.trim()
    if (content) {
      actions.push({ label: 'Copy widget text', icon: 'copy', onClick: () => copy(content) },
        { label: 'Save snapshot to page', form: true, icon: 'file-plus', onClick: () => choosePage('Save snapshot to page', () => ({ id: uid(), type: 'quote', text: content }), 'quote') })
    }
    const linkable = namedSource ?? source
    if (linkable && linkedPanel(getData(),linkable)) actions.unshift({
      label:'Link panel',icon:'link',onClick:()=>openPanelLinks(linkable,desktop || doc!==document)
    })
    const related:WidgetSource[] = Array.isArray(widget.config.relatedPanels) ? widget.config.relatedPanels : []
    for (const target of related) {
      const data = getData()
      const source = canonicalPanelSource(data,target)
      const panel = source && linkedPanel(data,source)
      if (source && panel) actions.push({
        label:'Go to '+(widgetTitle(panel,data) || widgetDef(panel.type).name),
        icon:'arrow-up-right',onClick:()=>openPanelSource(source,desktop || doc!==document)
      })
    }
    setTask(null); setInsert(null);setChoosingView(false)
    window.dispatchEvent(new Event('desk:widget-menu-opening'))
    if (desktop && !popup.current) {
      const key = 'panel-menu-' + uid()
      const win = window.open('about:blank',key,'popup')
      if (win) {
        win.document.title = 'Panel actions'
        popup.current = {win,key}
      }
    }
    setMenu({ anchor: { x: e.clientX, y: e.clientY }, title: title || itemTitle, item: rows, widget: actions })
  }
  useEffect(() => {
    if (!menu) return
    let live = true
    void focus().then(() => {
      if (!live) return
      body.current?.querySelector<HTMLElement>(task ? '.quickadd-input' : insert ? 'input' : choosingView ? 'select' : '[role=menuitem]:not(:disabled)')?.focus({preventScroll:true})
    })
    // Windows sends transient blur events between desktop skins while acquiring focus.
    // Close on an explicit dismissal (outside click, Escape, or opening another menu).
    const dismiss=()=>close(false)
    window.addEventListener('desk:widget-menu-opening', dismiss)
    return () => { live = false; window.removeEventListener('desk:widget-menu-opening', dismiss) }
  }, [menu, task, insert, choosingView, desktopId, doc])
  useEffect(() => {
    const active = popup.current
    if (!menu || !active || !body.current) return
    const {win,key} = active
    const element = body.current
    const dismiss = () => { if (popup.current === active) close(false) }
    win.addEventListener('pagehide', dismiss)
    const observer = new ResizeObserver(() => {
      if (popup.current === active && !win.closed) void api.desk.menuSize(key,element.scrollHeight + 14)
    })
    void stylePanelMenu(win.document).then(() => {
      if (popup.current === active && !win.closed) observer.observe(element)
    })
    return () => {
      observer.disconnect()
      win.removeEventListener('pagehide',dismiss)
      if (popup.current === active) popup.current = null
      if (!win.closed) win.close()
    }
  },[!!menu])
  const hidden=menu?.widget.filter(a=>prefs?.hidden.includes(a.label)) || []
  const pinned=(prefs?.pinned || []).flatMap(label=>menu?.widget.filter(a=>label===a.label) || [])
  const standard=menu?.widget.filter(a=>![...pinned,...hidden].includes(a)) || []
  const visibleActions=[...pinned,...standard]
  if(hidden.length)visibleActions.push({label:more?'Fewer actions':'More actions',icon:more?'chevron-up':'chevron-down',form:true,onClick:()=>setMore(!more)})
  if(more)visibleActions.push(...hidden)
  const planners = Object.values(pages).filter(p => !p.deletedAt && ['tasks','board','project'].includes(p.type))
  const className=mode===widget.type ? host.className : [
    ...(host.className ?? '').split(/\s+/).filter(name=>name && name!=='wt-'+widget.type),'wt-'+mode
  ].join(' ')
  const content = menu && (
      <div ref={body} className="widget-action-content" onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()} onContextMenu={e => {e.preventDefault();e.stopPropagation();close()}} onKeyDown={e => {
        if (e.key === "Escape") { e.stopPropagation(); close(); return }
        if (task || insert || choosingView || e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return
        const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=menuitem]:not(:disabled)'))
        if (!buttons.length) return
        if (e.key.length === 1 && e.key.trim()) {
          const now = Date.now()
          const prefix = (now - search.current.time < 750 ? search.current.prefix : '') + e.key.toLowerCase()
          search.current = { prefix, time: now }
          const match = buttons.find(button => button.querySelector('.menu-label')?.firstChild?.textContent?.trim().toLowerCase().startsWith(prefix))
          if (match) { e.preventDefault(); match.focus() }
          return
        }
        if (!['ArrowDown','ArrowUp','Home','End'].includes(e.key)) return
        e.preventDefault()
        const i = buttons.indexOf(doc.activeElement as HTMLButtonElement)
        buttons[e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length].focus()
      }}>
      {choosingView && changeConfig ? <div className="widget-menu-form">
        <PanelViewPicker type={widget.type} config={widget.config} desktop={desktop} patch={changeConfig} done={()=>close()}/>
      </div> : task ? <div className="widget-menu-form"><strong>Add a task</strong>
        <label>Planner<select className="input input-sm" value={planners.some(p => p.id === destination) ? destination : ''} onChange={e => setDestination(e.target.value)}><option value="">Default task planner</option>{planners.map(p => <option key={p.id} value={p.id}>{p.title || 'Untitled'}</option>)}</select></label>
        <QuickAdd schedulePicker submitButton pageId={destination} resolvePage={() => ensureTaskPlanner(destination)} initialTitle={task.title}
          defaults={{ ...taskQuickAddDefaults(w.type === 'tasks' ? w.config.filter ?? 'today' : 'all'), notes: task.notes }} onAdded={() => close()} onEscape={close} /></div> :
      insert ? <div className="widget-menu-form"><strong>{insert.label}</strong><input aria-label="Find page" className="input input-sm" placeholder="Find a page" value={query} onChange={e => setQuery(e.target.value)} />
        {Object.values(pages).filter(p => !p.inlineTool && canInsertBlock(p,insert.type) &&
          !(insert.type==='widget' && (namedSource ?? source)?.pageView && (namedSource ?? source)?.page===p.id) &&
          (p.title || 'Untitled').toLowerCase().includes(query.toLowerCase())).map(p => <button key={p.id} className="menu-item" onClick={() => saveTo(p.id)}>{p.title || 'Untitled'}</button>)}
        <form className="row gap-xs" onSubmit={e => { e.preventDefault(); saveTo() }}><input className="input input-sm" aria-label="New page name" placeholder="New page name" value={newName} onChange={e => setNewName(e.target.value)} /><button className="btn btn-sm" disabled={!newName.trim()}>Create</button></form></div> :
      <div role="menu" aria-label={name + ' actions'}>{[[menu.title,menu.item],[name,visibleActions],[desktopId ? 'Desktop' : 'Dashboard',globalActions]].map(([title,actions],i) =>
        <Section key={i} label={String(title)} actions={actions as Action[]} close={close} />)}</div>}
      </div>)
  const floating = popup.current?.win
  return <div {...host} className={className} ref={root} data-widget-host="" data-panel-id={host['data-panel-id'] ?? w.id} data-panel-quiet={w.config.reduceMotion?'true':undefined} onMouseDownCapture={e => {
    host.onMouseDownCapture?.(e)
    // Let contextmenu toggle the current action menu before the outside-click handler clears it.
    if (menu && e.button === 2 && root.current?.contains(e.target as Node)) e.stopPropagation()
  }} onContextMenu={e => show(e)} onKeyDown={e=>{
    host.onKeyDown?.(e)
    if(e.defaultPrevented || !(e.key==='ContextMenu' || e.shiftKey && e.key==='F10'))return
    const target=e.target as HTMLElement
    if(target.closest('[data-widget-host]')!==root.current)return
    e.preventDefault()
    const box=target.getBoundingClientRect()
    target.dispatchEvent(new doc.defaultView!.MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:box.left,clientY:box.bottom}))
  }}>
    <WidgetItemMenu.Provider value={show}>{children}</WidgetItemMenu.Provider>
    {menu && (floating && !floating.closed ? createPortal(
      <DocContext.Provider value={floating.document}>
        <div className="popover widget-action-popover standalone-actions" data-theme={root.current?.dataset.theme || doc.documentElement.dataset.theme}>{content}</div>
      </DocContext.Provider>,floating.document.body) : <Popover anchor={menu.anchor} width={task || insert ? 260 : 216} side="right" className="widget-action-popover"
      dismissOnBlur={!desktop} theme={root.current?.dataset.theme || doc.documentElement.dataset.theme}
      style={desktop ? undefined : Object.fromEntries(Object.entries(host.style ?? {}).filter(([k]) => k.startsWith('--')))} onClose={reason=>close(reason!=='outside')}>
{content}</Popover>)}
  </div>
}
