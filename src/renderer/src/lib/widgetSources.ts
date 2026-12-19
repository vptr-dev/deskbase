import { availablePageTitle } from './pageNames'
import { pagePanel, type WidgetSource } from '../../../shared/page-panel-sources'
import type { AppData, Block, ConnectionKind, Widget, DeskWidget } from '../types'
import { act, getData, openPage, openView } from '../store'
import { newPage } from './defaults'
import { api } from './api'
import { boardTitle, isMoodBoard } from '../../../shared/mood-board'
import { CONN_INFO } from './connections'
import { runCommand } from './desktop'

export type { WidgetSource } from '../../../shared/page-panel-sources'

function panelBlock(blocks: Block[], id: string): Block | undefined {
  for (const block of blocks) {
    if (block.id === id) return block
    for (const column of block.cols ?? []) {
      const found = panelBlock(column, id)
      if (found) return found
    }
  }
}

export function connectionPanelType(kind: ConnectionKind): Exclude<ConnectionKind, 'notion' | 'rss' | 'calendar' | 'mcp'> | 'events' | 'feed' | undefined {
  if (kind === 'notion' || kind === 'mcp') return
  return kind === 'calendar' ? 'events' : kind === 'rss' ? 'feed' : kind
}

export function connectionPanel(block: Block, connections: AppData['connections']) {
  const connection = connections.find(c => c.id === block.connectionId)
  const type = connection && connectionPanelType(connection.kind)
  if (!connection || !type) return
  return { id: block.id, type, title: block.text.trim() || connection.name || CONN_INFO[connection.kind].name,
    config: { conns: [connection.id], count: 8, summary: true, ...block.panelConfig, conn: connection.id } }
}

export function canonicalPanelSource(d: AppData, start: WidgetSource): WidgetSource | undefined {
  const seen = new Set<string>()
  let source = start
  for (;;) {
    if (!source || typeof source.id !== 'string' || (source.page !== null && typeof source.page !== 'string')) return
    const key = panelSourceKey(source)
    if (seen.has(key)) return
    seen.add(key)
    const page = source.page ? d.pages[source.page] : undefined
    if (source.page && (!page || page.deletedAt)) return
    if (source.pageView) return page && pagePanel(page, source.whole) ? source : undefined
    if (source.block) {
      const block = page && panelBlock(page.blocks, source.id)
      if (!block) return
      if (block.type === 'widget' && block.widgetSource) { source = block.widgetSource; continue }
      if ((block.type==='tool' || block.type==='database') && block.ref) {
        source={page:block.ref,id:block.ref,pageView:true}
        continue
      }
      return source
    }
    const widget = sourceWidget(d, source)
    if (!widget) return
    const next = source.page === null ? widget.config.deskLink : widget.config.panelLink
    if (!next) return source
    source = next
  }
}

export function linkedPanel(d: AppData, start: WidgetSource): Pick<Widget, 'id' | 'type' | 'title' | 'config' | 'style'> | undefined {
  const source = canonicalPanelSource(d, start)
  if (!source) return
  const page = source.page ? d.pages[source.page] : undefined
  if (source.pageView) return page && !page.deletedAt ? pagePanel(page, source.whole) : undefined
  if (!source.block) return sourceWidget(d, source)
  if (!page || page.deletedAt) return
  const block = panelBlock(page.blocks, source.id)
  if (block?.type === 'connection') {
    const panel = connectionPanel(block, d.connections)
    return panel && { ...panel, style: block.panelConfig?.panelStyle }
  }
  if (block && isMoodBoard(block)) return {id:block.id,type:'mood-board',title:boardTitle(block),
    config:{...block.panelConfig,pageId:page.id,blockId:block.id},style:block.panelConfig?.panelStyle}
  if (block?.panelType) return { id: block.id, type: block.panelType, title: block.text || undefined,
    config: block.panelConfig ?? {}, style: block.panelConfig?.panelStyle }
}

export function linkedPanelConfig(source: Pick<Widget, 'config' | 'id' | 'type'>, panel: Pick<Widget, 'config'>): Widget['config'] {
  const { panelModes, ...presentation } = panel.config.presentation ?? {}
  const config = { ...source.config, ...panel.config.sourceView, ...presentation }
  if (presentation.panelLayout) config.panelLayout = { ...source.config.panelLayout, ...presentation.panelLayout }
  if (panelModes) {
    config.panelModes = { ...source.config.panelModes }
    for (const [mode, settings] of Object.entries(panelModes)) {
      config.panelModes[mode] = { ...source.config.panelModes?.[mode], ...(settings as Widget['config']) }
    }
  }
  if (source.type === 'agenda') config.agendaId = source.id
  return config
}

export const desktopPanelConfig = linkedPanelConfig

