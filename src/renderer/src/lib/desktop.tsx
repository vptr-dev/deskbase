import { PanelResizeEdges } from '../components/PanelResizeEdges'
import { LayoutViewContext } from '../components/ModeSwitch'
import { canonicalPanelSource, desktopPanelConfig, editLinkedPanel, linkedPanel, openPanelSource, type WidgetSource } from './widgetSources'
import { desktopPointerKeys, ensureDesktopPanelSource, pagePanel, resetDesktopPanelAppearance } from '../../../shared/page-panel-sources'
import { scheduledSwitch } from './workspaceSchedule'
import { confirmAction } from './confirmation'
import { rememberWorkspaceNavigation, showWorkspaceNavigation } from './tabs'
import { copyDesktopSpaces, currentAppWorkspace, deleteWorkspace, desktopSpaceName, desktopSpaces, panelInWorkspace } from './workspaces'
import { gridAppearance, gridMode, gridOrigin, type DesktopGrid, type PanelDragMode } from '../../../shared/desktop-grid'
import { WidgetActionHost } from '../components/WidgetActionHost'
import { PanelBody } from '../components/PanelBody'
import { createRoot, type Root } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { create } from 'zustand'
import { act, getData, openPage, openView, toast, useApp, useData } from '../store'
import type { AppData, DeskWidget, WidgetStyle, WidgetType } from '../types'
import { api, type DeskSpec, type Backdrop, type DisplayInfo, isDesktop } from './api'
import { MIN_PANEL_WIDTH, MIN_PANEL_HEIGHT, panelMinimum } from '../../../shared/panelBounds'
import { desktopTitleLayout } from '../../../shared/panel-layout'
import { joinedPanelEdges, panelDock } from '../../../shared/panel-joins'
import { activePanelMode } from '../../../shared/panel-families'
import { isWorkflowType as usesWorkflowBounds } from './workflowBlocks'
import { useEffect, useRef, useState } from 'react'
import { uid } from './util'
import { refreshFromNotion } from './importer'
import { desktopDetailTokens } from './desktopPanelDetails'
import { fullStyle, widgetClass, widgetVars } from './widgetStyle'
import { WidgetBody, widgetDef, widgetTitle } from '../components/Widgets'
import { DocContext } from '../components/ui'
import { Icon } from '../components/Icon'
import { applyLook } from './look'
import { DEFAULT_DESKTOP_STYLE, DEFAULT_LOOK, DEFAULT_SETTINGS } from './defaults'
import { DESK_LOOKS } from '../components/WidgetConfig'
import { copiedPanelConfig, copyPanels, type PanelCopy } from './panelClipboard'

// ---------- shared UI state ----------
interface DeskUi { editing: boolean; selected: string | null; adding?: boolean; customizing?: boolean; expandedGroups: Record<string, boolean> }
export const useDesk = create<DeskUi>(() => ({ editing: false, selected: null, expandedGroups: {} }))

// ---------- frost ----------
// Windows 11 blurs a window's whole rectangle, ignoring its rounded shape, so Blur and Frosted panels
// blur what is behind them themselves (a small picture of the desktop, taken every few seconds).
interface WallState { wp: Backdrop | null; displays: DisplayInfo[] }
export const useWall = create<WallState>(() => ({ wp: null, displays: [] }))
const frosted = (m: string): boolean => m === 'blur' || m === 'acrylic'

export function panelDisplay(w: DeskWidget, displays: DisplayInfo[]): DisplayInfo | undefined {
  if (w.w <= 0 || w.h <= 0) return displays.find(d => d.id === w.config.displayId) ?? displays.find(d => !d.primary) ?? displays[0]
  let best: DisplayInfo | undefined
  let largest = 0
  for (const display of displays) {
    const b = display.bounds
    const area = Math.max(0, Math.min(w.x + w.w, b.x + b.width) - Math.max(w.x, b.x)) *
      Math.max(0, Math.min(w.y + w.h, b.y + b.height) - Math.max(w.y, b.y))
    if (area > largest) { largest = area; best = display }
  }
  return best ?? displays.find(d => d.primary) ?? displays[0]
}

function panelsOnVisibleDisplays(desk: AppData['desktop']): DeskWidget[] {
  const panels = visibleDesktopPanels(activePanels(desk))
  if (!desk.enabled) return []
  if (!desk.hiddenDisplays?.length) return panels
  const { displays } = useWall.getState()
  return displays.length ? panels.filter(panel => !desk.hiddenDisplays!.includes(panelDisplay(panel, displays)?.id ?? NaN)) : []
}

function setDisplays(displays: DisplayInfo[]): void {
  if (JSON.stringify(displays) !== JSON.stringify(useWall.getState().displays)) useWall.setState({ displays })
}

let loadingWall = false
let wallGeneration = 0
async function loadWall(): Promise<void> {
  if (loadingWall) return
  loadingWall = true
  const generation = wallGeneration
  try {
    const r = await api.desk.backdrop(useWall.getState().wp?.stamp)
    if (!r || 'same' in r) return
    const previous = useWall.getState().wp?.displays
    if (!r?.displays.length) return
    await Promise.all(r.displays.map(async display => {
      if (previous?.some(item => item.id === display.id && item.url === display.url)) return
      const image = new Image()
      image.src = display.url
      await image.decode()
    }))
    if (generation === wallGeneration) useWall.setState({ wp: r })
  } catch { /* Keep the last decoded wallpaper if capture or decoding failed. */ }
  finally { loadingWall = false }
}

/** Where a panel's window is on screen, live while it is dragged. */
function useScreenPos(doc: Document, x: number, y: number): { x: number; y: number } {
  const [pos, setPos] = useState({ x, y })
  useEffect(() => {
    const win = doc.defaultView
    if (!win) return
    let raf = 0
    const read = (): void => setPos((p) => (p.x === win.screenX && p.y === win.screenY ? p : { x: win.screenX, y: win.screenY }))
    const loop = (): void => { read(); if (doc.documentElement.classList.contains('dw-dragging')) raf = win.requestAnimationFrame(loop); else raf = 0 }
    const t = win.setInterval(() => { read(); if (!raf && doc.documentElement.classList.contains('dw-dragging')) loop() }, 300)
    read()
    return () => { win.clearInterval(t); if (raf) win.cancelAnimationFrame(raf) }
  }, [doc, x, y])
  return pos
}

function Frost({ doc, w, material, radius, amount: blur, squircle, style }: { style: WidgetStyle; doc: Document; w: DeskWidget; material: string; radius: number|string; amount: number; squircle?:boolean }): JSX.Element | null {
  const wp = useWall((s) => s.wp)
  const displays = useWall((s) => s.displays)
  const sat = useData((d) => d.settings.look.saturation)
  const pos = useScreenPos(doc, w.x, w.y)
  if (!wp || !frosted(material) || !displays.length) return null
  const d = panelDisplay({ ...w, x: pos.x, y: pos.y }, displays)
  if (!d) return null
  const img = wp.displays.find((x) => x.id === d.id)
  if (!img) return null
  const amount = Math.round((blur ?? 28) * (material === 'acrylic' ? 1.8 : 1))
  const margin = Math.min(48, Math.max(8, amount))
  return (
    <div className={squircle ? 'dw-frost panel-squircle' : 'dw-frost'} style={{ borderRadius: radius, clipPath: 'inset(var(--shadow-gutter, 0px) round ' + radius + ')' }} aria-hidden>
      <div className="dw-frost-img" style={{
        inset: -margin,
        backgroundImage: `url("${img.url}")`, backgroundSize: `${d.bounds.width}px ${d.bounds.height}px`,
        backgroundPosition: `${d.bounds.x - pos.x + margin}px ${d.bounds.y - pos.y + margin}px`,
        filter: `blur(${amount}px) saturate(${(sat || 160) * (style.wallpaperColor ?? 100) / 10000}) brightness(${style.wallpaperBrightness ?? 100}%) contrast(${style.wallpaperContrast ?? 100}%)`
      }} />
    </div>
  )
}

export function setDeskEditing(on: boolean): void {
  if (useDesk.getState().editing === on) return
  useDesk.setState(on ? { editing: true } : { editing: false, adding: false })
  api.desk.edit(on).catch(() => {})
}

export const findDesk = (id: string): DeskWidget | undefined => getData().desktop.widgets.find((w) => w.id === id)

export { panelInWorkspace } from './workspaces'

export const activePanels = (d = getData().desktop): DeskWidget[] => d.widgets.filter(w => panelInWorkspace(w, d.active))

