import { binding } from '../lib/keybinds'
import { useEffect, useMemo, useRef, useState } from 'react'
import { act, createSidebarPage, duplicatePage, movePage, openPage, openView, openSettings, renamePageTitle, setOverlay, setSettings, toast, trashPage, updatePage, useApp, useData } from '../store'
import { newTab, openFromClick } from '../lib/tabs'
import { typeInfo } from '../lib/defaults'
import { removeSpace, switchAppWorkspace } from '../lib/desktop'
import { currentAppWorkspace } from '../lib/workspaces'
import { NewWorkspace } from './NewWorkspace'
import { api, type UpdateStatus } from '../lib/api'
import { exportPageMarkdown } from '../lib/exporters'
import { Glyph, Icon } from './Icon'
import { Button, IconPickerButton, Menu, Modal, Popover, Segmented, type MenuItem } from './ui'
import { sidebarHeadingTaken } from '../lib/sidebarSections'
import { uid } from '../lib/util'
import { AppMenu } from './AppMenu'
import { pagePath } from './MovePage'

type DropPos = 'before' | 'after' | 'inside'
let dragId: string | null = null

const QUICK_ACTIONS = [
  { id:'@desktop', label:'Desktop', icon:'monitor', run:()=>openView('@desktop') },
  { id:'@assistant', label:'Assistant', icon:'sparkle', run:()=>openView('@assistant') },
  { id:'@connections', label:'Connections', icon:'plug', run:()=>openView('@connections') },
  { id:'values', label:'Values', icon:'gem', run:()=>setOverlay('values') }
]

function SidebarActionSettings({ order, hidden, presentation, close }: {
  order:string[]; hidden:string[]; presentation:'icons'|'labels'; close:()=>void
}): JSX.Element {
  const dragging = useRef<string|null>(null)
  const set = (patch: Partial<{order:string[];hidden:string[];presentation:'icons'|'labels'}>):void =>
    setSettings(settings=>{settings.sidebarQuickActions={order,hidden,presentation,...patch}})
  const move = (from:number,to:number):void=>{
    if (from<0 || to<0 || to>=order.length || from===to) return
    const next=order.slice()
    next.splice(to,0,...next.splice(from,1))
    set({order:next})
  }
  return <Modal title="Sidebar quick actions" width={460} onClose={close}>
    <div className="modal-body sidebar-action-settings">
      <Segmented value={presentation} options={[{value:'icons',label:'Icons'},{value:'labels',label:'Icons and labels'}]} onChange={value=>set({presentation:value})}/>
      <p className="muted small">Drag actions to reorder them. Uncheck an action to hide it.</p>
      {order.map((id,index)=>{
        const action=QUICK_ACTIONS.find(item=>item.id===id)!
        return <div className="sidebar-action-row" key={id} onDragOver={event=>{
          if (!dragging.current) return
          event.preventDefault()
          event.dataTransfer.dropEffect='move'
        }} onDrop={event=>{event.preventDefault();move(order.indexOf(dragging.current ?? ''),index);dragging.current=null}}>
          <span className="sidebar-action-grip" draggable onDragStart={event=>{
            dragging.current=id
            event.dataTransfer.setData('text/plain',id)
            event.dataTransfer.effectAllowed='move'
          }} onDragEnd={()=>{dragging.current=null}}><Icon name="grip-vertical" size={16}/></span>
          <label className="list-option grow"><input type="checkbox" checked={!hidden.includes(id)}
            onChange={event=>set({hidden:event.target.checked?hidden.filter(item=>item!==id):[...hidden,id]})}/>{action.label}</label>
          <Button small kind="ghost" icon="chevron-up" title={`Move ${action.label} up`} disabled={!index} onClick={()=>move(index,index-1)}/>
          <Button small kind="ghost" icon="chevron-down" title={`Move ${action.label} down`} disabled={index===order.length-1} onClick={()=>move(index,index+1)}/>
        </div>
      })}
    </div>
  </Modal>
}

