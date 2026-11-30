import { availablePageTitle } from './pageNames'
import type { AppData, Block, Widget, DeskWidget } from '../types'
import { act, getData } from '../store'
import { newPage } from './defaults'

export interface WidgetSource { page: string | null; id: string; block?: boolean }

function panelBlock(blocks: Block[], id: string): Block | undefined {
  for (const block of blocks) {
    if (block.id === id && block.type === 'panel') return block
    for (const column of block.cols ?? []) {
      const found = panelBlock(column, id)
      if (found) return found
    }
  }
}

export function linkedPanel(d: AppData, source: WidgetSource): Pick<Widget, 'id' | 'type' | 'title' | 'config'> | undefined {
  const page = source.page ? d.pages[source.page] : undefined
  if (!source.block) return sourceWidget(d, source)
  if (!page || page.deletedAt) return
  const block = panelBlock(page.blocks, source.id)
  if (block?.panelType) return { id: block.id, type: block.panelType, title: block.text || undefined, config: block.panelConfig ?? {} }
}

export function editLinkedPanel(d: AppData, source: WidgetSource, edit: (config: Record<string, any>) => void): void {
  const page = source.page ? d.pages[source.page] : undefined
  if (source.page && (!page || page.deletedAt)) return
  if (source.block && page) {
    const block = panelBlock(page.blocks, source.id)
    if (block?.panelType) edit(block.panelConfig ??= {})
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
