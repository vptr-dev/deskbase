export type DesktopGridMode = 'off' | 'edit' | 'always'
export interface GridOrigin { x: number; y: number }
export interface DesktopGrid { mode: DesktopGridMode; step: number; origin: GridOrigin }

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
