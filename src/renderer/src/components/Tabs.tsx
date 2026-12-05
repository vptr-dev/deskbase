import { useState, type DragEvent, type ReactNode } from 'react'
import { create } from 'zustand'
import { APP_VIEWS, isView, setOverlay, useData } from '../store'
import { typeInfo } from '../lib/defaults'
import { closeOtherTabs, closeTab, detachTab, moveTab, newTab, openFromClick, resizeTabSplit, splitTab, switchTab, useTabs } from '../lib/tabs'
import { layoutTabs, placeLayoutTab, type TabEdge, type TabLayout } from '../lib/tabLayout'
import { Glyph, Icon } from './Icon'
import { Menu, Popover } from './ui'
import type { Page } from '../types'

export function tabLook(page: string | null, pages: Record<string, Page>): { title: string; icon: string; color?: string } {
  if (isView(page)) return APP_VIEWS[page]
  const p = page ? pages[page] : undefined
  if (!p || p.deletedAt) return { title: 'New tab', icon: 'grid' }
  return { title: p.title || 'Untitled', icon: p.icon || typeInfo(p.type).icon, color: p.iconColor || undefined }
}

const tabMime = 'application/x-deskbase-tab'
const edges: TabEdge[] = ['left', 'right', 'top', 'bottom']
const useTabDrag = create<{ id: string | null; target: string | null; edge: TabEdge | null }>(() => ({
  id: null, target: null, edge: null
}))

export function startTabDrag(event: DragEvent<HTMLElement>, id: string): void {
  if (event.target instanceof HTMLElement && event.target.closest('.tab-x')) { event.preventDefault(); return }
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData(tabMime, id)
  useTabDrag.setState({ id })
}

export function endTabDrag(): void {
  useTabDrag.setState({ id: null, target: null, edge: null })
}

function leaveTabTarget(event: DragEvent<HTMLElement>, id: string): void {
  if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return
  if (useTabDrag.getState().target === id) useTabDrag.setState({ target: null, edge: null })
}

function dropEdge(event: DragEvent<HTMLElement>, center: boolean): TabEdge | null {
  const box = event.currentTarget.getBoundingClientRect()
  const x = (event.clientX - box.left) / box.width
  const y = (event.clientY - box.top) / box.height
  const distances = [x, 1 - x, y, 1 - y]
  const closest = Math.min(...distances)
  return center && closest > 0.28 ? null : edges[distances.indexOf(closest)] ?? null
}

function trackTabTarget(event: DragEvent<HTMLElement>, id: string, center: boolean): TabEdge | null {
  const drag = useTabDrag.getState()
  if (!drag.id || drag.id === id) return null
  const edge = dropEdge(event, center)
  const allowed = !edge || !!placeLayoutTab(useTabs.getState().split, drag.id, id, edge)
  if (allowed) event.preventDefault()
  if (drag.target !== id || drag.edge !== edge) useTabDrag.setState({ target: id, edge })
  return edge
}

function EdgePreview({ id, pane }: { id: string; pane?: boolean }): JSX.Element | null {
  const dragging = useTabDrag(s => !!s.id && s.id !== id)
  const target = useTabDrag(s => s.target === id)
  const edge = useTabDrag(s => s.target === id ? s.edge : null)
  if (!dragging || (!pane && !target)) return null
  return <div className="tab-drop-preview" data-edge={edge ?? undefined} aria-hidden>
    {edges.map(side => <span key={side} data-side={side} />)}
  </div>
}

export function TabDropPane({ id, children }: { id: string; children: ReactNode }): JSX.Element {
  return <div className="tab-drop-pane"
    onDragOver={e => { trackTabTarget(e, id, false) }}
    onDragLeave={e => leaveTabTarget(e, id)}
    onDrop={e => {
      const source = e.dataTransfer.getData(tabMime)
      const edge = dropEdge(e, false)
      if (source && edge) { e.preventDefault(); splitTab(source, id, edge); endTabDrag() }
    }}>
    {children}
    <EdgePreview id={id} pane />
  </div>
}

