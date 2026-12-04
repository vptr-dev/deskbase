export interface PanelLayout {
  align?: 'start' | 'center' | 'end'
  vertical?: 'start' | 'center' | 'end'
  width?: number
  padding?: number
  scale?: number
  overflow?: 'fit' | 'scroll' | 'clip'
  minScale?: number
  gap?: number
  caption?: string
  captionPosition?: 'top' | 'bottom'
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
  if (value.overflow === 'fit' || value.overflow === 'scroll' || value.overflow === 'clip') result.overflow = value.overflow
  if (value.captionPosition === 'top' || value.captionPosition === 'bottom') result.captionPosition = value.captionPosition
  if (typeof value.caption === 'string') result.caption = value.caption.slice(0, 240)
  if (typeof value.minScale === 'number' && Number.isFinite(value.minScale)) result.minScale = Math.round(Math.max(50, Math.min(100, value.minScale)))
  if (typeof value.gap === 'number' && Number.isFinite(value.gap)) result.gap = Math.round(Math.max(0, Math.min(28, value.gap)))
  if (typeof value.width === 'number' && Number.isFinite(value.width)) result.width = Math.round(Math.max(50, Math.min(100, value.width)))
  if (typeof value.padding === 'number' && Number.isFinite(value.padding)) result.padding = Math.round(Math.max(0, Math.min(36, value.padding)))
  if (typeof value.scale === 'number' && Number.isFinite(value.scale)) result.scale = Math.round(Math.max(75, Math.min(150, value.scale)))
  return result
}

/** A desktop instance can place its title independently of the app panel it mirrors. */
export function desktopTitleLayout(content: unknown, desktop: Record<string, unknown>): Pick<PanelLayout, 'title' | 'titleAlign'> {
  const layout = panelLayout(content)
  return {
    title: desktop.titlePosition === 'top' || desktop.titlePosition === 'bottom' || desktop.titlePosition === 'hidden'
      ? desktop.titlePosition : layout.title,
    titleAlign: desktop.titleAlign === 'left' ? 'start' : desktop.titleAlign === 'right' ? 'end'
      : desktop.titleAlign === 'center' ? 'center' : layout.titleAlign
  }
}