function PageRow({ id, depth, pinned = false }: { id: string; depth: number; pinned?: boolean }): JSX.Element | null {
  const page = useData((d) => d.pages[id])
  const current = useApp((s) => s.current)
  const childIds = useData((d) => (d.pages[id]?.children ?? []).filter((c) => d.pages[c] && !d.pages[c].deletedAt && !d.pages[c].inlineTool).join(','))
  const [menu, setMenu] = useState<{ x: number; y: number; keyboard?: boolean } | null>(null)
  const [renaming, setRenaming] = useState(false)
  const [drop, setDrop] = useState<DropPos | null>(null)
  const rowRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (menu?.keyboard) {
      document.querySelector<HTMLButtonElement>('.sidebar-context-menu [role="menuitem"]:not(:disabled)')?.focus({ preventScroll: true })
    }
  }, [menu])
  useEffect(() => { if (renaming) inputRef.current?.select() }, [renaming])
  if (!page || page.deletedAt || page.inlineTool) return null
  const children = !pinned && childIds ? childIds.split(',') : []
  const title = page.title || 'Untitled'
  const folder = !!page.view?.folder
  const icon = folder ? 'folder' : page.icon || typeInfo(page.type).icon
  const expand = (): void => updatePage(id, p => { p.expanded = !p.expanded })
  const showMenu = (keyboard = false): void => {
    const row = rowRef.current?.getBoundingClientRect()
    if (row) setMenu({ x: Math.max(row.left, row.right - 48), y: row.bottom - 4, keyboard })
  }
  const activate = (event: React.MouseEvent | React.KeyboardEvent): void => {
    if (folder && !pinned && !event.ctrlKey && !event.metaKey) expand()
    else openFromClick(id, event)
  }

  const onDragOver = (e: React.DragEvent): void => {
    if (pinned || !dragId || dragId === id || useApp.getState().data.pages[dragId]?.locked) return
    e.preventDefault()
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const y = (e.clientY - r.top) / r.height
    setDrop(y < 0.28 ? 'before' : y > 0.72 ? 'after' : 'inside')
  }
  const onDrop = (e: React.DragEvent): void => {
    e.preventDefault()
    const pos = drop
    setDrop(null)
    if (pinned || !dragId || dragId === id || !pos || useApp.getState().data.pages[dragId]?.locked || (pos === 'inside' && page.locked)) return
    const d = useApp.getState().data
    if (pos === 'inside') movePage(dragId, id, d.pages[id].children.length)
    else {
      const parent = page.parentId
      const list = parent ? d.pages[parent].children : d.rootOrder
      const idx = list.indexOf(id)
      movePage(dragId, parent, pos === 'before' ? idx : idx + 1, parent ? undefined : page.sidebarSection ?? null)
    }
    dragId = null
  }

  const items = [
    { label: 'Open in new tab', icon: 'app-window', hint: 'Ctrl click', onClick: () => newTab(id) },
    { label: 'Add blank subpage', disabled: !!page.locked, icon: 'plus', onClick: () => createSidebarPage(id) },
    { label: 'Add subpage from picker', disabled: !!page.locked, icon: 'layout', onClick: () => setOverlay('newPage', { parentId: id }) },
    { label: 'Add folder', disabled: !!page.locked, icon: 'folder', onClick: () => setOverlay('newPage', { parentId: id, folder: true }) },
    { label: 'Rename', disabled: !!page.locked, icon: 'edit', onClick: () => setRenaming(true), hint: 'F2' },
    { label: 'Table of contents', icon: 'toc', checked: !!page.view?.outline, onClick: () => updatePage(id, p => { (p.view ??= {}).outline = !p.view?.outline }) },
    { label: page.favorite ? 'Unpin page' : 'Pin page', icon: 'star', onClick: () => updatePage(id, (p) => { p.favorite = !p.favorite }) },
    { label: 'Duplicate', icon: 'copy', onClick: () => duplicatePage(id) },
    { label: 'Export as Markdown', icon: 'download', onClick: () => exportPageMarkdown(id) },
    { label: 'Move to…', disabled: !!page.locked, icon: 'folder', onClick: () => setOverlay('movePage', { pageId: id }) },
    { label: 'Move to top level', icon: 'left', onClick: () => movePage(id, null, useApp.getState().data.rootOrder.length, null), disabled: !!page.locked || !page.parentId },
    { divider: true, label: '' },
    { label: 'Move to trash', disabled: !!page.locked, icon: 'trash', hint: 'Delete', danger: true, onClick: () => trashPage(id) }
  ]

  return (
    <>
      <div
        className={`tree-row ${menu ? 'menu-open' : ''} ${pinned ? 'fav' : ''} ${current === id ? 'active' : ''} ${drop ? 'drop-' + drop : ''}`}
        style={{ paddingLeft: 8 + Math.min(depth, 6) * 12 }}
        draggable={!renaming && !pinned && !page.locked}
        onDragStart={(e) => { dragId = id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id) }}
        onDragEnd={() => { dragId = null; setDrop(null) }}
        onDragOver={onDragOver}
        onDragLeave={() => setDrop(null)}
        onDrop={onDrop}
        onClick={activate}
        onMouseDown={(e) => { if (e.button === 1) e.preventDefault() }}
        onAuxClick={(e) => { if (e.button === 1) openFromClick(id, e) }}
        onDoubleClick={() => { if (!page.locked) setRenaming(true) }}
        onContextMenu={(e) => { e.preventDefault(); showMenu() }}
        ref={rowRef}
        onKeyDown={e => {
          if (e.target !== e.currentTarget) return
          const row = e.currentTarget
          const rows = Array.from(row.closest('[role="tree"]')?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? [])
          const currentIndex = rows.indexOf(row)
          const next = rows[currentIndex + 1]
          const parent = rows.slice(0, currentIndex).reverse().find(item => Number(item.getAttribute('aria-level')) < depth + 1)
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            activate(e)
          } else if (e.key === 'F2' && !page.locked) {
            e.preventDefault()
            setRenaming(true)
          } else if (e.key === 'Delete' && !page.locked) {
            e.preventDefault()
            trashPage(id)
          } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
            e.preventDefault()
            showMenu(true)
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault()
            if (e.key === 'ArrowRight') {
              if (children.length && !page.expanded) updatePage(id, p => { p.expanded = true })
              else if (Number(next?.getAttribute('aria-level')) > depth + 1) next?.focus()
            } else if (children.length && page.expanded) updatePage(id, p => { p.expanded = false })
            else parent?.focus()
          } else if (['Home', 'End', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
            e.preventDefault()
            const index = e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 :
              currentIndex + (e.key === 'ArrowDown' ? 1 : -1)
            rows[index]?.focus()
          }
        }}
        tabIndex={0}
        role="treeitem"
        aria-level={depth + 1}
        aria-current={current === id ? 'page' : undefined}
        aria-expanded={folder || children.length ? !!page.expanded : undefined}
      >
        <button
          className={`tree-chevron ${folder || children.length ? '' : 'invisible'} ${page.expanded ? 'open' : ''}`}
          onClick={(e) => { e.stopPropagation(); updatePage(id, (p) => { p.expanded = !p.expanded }) }}
          tabIndex={-1}
          aria-label={page.expanded ? 'Collapse' : 'Expand'}
        >
          <Icon name="chevron" size={12} stroke={2.2} />
        </button>
        <span className="tree-icon"><Glyph value={icon} size={15} color={page.iconColor || undefined} /></span>
        {renaming ? (
          <input
            ref={inputRef}
            className="tree-rename"
            defaultValue={page.title}
            onClick={(e) => e.stopPropagation()}
            onBlur={(e) => { renamePageTitle(id, e.target.value); setRenaming(false) }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
              if (e.key === 'Escape') { e.currentTarget.value = page.title; setRenaming(false) }
            }}
          />
        ) : (
          <span className={`tree-title ${page.title ? '' : 'muted'}`} title={title}>{title}</span>
        )}
        <span className="tree-actions">
          <button disabled={page.locked} title="Add blank subpage" onClick={(e) => { e.stopPropagation(); createSidebarPage(id) }}><Icon name="plus" size={14} stroke={2} /></button>
        </span>
      </div>
      {menu && <Popover anchor={menu} className="sidebar-popover sidebar-context-menu"
        stablePoint onClose={reason => {
          if (reason === 'escape') rowRef.current?.focus()
          setMenu(null)
        }}><Menu items={items} onClose={() => setMenu(null)} /></Popover>}
      {page.expanded && children.map((c) => <PageRow key={c} id={c} depth={depth + 1} />)}
    </>
  )
}