export function patchPanelPresentation(source: Widget['config'], placement: Widget['config'], edit: (config: Widget['config']) => void): void {
  const base = { ...source, ...placement.sourceView }
  const overrides = placement.presentation ?? {}
  const current = { ...base, ...overrides, panelLayout:{...base.panelLayout,...overrides.panelLayout}, panelModes:{...base.panelModes} }
  for (const [mode,settings] of Object.entries(overrides.panelModes ?? {})) {
    current.panelModes[mode]={...base.panelModes?.[mode],...settings as Widget['config']}
  }
  const updated = JSON.parse(JSON.stringify(current)) as Widget['config']
  edit(updated)
  const equal = (left:unknown,right:unknown):boolean => JSON.stringify(left)===JSON.stringify(right)
  const next = { ...overrides }
  for (const key of new Set([...Object.keys(current),...Object.keys(updated)])) {
    if (equal(current[key],updated[key])) continue
    if (key==='panelLayout') {
      const layout = Object.fromEntries(Object.entries(updated.panelLayout ?? {}).filter(([name,value])=>!equal(value,base.panelLayout?.[name])))
      if (Object.keys(layout).length) next.panelLayout=layout
      else delete next.panelLayout
    } else if (key==='panelModes') {
      const modes:Record<string,unknown> = {}
      for (const [mode,settings] of Object.entries(updated.panelModes ?? {})) {
        const fields=Object.fromEntries(Object.entries(settings as Widget['config']).filter(([name,value])=>!equal(value,base.panelModes?.[mode]?.[name])))
        if (Object.keys(fields).length) modes[mode]=fields
      }
      if (Object.keys(modes).length) next.panelModes=modes
      else delete next.panelModes
    } else if (updated[key]===undefined || equal(base[key],updated[key])) delete next[key]
    else next[key]=updated[key]
  }
  if (Object.keys(next).length) placement.presentation=next
  else delete placement.presentation
}

export function canEditPanelSource(d: AppData, source: WidgetSource): boolean {
  const origin = canonicalPanelSource(d, source)
  return !!origin && !origin.pageView && (!origin.page || !d.pages[origin.page]?.locked)
}

export function editLinkedPanel(d: AppData, start: WidgetSource, edit: (config: Record<string, any>) => void): void {
  const source = canonicalPanelSource(d, start)
  if (!source || source.pageView) return
  const page = source.page ? d.pages[source.page] : undefined
  if (source.page && (!page || page.deletedAt || page.locked)) return
  if (source.block && page) {
    const block = panelBlock(page.blocks, source.id)
    if (block && (block.type === 'connection' || block.panelType || isMoodBoard(block))) edit(block.panelConfig ??= {})
  } else {
    const widget = sourceWidget(d, source)
    if (widget) edit(widget.config)
  }
}

export function sourceWidget(d: AppData, source: WidgetSource): Widget | DeskWidget | undefined {
  if (!source.page) return d.desktop.widgets.find(w => w.id === source.id)
  const p = d.pages[source.page]
  return p && !p.deletedAt ? p.widgets?.find(w => w.id === source.id) : undefined
}

export type NamedPanel = {
  source: WidgetSource; name: string; pageName: string; type: Widget['type']; key: string
  tags?: string[]; connectionId?: string
}
export const panelSourceKey = (source: WidgetSource): string => JSON.stringify([source.page, source.id, !!source.block, !!source.pageView, !!source.whole])

export function panelSources(data: AppData, titleOf: (panel: NamedPanelView) => string): NamedPanel[] {
  const choices = namedPagePanels(data.pages, titleOf, data.connections).flatMap(choice => {
    const panel = linkedPanel(data, choice.source)
    return panel ? [{ ...choice, name: titleOf(panel), type: panel.type }] : []
  })
  for (const placement of data.desktop.widgets) {
    const source = { page:null, id:placement.id }
    const panel = linkedPanel(data, source)
    if (!panel) continue
    const workspace = data.desktop.spaces.find(space=>space.id===placement.space)
    const name = workspace?.name || 'Default layout'
    choices.push({ source, key:panelSourceKey(source), name:placement.title || titleOf(panel), type:panel.type, pageName:name })
  }
  return choices
}

type NamedPanelView = Pick<Widget,'id'|'type'|'config'|'title'>

export function pagePath(pages: AppData['pages'], pageId: string): string {
  const labels: string[] = []
  const seen = new Set<string>()
  let page: AppData['pages'][string] | undefined = pages[pageId]
  while (page && !seen.has(page.id)) {
    seen.add(page.id)
    labels.unshift(page.title || 'Untitled page')
    page = page.parentId ? pages[page.parentId] : undefined
  }
  return labels.join(' / ')
}

