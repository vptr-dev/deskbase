import { useEffect, useRef, useState, type ReactNode } from 'react'
import { act, duplicatePage, movePage, openPage, openView, openSettings, renamePageTitle, setOverlay, setSettings, trashPage, updatePage, useApp, useData } from '../store'
import { newTab, openFromClick } from '../lib/tabs'
import { typeInfo } from '../lib/defaults'
import { addSpace, removeSpace, switchSpace } from '../lib/desktop'
import { api, type UpdateStatus } from '../lib/api'
import { exportPageMarkdown } from '../lib/exporters'
import { Glyph, Icon } from './Icon'
import { IconPickerButton, Menu, Popover } from './ui'
import { AppMenu } from './AppMenu'
import { pagePath } from './MovePage'

type DropPos = 'before' | 'after' | 'inside'
let dragId: string | null = null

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
      movePage(dragId, parent, pos === 'before' ? idx : idx + 1)
    }
    dragId = null
  }

  const items = [
    { label: 'Open in new tab', icon: 'app-window', hint: 'Ctrl click', onClick: () => newTab(id) },
    { label: 'Add subpage', disabled: !!page.locked, icon: 'plus', onClick: () => setOverlay('newPage', { parentId: id }) },
    { label: 'Add folder', disabled: !!page.locked, icon: 'folder', onClick: () => setOverlay('newPage', { parentId: id, folder: true }) },
    { label: 'Rename', disabled: !!page.locked, icon: 'edit', onClick: () => setRenaming(true), hint: 'F2' },
    { label: page.favorite ? 'Unpin page' : 'Pin page', icon: 'star', onClick: () => updatePage(id, (p) => { p.favorite = !p.favorite }) },
    { label: 'Duplicate', icon: 'copy', onClick: () => duplicatePage(id) },
    { label: 'Export as Markdown', icon: 'download', onClick: () => exportPageMarkdown(id) },
    { label: 'Move to…', disabled: !!page.locked, icon: 'folder', onClick: () => setOverlay('movePage', { pageId: id }) },
    { label: 'Move to top level', icon: 'left', onClick: () => movePage(id, null, useApp.getState().data.rootOrder.length), disabled: !!page.locked || !page.parentId },
    { divider: true, label: '' },
    { label: 'Move to trash', disabled: !!page.locked, icon: 'trash', danger: true, onClick: () => trashPage(id) }
  ]

  return (
    <>
      <div
        className={`tree-row ${menu ? 'menu-open' : ''} ${pinned ? 'fav' : ''} ${current === id ? 'active' : ''} ${drop ? 'drop-' + drop : ''}`}
        style={{ paddingLeft: 8 + depth * 14 }}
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
          <span className={`tree-title ${page.title ? '' : 'muted'}`}>{title}</span>
        )}
        <span className="tree-actions">
          <button title="More" onClick={(e) => { e.stopPropagation(); showMenu(e.detail === 0) }} aria-expanded={!!menu}><Icon name="more" size={14} stroke={2.4} /></button>
          <button disabled={page.locked} title="Add subpage" onClick={(e) => { e.stopPropagation(); setOverlay('newPage', { parentId: id }) }}><Icon name="plus" size={14} stroke={2} /></button>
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
      onDrop={(e) => { e.preventDefault(); setOver(false); if (dragId) movePage(dragId, null, useApp.getState().data.rootOrder.length); dragId = null }}
    />
  )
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