function RootDrop(): JSX.Element {
  const [over, setOver] = useState(false)
  return (
    <div
      className={`tree-root-drop ${over ? 'over' : ''}`}
      onDragOver={(e) => { if (dragId) { e.preventDefault(); setOver(true) } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); if (dragId) movePage(dragId, null, useApp.getState().data.rootOrder.length, null); dragId = null }}
    />
  )
}

function SectionHeading({ title, id, collapsed, actions, onToggle }: {
  title: string; id: string | null; collapsed?: boolean; actions: MenuItem[]; onToggle: () => void
}): JSX.Element {
  const [menu, setMenu] = useState<HTMLElement | { x: number; y: number } | null>(null)
  const [over, setOver] = useState(false)
  const name = `Add blank page to ${title}`
  return <div className="sidebar-section sidebar-heading no-drag" data-drop={over || undefined}
    onDragOver={event => { if (dragId) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setOver(true) } }}
    onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false) }}
    onDrop={event => {
      event.preventDefault(); event.stopPropagation(); setOver(false)
      const data = useApp.getState().data
      if (dragId && !data.pages[dragId]?.locked) movePage(dragId, null, data.rootOrder.length, id)
      dragId = null
    }}
    onContextMenu={event => { event.preventDefault(); setMenu({ x: event.clientX, y: event.clientY }) }}>
    <h2 className="sidebar-section-title"><button type="button" className="sidebar-section-toggle" title={title} aria-expanded={!collapsed} onClick={onToggle}>
      <Icon name={collapsed ? 'chevron-right' : 'chevron-down'} size={12} /><span className="ellipsis">{title}</span>
    </button></h2>
    <div className="sidebar-heading-actions">
      <button type="button" className="section-btn" title={name} aria-label={name} onClick={() => createSidebarPage(null, id)}><Icon name="plus" size={14} /></button>
      <button type="button" className="section-btn" title={`${title} options`} aria-label={`${title} options`}
        aria-expanded={!!menu} onClick={event => setMenu(menu ? null : event.currentTarget)}><Icon name="more" size={14} /></button>
    </div>
    {menu && <Popover anchor={menu} align="end" className="sidebar-popover" onClose={() => setMenu(null)}>
      <Menu autoFocus items={actions} onClose={() => setMenu(null)} />
    </Popover>}
  </div>
}