export function TabLayoutView({ layout, render, path = '' }: { layout: TabLayout; render: (id: string) => ReactNode; path?: string }): JSX.Element {
  if (typeof layout === 'string') return <TabDropPane id={layout}>{render(layout)}</TabDropPane>
  const horizontal = layout.axis === 'horizontal'
  const size = `minmax(0, ${layout.ratio}fr) 9px minmax(0, ${1 - layout.ratio}fr)`
  return <div className="tab-division" data-axis={layout.axis} style={horizontal ? { gridTemplateColumns: size } : { gridTemplateRows: size }}>
    <TabLayoutView layout={layout.first} render={render} path={path + '0'} />
    <div className="tab-divider" role="separator" aria-label="Resize split" aria-orientation={horizontal ? 'vertical' : 'horizontal'}
      aria-valuemin={15} aria-valuemax={85} aria-valuenow={Math.round(layout.ratio * 100)} tabIndex={0}
      onPointerDown={e => { if (e.button === 0) { e.preventDefault(); e.currentTarget.focus(); e.currentTarget.setPointerCapture(e.pointerId) } }}
      onPointerMove={e => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
        const box = e.currentTarget.parentElement?.getBoundingClientRect()
        if (box) resizeTabSplit(path, horizontal ? (e.clientX - box.left) / box.width : (e.clientY - box.top) / box.height)
      }}
      onDoubleClick={() => resizeTabSplit(path, 0.5)}
      onKeyDown={e => {
        const direction = e.key === (horizontal ? 'ArrowRight' : 'ArrowDown') ? 1 : e.key === (horizontal ? 'ArrowLeft' : 'ArrowUp') ? -1 : 0
        if (direction) { e.preventDefault(); resizeTabSplit(path, layout.ratio + direction * (e.shiftKey ? 0.1 : 0.02)) }
      }} />
    <TabLayoutView layout={layout.second} render={render} path={path + '1'} />
  </div>
}

/** The row of open tabs above the top bar; shown once two or more tabs are open. */
export function TabStrip({ captionSpace }: { captionSpace: boolean }): JSX.Element {
  const tabs = useTabs((s) => s.tabs)
  const active = useTabs((s) => s.active)
  const split = useTabs(s => s.split)
  const pages = useData((d) => d.pages)
  const drag = useTabDrag(s => s.id)
  const splitIds = layoutTabs(split)
  const [over, setOver] = useState(false)
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null)

  return (
    <div className="tabstrip" role="tablist">
      {tabs.map((t, i) => {
        const look = tabLook(t.page, pages)
        return (
          <div
            key={t.id}
            role="tab"
            aria-selected={t.id === active}
            data-split={splitIds.includes(t.id) || undefined}
            tabIndex={0}
            title={look.title}
            className={`tab no-drag ${t.id === active ? 'active' : ''}`}
            draggable
            onDragStart={e => startTabDrag(e, t.id)}
            onDragEnd={() => { endTabDrag(); setOver(false) }}
            onDragOver={e => { setOver(false); trackTabTarget(e, t.id, true) }}
            onDragLeave={e => leaveTabTarget(e, t.id)}
            onDrop={e => {
              const source = e.dataTransfer.getData(tabMime)
              if (!source || source === t.id) return
              e.preventDefault()
              const edge = dropEdge(e, true)
              if (edge) splitTab(source, t.id, edge)
              else { moveTab(source, i); detachTab(source) }
              endTabDrag()
            }}
            onMouseDown={e => { if (e.button === 1) e.preventDefault() }}
            onClick={() => switchTab(t.id)}
            onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); closeTab(t.id) } }}
            onKeyDown={e => {
              if (e.target !== e.currentTarget) return
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); switchTab(t.id) }
              if (e.key === 'Delete') { e.preventDefault(); closeTab(t.id) }
            }}
            onContextMenu={(e) => { e.preventDefault(); setMenu({ id: t.id, x: e.clientX, y: e.clientY }) }}
          >
            <Glyph value={look.icon} size={14} color={look.color} />
            <span className="tab-title">{look.title}</span>
            <button className="tab-x" title="Close tab (Ctrl+W)" onMouseDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); closeTab(t.id) }}>
              <Icon name="x" size={12} stroke={2.2} />
            </button>
            <EdgePreview id={t.id} />
          </div>
        )
      })}
      <div
        className={`tab-end ${over ? 'drop-before' : ''}`}
      >
        <button className="icon-btn tab-new" title="New tab (Ctrl+T)" onClick={() => newTab()}><Icon name="plus" size={14} stroke={2} /></button>
      </div>
      <div className={`spacer tab-detach no-drag ${drag ? 'dragging-tab' : ''}`} data-over={over || undefined}
        onDragOver={e => { if (drag) { e.preventDefault(); setOver(true) } }}
        onDragLeave={() => setOver(false)}
        onDrop={e => {
          const source = e.dataTransfer.getData(tabMime)
          if (!source) return
          e.preventDefault()
          if (splitIds.includes(source)) detachTab(source)
          else moveTab(source, tabs.length)
          endTabDrag()
          setOver(false)
        }}>{drag && (splitIds.includes(drag) ? 'Drop to separate tab' : 'Move to end')}</div>
      <span className="window-drag-handle drag" aria-hidden title="Drag window"><Icon name="grip-vertical" size={15}/></span>
      {captionSpace && <div className="caption-space" />}
      {menu && (
        <Popover anchor={menu} onClose={() => setMenu(null)}>
          <Menu onClose={() => setMenu(null)} items={[
            { label: 'New tab', icon: 'plus', hint: 'Ctrl T', onClick: () => newTab() },
            { label: 'Duplicate tab', icon: 'copy', onClick: () => newTab(tabs.find((t) => t.id === menu.id)?.page ?? null) },
            ...edges.map(edge => ({
              label: `Split ${edge}`, icon: edge, disabled: menu.id === active || !placeLayoutTab(split, menu.id, active, edge),
              onClick: () => splitTab(menu.id, active, edge)
            })),
            ...(splitIds.includes(menu.id) ? [{ label: 'Separate tab', icon: 'columns', onClick: () => detachTab(menu.id) }] : []),
            { divider: true, label: '' },
            { label: 'Close tab', icon: 'x', hint: 'Ctrl W', onClick: () => closeTab(menu.id) },
            { label: 'Close other tabs', onClick: () => closeOtherTabs(menu.id), disabled: tabs.length < 2 }
          ]} />
        </Popover>
      )}
    </div>
  )
}

