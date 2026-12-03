export interface PanelLayout {
  align?: 'start' | 'center' | 'end'
  vertical?: 'start' | 'center' | 'end'
  width?: number
  padding?: number
  scale?: number
  overflow?: 'fit' | 'scroll'
  title?: 'top' | 'bottom' | 'hidden'
  titleAlign?: 'start' | 'center' | 'end'
}

export function panelLayout(raw: unknown): PanelLayout {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const value = raw as PanelLayout
  const result: PanelLayout = {}
  if (value.align === 'start' || value.align === 'center' || value.align === 'end') result.align = value.align
  if (value.vertical === 'start' || value.vertical === 'center' || value.vertical === 'end') result.vertical = value.vertical
  if (value.titleAlign === 'start' || value.titleAlign === 'center' || value.titleAlign === 'end') result.titleAlign = value.titleAlign
  if (value.title === 'top' || value.title === 'bottom' || value.title === 'hidden') result.title = value.title
  if (value.overflow === 'fit' || value.overflow === 'scroll') result.overflow = value.overflow
  if (typeof value.width === 'number' && Number.isFinite(value.width)) result.width = Math.round(Math.max(50, Math.min(100, value.width)))
  if (typeof value.padding === 'number' && Number.isFinite(value.padding)) result.padding = Math.round(Math.max(0, Math.min(36, value.padding)))
  if (typeof value.scale === 'number' && Number.isFinite(value.scale)) result.scale = Math.round(Math.max(75, Math.min(150, value.scale)))
  return result
}