function UpdatePill(): JSX.Element | null {
  const [s, setS] = useState<UpdateStatus>({ state: 'idle' })
  useEffect(() => {
    api.updater.status().then(setS)
    return api.updater.onStatus(setS)
  }, [])
  if (s.state === 'ready') return <button className="update-pill" onClick={() => openSettings('updates')}><Icon name="download" size={14} /> Update to {s.version} ready</button>
  if (s.state === 'downloading') return <div className="update-pill passive">Downloading update… {s.percent}%</div>
  return null
}

export function Sidebar({ pageSettings }: { pageSettings?: React.ReactNode }): JSX.Element {
  const rootIds = useData((d) => d.rootOrder.filter((id) => d.pages[id] && !d.pages[id].deletedAt && !d.pages[id].inlineTool && !d.pages[id].view?.desktopPanelSources).join(','))
  const favIds = useData((d) => Object.values(d.pages).filter((p) => p.favorite && !p.deletedAt && !p.inlineTool && !p.view?.desktopPanelSources).map((p) => p.id).join(','))
  const width = useData((d) => d.settings.sidebarWidth)
  const collapsed = useData((d) => d.settings.sidebarCollapsed)
  const current = useApp((s) => s.current)
  const pages = useData((d) => d.pages)
  const roots = rootIds ? rootIds.split(',') : []
  const favs = favIds ? favIds.split(',') : []
  const [filter, setFilter] = useState<string | null>(null)
  const [filterScope,setFilterScope]=useState<'All'|'Pinned'|'Recent'|'Tagged'>('All')
  const [filterType,setFilterType]=useState('')
  const [sectionEditor, setSectionEditor] = useState<{ id?: string | null; title: string } | null>(null)
  const [sidebarMenu, setSidebarMenu] = useState<{ x: number; y: number } | null>(null)
  const [editActions, setEditActions] = useState(false)
  const quick = useData(d=>d.settings.sidebarQuickActions)
  const quickIds = QUICK_ACTIONS.map(action=>action.id)
  const quickOrder = [...new Set([...(Array.isArray(quick?.order) ? quick.order.filter(id=>quickIds.includes(id)) : []),...quickIds])]
  const quickHidden = Array.isArray(quick?.hidden) ? quick.hidden : []
  const quickPresentation = quick?.presentation === 'labels' ? 'labels' : 'icons'
  const fq = (filter ?? '').trim().toLowerCase()
  const data = useData((d) => d)
  const keybind = binding(data.settings, 'keybinds')
  const sections = data.settings.sidebarSections ?? []
  const sectionById = new Map(sections.map(section => [section.id, section]))
  const groups = new Map<string | null, string[]>()
  for (const id of roots) {
    const saved = pages[id].sidebarSection
    const section = saved && sectionById.has(saved) ? saved : null
    const ids = groups.get(section) ?? []
    ids.push(id)
    groups.set(section, ids)
  }
  const pagesTitle = data.settings.look.pagesSubtitle?.trim() || 'Pages'
  const rootSection = { id: null, title: pagesTitle, collapsed: data.settings.sidebarPages?.collapsed }
  const headings = [rootSection, ...sections]
  const rootHidden = data.settings.sidebarPages?.hidden
  const sectionNameTaken = !!sectionEditor && sidebarHeadingTaken(data.settings, sectionEditor.title, sectionEditor.id)
  const sharedActions = (id: string | null): MenuItem[] => [
    { label: 'New from template or tool', icon: 'layout', onClick: () => setOverlay('newPage', { parentId: null, sectionId: id }) },
    { label: 'New folder', icon: 'folder', onClick: () => setOverlay('newPage', { parentId: null, sectionId: id, folder: true }) },
    { label: 'Add section', icon: 'plus', onClick: () => setSectionEditor({ title: '' }) },
    { divider: true, label: '' },
    { label: filter === null ? 'Filter pages' : 'Close page filter', icon: 'filter', onClick: () => setFilter(filter === null ? '' : null) },
    ...(rootHidden ? [{ label: 'Show Pages heading', icon: 'eye', onClick: () => act(({ settings }) => { delete settings.sidebarPages }) }] : [])
  ]
  const saveSection = (): void => {
    const title = sectionEditor?.title.trim()
    if (!title || sectionNameTaken) return
    act(({ settings }) => {
      const saved = settings.sidebarSections ??= []
      if (sectionEditor?.id === null) settings.look.pagesSubtitle = title
      else if (sectionEditor?.id === undefined) saved.push({ id: uid(), title })
      else {
        const heading = saved.find(section => section.id === sectionEditor.id)
        if (heading) heading.title = title
      }
    })
    setSectionEditor(null)
  }
  const removeSection = (id: string | null): void => {
    act(d => {
      if (id === null) { d.settings.sidebarPages = { hidden: true }; return }
      d.settings.sidebarSections = d.settings.sidebarSections?.filter(section => section.id !== id)
      for (const page of Object.values(d.pages)) if (page.sidebarSection === id) delete page.sidebarSection
      if (d.settings.sidebarPages?.collapsed) delete d.settings.sidebarPages.collapsed
    })
    toast('Section removed', { undo: true })
  }
  const toggleSection = (id: string | null): void => act(({ settings }) => {
    if (id === null) {
      const root = settings.sidebarPages ??= {}
      root.collapsed = !root.collapsed
    } else {
      const section = settings.sidebarSections?.find(item => item.id === id)
      if (section) section.collapsed = !section.collapsed
    }
  }, { history: false })
  const [peeking, setPeeking] = useState(false)
  const visible = !collapsed || peeking
  useEffect(() => {
    if (!collapsed) { setPeeking(false); return }
    let timer = 0
    let pressing = false
    const sidebarTarget = (target: EventTarget | null): boolean => target instanceof Element &&
      !!target.closest('.sidebar, .sidebar-edge, .sidebar-popover')
    const menuOpen = (): boolean => !!document.querySelector('.sidebar-popover')
    const keyboardFocus = (): boolean => !!document.activeElement?.matches(
      '.sidebar :focus-visible, .sidebar-popover :focus-visible, .sidebar input:focus'
    )
    const hide = (force = false): void => {
      clearTimeout(timer)
      if (!force && (pressing || keyboardFocus() || menuOpen() || document.querySelector('.sidebar.floating:hover, .sidebar-toggle:active'))) return
      if (sidebarTarget(document.activeElement)) (document.activeElement as HTMLElement).blur()
      setPeeking(false)
    }
    const queueHide = (): void => {
      clearTimeout(timer)
      timer = window.setTimeout(() => hide(), 260)
    }
    const move = (event: PointerEvent): void => {
      if (event.pointerType === 'touch') return
      if (!sidebarTarget(event.target)) return
      clearTimeout(timer)
      if ((event.target as Element).closest('.sidebar-edge')) {
        timer = window.setTimeout(() => setPeeking(true), 90)
      } else setPeeking(true)
    }
    const close = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented && !menuOpen()) hide(true)
    }
    const leave = (event: PointerEvent): void => {
      if (sidebarTarget(event.target) && !sidebarTarget(event.relatedTarget)) queueHide()
    }
    const focusOut = (event: FocusEvent): void => {
      if (sidebarTarget(event.target) && !sidebarTarget(event.relatedTarget)) queueHide()
    }
    const outsideDown = (event: PointerEvent): void => {
      pressing = sidebarTarget(event.target)
      clearTimeout(timer)
      if (!pressing) {
        if (menuOpen()) queueHide()
        else hide(true)
      }
    }
    const release = (event: PointerEvent): void => {
      pressing = false
      if (!sidebarTarget(event.target)) queueHide()
    }
    const blur = (): void => { pressing = false; if (!menuOpen()) hide(true) }
    const focusIn = (event: FocusEvent): void => {
      if (sidebarTarget(event.target)) clearTimeout(timer)
    }
    window.addEventListener('blur', blur)
    document.addEventListener('pointerup', release, true)
    document.addEventListener('pointercancel', release, true)
    document.addEventListener('focusin', focusIn)
    document.addEventListener('pointerover', move)
    document.addEventListener('pointerdown', outsideDown, true)
    document.addEventListener('pointerout', leave)
    document.addEventListener('focusout', focusOut)
    document.addEventListener('keydown', close)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('pointerover', move)
      document.removeEventListener('pointerdown', outsideDown, true)
      document.removeEventListener('pointerup', release, true)
      document.removeEventListener('pointercancel', release, true)
      document.removeEventListener('focusin', focusIn)
      window.removeEventListener('blur', blur)
      document.removeEventListener('pointerout', leave)
      document.removeEventListener('focusout', focusOut)
      document.removeEventListener('keydown', close)
    }
  }, [collapsed])
  const filterable = useMemo(()=>filter===null ? [] : Object.values(pages).filter(p=>!p.deletedAt && !p.rowOf && !p.inlineTool && !p.view?.desktopPanelSources),[pages,filter===null])
  const kindOf=(p:typeof filterable[number])=>p.view?.folder?'folder' as const:p.type
  const filterTypes = [...new Set(filterable.map(kindOf))].sort()
  const words = fq.split(/\s+/).filter(Boolean)
  const matches = filterable.filter(p=>{
    if (filterType && kindOf(p)!==filterType) return false
    if (filterScope==='Pinned' && !p.favorite || filterScope==='Tagged' && !p.tags?.length) return false
    if (filterScope==='Recent' && p.updatedAt < Date.now()-7*86400000) return false
    if (!words.length) return true
    const text=[p.title,pagePath(data,p.id),...p.tags??[]].join(' ').toLowerCase()
    return words.every(word=>text.includes(word))
  }).sort((a,b)=>filterScope==='Recent' ? b.updatedAt-a.updatedAt : (a.title||'').localeCompare(b.title||''))

  const drag = useRef<{ x: number; width: number; next: number } | null>(null)
  const [resizing, setResizing] = useState(false)
  const boundedWidth = (n: number): number => Math.max(200, Math.min(420, n))
  const showWidth = (n: number): void => document.documentElement.style.setProperty('--sidebar-w', n + 'px')
  const saveWidth = (n: number): void => {
    const next = boundedWidth(n)
    showWidth(next)
    if (next !== width) setSettings(settings => { settings.sidebarWidth = next })
  }
  const finishResize = (save: boolean): void => {
    const current = drag.current
    if (!current) return
    drag.current = null
    setResizing(false)
    if (save) saveWidth(current.next)
    else showWidth(current.width)
  }

  return (
    <>
    {collapsed && <button type="button" className="sidebar-edge no-drag" aria-controls="workspace-sidebar" aria-expanded={peeking} aria-label="Show sidebar temporarily"
      onFocus={() => setPeeking(true)} onClick={() => setPeeking(true)} />}
    <aside id="workspace-sidebar" className={'sidebar' + (collapsed ? ' floating' : '') + (!visible ? ' collapsed' : '')}
      aria-hidden={!visible} ref={node => { if (node) node.inert = !visible }}
      onContextMenu={e => {
        const target = e.target as Element
        if (e.defaultPrevented || (!target.closest('.sidebar-tools') && target.closest('input, textarea, button, [role=treeitem]'))) return
        e.preventDefault()
        setSidebarMenu({ x: e.clientX, y: e.clientY })
      }}>
      <div className="sidebar-top">
        <AppMenu />
        <SpaceSwitcher />
        <button type="button" className="icon-btn no-drag sidebar-toggle" title={collapsed ? 'Pin sidebar' : 'Auto-hide sidebar'}
          aria-label={collapsed ? 'Pin sidebar' : 'Auto-hide sidebar'} aria-controls="workspace-sidebar" aria-pressed={!collapsed}
          onClick={() => setSettings(settings => { settings.sidebarCollapsed = !collapsed })}><Icon name="sidebar" size={16} /></button>
      </div>


      <nav className="sidebar-nav">
        <button className="nav-item" onClick={() => setOverlay('search')}><Icon name="search" size={15} /> <span>Search</span><kbd>{binding(data.settings,'search')}</kbd></button>
        <div className="sidebar-tools" data-presentation={quickPresentation} role="group" aria-label="Workspace tools"
          onKeyDown={event=>{
            if (!(event.key==='ContextMenu' || event.shiftKey && event.key==='F10')) return
            event.preventDefault()
            const bounds=event.currentTarget.getBoundingClientRect()
            setSidebarMenu({x:bounds.left,y:bounds.bottom})
          }}>
          {quickOrder.filter(id=>!quickHidden.includes(id)).map(id=>{
            const action=QUICK_ACTIONS.find(item=>item.id===id)!
            return <button key={id} className={(quickPresentation==='labels'?'nav-item':'icon-btn')+(current===(id==='values'?'@values':id)?' active':'')}
              aria-current={current===(id==='values'?'@values':id)?'page':undefined} title={action.label} aria-label={action.label} onClick={action.run}>
              <Icon name={action.icon} size={15}/>{quickPresentation==='labels' && <span>{action.label}</span>}
            </button>
          })}
        </div>
      </nav>

      <div className="sidebar-scroll" role="tree" tabIndex={0} aria-label="Pages" onKeyDown={e => {
        if (e.target !== e.currentTarget || !(e.key === 'ContextMenu' || e.shiftKey && e.key === 'F10')) return
        e.preventDefault()
        const row = e.currentTarget.getBoundingClientRect()
        setSidebarMenu({ x: row.left + 12, y: row.top + 12 })
      }}>
        {favs.length > 0 && (
          <>
            <div className="sidebar-section">Pinned</div>
            {favs.map(id => <PageRow key={id} id={id} depth={0} pinned />)}
          </>
        )}
        {filter !== null && (
          <div className="sidebar-filter-tools">
            <input id="sidebar-filter" autoFocus type="search" className="input input-sm" placeholder="Find by name, path or tag" aria-label="Filter pages" value={filter}
              onChange={e=>setFilter(e.target.value)} onKeyDown={e=>{
                if (e.key==='Escape') { e.stopPropagation(); setFilter(null) }
                if (e.key==='Enter' && matches[0]) openPage(matches[0].id)
              }}/>
            <div className="row gap-xs wrap" aria-label="Suggested page filters">
              {(['All','Pinned','Recent','Tagged'] as const).map(scope=><button type="button" key={scope} className="btn btn-sm"
                aria-pressed={filterScope===scope} onClick={()=>setFilterScope(scope)}>{scope}</button>)}
            </div>
            <select className="input input-sm" aria-label="Page type" value={filterType} onChange={e=>setFilterType(e.target.value)}>
              <option value="">All page types</option>
              {filterTypes.map(type=><option value={type} key={type}>{type==='folder'?'Folder':typeInfo(type as import('../types').PageType).name}</option>)}
            </select>
            <span className="muted small" role="status">{matches.length} {matches.length===1?'page':'pages'}</span>
          </div>
        )}
        {filter !== null ? (
          matches.length ? matches.map((p) => (
            <button key={p.id} className={`tree-row ${current === p.id ? 'active' : ''}`} style={{ paddingLeft: 8 }} onClick={() => openPage(p.id)}
              title={pagePath(data, p.id)} onKeyDown={event => {
                if (event.key !== 'Delete' || p.locked) return
                event.preventDefault()
                trashPage(p.id)
              }}>
              <span className="tree-chevron invisible" />
              <span className="tree-icon"><Glyph value={p.icon || typeInfo(p.type).icon} size={15} color={p.iconColor || undefined} /></span>
              <span className="tree-title">{p.title || 'Untitled'}</span>
              {p.parentId && <span className="tree-path ellipsis">{pagePath(data, p.id)}</span>}
            </button>
          )) : <div className="muted small pad">No pages match</div>
        ) : <>
          {headings.map(section => {
            const hidden = section.id === null && rootHidden
            return <div key={section.id === null ? 'ungrouped' : 'section:' + section.id} role="group" aria-label={hidden ? undefined : section.title}>
              {!hidden && <SectionHeading {...section} onToggle={() => toggleSection(section.id)} actions={[
                ...sharedActions(section.id),
                { divider: true, label: '' },
                { label: 'Rename section', icon: 'edit', onClick: () => setSectionEditor({ id: section.id, title: section.title }) },
                { label: 'Remove section', icon: 'trash', onClick: () => removeSection(section.id) }
              ]} />}
              {(hidden || !section.collapsed) && groups.get(section.id)?.map(id => <PageRow key={id} id={id} depth={0} />)}
            </div>
          })}
        </>}

        <RootDrop />
        <div className="sidebar-fill" />
      </div>

      <div className="sidebar-bottom">
        {pageSettings && <div className="sidebar-page-settings">{pageSettings}</div>}
        <UpdatePill />
        <div className="sidebar-footer-icons">
          <button className={'icon-btn' + (current === '@keybinds' ? ' active' : '')} title={keybind ? 'Keybinds (' + keybind + ')' : 'Keybinds'} aria-label="Keybinds"
            aria-current={current === '@keybinds' ? 'page' : undefined} onClick={() => openView('@keybinds')}><Icon name="keyboard" size={15} /></button>
          <button className={'icon-btn' + (current === '@trash' ? ' active' : '')} title="Trash" aria-label="Trash" aria-current={current === '@trash' ? 'page' : undefined} onClick={() => openView('@trash')}><Icon name="trash" size={15} /></button>
          <button className={'icon-btn' + (current === '@appearance' ? ' active' : '')} title="Appearance" aria-label="Appearance" onClick={() => openView('@appearance')}><Icon name="palette" size={15} /></button>
          <button className={'icon-btn' + (current === '@settings' ? ' active' : '')} title="Settings" aria-label="Settings" aria-current={current === '@settings' ? 'page' : undefined} onClick={() => openSettings()}><Icon name="settings" size={15} /></button>
        </div>
      </div>
      {!collapsed && <div className="sidebar-resizer no-drag" data-resizing={resizing || undefined}
        role="separator" tabIndex={0} aria-label="Resize sidebar" aria-controls="workspace-sidebar"
        aria-orientation="vertical" aria-valuemin={200} aria-valuemax={420} aria-valuenow={width}
        title="Drag to resize. Double-click to reset."
        onPointerDown={event => {
          if (event.button !== 0) return
          event.preventDefault()
          event.currentTarget.focus({ preventScroll: true })
          event.currentTarget.setPointerCapture(event.pointerId)
          const actual = event.currentTarget.parentElement?.getBoundingClientRect().width ?? width
          drag.current = { x: event.clientX, width: actual, next: actual }
          setResizing(true)
        }}
        onPointerMove={event => {
          const current = drag.current
          if (!current) return
          current.next = boundedWidth(current.width + event.clientX - current.x)
          showWidth(current.next)
        }}
        onPointerUp={() => finishResize(true)}
        onPointerCancel={() => finishResize(false)}
        onLostPointerCapture={() => finishResize(false)}
        onKeyDown={event => {
          const widths: Record<string, number | undefined> = { ArrowLeft: width - 8, ArrowRight: width + 8, Home: 200, End: 420 }
          const next = widths[event.key]
          if (typeof next !== 'number') return
          event.preventDefault()
          saveWidth(next)
        }}
        onDoubleClick={() => saveWidth(248)} />}
    </aside>
    {sidebarMenu && <Popover anchor={sidebarMenu} side="right" className="sidebar-popover sidebar-context-menu" onClose={() => setSidebarMenu(null)}>
      <Menu autoFocus items={[{ label:'Customize quick actions', icon:'sliders-horizontal', onClick:()=>setEditActions(true) },
        { label: 'New blank page', icon: 'plus', onClick: () => createSidebarPage(null) }, ...sharedActions(null)]} onClose={() => setSidebarMenu(null)} />
    </Popover>}
    {editActions && <SidebarActionSettings order={quickOrder} hidden={quickHidden} presentation={quickPresentation} close={()=>setEditActions(false)}/>}
    {sectionEditor && <Modal title={sectionEditor.id !== undefined ? 'Rename section' : 'Add section'} width={380} onClose={() => setSectionEditor(null)}>
      <form onSubmit={event => { event.preventDefault(); saveSection() }}>
        <div className="modal-body form"><label htmlFor="sidebar-section-name">Section name</label>
          <input autoFocus id="sidebar-section-name" className="input" maxLength={sectionEditor.id === null ? 60 : 80} value={sectionEditor.title}
            onChange={event => setSectionEditor({ ...sectionEditor, title: event.target.value })} />
          {sectionNameTaken && <span role="status">A section with that name already exists.</span>}
        </div>
        <div className="modal-foot"><Button type="submit" kind="primary" disabled={!sectionEditor.title.trim() || sectionNameTaken}>
          {sectionEditor.id !== undefined ? 'Save' : 'Add section'}
        </Button></div>
      </form>
    </Modal>}
    </>
  )
}

