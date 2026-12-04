export type DesktopGridMode = 'off' | 'edit' | 'always'
export interface GridOrigin { x: number; y: number }
export interface GridAppearance { color: 'black' | 'white'; opacity: number; lines: boolean }
export interface DesktopGrid { mode: DesktopGridMode; step: number; origin: GridOrigin; appearance?: GridAppearance }

export function gridAppearance(settings?: Partial<GridAppearance> | null): GridAppearance {
  return {
    color: settings?.color === 'black' ? 'black' : 'white',
    opacity: typeof settings?.opacity === 'number' && Number.isFinite(settings.opacity)
      ? Math.max(5, Math.min(100, Math.round(settings.opacity))) : 45,
    lines: settings?.lines === true
  }
}

export function gridPattern(appearance: GridAppearance, step: number, x: number, y: number) {
  const rgb = appearance.color === 'black' ? '0,0,0' : '255,255,255'
  const alpha = appearance.opacity / 100
  const color = 'rgba(' + rgb + ',' + alpha + ')'
  const line = 'rgba(' + rgb + ',' + alpha * 0.55 + ')'
  const shift = appearance.lines ? 0 : step / 2
  return {
    backgroundImage: appearance.lines
      ? 'linear-gradient(to right,' + line + ' 1px,transparent 1px),linear-gradient(to bottom,' + line + ' 1px,transparent 1px)'
      : 'radial-gradient(circle,' + color + ' 1px,transparent 1.8px)',
    backgroundSize: step + 'px ' + step + 'px',
    backgroundPosition: (x - shift) + 'px ' + (y - shift) + 'px'
  }
}

export type GridRect = { x: number; y: number; width: number; height: number }

export const resizeEdges = ['n', 'e', 's', 'w', 'nw', 'ne', 'sw', 'se'] as const
export type ResizeEdge = typeof resizeEdges[number]
export type PanelDragMode = 'move' | 'resize' | ResizeEdge

function sides(mode: PanelDragMode): string {
  return mode === 'resize' ? 'se' : mode === 'move' ? '' : mode
}

/** Resize around the opposite edge, including when a panel reaches its minimum size. */
export function resizePanel(start: GridRect, dx: number, dy: number, mode: PanelDragMode, minWidth: number, minHeight: number): GridRect {
  const edge = sides(mode)
  const width = Math.max(minWidth, start.width + (edge.includes('w') ? -dx : edge.includes('e') ? dx : 0))
  const height = Math.max(minHeight, start.height + (edge.includes('n') ? -dy : edge.includes('s') ? dy : 0))
  return { x: start.x + (edge.includes('w') ? start.width - width : 0),
    y: start.y + (edge.includes('n') ? start.height - height : 0), width, height }
}

/** Nearby screen and panel edges take priority over a grid line. */
export function snapPanel(rect: GridRect, area: GridRect, neighbors: GridRect[], origin: GridOrigin, step: number, mode: PanelDragMode): GridRect {
  if (step <= 1) return rect
  const threshold = Math.min(10, Math.max(4, step / 2))
  const axis = (start: number, length: number, cross: number, crossLength: number, screenStart: number, screenLength: number, offset: number, vertical: boolean): number => {
    const stop = start + length
    const leading = sides(mode).includes(vertical ? 'n' : 'w')
    const edge = mode === 'move' || leading ? start : stop
    const anchors = [screenStart, screenStart + screenLength]
    for (const neighbor of neighbors) {
      const side = vertical ? neighbor.x : neighbor.y
      const breadth = vertical ? neighbor.width : neighbor.height
      if (side > cross + crossLength + threshold || side + breadth < cross - threshold) continue
      const edge = vertical ? neighbor.y : neighbor.x
      anchors.push(edge, edge + (vertical ? neighbor.height : neighbor.width))
    }
    let nearest: number | undefined
    for (const target of anchors) for (const candidate of mode === 'move' ? [start, stop] : [edge]) {
      const delta = target - candidate
      if (Math.abs(delta) <= threshold && (nearest === undefined || Math.abs(delta) < Math.abs(nearest))) nearest = delta
    }
    return nearest === undefined ? snapGridPoint(edge, screenStart + offset, step) : edge + nearest
  }
  const x = axis(rect.x, rect.width, rect.y, rect.height, area.x, area.width, origin.x, false)
  const y = axis(rect.y, rect.height, rect.x, rect.width, area.y, area.height, origin.y, true)
  if (mode === 'move') return { ...rect, x, y }
  const edge = sides(mode)
  return resizePanel(rect, x - (edge.includes('w') ? rect.x : rect.x + rect.width),
    y - (edge.includes('n') ? rect.y : rect.y + rect.height), mode, 1, 1)
}

export function gridOrigin(raw?: Partial<GridOrigin> | null): GridOrigin {
  const coordinate = (n: unknown): number => typeof n === 'number' && Number.isFinite(n)
    ? Math.max(-4096, Math.min(4096, Math.round(n))) : 0
  return { x: coordinate(raw?.x), y: coordinate(raw?.y) }
}

export function gridMode(value: unknown): DesktopGridMode {
  return value === 'edit' || value === 'always' ? value : 'off'
}

export function snapGridPoint(value: number, start: number, step: number): number {
  return step > 1 ? start + Math.round((value - start) / step) * step : Math.round(value)
}

/** Skip evenly spaced subdivisions when the grid would otherwise crowd the surface. */
export function gridInterval(step: number, minimum: number): number {
  return step * Math.max(1, Math.ceil(minimum / step))
}

export function dotOffset(origin: number, interval: number): number {
  const phase = (origin % interval + interval) % interval
  return phase - interval / 2
}