export function switchSpace(id: string): void {
  const d = getData().desktop
  const target = d.spaces.find(s => s.id === id && !s.archived)
  if (d.active === id || !target) return
  const previous = currentAppWorkspace(d)
  const changesAppWorkspace = previous.id !== target.workspaceId
  if (changesAppWorkspace) rememberWorkspaceNavigation(previous.id)
  act(({ desktop }) => {
    desktop.workspaces.find(w => w.id === previous.id)!.lastDesktop = desktop.active
    desktop.workspaces.find(w => w.id === target.workspaceId)!.lastDesktop = id
    desktop.active = id
  })
  useDesk.setState({ selected: null })
  if (changesAppWorkspace) showWorkspaceNavigation(target.workspaceId, target.landingPage)
}

export function switchAppWorkspace(id: string): void {
  const desk = getData().desktop
  const workspace = desk.workspaces.find(w => w.id === id)
  if (!workspace || currentAppWorkspace(desk).id === id) return
  const spaces = desktopSpaces(desk, id)
  const target = spaces.find(s => s.id === workspace.lastDesktop) ?? spaces[0]
  if (target) switchSpace(target.id)
}

export function addSpace(name: string, source?: string, appWorkspace = false): void {
  if (!name.trim()) return
  const before = getData().desktop
  const owner = currentAppWorkspace(before)
  const original = before.spaces.find(s => s.id === source && !s.archived)
  const originalOwner = before.workspaces.find(w => w.id === source)
  if (source && !(appWorkspace ? originalOwner : original)) return
  if (appWorkspace) rememberWorkspaceNavigation(owner.id)
  act(({ desktop }) => {
    const workspaceId = appWorkspace ? uid() : owner.id
    let id: string
    if (appWorkspace) {
      desktop.workspaces.find(w => w.id === owner.id)!.lastDesktop = desktop.active
      desktop.workspaces.push({ id: workspaceId, name: name.trim(), icon: originalOwner?.icon ?? 'layout', iconColor: originalOwner?.iconColor, iconBackground: originalOwner?.iconBackground })
    }
    if (appWorkspace && originalOwner) {
      const sourceSpaces = desktopSpaces(before, originalOwner.id)
      const copies = copyDesktopSpaces(desktop, sourceSpaces, workspaceId)
      const preferred = originalOwner.id === owner.id ? before.active : originalOwner.lastDesktop
      id = (preferred && copies.get(preferred)) || copies.values().next().value!
    } else if (!appWorkspace && original) {
      id = copyDesktopSpaces(desktop, [original], workspaceId, name.trim()).get(original.id)!
    } else {
      id = uid()
      desktop.spaces.push({ id, workspaceId, name: appWorkspace ? 'Main' : name.trim(), icon: 'monitor' })
    }
    desktop.active = id
    desktop.workspaces.find(w => w.id === workspaceId)!.lastDesktop = id
  })
  useDesk.setState({ selected: null })
}

export function removeSpace(id: string, appWorkspace = false): void {
  const desk = getData().desktop
  const space = desk.spaces.find(s => s.id === id)
  const target = appWorkspace ? desk.workspaces.find(w => w.id === id) : space
  if (!target) return
  const last = appWorkspace ? desk.workspaces.length === 1 : !desktopSpaces(desk, space!.workspaceId).some(s => s.id !== id)
  const subject = appWorkspace ? 'app workspace' : 'desktop workspace'
  const contents = appWorkspace ? 'its desktop layouts and panels exclusive to them' : 'its layout and any panels exclusive to it'
  confirmAction({
    title: `Delete ${subject}?`,
    message: `“${target.name || 'Workspace'}” will be removed along with ${contents}. Your pages and shared panels are kept.${last ? ' A blank workspace will take its place.' : ''}`,
    action: `Delete ${subject}`,
    confirm: () => {
      const previous = currentAppWorkspace(getData().desktop)
      let deleted = false
      act(({ desktop }) => { deleted = deleteWorkspace(desktop, id, appWorkspace) })
      if (!deleted) return
      const next = getData().desktop
      const owner = currentAppWorkspace(next)
      useDesk.setState({ selected: null })
      if (owner.id !== previous.id && useApp.getState().current !== '@desktop') {
        showWorkspaceNavigation(owner.id, next.spaces.find(s => s.id === next.active)?.landingPage)
      }
      toast(`${target.name || 'Workspace'} deleted`, { undo: true })
    }
  })
}

/** Next or previous workspace (tray, hotkey). */
export function cycleSpace(step: number): void {
  const d = getData().desktop
  const spaces = desktopSpaces(d)
  const i = spaces.findIndex(s => s.id === d.active)
  const next = spaces[(i + step + spaces.length) % spaces.length]
  if (next) { switchSpace(next.id); toast(next.name, { icon: 'monitor' }) }
}

export function patchDesk(id: string, fn: (w: DeskWidget) => void, key?: string): void {
  act(d => {
    const panel = d.desktop.widgets.find(w => w.id === id)
    if (!panel) return
    fn(panel)
    if (panel.config.stackId) syncStackPosition(d.desktop.widgets, panel)
  }, { key })
}

export function samePanelStack(a: DeskWidget, b: DeskWidget): boolean {
  return a.space === b.space && typeof a.config.stackId === 'string' && a.config.stackId === b.config.stackId
}

export function stackMembers(panel: DeskWidget, panels: DeskWidget[]): DeskWidget[] {
  return panels.filter(w => w.id === panel.id || samePanelStack(w, panel))
    .sort((a, b) => (Number(a.config.stackOrder) || 0) - (Number(b.config.stackOrder) || 0))
}

type PanelGroupControl = Pick<WidgetSource,'id'> & { config:Record<string, any> }
const pageGroupsCache = new WeakMap<AppData['pages'], PanelGroupControl[]>()
function pageGroups(pages:AppData['pages']):PanelGroupControl[] {
  const cached = pageGroupsCache.get(pages)
  if (cached) return cached
  const groups:PanelGroupControl[] = []
  const walk = (blocks:AppData['pages'][string]['blocks']):void => {
    for (const block of blocks) {
      if (block.panelType==='panel-toggle' && block.panelConfig) groups.push({id:block.id,config:block.panelConfig})
      for (const column of block.cols ?? []) walk(column)
    }
  }
  for (const page of Object.values(pages)) {
    if (page.deletedAt || page.template || page.view?.desktopPanelSources) continue
    for (const panel of page.widgets ?? []) {
      if (panel.type==='panel-toggle' && !panel.config.panelLink) groups.push(panel)
    }
    walk(page.blocks)
  }
  pageGroupsCache.set(pages,groups)
  return groups
}

export function visibleDesktopPanels(panels: DeskWidget[]): DeskWidget[] {
  const { expandedGroups } = useDesk.getState()
  const concealed = new Set<string>()
  const data = getData()
  const groups = new Map(pageGroups(data.pages).map(group=>[group.id,group]))
  for (const panel of panels) {
    if (panel.type !== 'panel-toggle' || panel.hidden) continue
    const link = panel.config.deskLink as WidgetSource | undefined
    const group = link ? linkedPanel(data,link) : panel
    if (group?.type==='panel-toggle') groups.set(group.id,group)
  }
  for (const group of groups.values()) {
    if (panelToggleExpanded(group.config,expandedGroups[group.id]) || !Array.isArray(group.config.toggleTargets)) continue
    for (const id of group.config.toggleTargets) if (typeof id==='string') concealed.add(id)
  }
  const shown = panels.filter(w => !w.hidden && (w.type === 'panel-toggle' || !concealed.has(w.id)))
  return shown.filter(w => {
    if (!w.config.stackId) return true
    const members = stackMembers(w, shown)
    return (members.find(member => member.config.stackFront) ?? members[0]).id === w.id
  })
}

export const panelToggleExpanded = (config: Record<string, any>, session?: boolean): boolean =>
  (config.toggleRemember ? config.toggleExpanded : session) ?? (config.toggleDefault === true)

export function togglePanelGroup(id: string, config:Record<string,any>, save:(expanded:boolean)=>void): void {
  const { expandedGroups } = useDesk.getState()
  const expanded = !panelToggleExpanded(config, expandedGroups[id])
  if (config.toggleRemember) save(expanded)
  else useDesk.setState({ expandedGroups: { ...expandedGroups, [id]: expanded } })
}

export function syncStackPosition(panels: DeskWidget[], panel: DeskWidget): void {
  for (const member of panels) {
    if (member.id !== panel.id && samePanelStack(panel, member)) {
      member.x = panel.x
      member.y = panel.y
      member.w = panel.w
      member.h = panel.h
      member.group = panel.group
    }
  }
}