function WorkspaceBadge({ workspace }: { workspace: ReturnType<typeof currentAppWorkspace> }): JSX.Element | null {
  if (!workspace.icon) return null
  return <span className="space-icon" data-empty={!workspace.icon || undefined} aria-hidden="true"
    style={{ backgroundColor: workspace.iconBackground }}>
    {workspace.icon && <Glyph value={workspace.icon} size={14} color={workspace.iconColor} />}
  </span>
}

function SpaceSwitcher(): JSX.Element {
  const workspaces = useData(d => d.desktop.workspaces)
  const active = useData(d => currentAppWorkspace(d.desktop))
  const [el, setEl] = useState<HTMLElement | null>(null)
  const [creating, setCreating] = useState(false)
  function edit(change: Partial<typeof active>, key?: string): void {
    act(d => {
      const workspace = d.desktop.workspaces.find(w => w.id === active.id)
      if (workspace) Object.assign(workspace, change)
    }, { key })
  }
  return <>
    <button className="space-chip no-drag" onClick={e => setEl(el ? null : e.currentTarget)} title="Switch app workspace" aria-expanded={!!el}>
      <WorkspaceBadge workspace={active} />
      <span className="space-name">{active.name || 'Workspace'}</span>
      <Icon name="down" size={13} className="space-caret" />
    </button>
    {el && <Popover anchor={el} onClose={reason => { if (reason === 'escape') el.focus(); setEl(null) }} width={250} className="sidebar-popover workspace-popover" stayBelow>
      <div className="space-menu">
        {workspaces.map(w => <button key={w.id} className={w.id === active.id ? 'space-item active' : 'space-item'} aria-pressed={w.id === active.id}
          style={w.id === active.id && w.iconBackground ? { backgroundColor: `color-mix(in srgb, ${w.iconBackground} 22%, transparent)` } : undefined}
          onClick={() => { switchAppWorkspace(w.id); setEl(null) }}>
          <WorkspaceBadge workspace={w} />
          <span className="grow ellipsis">{w.name || 'Workspace'}</span>
        </button>)}
        <div className="menu-divider" />
        <div className="space-edit">
          <IconPickerButton size="sm" value={active.icon} onChange={icon => edit({ icon })} placeholder="plus"
            color={active.iconColor} onColor={color => edit({ iconColor: color || undefined }, 'workspace-icon-color:' + active.id)}
            background={active.iconBackground} onBackground={iconBackground => edit({ iconBackground }, 'workspace-icon-background:' + active.id)} />
          <input className="input input-sm grow" aria-label="App workspace name" value={active.name} placeholder="Workspace name" onChange={e => edit({ name: e.target.value }, 'workspace-name:' + active.id)} />
        </div>
        <button className="menu-item" onClick={() => { setCreating(true); setEl(null) }}><span className="menu-icon"><Icon name="plus" size={14} /></span><span className="menu-label">New app workspace</span></button>
        <button className="menu-item" onClick={() => { openView('@desktop'); setEl(null) }}><span className="menu-icon"><Icon name="monitor" size={14} /></span><span className="menu-label">Desktop workspaces</span></button>
        <div className="menu-divider" />
        <button className="menu-item danger" onClick={() => { removeSpace(active.id, true); setEl(null) }}><span className="menu-icon"><Icon name="trash" size={14} /></span><span className="menu-label">Delete app workspace</span></button>
      </div>
    </Popover>}
    {creating && <NewWorkspace app close={() => setCreating(false)} />}
  </>
}