/** What an empty tab shows: recent pages and favorites, to jump to one. */
export function StartView(): JSX.Element {
  const pages = useData((d) => d.pages)
  const recent = useData((d) => d.recent)
  const rootOrder = useData((d) => d.rootOrder)
  const live = (id: string): boolean => !!pages[id] && !pages[id].deletedAt
  const recentIds = recent.filter(live).slice(0, 8)
  const favIds = Object.values(pages).filter((p) => p.favorite && !p.deletedAt).map((p) => p.id).slice(0, 8)
  const topIds = rootOrder.filter(live).filter((id) => !recentIds.includes(id)).slice(0, 8)

  const Card = ({ id }: { id: string }): JSX.Element => {
    const p = pages[id]
    return (
      <button className="start-card" onClick={(e) => openFromClick(id, e)} onAuxClick={(e) => { if (e.button === 1) openFromClick(id, e) }} onMouseDown={(e) => { if (e.button === 1) e.preventDefault() }}>
        <span className="start-card-icon"><Glyph value={p.icon || typeInfo(p.type).icon} size={18} color={p.iconColor || undefined} /></span>
        <span className="start-card-title">{p.title || 'Untitled'}</span>
        <span className="start-card-meta">{typeInfo(p.type).name}</span>
      </button>
    )
  }
  const Section = ({ title, ids }: { title: string; ids: string[] }): JSX.Element | null =>
    ids.length ? (
      <section className="start-section">
        <div className="start-head">{title}</div>
        <div className="start-grid">{ids.map((id) => <Card key={id} id={id} />)}</div>
      </section>
    ) : null

  return (
    <div className="page start-view">
      <div className="start-actions">
        <button className="btn" onClick={() => setOverlay('search')}><Icon name="search" size={15} /> Search pages <kbd>Ctrl K</kbd></button>
        <button className="btn" onClick={() => setOverlay('newPage', { parentId: null })}><Icon name="plus" size={15} /> New page <kbd>Ctrl N</kbd></button>
      </div>
      <Section title="Recent" ids={recentIds} />
      <Section title="Favorites" ids={favIds} />
      <Section title="Pages" ids={topIds} />
    </div>
  )
}
