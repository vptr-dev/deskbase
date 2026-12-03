export type TabEdge = 'left' | 'right' | 'top' | 'bottom'
export type TabLayout = string | TabDivision
export interface TabDivision {
  axis: 'horizontal' | 'vertical'
  ratio: number
  first: TabLayout
  second: TabLayout
}

export function layoutTabs(layout: TabLayout | null): string[] {
  if (!layout) return []
  return typeof layout === 'string' ? [layout] : [...layoutTabs(layout.first), ...layoutTabs(layout.second)]
}

export function removeLayoutTab(layout: TabLayout, id: string): TabLayout | null {
  if (typeof layout === 'string') return layout === id ? null : layout
  const first = removeLayoutTab(layout.first, id)
  const second = removeLayoutTab(layout.second, id)
  return first && second ? { ...layout, first, second } : first ?? second
}

function insert(layout: TabLayout, id: string, target: string, edge: TabEdge): TabLayout {
  if (typeof layout !== 'string') {
    return { ...layout, first: insert(layout.first, id, target, edge), second: insert(layout.second, id, target, edge) }
  }
  if (layout !== target) return layout
  const before = edge === 'top' || edge === 'left'
  const axis = edge === 'left' || edge === 'right' ? 'horizontal' : 'vertical'
  return { axis, ratio: 0.5, first: before ? id : target, second: before ? target : id }
}

function span(layout: TabLayout, axis: TabDivision['axis']): number {
  if (typeof layout === 'string') return 1
  const first = span(layout.first, axis)
  const second = span(layout.second, axis)
  return layout.axis === axis ? first + second : Math.max(first, second)
}

export function placeLayoutTab(layout: TabLayout | null, id: string, target: string, edge: TabEdge): TabDivision | null {
  if (id === target) return null
  const remaining = layout && layoutTabs(layout).includes(target) ? removeLayoutTab(layout, id) : target
  const next = insert(remaining ?? target, id, target, edge)
  if (typeof next === 'string' || span(next, 'horizontal') > 3 || span(next, 'vertical') > 3) return null
  return next
}

export function resizeLayout(layout: TabLayout, path: string, ratio: number): TabLayout {
  if (typeof layout === 'string') return layout
  if (!path) return { ...layout, ratio: Math.max(0.15, Math.min(0.85, ratio)) }
  return path[0] === '0'
    ? { ...layout, first: resizeLayout(layout.first, path.slice(1), ratio) }
    : { ...layout, second: resizeLayout(layout.second, path.slice(1), ratio) }
}

export function restoreLayout(raw: unknown, ids: Set<string>): TabDivision | null {
  if (Array.isArray(raw) && raw.length === 2 && raw.every(id => ids.has(id)) && raw[0] !== raw[1]) {
    return { axis: 'horizontal', ratio: 0.5, first: raw[0], second: raw[1] }
  }
  const seen = new Set<string>()
  function read(value: unknown, depth: number): TabLayout | null {
    if (typeof value === 'string' && ids.has(value) && !seen.has(value)) {
      seen.add(value)
      return value
    }
    if (!value || typeof value !== 'object' || depth >= 8) return null
    const { axis, ratio, first, second } = value as Partial<TabDivision>
    if (axis !== 'horizontal' && axis !== 'vertical') return null
    const a = read(first, depth + 1)
    const b = read(second, depth + 1)
    if (!a || !b) return a ?? b
    return { axis, ratio: typeof ratio === 'number' && Number.isFinite(ratio) ? Math.max(0.15, Math.min(0.85, ratio)) : 0.5, first: a, second: b }
  }
  const layout = read(raw, 0)
  return layout && typeof layout !== 'string' && span(layout, 'horizontal') <= 3 && span(layout, 'vertical') <= 3 ? layout : null
}