export function stackDesktopPanels(anchorId: string, otherId: string): void {
  act(d => {
    const anchor = d.desktop.widgets.find(w => w.id === anchorId)
    const other = d.desktop.widgets.find(w => w.id === otherId)
    if (!anchor || !other || anchor.id === other.id || anchor.space !== other.space || samePanelStack(anchor, other) || anchor.w <= 0 || other.w <= 0) return
    const incoming = stackMembers(other, d.desktop.widgets)
    const existing = stackMembers(anchor, d.desktop.widgets)
    const members = [...existing, ...incoming]
    const id = typeof anchor.config.stackId === 'string' ? anchor.config.stackId : uid()
    members.forEach((member, index) => {
      member.config.stackId = id
      member.config.stackOrder = index + 1
      member.config.stackFront = member.id === (anchor.hidden ? members.find(item => !item.hidden)?.id : anchorId)
      member.config.stackControls = anchor.config.stackControls
      member.config.stackWheel = anchor.config.stackWheel
    })
    anchor.w = Math.max(anchor.w, MIN_PANEL_WIDTH)
    anchor.h = Math.max(anchor.h, MIN_PANEL_HEIGHT)
    syncStackPosition(d.desktop.widgets, anchor)
  })
}

function clearStack(panel: DeskWidget): void {
  delete panel.config.stackId
  delete panel.config.stackFront
  delete panel.config.stackOrder
  delete panel.config.stackControls
  delete panel.config.stackWheel
}

export function unstackDesktopPanel(id: string): void {
  act(d => {
    const panel = d.desktop.widgets.find(w => w.id === id)
    if (!panel?.config.stackId) return
    const members = stackMembers(panel, d.desktop.widgets)
    clearStack(panel)
    panel.group = null
    panel.x += 24
    panel.y += 24
    if (members.length === 2) for (const member of members) clearStack(member)
  })
}

export function moveStackPanel(id: string, direction: -1 | 1): void {
  act(d => {
    const panel = d.desktop.widgets.find(item => item.id === id)
    if (!panel?.config.stackId) return
    const members = stackMembers(panel, d.desktop.widgets)
    const index = members.indexOf(panel)
    const target = index + direction
    if (!members[target]) return
    members.splice(index, 1)
    members.splice(target, 0, panel)
    members.forEach((member, order) => { member.config.stackOrder = order + 1 })
  })
}

export function setStackControls(id: string, key: 'stackControls' | 'stackWheel', value: string | boolean): void {
  act(d => {
    const panel = d.desktop.widgets.find(item => item.id === id)
    if (panel?.config.stackId) for (const member of stackMembers(panel, d.desktop.widgets)) member.config[key] = value
  })
}

export function showStackPanel(id: string): void {
  act(d => {
    const panel = d.desktop.widgets.find(w => w.id === id)
    if (!panel?.config.stackId || panel.hidden) return
    for (const member of stackMembers(panel, d.desktop.widgets)) member.config.stackFront = member.id === id
  }, { history: false })
}

