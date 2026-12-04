import type { Page, Settings } from '../types'
import { nameKey } from './pageNames'

export interface SidebarSection {
  id: string
  title: string
  collapsed?: boolean
}

export function sidebarHeadingTaken(settings: Settings, title: string, except?: string | null): boolean {
  const key = nameKey(title)
  if (!key) return false
  if (key === nameKey('Pinned')) return true
  if (except !== null && nameKey(settings.look.pagesSubtitle || 'Pages') === key) return true
  return !!settings.sidebarSections?.some(section => section.id !== except && nameKey(section.title) === key)
}

export function normalizeSidebarSections(value: unknown): SidebarSection[] | undefined {
  if (!Array.isArray(value)) return
  const ids = new Set<string>()
  return value.flatMap(section => {
    if (!section || typeof section.id !== 'string' || !section.id || ids.has(section.id) || typeof section.title !== 'string') return []
    const title = section.title.trim()
    if (!title) return []
    ids.add(section.id)
    return [{ id: section.id, title, collapsed: section.collapsed === true || undefined }]
  })
}

export function placePageInSidebar(settings: Settings, page: Page, destination?: string | null): void {
  if (page.parentId) return
  const id = destination === undefined ? page.sidebarSection : destination
  const section = settings.sidebarSections?.find(item => item.id === id)
  if (section) {
    page.sidebarSection = section.id
    if (section.collapsed) section.collapsed = false
  } else {
    delete page.sidebarSection
    if (settings.sidebarPages?.collapsed) delete settings.sidebarPages.collapsed
  }
}
