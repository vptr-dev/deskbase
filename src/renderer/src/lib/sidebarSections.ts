export interface SidebarSection {
  id: string
  title: string
  collapsed?: boolean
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
