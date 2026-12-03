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

/** Nearby screen and panel edges take priority over a grid line. */
export function snapPanel(rect: GridRect, area: GridRect, neighbors: GridRect[], origin: GridOrigin, step: number, mode: 'move' | 'resize'): GridRect {
  if (step <= 1) return rect
  const threshold = Math.min(10, Math.max(4, step / 2))
  const axis = (start: number, length: number, cross: number, crossLength: number, screenStart: number, screenLength: number, offset: number, vertical: boolean): number => {
    const stop = start + length
    const anchors = [screenStart, screenStart + screenLength]
    for (const neighbor of neighbors) {
      const side = vertical ? neighbor.x : neighbor.y
      const breadth = vertical ? neighbor.width : neighbor.height
      if (side > cross + crossLength + threshold || side + breadth < cross - threshold) continue
      const edge = vertical ? neighbor.y : neighbor.x
      anchors.push(edge, edge + (vertical ? neighbor.height : neighbor.width))
    }
    let nearest: number | undefined
    for (const target of anchors) for (const edge of mode === 'move' ? [start, stop] : [stop]) {
      const delta = target - edge
      if (Math.abs(delta) <= threshold && (nearest === undefined || Math.abs(delta) < Math.abs(nearest))) nearest = delta
    }
    const edge = mode === 'move' ? start : stop
    return nearest === undefined ? snapGridPoint(edge, screenStart + offset, step) : edge + nearest
  }
  const x = axis(rect.x, rect.width, rect.y, rect.height, area.x, area.width, origin.x, false)
  const y = axis(rect.y, rect.height, rect.x, rect.width, area.y, area.height, origin.y, true)
  return mode === 'move' ? { ...rect, x, y } : { ...rect, width: x - rect.x, height: y - rect.y }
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