export function Sidebar({ pageActions }: { pageActions?: ReactNode }): JSX.Element {
  const rootIds = useData((d) => d.rootOrder.filter((id) => d.pages[id] && !d.pages[id].deletedAt && !d.pages[id].inlineTool).join(','))
  const favIds = useData((d) => Object.values(d.pages).filter((p) => p.favorite && !p.deletedAt && !p.inlineTool).map((p) => p.id).join(','))
  const width = useData((d) => d.settings.sidebarWidth)
  const collapsed = useData((d) => d.settings.sidebarCollapsed)
  const current = useApp((s) => s.current)
  const pages = useData((d) => d.pages)
  const roots = rootIds ? rootIds.split(',') : []
  const favs = favIds ? favIds.split(',') : []
  const [filter, setFilter] = useState<string | null>(null)
  const fq = (filter ?? '').trim().toLowerCase()
  const data = useData((d) => d)
  const [peeking, setPeeking] = useState(false)
  const visible = !collapsed || peeking
  useEffect(() => {
    if (!collapsed) { setPeeking(false); return }
    let timer = 0
    const sidebarTarget = (target: EventTarget | null): boolean => target instanceof Element &&
      !!target.closest('.sidebar, .sidebar-edge, .sidebar-popover')
    const menuOpen = (): boolean => !!document.querySelector('.sidebar-popover')
    const keyboardFocus = (): boolean => !!document.activeElement?.matches(
      '.sidebar :focus-visible, .sidebar-popover :focus-visible, .sidebar input:focus'
    )
    const hide = (force = false): void => {
      if (!force && (keyboardFocus() || menuOpen())) return
      if (sidebarTarget(document.activeElement)) (document.activeElement as HTMLElement).blur()
      setPeeking(false)
    }
    const queueHide = (): void => {
      clearTimeout(timer)
      timer = window.setTimeout(() => hide(), 260)
    }
    const move = (event: PointerEvent): void => {
      if (event.pointerType === 'touch') return
      if (!sidebarTarget(event.target)) { queueHide(); return }
      clearTimeout(timer)
      if ((event.target as Element).closest('.sidebar-edge')) {
        timer = window.setTimeout(() => setPeeking(true), 90)
      } else setPeeking(true)
    }
    const close = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !menuOpen()) hide(true)
    }
    const leave = (event: PointerEvent): void => {
      if (sidebarTarget(event.target) && !sidebarTarget(event.relatedTarget)) queueHide()
    }
    const focusOut = (event: FocusEvent): void => {
      if (sidebarTarget(event.target) && !sidebarTarget(event.relatedTarget)) queueHide()
    }
    const outsideDown = (event: PointerEvent): void => { if (!sidebarTarget(event.target)) queueHide() }
    document.addEventListener('pointerover', move)
    document.addEventListener('pointerdown', outsideDown)
    document.addEventListener('pointerout', leave)
    document.addEventListener('focusout', focusOut)
    document.addEventListener('keydown', close)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('pointerover', move)
      document.removeEventListener('pointerdown', outsideDown)
      document.removeEventListener('pointerout', leave)
      document.removeEventListener('focusout', focusOut)
      document.removeEventListener('keydown', close)
    }
  }, [collapsed])
  const matches = fq ? Object.values(pages).filter((p) => !p.deletedAt && !p.rowOf && !p.inlineTool && (p.title || 'Untitled').toLowerCase().includes(fq)).sort((a, b) => (a.title || '').localeCompare(b.title || '')) : []

  const startResize = (e: React.MouseEvent): void => {
    e.preventDefault()
    const startX = e.clientX
    const startW = width
    const move = (ev: MouseEvent): void => {
      const w = Math.max(200, Math.min(420, startW + ev.clientX - startX))
      document.documentElement.style.setProperty('--sidebar-w', w + 'px')
    }
    const up = (ev: MouseEvent): void => {
      document.removeEventListener('mousemove', move)
      document.removeEventListener('mouseup', up)
      const w = Math.max(200, Math.min(420, startW + ev.clientX - startX))
      setSettings((s) => { s.sidebarWidth = w })
    }
    document.addEventListener('mousemove', move)
    document.addEventListener('mouseup', up)
  }

  return (
    <>
    {collapsed && <button type="button" className="sidebar-edge" aria-label="Show sidebar temporarily"
      onFocus={() => setPeeking(true)} onClick={() => setPeeking(true)} />}
    <aside id="workspace-sidebar" className={'sidebar' + (collapsed ? ' floating' : '') + (!visible ? ' collapsed' : '')} aria-hidden={!visible} ref={node => { if (node) node.inert = !visible }}>
      <div className="sidebar-top drag">
        {!collapsed && <AppMenu />}
        {visible && <SpaceSwitcher />}
        <button type="button" className="icon-btn no-drag sidebar-toggle" title={collapsed ? 'Pin sidebar' : 'Auto-hide sidebar'}
          aria-label={collapsed ? 'Pin sidebar' : 'Auto-hide sidebar'} aria-controls="workspace-sidebar" aria-pressed={!collapsed}
          onClick={() => setSettings(settings => { settings.sidebarCollapsed = !settings.sidebarCollapsed })}><Icon name="sidebar" size={16} /></button>
      </div>


      <nav className="sidebar-nav">
        <button className="nav-item" onClick={() => setOverlay('search')}><Icon name="search" size={15} /> <span>Search</span><kbd>Ctrl K</kbd></button>
        <div className="sidebar-routines">
          <button className={'nav-item' + (current === '@habits' || current === '@since' ? ' active' : '')} aria-current={current === '@habits' || current === '@since' ? 'page' : undefined} onClick={() => openView('@since')}><Icon name="repeat" size={15} /><span>Since</span></button>
          <button className={'nav-item' + (current === '@time' ? ' active' : '')} aria-current={current === '@time' ? 'page' : undefined} onClick={() => openView('@time')}><Icon name="clock" size={15} /><span>Time</span></button>
        </div>
        <div className="sidebar-tools" role="group" aria-label="Workspace tools">
          <button className="icon-btn" title="New page" aria-label="New page" onClick={() => setOverlay('newPage', { parentId: null })}><Icon name="plus" size={16} /></button>
          <button className={'icon-btn' + (current === '@desktop' ? ' active' : '')} aria-current={current === '@desktop' ? 'page' : undefined} title="Desktop" aria-label="Desktop" onClick={() => openView('@desktop')}><Icon name="monitor" size={15} /></button>
          <button className={'icon-btn' + (current === '@assistant' ? ' active' : '')} aria-current={current === '@assistant' ? 'page' : undefined} title="Assistant" aria-label="Assistant" onClick={() => openView('@assistant')}><Icon name="sparkle" size={15} /></button>
          <button className={'icon-btn' + (current === '@connections' ? ' active' : '')} aria-current={current === '@connections' ? 'page' : undefined} title="Connections" aria-label="Connections" onClick={() => openView('@connections')}><Icon name="plug" size={15} /></button>
          <button className="icon-btn" title="Values" aria-label="Values" onClick={() => setOverlay('values')}><Icon name="diamond" size={15} /></button>
        </div>
      </nav>

      <div className="sidebar-scroll" role="tree">
        {favs.length > 0 && (
          <>
            <div className="sidebar-section drag">Pinned</div>
            {favs.map(id => <PageRow key={id} id={id} depth={0} pinned />)}
          </>
        )}
        <div className="sidebar-section row between drag">
          <span className="ellipsis">{data.settings.look.pagesSubtitle?.trim() || 'Pages'}</span>
          <div className="row gap-xs no-drag">
            <button className="section-btn" title="New folder" aria-label="New folder" onClick={() => setOverlay('newPage', { parentId: null, folder: true })}><Icon name="folder" size={13} /></button>
          <button className="section-btn" title="Filter pages" onClick={() => setFilter(filter === null ? '' : null)}><Icon name={filter === null ? 'filter' : 'x'} size={12} stroke={2} /></button>
          </div>
        </div>
        {filter !== null && (
          <input id="sidebar-filter" autoFocus className="input input-sm sidebar-filter" placeholder="Filter pages" value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setFilter(null)
              if (e.key === 'Enter' && matches[0]) openPage(matches[0].id)
            }} />
        )}
        {fq ? (
          matches.length ? matches.map((p) => (
            <button key={p.id} className={`tree-row ${current === p.id ? 'active' : ''}`} style={{ paddingLeft: 8 }} onClick={() => openPage(p.id)} title={pagePath(data, p.id)}>
              <span className="tree-chevron invisible" />
              <span className="tree-icon"><Glyph value={p.icon || typeInfo(p.type).icon} size={15} color={p.iconColor || undefined} /></span>
              <span className="tree-title">{p.title || 'Untitled'}</span>
              {p.parentId && <span className="tree-path ellipsis">{pagePath(data, p.id)}</span>}
            </button>
          )) : <div className="muted small pad">No pages match</div>
        ) : roots.map((id) => <PageRow key={id} id={id} depth={0} />)}

        <RootDrop />
        <div className="sidebar-fill drag" />
      </div>

      <div className="sidebar-bottom">
        <UpdatePill />
        <div className="sidebar-footer-icons">
          <button className={'icon-btn' + (current === '@trash' ? ' active' : '')} title="Trash" aria-label="Trash" aria-current={current === '@trash' ? 'page' : undefined} onClick={() => openView('@trash')}><Icon name="trash" size={15} /></button>
          <button className={'icon-btn' + (current === '@appearance' ? ' active' : '')} title="Appearance" aria-label="Appearance" onClick={() => openView('@appearance')}><Icon name="palette" size={15} /></button>
          <button className={'icon-btn' + (current === '@settings' ? ' active' : '')} title="Settings" aria-label="Settings" aria-current={current === '@settings' ? 'page' : undefined} onClick={() => openSettings()}><Icon name="settings" size={15} /></button>
          {pageActions && <div className="sidebar-page-actions">{pageActions}</div>}
        </div>
      </div>
      {!collapsed && <div className="sidebar-resizer" onMouseDown={startResize} onDoubleClick={() => setSettings((s) => { s.sidebarWidth = 248 })} />}
    </aside>
    </>
  )
}

