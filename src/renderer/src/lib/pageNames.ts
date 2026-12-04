import type { AppData, Page, PageType } from '../types'

export function nameKey(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
}

export function unusedName(title: string, names: Iterable<string>): string {
  const base = title.trim()
  const used = new Set(Array.from(names, nameKey))
  if (!used.has(nameKey(base))) return base
  let suffix = 2
  while (used.has(nameKey(base + ' (' + suffix + ')'))) suffix++
  return base + ' (' + suffix + ')'
}

const planners = new Set<PageType>(['tasks', 'board', 'project', 'calendar'])

function sourceScope(type: PageType): string | undefined {
  if (planners.has(type)) return 'planner'
  return ['doc', 'today', 'focus', 'review'].includes(type) ? undefined : type
}

export function sourceNames(pages: AppData['pages'], type: PageType, except?: string): string[] {
  const scope = sourceScope(type)
  if (!scope) return []
  return Object.values(pages).filter(p => p.id !== except && !p.deletedAt && !p.rowOf && !p.template && sourceScope(p.type) === scope).map(p => p.title)
}

export function sourceNameTaken(pages: AppData['pages'], type: PageType, title: string, except?: string): boolean {
  const key = nameKey(title)
  return !!key && sourceNames(pages, type, except).some(name => nameKey(name) === key)
}

function pageTitles(pages: AppData['pages'], page: Page, except?: string): string[] {
  if (page.view?.folder || page.rowOf || page.template || page.view?.desktopPanelSources) return []
  return Object.values(pages).filter(other => other.id !== page.id && other.id !== except &&
    !other.deletedAt && !other.rowOf && !other.template && !other.inlineTool && !other.view?.folder && !other.view?.desktopPanelSources)
    .map(other => other.title || 'Untitled')
}

export function pageTitleTaken(pages: AppData['pages'], page: Page, title: string, except?: string): boolean {
  return pageTitles(pages, page, except).some(other => nameKey(other) === nameKey(title || 'Untitled'))
}

export function availablePageTitle(pages: AppData['pages'], page: Page): string {
  if (page.view?.folder || page.rowOf || page.template || page.view?.desktopPanelSources) return page.title
  const base = page.title || 'Untitled'
  const titles = page.inlineTool ? [] : pageTitles(pages, page)
  const title = unusedName(base, [...titles, ...sourceNames(pages, page.type, page.id)])
  return !page.title && title === base ? '' : title
}

export function titledSource(pages: AppData['pages'], page: Page): Page | undefined {
  if (!page.rowOf && !page.template && sourceScope(page.type)) return page
  if (page.type !== 'doc' || page.rowOf || page.template) return undefined
  for (const block of page.blocks) {
    const own = (block.type === 'tool' || block.type === 'database') && block.ref && pages[block.ref]
    if (own && !own.deletedAt && own.parentId === page.id && page.title === own.title && sourceScope(own.type)) return own
  }
}
