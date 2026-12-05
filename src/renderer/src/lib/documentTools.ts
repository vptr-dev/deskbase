import type { Block, Page } from '../types'
import type { WidgetSource } from '../../../shared/page-panel-sources'
import { uid } from './util'
import { newPage } from './defaults'
import { act } from '../store'

export function walkBlocks(list: Block[], visit: (block: Block) => void): void {
  for (const block of list) {
    visit(block)
    block.cols?.forEach(column => walkBlocks(column, visit))
  }
}

function rewriteBlockLinks(block: Block, from: string, to: string, ids: Map<string, string>): void {
  const panel = block.widgetSource
  if (panel?.block && panel.page===from) {
    const target=ids.get(panel.id)
    if (target) block.widgetSource={...panel,page:to,id:target}
  }
  if (block.type === 'synced' && block.ref?.startsWith(from + '/')) {
    const target = ids.get(block.ref.slice(from.length + 1))
    if (target) block.ref = to + '/' + target
  }
  const replace = (text: string) => text.replace(/deskbase:\/\/block\/([\w-]+)\/([\w-]+)/g, (url, page, id) =>
    page === from && ids.has(id) ? 'deskbase://block/' + to + '/' + ids.get(id) : url)
  block.text = replace(block.text)
  if (block.body) block.body = replace(block.body)
  if (block.url) block.url = replace(block.url)
  if (block.panelConfig) rewritePanelShortcuts(block.panelConfig,from,to,ids)
}

function rewritePanelShortcuts(config:Record<string,any>,from:string,to:string,ids:Map<string,string>):void {
  for (const settings of [config,config.presentation]) {
    if (Array.isArray(settings?.relatedPanels)) settings.relatedPanels=settings.relatedPanels.map((link:WidgetSource)=>{
      const target=link?.block && link.page===from && ids.get(link.id)
      return target ? {...link,page:to,id:target} : link
    })
  }
}

export function copyArrangement(blocks: Block[], fromPage: string, toPage: string): Block[] {
  const copies: Block[] = JSON.parse(JSON.stringify(blocks))
  const ids = new Map<string, string>()
  walkBlocks(copies, block => { const fresh = uid(); ids.set(block.id, fresh); block.id = fresh })
  walkBlocks(copies, block => rewriteBlockLinks(block, fromPage, toPage, ids))
  return copies
}

export function splitAtHeading(pageId: string, blockId: string): void {
  act(d => {
    const page = d.pages[pageId]
    if (!page || page.locked) return
    const at = page.blocks.findIndex(b => b.id === blockId && /^(toggle-)?h[123]$/.test(b.type))
    if (at < 0) return
    const child = newPage('doc', page.blocks[at].text || 'Untitled', pageId)
    child.blocks = page.blocks.splice(at)
    const moved = new Map<string, string>()
    walkBlocks(child.blocks, b => moved.set(b.id, b.id))
    page.blocks.push({id: uid(), type: 'link', ref: child.id, text: ''})
    page.children.push(child.id)
    d.pages[child.id] = child
    for (const document of Object.values(d.pages)) {
      walkBlocks(document.blocks, b => rewriteBlockLinks(b, pageId, child.id, moved))
      for (const widget of document.widgets ?? []) {
        const link = widget.config.panelLink as WidgetSource | undefined
        if (link?.block && link.page===pageId && moved.has(link.id)) widget.config.panelLink={...link,page:child.id}
        rewritePanelShortcuts(widget.config,pageId,child.id,moved)
      }
    }
    const panels = [...d.desktop.widgets, ...(d.desktop.templates ?? []).flatMap(template => template.panels)]
    for (const panel of panels) {
      const link = panel.config.deskLink as WidgetSource | undefined
      if (link?.block && link.page === pageId && moved.has(link.id)) link.page = child.id
      rewritePanelShortcuts(panel.config,pageId,child.id,moved)
    }
    page.updatedAt = Date.now()
  })
}