function StackRail({ panel, members, index, switchBy }: {
  panel: DeskWidget; members: DeskWidget[]; index: number; switchBy: (step: number) => void
}): JSX.Element {
  const position = ['top', 'bottom', 'left'].includes(panel.config.stackControls) ? panel.config.stackControls : 'right'
  const active = useRef<HTMLButtonElement>(null)
  useEffect(() => { active.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [index])
  return <div className="dw-stack-rail" role="group" data-position={position}
    aria-label={`Stack panel ${index + 1} of ${members.length}`} onKeyDown={e => {
      const step = ['ArrowUp', 'ArrowLeft'].includes(e.key) ? -1 : ['ArrowDown', 'ArrowRight'].includes(e.key) ? 1 : 0
      if (step) { e.preventDefault(); switchBy(step) }
    }}>
    {members.map((member, i) => {
      const label = desktopPanelName(member)
      return <button key={member.id} type="button" aria-label={label} title={label}
        ref={i === index ? active : undefined} aria-current={i === index ? 'true' : undefined} onClick={() => showStackPanel(member.id)} />
    })}
  </div>
}

let lastStackScroll: { id: string; until: number } | undefined

function panelContentScrolls(target: Element, panel: HTMLElement): boolean {
  const view = panel.ownerDocument.defaultView
  if (target.closest('input, select, [contenteditable="true"]') || target === panel.ownerDocument.activeElement && target.matches('textarea')) return true
  for (let element: Element | null = target; element && element !== panel; element = element.parentElement) {
    if (element.scrollHeight > element.clientHeight && /^(auto|scroll|overlay)$/.test(view?.getComputedStyle(element).overflowY ?? '')) return true
  }
  return false
}

async function desktopWorkArea(display?: number): Promise<{ x: number; y: number; width: number; height: number }> {
  const displays = await api.displays().catch(() => [])
  const main = displays.find(d => d.id === display) ?? displays.find(d => d.primary) ?? displays[0]
  return main?.workArea ?? { x: 0, y: 0, width: window.screen.width, height: window.screen.height }
}

function freePanelPosition(
  area: { x: number; y: number; width: number; height: number },
  taken: Pick<DeskWidget, 'x' | 'y' | 'w' | 'h'>[], w: number, h: number
): { x: number; y: number } | null {
  const hit = (x: number, y: number): boolean => taken.some(o =>
    x < o.x + o.w + 12 && o.x < x + w + 12 && y < o.y + o.h + 12 && o.y < y + h + 12)
  for (let y = area.y + 24; y + h <= area.y + area.height - 24; y += 24) {
    for (let x = area.x + area.width - w - 24; x >= area.x + 24; x -= 24) {
      if (!hit(x, y)) return { x, y }
    }
  }
  return null
}

async function freePlace(w: number, h: number, display?: number, space?: string): Promise<{ x: number; y: number }> {
  const area = await desktopWorkArea(display)
  const desktop=getData().desktop
  const taken=desktop.widgets.filter(panel=>panelInWorkspace(panel,space ?? desktop.active) && !panel.hidden && panel.w>0)
  return freePanelPosition(area, taken, w, h) ??
    { x: Math.round(area.x + (area.width - w) / 2), y: Math.round(area.y + (area.height - h) / 2) }
}

export async function resetDesktopPanelPosition(id: string): Promise<void> {
  const area = await desktopWorkArea()
  let changed = false
  act(data => {
    const panel = data.desktop.widgets.find(item => item.id === id)
    if (!panel) return
    if (panel.w <= 0 || panel.h <= 0) {
      delete panel.config.displayId
      panel.x = area.x
      panel.y = area.y
      syncStackPosition(data.desktop.widgets, panel)
      changed = true
      return
    }
    const shown = visibleDesktopPanels(activePanels(data.desktop))
    const group = shown.filter(item => item.id !== id && !samePanelStack(item, panel) &&
      panel.group && item.group === panel.group && item.space === panel.space)
    if (!group.length) {
      panel.w = Math.max(MIN_PANEL_WIDTH, Math.min(panel.w, area.width - 24))
      panel.h = Math.max(MIN_PANEL_HEIGHT, Math.min(panel.h, area.height - 24))
    }
    const moving = [panel, ...group]
    const taken = shown.filter(item => item.w > 0 && item.h > 0 && !moving.some(member => samePanelStack(item, member) || item.id === member.id))
    const minX = Math.min(...moving.map(item => item.x))
    const minY = Math.min(...moving.map(item => item.y))
    const width = Math.max(...moving.map(item => item.x + item.w)) - minX
    const height = Math.max(...moving.map(item => item.y + item.h)) - minY
    const position = freePanelPosition(area, taken, width, height) ?? {
      x: Math.max(area.x + 12, Math.round(area.x + (area.width - width) / 2)),
      y: Math.max(area.y + 12, Math.round(area.y + (area.height - height) / 2))
    }
    if (width > area.width) position.x = area.x + 12 - (panel.x - minX)
    if (height > area.height) position.y = area.y + 12 - (panel.y - minY)
    for (const item of moving) {
      item.x += position.x - minX
      item.y += position.y - minY
      syncStackPosition(data.desktop.widgets, item)
    }
    changed = true
  })
  if (changed) toast('Panel position reset', { undo: true })
}

const SIZE: Partial<Record<WidgetType, [number, number]>> = {
  'desktop-mode': [192, 72], 'game-launcher': [420, 340], 'app-launcher': [360, 320],
  brightness: [310, 188],
  volume: [265, 164], wifi: [310, 155], accessibility: [360, 215], 'mood-board': [480, 335],
  clock: [260, 260], countdown: [220, 170], stat: [220, 170], progress: [220, 220], value: [300, 190], quickadd: [360, 178], page: [260, 80],
  focus: [300, 170], text: [420, 150], 'panel-toggle': [200, 64], image: [320, 320], week: [560, 150], calendar: [560, 270], chart: [380, 260],
  weather: [560, 270], daylight: [260, 260], system: [260, 260], 'app-usage':[362,272], gpu:[344,240], timer: [128, 128], sections: [320, 420], table: [440, 260], tasks: [320, 300],
  worldclock: [300, 240], stopwatch: [260, 220], timeleft: [300, 230], moon: [300, 150], launcher: [360, 130], search: [420, 64], quote: [420, 140], battery: [180, 180],
  dbchart: [320, 260], activity: [440, 200], deadlines: [300, 320], events: [300, 340], feed: [320, 380], github: [380, 360], mail: [320, 380], todoist: [300, 360], media: [380, 150]
}

/** The size a new panel of this type starts at. */
export function panelSize(type: WidgetType): [number, number] {
  const def = widgetDef(type)
  return SIZE[type] ?? [Math.max(240, def.w * 80), Math.max(140, def.h * 76)]
}

export async function addDesktopWidget(type: WidgetType, init: Partial<DeskWidget> = {}, display?: number): Promise<string> {
  const def = widgetDef(type)
  const [width,height] = init.w && init.h ? [init.w,init.h] : panelSize(type)
  const [minWidth,minHeight]=panelMinimum(activePanelMode(type,init.config ?? {},true),usesWorkflowBounds(type))
  const w=Math.max(init.w ? MIN_PANEL_WIDTH : minWidth,width),h=Math.max(init.h ? MIN_PANEL_HEIGHT : minHeight,height)
  const pos = typeof init.x === 'number' && typeof init.y === 'number' ? { x: init.x, y: init.y } : await freePlace(w, h, display, init.space)
  const id = uid()
  act((d) => {
    d.desktop.enabled = true
    const panel: DeskWidget = { id, type, config: { ...(def.config ?? {}) }, style: {}, layer: 'desktop', space: d.desktop.active, createdAt: Date.now(), ...init, x: pos.x, y: pos.y, w, h }
    ensureDesktopPanelSource(d,panel,def.name)
    d.desktop.widgets.push(panel)
  })
  useDesk.setState({ selected: id })
  toast(`${def.name} is on your desktop`)
  return id
}

export function desktopPanelCopy(panel: DeskWidget): PanelCopy {
  const data = getData()
  const link = panel.config.deskLink as WidgetSource | undefined
  const owner = link?.page && data.pages[link.page]
  const source = link && owner && owner.view?.desktopPanelSources && link.id===`panel-${panel.id}` ? linkedPanel(data,link) : undefined
  const config = source ? desktopPanelConfig(source,panel) : panel.config
  if (source) {
    delete config.deskLink
    for (const key of desktopPointerKeys) if (Object.hasOwn(panel.config,key)) config[key] = panel.config[key]
  }
  return {type:source?.type ?? panel.type,title:panel.title ?? source?.title,config,style:desktopPanelStyle(panel,data),w:panel.w,h:panel.h,desktop:true}
}

export async function pasteDesktopPanels(copies: PanelCopy[]): Promise<void> {
  if (!copies.length) return
  const space = getData().desktop.active
  const area = await desktopWorkArea()
  const ids: string[] = []
  act(data=>{
    if (data.desktop.active!==space) return
    const placed = activePanels(data.desktop).filter(panel=>panel.w>0 && panel.h>0 && !panel.hidden)
    for (const copy of copies) {
      const [width,height] = panelSize(copy.type)
      const w = Math.max(MIN_PANEL_WIDTH,Math.min(area.width-48,copy.desktop && copy.w>0 ? copy.w : width))
      const h = Math.max(MIN_PANEL_HEIGHT,Math.min(area.height-48,copy.desktop && copy.h>0 ? copy.h : height))
      const position = freePanelPosition(area,placed,w,h)
      if (!position) continue
      const panel: DeskWidget = { id:uid(),type:copy.type,title:copy.title,config:copiedPanelConfig(copy,true),style:{...copy.style},
        ...position,w,h,layer:'desktop',space,createdAt:Date.now() }
      ensureDesktopPanelSource(data,panel,widgetDef(copy.type).name)
      placed.push(panel)
      data.desktop.widgets.push(panel)
      ids.push(panel.id)
    }
    if (ids.length) data.desktop.enabled = true
  })
  if (ids.length) useDesk.setState({selected:ids.at(-1) ?? null})
  if (ids.length===copies.length) toast(`${ids.length} ${ids.length===1 ? 'panel' : 'panels'} pasted`,{undo:true})
  else if (ids.length) toast(`Pasted ${ids.length} of ${copies.length} panels. The display is full.`,{undo:true})
  else toast('There is no free space for the copied panels.')
}

export function showPageOnDesktop(pageId: string): void {
  const page=getData().pages[pageId]
  const panel=page && !page.deletedAt ? pagePanel(page) : undefined
  if (panel) void addDesktopWidget(panel.type,{config:{deskLink:{page:pageId,id:pageId,pageView:true}}})
}

export function desktopPanelName(w: DeskWidget, data = getData()): string {
  const link=w.config.deskLink as WidgetSource | undefined
  const source=link && linkedPanel(data,link)
  return source ? widgetTitle(source,data,true) || widgetDef(source.type).name : widgetTitle(w,data,true) || widgetDef(w.type).name
}



const expandableMetrics=new Set<WidgetType>(['cpu','ram','disk','network','system','gpu','app-usage','wifi','battery'])

// ---------- context menu ----------
export function runCommand(id: string, cmd: string): void {
  const w = id ? findDesk(id) : undefined
  if (cmd === 'toggle') { act((d) => { d.desktop.enabled = !d.desktop.enabled }); return }
  if (cmd === 'arrange') { setDeskEditing(!useDesk.getState().editing); return }
  if (cmd === 'open') { openView('@desktop'); return }
  if (cmd === 'delete-space') { openView('@desktop'); removeSpace(getData().desktop.active); return }
  if (cmd === 'add') { setDeskEditing(true); useDesk.setState({ adding: true }); openView('@desktop'); void api.showMain(); return }
  if (cmd.startsWith('space:')) { switchSpace(cmd.slice(6)); return }
  if (cmd === 'next-space') { cycleSpace(1); return }
  if (cmd === 'lock-all' || cmd === 'lock') { setDeskEditing(false); return }
  if (!w) return
  switch (cmd) {
    case 'copy': copyPanels([desktopPanelCopy(w)]); break
    case 'reset-position': void resetDesktopPanelPosition(id); break
    case 'metric-details': {
      const area=panelDisplay(w,useWall.getState().displays)?.workArea
      patchDesk(id,panel=>{
        if(panel.config.metricExpanded){
          const previous=panel.config.metricRestore
          if(previous && !panel.group && !panel.config.stackId && !panel.locked && panel.w>0 && panel.h>0){
            if(!previous.expanded || panel.w===previous.expanded.w&&panel.h===previous.expanded.h){
              panel.w=Math.min(area?.width??Infinity,previous.w)
              panel.h=Math.min(area?.height??Infinity,previous.h)
            }
            if(!previous.expanded || panel.x===previous.expanded.x&&panel.y===previous.expanded.y){
              panel.x=previous.x
              panel.y=previous.y
            }
            if(area){
              panel.x=Math.max(area.x,Math.min(panel.x,area.x+area.width-panel.w))
              panel.y=Math.max(area.y,Math.min(panel.y,area.y+area.height-panel.h))
            }
          }
          delete panel.config.metricRestore
          delete panel.config.metricExpanded
        }else{
          panel.config.metricExpanded=true
          if(panel.w<=0||panel.h<=0||panel.group||panel.config.stackId||panel.locked)return
          const previous={x:panel.x,y:panel.y,w:panel.w,h:panel.h}
          panel.w=Math.min(area?.width??Infinity,Math.max(360,panel.w))
          panel.h=Math.min(area?.height??Infinity,Math.max(232,panel.h))
          if(area){panel.x=Math.max(area.x,Math.min(panel.x,area.x+area.width-panel.w));panel.y=Math.max(area.y,Math.min(panel.y,area.y+area.height-panel.h))}
          panel.config.metricRestore={...previous,expanded:{x:panel.x,y:panel.y,w:panel.w,h:panel.h}}
        }
      })
      break
    }
    case 'edit': {
      if (!panelInWorkspace(w,getData().desktop.active) && w.space) switchSpace(w.space)
      setDeskEditing(true); useDesk.setState({ selected: id, customizing: true }); openView('@desktop')
      break
    }
    case 'look:shared': patchDesk(id, resetDesktopPanelAppearance); break
    case 'header': {
      const on = fullStyle(getData().desktop.style, w.style).header
      patchDesk(id, (x) => { x.style = { ...x.style, header: !on } })
      break
    }
    case 'group': {
      for (const neighbor of touchingPanels(w)) if (neighbor.id!==id) combineDesktopPanels(id,neighbor.id)
      break
    }
    case 'ungroup':
      act((d) => {
        const g = w.group
        const anchor = d.desktop.widgets.find(x => x.id === id)
        if (anchor) { anchor.group = null; syncStackPosition(d.desktop.widgets, anchor) }
        const rest = d.desktop.widgets.filter((x) => x.group === g)
        if (rest.length < 2) for (const x of rest) x.group = null
      })
      break
    case 'timer-reset': patchDesk(id, (x) => { x.config.endsAt = null; x.config.left = null }); break
    case 'refresh':
      if (typeof w.config.pageId === 'string') refreshFromNotion([w.config.pageId]).catch(() => toast('Could not refresh from Notion'))
      break
    case 'click':
      patchDesk(id, (x) => { x.config.clickThrough = !x.config.clickThrough })
      if (!w.config.clickThrough) toast('Clicks now pass through. Use Arrange panels or the Desktop page to change it.')
      break
    case 'duplicate': {
      const copy: DeskWidget = JSON.parse(JSON.stringify(w))
      copy.id = uid()
      clearStack(copy)
      copy.group = null
      copy.x += 24
      copy.y += 24
      copy.createdAt = Date.now()
      act((d) => { d.desktop.widgets.push(copy) })
      break
    }
    case 'hide': patchDesk(id, (x) => { x.hidden = true }); toast('Panel hidden. Show it again from the Desktop page.', { undo: true }); break
    case 'remove':
      confirmAction({
        title: 'Remove desktop panel?',
        message: 'This removes the panel and its custom settings from the desktop.',
        action: 'Remove panel',
        confirm: () => {
          act(d => {
            const panel = d.desktop.widgets.find(x => x.id === id)
            if (!panel) return
            const members = stackMembers(panel, d.desktop.widgets)
            d.desktop.widgets = d.desktop.widgets.filter(x => x.id !== id)
            for (const group of d.desktop.widgets) {
              if (group.type === 'panel-toggle' && Array.isArray(group.config.toggleTargets) && group.config.toggleTargets.includes(id)) {
                group.config.toggleTargets = group.config.toggleTargets.filter((target: string) => target !== id)
              }
            }
            if (members.length === 2) {
              const remaining = members.find(x => x.id !== id)!
              clearStack(remaining)
            }
          })
          if (useDesk.getState().selected === id) useDesk.setState({ selected: null })
          toast('Panel removed', { undo: true })
        }
      })
      if (isDesktop) void api.showMain().catch(() => {})
      break
    default:
      if (cmd.startsWith('look:')) { const l = DESK_LOOKS.find((x) => 'look:' + x.id === cmd); if (l) patchDesk(id, (x) => { x.style = { ...x.style, ...l.style } }) } else if (cmd.startsWith('timer:')) patchDesk(id, (x) => { x.config.minutes = Number(cmd.slice(6)) || 5; x.config.endsAt = null; x.config.left = null })
  }
}

/** This panel and every panel that touches it (directly or through others), in the workspace on screen. */
export function touchingPanels(w: DeskWidget): DeskWidget[] {
  const list = visibleDesktopPanels(activePanels())
  return [w,...list.filter(other=>other.id!==w.id && (!w.group || other.group!==w.group) && panelDock(w,other,24))]
}

export function combineDesktopPanels(anchorId:string,targetId:string):void {
  act(d=>{
    const active = visibleDesktopPanels(activePanels(d.desktop))
    const anchor=active.find(w=>w.id===anchorId)
    const target=active.find(w=>w.id===targetId)
    if(!anchor || !target || anchor.id===target.id || (anchor.group && anchor.group===target.group))return
    const shift=panelDock(anchor,target)
    if(!shift)return
    const group=anchor.group ?? uid()
    const incoming=new Set(active.filter(w=>w.id===target.id || (target.group && w.group===target.group)).map(w=>w.id))
    for(const panel of d.desktop.widgets) {
      if(!incoming.has(panel.id))continue
      panel.group=group
      panel.x+=shift.dx;panel.y+=shift.dy
      syncStackPosition(d.desktop.widgets, panel)
    }
    anchor.group=group
    syncStackPosition(d.desktop.widgets, anchor)
  },{key:'panel-group:'+anchorId})
}

export function desktopJoinStyle(edges:ReturnType<typeof joinedPanelEdges>,radius:number):React.CSSProperties {
  return {
    borderRadius:edges.corners.map(joined=>joined?'0':radius+'px').join(' '),
    ...(edges.top?{borderTopColor:'transparent'}:{}),
    ...(edges.right?{borderRightColor:'transparent'}:{}),
    ...(edges.bottom?{borderBottomColor:'transparent'}:{}),
    ...(edges.left?{borderLeftColor:'transparent'}:{})
  }
}

function deskAppearance(w:DeskWidget,data:AppData) {
  const peers = visibleDesktopPanels(activePanels(data.desktop))
  const edges=joinedPanelEdges(w,peers)
  const joined=edges.corners.some(Boolean) || edges.top || edges.right || edges.bottom || edges.left
  const style=desktopPanelStyle(w,data)
  if(!joined)return {style,edges,joined}
  const owner=peers.find(panel=>panel.group===w.group)
  const shared=owner ? desktopPanelStyle(owner,data) : style
  return {style:{...style,material:shared.material,tint:shared.tint,opacity:shared.opacity,blur:shared.blur,border:shared.border,
    borderColor:shared.borderColor,borderWidth:shared.borderWidth},edges,joined}
}

export function desktopPanelStyle(w: DeskWidget, data: AppData, forEditing = false): WidgetStyle {
  const link = w.config.deskLink as WidgetSource | undefined
  const sourceStyle = link ? linkedPanel(data,link)?.style : undefined
  const inherited = w.config.followDesktopAppearance === true
    ? (sourceStyle?.desktopDetails ? {desktopDetails:sourceStyle.desktopDetails} : undefined)
    : sourceStyle
  const shared = data.desktop.style
  const base = {...DEFAULT_DESKTOP_STYLE,...shared,...inherited}
  const material = shared.material === 'auto' ? DEFAULT_DESKTOP_STYLE.material : shared.material
  const style = fullStyle(base, w.style, forEditing ? 'auto' : material)
  if (!forEditing && style.theme === 'auto') style.theme = shared.theme === 'light' ? 'light' : 'dark'
  if (!forEditing && !style.accent) style.accent = shared.accent || DEFAULT_DESKTOP_STYLE.accent
  if (forEditing) return style
  if (style.squareUI) { style.radius = 0; style.cornerShape = 'round' }
  if (data.settings.efficientPanels && frosted(style.material)) style.material = 'tint'
  return style
}

// ---------- the widget inside its window ----------
function DeskWidgetView({ id, doc }: { id: string; doc: Document }): JSX.Element | null {
  const w = useData((d) => d.desktop.widgets.find((x) => x.id === id))
  const grid = useData((d) => d.desktop.grid)
  const snap = useData((d) => d.desktop.snap)
  const data = useData((d) => d)
  const editing = useDesk((s) => s.editing)
  const selected = useDesk((s) => s.selected === id)
  const endDrag = useRef<(() => void) | null>(null)
  useEffect(() => () => endDrag.current?.(), [id, doc, editing])
  if (!w) return null
  const {style:st,edges,joined}=deskAppearance(w,data)
  const joinStyle=joined?desktopJoinStyle(edges,st.radius):undefined
  const link = w.config.deskLink as WidgetSource | undefined
  const origin = link && canonicalPanelSource(data,link)
  const source = link ? linkedPanel(data, link) : undefined
  const widget = source ? { ...w, ...source, id: w.id, config: {...desktopPanelConfig(source, w), ...(w.config.metricExpanded?{metricExpanded:true}:{})} } : w
  const pointerEnabled = !editing && !data.desktop.passThrough && !w.config.clickThrough
  const away = pointerEnabled && w.config.pointerAway
  const middle = pointerEnabled && w.config.middleAction
  const takesMiddleClick = (e: React.MouseEvent<HTMLDivElement>) => middle && e.button === 1 &&
    e.currentTarget.contains(e.target as Node) && !(e.target as Element).closest('input,textarea,select,[contenteditable="true"]')
  const heading = desktopTitleLayout(widget.config.panelLayout, w.config)
  const stack = stackMembers(w, activePanels(data.desktop).filter(panel => !panel.hidden))
  const stackIndex = stack.findIndex(member => member.id === w.id)
  const switchStackBy = (step: number): void => showStackPanel(stack[(stackIndex + step + stack.length) % stack.length].id)
  const title = (link ? desktopPanelName(w,data) : widgetTitle(widget,data,true)) || (st.desktopDetails?.headerMark ? widgetDef(widget.type).name : '')
  const setContent = (edit: (config: Record<string, any>) => void, key?: string): void => {
    if (link) act(d => editLinkedPanel(d, link, edit), { key })
    else patchDesk(id, x => edit(x.config), key)
  }
  const drag = (e: React.PointerEvent, mode: PanelDragMode): void => {
    if (e.button !== 0 || !e.isPrimary || !useDesk.getState().editing) return
    endDrag.current?.()
    e.stopPropagation()
    const sx = e.screenX
    const sy = e.screenY
    const pid = e.pointerId
    const el = e.currentTarget as HTMLElement
    const win = doc.defaultView ?? window
    // Capture on press so a quick move off a thin resize edge still reaches us.
    try { el.setPointerCapture(pid) } catch { return }
    const begin = (alt: boolean): void => {
      api.desk.drag(id, 'start', sx, sy, mode, alt || !snap, grid)
      doc.documentElement.classList.add('dw-dragging')
    }
    e.preventDefault()
    let started = false
    const move = (ev: PointerEvent): void => {
      if (ev.pointerId !== pid) return
      if (!useDesk.getState().editing) return
      if (!started) {
        if (Math.hypot(ev.screenX - sx, ev.screenY - sy) < 4) return
        started = true
        begin(ev.altKey)
      }
      api.desk.drag(id, 'move', ev.screenX, ev.screenY, mode, ev.altKey || !snap, grid)
    }
    const up = async (): Promise<void> => {
      win.removeEventListener('pointermove', move)
      win.removeEventListener('pointerup', finish)
      win.removeEventListener('pointercancel', finish)
      win.removeEventListener('blur', interrupted)
      el.removeEventListener('lostpointercapture', finish)
      endDrag.current = null
      if (el.hasPointerCapture(pid)) el.releasePointerCapture(pid)
      doc.documentElement.classList.remove('dw-dragging')
      if (!started) return
      const moved = await api.desk.dragEnd(id).catch(() => [])
      if (moved.length) {
        act((d) => {
          for (const b of moved) {
            const x = d.desktop.widgets.find((y) => y.id === b.id)
            if (x) { x.x = b.x; x.y = b.y; x.w = b.width; x.h = b.height; syncStackPosition(d.desktop.widgets, x) }
          }
        })
      }
    }
    const finish = (ev: PointerEvent): void => {
      if (ev.pointerId !== pid) return
      if (ev.type === 'pointerup') move(ev)
      void up()
    }
    const interrupted = (): void => { void up() }
    endDrag.current = interrupted
    win.addEventListener('pointermove', move)
    win.addEventListener('pointerup', finish)
    win.addEventListener('pointercancel', finish)
    win.addEventListener('blur', interrupted)
    el.addEventListener('lostpointercapture', finish)
  }

  return (
    <DocContext.Provider value={doc}>
      {frosted(st.material) && <Frost style={st} doc={doc} w={w} material={st.material} radius={String(joinStyle?.borderRadius ?? st.radius+'px')} amount={st.blur} squircle={st.cornerShape==='squircle'} />}
      <WidgetActionHost widget={widget} name={title || widgetDef(widget.type).name} source={{page:null,id}}
        namedSource={origin} desktopId={id} patchConfig={!link || (source && !origin?.pageView) ? setContent : undefined}
        resetTimer={() => setContent(config => { config.endsAt = null; config.left = null })}
        layoutReadOnly={!editing}
        globalActions={[
          ...(link && !source ? [
            {label:'Choose another source',icon:'link',onClick:()=>{runCommand(id,'edit');void api.showMain()}},
            ...(link.page && data.pages[link.page]?.deletedAt ? [{label:'Open Trash',icon:'trash',onClick:()=>openView('@trash')}] : [])
          ] : []),
          { label: editing ? 'Switch to desktop View' : 'Switch to desktop Edit', icon: editing ? 'eye' : 'edit', onClick: () => setDeskEditing(!editing) },
          ...(expandableMetrics.has(widget.type)?[{label:w.config.metricExpanded?'Collapse details':'Expand details',icon:w.config.metricExpanded?'minus':'expand',onClick:()=>runCommand(id,'metric-details')}]:[]),
          { label: 'Panel settings', icon: 'settings', onClick: () => { runCommand(id, 'edit'); void api.showMain() } },
          { label: w.config.clickThrough ? 'Make clickable' : 'Pass clicks through', icon:'mouse-pointer', onClick:()=>runCommand(id,'click') },
          { label: 'Copy panel', icon:'copy', onClick:()=>runCommand(id,'copy') },
          { label: 'Remove panel', icon: 'trash', onClick: () => runCommand(id, 'remove') },
          ...(editing ? [
          { label: 'Reset panel position', icon: 'refresh', onClick: () => runCommand(id, 'reset-position') },
          ...(touchingPanels(w).length>1 ? [{label:'Combine nearby panels',icon:'layers',onClick:()=>runCommand(id,'group')}] : []),
          ...(w.group ? [{label:'Separate panel',icon:'ungroup',onClick:()=>runCommand(id,'ungroup')}] : []),
          { label: 'Duplicate panel', icon: 'copy', onClick: () => runCommand(id,'duplicate') },
          { label: 'Hide panel', icon: 'eyeOff', onClick: () => runCommand(id,'hide') }
          ] : [])
        ]}
        className={`dw wt-${widget.type} ${widgetClass(st)} ${editing ? 'editing' : ''} ${selected && editing ? 'selected' : ''}`}
        data-theme={st.theme === 'auto' ? undefined : st.theme}
        data-joined={joined || undefined}
        tabIndex={editing ? 0 : undefined}
        data-desktop-details={desktopDetailTokens(activePanelMode(widget.type,widget.config,true), st.desktopDetails)}
        data-away={away || undefined}
        style={{...widgetVars(st),...joinStyle,...(away ? {
          '--away-opacity': (w.config.awayOpacity ?? 45) / 100,
          '--away-delay': (w.config.awayDelay ?? 1) + 's'
        } : {})}}
        onMouseDownCapture={e => {
          if (!takesMiddleClick(e)) return
          e.preventDefault()
          e.stopPropagation()
        }}
        onAuxClickCapture={e => {
          if (!takesMiddleClick(e)) return
          e.preventDefault()
          e.stopPropagation()
          if (middle === 'edit') { setDeskEditing(true); useDesk.setState({ selected: id }); return }
          if (middle === 'settings') runCommand(id, 'edit')
          if (middle === 'page') {
            const page = data.pages[w.config.middlePage]
            if (page && !page.deletedAt) openPage(page.id)
            else { runCommand(id, 'edit'); toast('Choose a destination in Layout > Pointer actions.') }
          }
          void api.showMain()
        }}
        onWheel={stack.length > 1 && w.config.stackWheel !== false ? e => {
          if (e.defaultPrevented || e.ctrlKey || e.metaKey || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
          const target = e.target as Element
          if (!e.currentTarget.contains(target) || !target.closest) return
          if (!target.closest('.dw-stack-rail') && panelContentScrolls(target, e.currentTarget)) return
          const now = Date.now()
          if (lastStackScroll && lastStackScroll.id === w.config.stackId && now < lastStackScroll.until) return
          lastStackScroll = { id: w.config.stackId, until: now + 300 }
          switchStackBy(Math.sign(e.deltaY))
        } : undefined}
        onKeyDown={e => {
          if (e.key === 'Delete' && editing && e.target === e.currentTarget) {
            e.preventDefault()
            runCommand(id, 'remove')
          }
        }}
        onPointerDown={(e) => {
          if (editing) useDesk.setState({ selected: id })
          // Panels don't take focus on a click; a text field asks for it so you can type.
          if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')) {
            const field = e.target as HTMLElement
            api.desk.focus(id).then(() => field.focus()).catch(() => {})
          }
        }}
      >
        {editing && <div className="dw-move-surface" aria-label="Drag to move or right-click for settings" onPointerDown={e => {
          useDesk.setState({ selected: id })
          e.currentTarget.parentElement?.focus({ preventScroll: true })
          drag(e, 'move')
        }} />}
        {st.header && title && heading.title !== 'hidden' && (
          <div className="dw-head" data-position={heading.title} data-align={heading.titleAlign}>
            {st.desktopDetails?.headerMark==='icon' && <Icon name={widgetDef(widget.type).icon} size={14}/>}
            <span className="widget-title ellipsis">{title}</span>
          </div>
        )}
        <PanelBody desktop config={widget.config}><LayoutViewContext.Provider value={!editing}>{link && !source ? <div className="w-missing panel-recovery">
          <span>{link.page && data.pages[link.page]?.deletedAt ? 'The page is in Trash.' : 'Page panel unavailable'}</span>
          <div className="row wrap gap-sm">
            <button type="button" className="link small" onClick={()=>{runCommand(id,'edit');void api.showMain()}}>Change page panel</button>
            <button type="button" className="link small danger" onClick={()=>runCommand(id,'remove')}>Remove panel</button>
          </div>
        </div> :
          <WidgetBody desktop w={widget} groupId={source?.id} databaseDisplay={w.config.databaseDisplay} patchConfig={setContent}
            setConfig={(key, value) => setContent(config => { config[key] = value }, 'dcfg:' + id + key)} />}
        </LayoutViewContext.Provider></PanelBody>
        {stack.length > 1 && <StackRail panel={w} members={stack} index={stackIndex} switchBy={switchStackBy} />}
        {editing && (
          <div className="dw-edit">
            <span className="dw-edit-label">{widgetDef(w.type).name}</span>
            <span className="dw-edit-size">{Math.round(w.w)} × {Math.round(w.h)}</span>
          </div>
        )}
        {editing && <PanelResizeEdges onDrag={(event, edge) => {
          useDesk.setState({ selected: id })
          drag(event, edge)
        }} />}
      </WidgetActionHost>
    </DocContext.Provider>
  )
}

// ---------- window management ----------
interface Open { win: Window; root: Root; spec: DeskSpec; stack: string | null }
const open = new Map<string, Open>()
const windowStack = (w: DeskWidget): string | null =>
  typeof w.config.stackId === 'string' ? JSON.stringify([w.space, w.config.stackId]) : null

function specOf(w: DeskWidget, data: AppData): DeskSpec {
  const {style:st,joined}=deskAppearance(w,data)
  return {
    id: w.id, x: w.x, y: w.y, w: w.w, h: w.h, minWidth: MIN_PANEL_WIDTH, minHeight: MIN_PANEL_HEIGHT, displayId: w.config.displayId ?? null,
    // With the wallpaper at hand, the panel draws its own blur (see Frost) instead of Windows'.
    material: st.material === 'auto' || frosted(st.material) ? 'glass' : st.material, layer: 'desktop', radius: joined ? 0 : st.radius, clickThrough: !!data.desktop.passThrough || !!w.config.clickThrough,
    title: desktopPanelName(w), group: w.group ?? null
  }
}
const same = (a: DeskSpec, b: DeskSpec): boolean => JSON.stringify(a) === JSON.stringify(b)

/** The app's stylesheets, copied as they are (rule-by-rule copies lose shorthands that use variables). */
const hostCssNodes = (): Element[] => Array.from(document.head.querySelectorAll('link[rel="stylesheet"], style:not(#custom-css)'))
const cssSignature = (): string => hostCssNodes().map((n) => (n instanceof HTMLLinkElement ? 'L' + n.href : 'S' + (n.textContent ?? ''))).join('')

/** Mirrors the stylesheets into a widget window; resolves once linked sheets have loaded. */
export function stylePanelMenu(doc:Document): Promise<void> {
  syncRoot(doc, panelRootStyle())
  return syncStyles(doc)
}

function syncStyles(doc: Document): Promise<void> {
  const sig = cssSignature()
  if (doc.head.dataset.cssSig === sig) return Promise.resolve()
  const loads: Promise<void>[] = []
  const added: Element[] = []
  for (const n of hostCssNodes()) {
    let c: HTMLElement
    if (n instanceof HTMLLinkElement) {
      const l = doc.createElement('link')
      l.rel = 'stylesheet'
      l.href = n.href
      loads.push(new Promise((r) => { l.onload = () => r(); l.onerror = () => r() }))
      c = l
    } else {
      c = doc.createElement('style')
      c.textContent = n.textContent
    }
    c.setAttribute('data-host-css', '')
    added.push(c)
  }
  // Add the new copies first, then drop the old ones, so nothing flashes unstyled.
  const old = Array.from(doc.head.querySelectorAll('[data-host-css]'))
  for (const c of added) doc.head.appendChild(c)
  const done = Promise.race([Promise.all(loads).then(() => undefined), new Promise<void>((r) => setTimeout(r, 1500))])
  done.then(() => { for (const o of old) o.remove() })
  doc.head.dataset.cssSig = sig
  return done
}

export function applyDesktopLook(root: HTMLElement, style: WidgetStyle, efficient: boolean, reduceMotion: boolean): void {
  applyLook(root, { ...DEFAULT_SETTINGS, accent:style.accent || DEFAULT_DESKTOP_STYLE.accent,
    glassStrength:style.opacity, efficientPanels:efficient, reduceMotion,
    look:{...DEFAULT_LOOK,radius:style.radius,squareUI:style.squareUI,scrollbar:style.scrollbar}, backdrop:'mica'
  }, style.theme !== 'light')
}

function panelRootStyle(): string {
  const from = document.documentElement.style
  const style = document.createElement('div').style
  for (let i = 0; i < from.length; i++) {
    const name = from.item(i)
    // The workspace wallpaper is never drawn in panel windows.
    if (name !== '--backdrop-image') style.setProperty(name, from.getPropertyValue(name), from.getPropertyPriority(name))
  }
  return style.cssText
}

function syncRoot(doc: Document, style: string): void {
  const from = document.documentElement
  const to = doc.documentElement
  for (const a of Array.from(to.attributes)) if (!from.hasAttribute(a.name)) to.removeAttribute(a.name)
  for (const a of Array.from(from.attributes)) {
    if (a.name !== 'class' && a.name !== 'style' && to.getAttribute(a.name) !== a.value) to.setAttribute(a.name, a.value)
  }
  if (to.style.cssText !== style) to.style.cssText = style
  const names=[...Array.from(from.classList).filter(c=>c!=='mica'),'dw-root'];if(to.classList.contains('dw-dragging'))names.push('dw-dragging');const next=names.join(' ');if(to.className!==next)to.className=next
  const data=getData()
  applyDesktopLook(to,data.desktop.style,!!data.settings.efficientPanels,data.settings.reduceMotion)
}

let observers: MutationObserver[] = []
function watchHost(): void {
  if (observers.length) return
  const rootObs = new MutationObserver(() => {
    if (!open.size) return
    const style = panelRootStyle()
    for (const o of open.values()) if (!o.win.closed) syncRoot(o.win.document, style)
  })
  rootObs.observe(document.documentElement, { attributes: true })
  let t: ReturnType<typeof setTimeout> | null = null
  const headObs = new MutationObserver(() => {
    if (t) clearTimeout(t)
    t = setTimeout(() => {
      for (const o of open.values()) if (!o.win.closed) syncStyles(o.win.document)
    }, 120)
  })
  headObs.observe(document.head, { childList: true, subtree: true, characterData: true })
  observers = [rootObs, headObs]
}

async function openWidget(w: DeskWidget, spec: DeskSpec): Promise<void> {
  const windowKey = uid()
  await api.desk.prepare(spec, windowKey)
  const wanted = panelsOnVisibleDisplays(getData().desktop).some(panel => panel.id === w.id)
  const win = wanted && window.open('about:blank', 'pw-' + windowKey, 'popup')
  if (!win) { await api.desk.close(w.id); return }
  const doc = win.document
  doc.title = spec.title
  if (!doc.head) doc.documentElement.prepend(doc.createElement('head'))
  if (!doc.body) doc.documentElement.appendChild(doc.createElement('body'))
  const baseline = doc.createElement('style')
  baseline.textContent = 'html,body,#root{height:100%;margin:0;background:transparent;color-scheme:normal;overflow:hidden}'
  doc.head.appendChild(baseline)
  doc.body.innerHTML = ''
  const mount = doc.createElement('div')
  mount.id = 'root'
  doc.body.appendChild(mount)
  const styled = syncStyles(doc)
  syncRoot(doc, panelRootStyle())
  const root = createRoot(mount)
  const entry = { win, root, spec, stack: windowStack(w) }
  flushSync(() => root.render(<DeskWidgetView key={w.id} id={w.id} doc={doc} />))
  open.set(w.id, entry)
  // Show once the styles are in and React has painted, so the window never flashes empty.
  void styled.then(() => {
    if (win.closed) return
    let shown = false
    const show = (): void => {
      clearTimeout(fallback)
      if (shown || win.closed || open.get(entry.spec.id) !== entry || !doc.querySelector('.dw')) return
      shown = true
      void api.desk.show(entry.spec.id).catch(() => {})
    }
    const fallback = setTimeout(show, 220)
    win.requestAnimationFrame(() => win.requestAnimationFrame(show))
  })
}

async function reuseStackWindow(entry: Open, spec: DeskSpec): Promise<boolean> {
  const previous = entry.spec.id
  if (!await api.desk.reassign(previous, spec).catch(() => false) || entry.win.closed) return false
  open.delete(previous)
  entry.spec = spec
  const doc = entry.win.document
  doc.title = spec.title
  flushSync(() => entry.root.render(<DeskWidgetView key={spec.id} id={spec.id} doc={doc} />))
  open.set(spec.id, entry)
  void api.desk.show(spec.id).catch(() => {})
  return true
}

function closeWidget(id: string): void {
  const o = open.get(id)
  if (!o) return
  open.delete(id)
  void api.desk.close(id).catch(() => {}).finally(() => {
    try { o.root.unmount() } catch { /* already gone */ }
    try { if (!o.win.closed) o.win.close() } catch { /* ignore */ }
  })
}

let running = false
let queued = false
async function reconcile(): Promise<void> {
  if (running) { queued = true; return }
  running = true
  try {
    const d = getData()
    const want = panelsOnVisibleDisplays(d.desktop)
    const wantedIds = new Set(want.map(w => w.id))
    const wantedStacks = new Set(want.map(windowStack).filter(stack => stack !== null))
    const reusable = new Map<string, Open>()
    for (const [id, entry] of open) {
      if (wantedIds.has(id)) continue
      if (entry.stack && wantedStacks.has(entry.stack) && !entry.win.closed && !reusable.has(entry.stack)) reusable.set(entry.stack, entry)
      else closeWidget(id)
    }
    await Promise.allSettled(want.map(async w=>{
      const spec = specOf(w, d)
      const cur = open.get(w.id)
      if (!cur || cur.win.closed) {
        if (cur) open.delete(w.id)
        const stack = windowStack(w)
        const replacement = stack && reusable.get(stack)
        if (replacement) {
          reusable.delete(stack)
          if (await reuseStackWindow(replacement, spec)) return
          closeWidget(replacement.spec.id)
        }
        await openWidget(w, spec)
      } else {
        cur.stack = windowStack(w)
        if (!same(cur.spec, spec)) {
          cur.spec = spec
          if (cur.win.document.title !== spec.title) cur.win.document.title = spec.title
          await api.desk.update(spec)
        }
      }
    }))
    for (const entry of reusable.values()) closeWidget(entry.spec.id)
    if(d.desktop!==getData().desktop){queued=true;return}
    await api.desk.active(want.length > 0 || d.desktop.enabled, d.desktop.spaces.filter(s => !s.archived).map(s => ({ id: s.id, name: desktopSpaceName(d.desktop, s) })), d.desktop.active)
  } finally {
    running = false
    if (queued) { queued = false; reconcile() }
  }
}

/** Starts the desktop widgets for this session. Call once after the data has loaded. */
export function startDesktop(): () => void {
  if (!isDesktop) return () => {}
  let lastGrid = ''
  const syncGrid = (desk: AppData['desktop']): void => {
    const config: DesktopGrid = {
      mode: desk.enabled ? gridMode(desk.screenGrid) : 'off', step: desk.grid,
      origin: gridOrigin(desk.gridOrigin), appearance: gridAppearance(desk.gridAppearance)
    }
    const key = JSON.stringify(config)
    if (key === lastGrid) return
    lastGrid = key
    void api.desk.grid(config).catch(() => { if (lastGrid === key) lastGrid = '' })
  }
  syncGrid(getData().desktop)
  let lastCheck: number | undefined
  const schedule = (): void => {
    const now = Date.now()
    const desk = getData().desktop
    const minute = Math.floor(now / 60000) * 60000
    const from = desk.scheduleCatchUp
      ? Math.max(now - 86400000, (lastCheck ?? now - 86400000) + 1)
      : Math.max(minute, (lastCheck ?? minute - 1) + 1)
    lastCheck = now
    if (desk.schedulePaused || from > now) return
    const next = scheduledSwitch(desktopSpaces(desk), from, now, true)
    if (next && next.space.id !== desk.active) switchSpace(next.space.id)
  }
  schedule()
  const scheduleTimer=setInterval(schedule,15000)
  watchHost()
  reconcile()
  const refreshDisplays = (): void => { void api.displays().then(setDisplays).catch(() => {}) }
  refreshDisplays()
  const displayTimer = setInterval(refreshDisplays, 4000)
  let wallTimer: ReturnType<typeof setInterval> | null = null
  let wallRate = 0
  const wallNeeded = (): boolean => {
    const d = getData()
    return panelsOnVisibleDisplays(d.desktop).some(w => frosted(desktopPanelStyle(w, d).material))
  }
  const syncWall = (): void => {
    const rate = wallNeeded() ? getData().desktop.animatedWallpaper ? 900 : 3500 : 0
    if (rate === wallRate) return
    wallRate = rate
    if (wallTimer) clearInterval(wallTimer)
    wallTimer = null
    if (rate) { void loadWall(); wallTimer = setInterval(() => { void loadWall() }, rate) }
    else { wallGeneration++; useWall.setState({ wp: null }) }
  }
  syncWall()
  const offWall = useWall.subscribe((s, previous) => {
    if (s.displays !== previous.displays) { reconcile(); syncWall() }
  })
  const offGroups = useDesk.subscribe((s, previous) => {
    if (s.expandedGroups !== previous.expandedGroups) { void reconcile(); syncWall() }
  })
  let last = getData().desktop
  const unsub = useApp.subscribe((s, previous) => {
    const changedSource = s.data.pages !== previous.data.pages && activePanels(s.data.desktop).some(panel => {
      const link = panel.config.deskLink as WidgetSource | undefined
      if (!link) return false
      const before = linkedPanel(previous.data, link)
      const after = linkedPanel(s.data, link)
      return before?.type !== after?.type || before?.title !== after?.title || before?.style !== after?.style ||
        (after?.type === 'panel-toggle' && before?.config !== after.config) ||
        before?.config.panelMode !== after?.config.panelMode
    })
    const beforeGroups = pageGroups(previous.data.pages)
    const afterGroups = pageGroups(s.data.pages)
    const changedGroups = beforeGroups!==afterGroups && (beforeGroups.length!==afterGroups.length ||
      afterGroups.some((group,index)=>group.config!==beforeGroups[index]?.config))
    if (s.data.desktop !== last || changedSource || changedGroups || s.data.settings.efficientPanels !== previous.data.settings.efficientPanels) {
      const changedStyle = last.style !== s.data.desktop.style || previous.data.settings.efficientPanels !== s.data.settings.efficientPanels
      last = s.data.desktop
      if (changedStyle) for (const entry of open.values()) if (!entry.win.closed) syncRoot(entry.win.document,panelRootStyle())
      syncGrid(last)
      reconcile(); syncWall()
    }
  })
  // Titles and contents follow the data on their own; specs only change with the desktop settings.
  const offClosed = api.desk.onClosed((id) => {
    const o = open.get(id)
    if (!o) return
    open.delete(id)
    try { o.root.unmount() } catch { /* ignore */ }
    // Closed from outside: panels belong to the desktop, so a restart of Explorer closes them too.
    // They come back on their own a moment later.
    setTimeout(() => { reconcile() }, 2500)
  })
  const offCmd = api.desk.onCommand((id, cmd) => runCommand(id, cmd))
  const onUnload = (): void => { for (const id of [...open.keys()]) closeWidget(id) }
  window.addEventListener('beforeunload', onUnload)
  return () => {
    clearInterval(scheduleTimer)
    clearInterval(displayTimer)
    if (wallTimer) clearInterval(wallTimer)
    wallGeneration++
    unsub(); offClosed(); offCmd(); offWall(); offGroups()
    window.removeEventListener('beforeunload', onUnload)
  }
}

/** Current on-screen bounds of a widget (after the user moved it). */
export const liveBounds = (id: string): Promise<{ x: number; y: number; width: number; height: number } | null> => api.desk.bounds(id)
export const isOpenOnDesktop = (id: string): boolean => open.has(id)