/** Workspaces: each one keeps its own panels on the screen. */
function SpaceSwitcher(): JSX.Element {
  const spaces = useData((d) => d.desktop.spaces)
  const activeId = useData((d) => d.desktop.active)
  const counts = useData((d) => d.desktop.widgets.reduce<Record<string, number>>((m, w) => { if (!w.hidden) m[w.space] = (m[w.space] ?? 0) + 1; return m }, {}))
  const [el, setEl] = useState<HTMLElement | null>(null)
  const active = spaces.find((s) => s.id === activeId) ?? spaces[0]
  const rename = (name: string): void => act((d) => { const s = d.desktop.spaces.find((x) => x.id === activeId); if (s) s.name = name }, { key: 'space-name:' + activeId })
  const reicon = (icon: string): void => act((d) => { const s = d.desktop.spaces.find((x) => x.id === activeId); if (s) s.icon = icon })
  return (
    <>
      <button className="space-chip no-drag" onClick={(e) => setEl(el ? null : e.currentTarget)} title="Switch workspace" aria-expanded={!!el}>
        {active?.icon && <span className="space-icon"><Glyph value={active.icon} size={14} color={active.iconColor} /></span>}
        <span className="space-name">{active?.name || 'Workspace'}</span>
        <Icon name="down" size={13} className="space-caret" />
      </button>
      {el && (
        <Popover anchor={el} onClose={reason => { if (reason === 'escape') el.focus(); setEl(null) }} width={250} className="sidebar-popover workspace-popover" stayBelow>
          <div className="space-menu">
            {spaces.filter(s=>!s.archived).map((s) => (
              <button key={s.id} className={`space-item ${s.id === activeId ? 'active' : ''}`} onClick={() => { switchSpace(s.id); setEl(null) }}>
                {s.icon && <span className="space-icon"><Glyph value={s.icon} color={s.iconColor} size={14} /></span>}
                <span className="grow ellipsis">{s.name}</span>
                <span className="muted small">{counts[s.id] ?? 0}</span>
              </button>
            ))}
            <div className="menu-divider" />
            <div className="space-edit">
              <IconPickerButton size="sm" value={active?.icon ?? 'monitor'} onChange={reicon} color={active?.iconColor} onColor={color => act(d => { const space = d.desktop.spaces.find(x => x.id === activeId); if (space) space.iconColor = color || undefined })} placeholder="plus"  />
              <input className="input input-sm grow" value={active?.name ?? ''} placeholder="Workspace name" onChange={(e) => rename(e.target.value)} />
            </div>
            <button className="menu-item" onClick={() => { addSpace(false); setEl(null) }}><span className="menu-icon"><Icon name="plus" size={14} /></span><span className="menu-label">New workspace</span></button>
            <button className="menu-item" onClick={() => { addSpace(true); setEl(null) }}><span className="menu-icon"><Icon name="copy" size={14} /></span><span className="menu-label">New from this layout</span></button>
            <button className="menu-item" onClick={() => { openView('@desktop'); setEl(null) }}><span className="menu-icon"><Icon name="layout" size={14} /></span><span className="menu-label">Arrange panels…</span></button>
            {spaces.length > 1 && <button className="menu-item danger" onClick={() => { removeSpace(activeId); setEl(null) }}><span className="menu-icon"><Icon name="trash" size={14} /></span><span className="menu-label">Delete this workspace</span></button>}
          </div>
        </Popover>
      )}
    </>
  )
}