export function namedPagePanels(pages: AppData['pages'], titleOf: (panel: NamedPanelView) => string, connections: AppData['connections'] = []): NamedPanel[] {
  const choices: NamedPanel[] = []
  for (const page of Object.values(pages)) {
    if (page.deletedAt || page.template || page.rowOf || page.view?.desktopPanelSources || page.inlineTool) continue
    const pageName=pagePath(pages, page.id)
    const add = (source: WidgetSource, panel: NamedPanelView, block?: Block): void => {
      const parentTags = page.inlineTool && page.parentId ? pages[page.parentId]?.tags : undefined
      const tags = [...new Set([...parentTags ?? [], ...page.tags ?? [], ...block?.tags ?? []])]
      const connectionId = block?.type === 'connection' ? block.connectionId
        : source.pageView && page.source?.kind === 'notion' ? page.source.via : undefined
      choices.push({ source, name:titleOf(panel),pageName,type:panel.type,key:panelSourceKey(source), tags, connectionId })
    }
    const view=pagePanel(page)
    if (view) add({page:page.id,id:page.id,pageView:true},view)
    if (view && view.type !== 'pageview') add({page:page.id,id:page.id,pageView:true,whole:true}, { ...pagePanel(page, true)!, title: 'Whole page' })
    for (const widget of page.widgets ?? []) add({page:page.id,id:widget.id},widget)
    const blocks = (items: Block[]): void => {
      for(const block of items){
        const source = { page: page.id, id: block.id, block: true }
        if(block.type==='panel' && block.panelType) add(source, { id:block.id, type:block.panelType, title:block.text || undefined, config:block.panelConfig ?? {} }, block)
        if ((block.type === 'tool' || block.type === 'database') && block.ref) {
          const target = pages[block.ref]
          const panel = target && !target.deletedAt && pagePanel(target)
          if (panel) add(source, { ...panel, id: block.id }, block)
        }
        if (block.type === 'widget' && block.widgetSource) {
          add(source, { id:block.id, type:'pageview', title:block.text, config:{} }, block)
        }
        if(isMoodBoard(block)) add(source,{id:block.id,type:'mood-board',title:boardTitle(block),config:{pageId:page.id,blockId:block.id}}, block)
        if (block.type === 'connection') {
          const panel = connectionPanel(block, connections)
          if (panel) add(source, panel, block)
        }
        for(const children of block.cols ?? []) blocks(children)
      }
    }
    blocks(page.blocks)
  }
  return choices.sort((a,b)=>a.pageName.localeCompare(b.pageName) || a.name.localeCompare(b.name))
}

export function openPanelSource(source: WidgetSource, fromDesktop = false): void {
  if (!source.page || getData().pages[source.page]?.view?.desktopPanelSources) {
    openView('@desktop')
    if (fromDesktop) void api.showMain()
    const data = getData()
    const placement = data.desktop.widgets.find(panel => !source.page ? panel.id === source.id
      : panel.config.deskLink && panelSourceKey(panel.config.deskLink) === panelSourceKey(source))
    if (placement) runCommand(placement.id,'edit')
    return
  }
  const owner=getData().pages[source.page]
  if (!owner || owner.deletedAt || owner.view?.desktopPanelSources) return
  const visibleOwner = owner.inlineTool && owner.parentId ? getData().pages[owner.parentId] : owner
  openPage(visibleOwner && !visibleOwner.deletedAt ? visibleOwner.id : owner.id)
  if (fromDesktop) void api.showMain()
  if (source.pageView) return
  let remaining=12
  const reveal = (): void => {
    const selector = `[data-${source.block ? 'block' : 'panel-id'}="${CSS.escape(source.id)}"]`
    const node = document.querySelector<HTMLElement>(`[data-tab-active="true"] ${selector}`) ?? document.querySelector<HTMLElement>(selector)
    if (node) {
      for (let parent = node.parentElement; parent; parent = parent.parentElement) {
        if (parent instanceof HTMLDetailsElement) parent.open = true
      }
      node.scrollIntoView({block:'center'})
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        node.animate([{outline:'2px solid var(--accent-ink)'},{outline:'2px solid transparent'}],{duration:1100})
      }
      return
    }
    if (source.block) window.dispatchEvent(new CustomEvent('desk:reveal-block',{detail:source.id}))
    if (remaining-- > 0) requestAnimationFrame(reveal)
  }
  requestAnimationFrame(reveal)
}

export function ensureTaskPlanner(preferred?: string): string {
  const data = getData()
  const p = preferred ? data.pages[preferred] : undefined
  if (p && !p.deletedAt && ['tasks','board','project'].includes(p.type)) return p.id
  const first = Object.values(data.pages).find(p => !p.deletedAt && p.type === 'tasks')
  if (first) return first.id
  const page = newPage('tasks', 'Task planner')
  act(d => { page.title = availablePageTitle(d.pages, page); d.pages[page.id] = page; d.rootOrder.push(page.id) })
  return page.id
}
