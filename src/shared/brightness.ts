export interface MonitorBrightness {
  id: string
  name: string
  percent: number | null
  kind: 'internal' | 'external'
}

export interface BrightnessReading {
  monitors: MonitorBrightness[]
  error?: string
}

export const brightnessLooks = ['slider', 'vertical', 'dial', 'segments', 'stepper', 'presets'] as const
export const brightnessShapes = ['square', 'rounded', 'pill'] as const
export type BrightnessLook = typeof brightnessLooks[number]
export const brightnessSizes = [
  { name: 'Compact', width: 220, height: 110 },
  { name: 'Wide', width: 380, height: 142 },
  { name: 'Square', width: 240, height: 240 },
  { name: 'Tall', width: 150, height: 330 }
] as const

export function brightnessPercent(value: number): number {
  return Math.round(Math.max(0, Math.min(100, value)))
}

export function brightnessRequest(ids: unknown, percent: unknown): { ids: string[]; percent: number } | undefined {
  if (!Array.isArray(ids) || !ids.length || ids.length > 32 || typeof percent !== 'number' || !Number.isFinite(percent)) return
  if (!ids.every(id => typeof id === 'string' && id.length > 0 && id.length <= 512 && !/[\u0000-\u001f]/.test(id))) return
  return { ids: [...new Set(ids)], percent: brightnessPercent(percent) }
}

export function normalizeBrightnessConfig(config: Record<string, any>): void {
  if (Array.isArray(config.monitorIds)) {
    const ids = config.monitorIds.filter(id => brightnessRequest([id], 0)).slice(0,32)
    config.monitorIds = [...new Set(ids)]
  } else delete config.monitorIds
  config.look = brightnessLooks.includes(config.look) ? config.look : 'slider'
  config.shape = brightnessShapes.includes(config.shape) ? config.shape : 'rounded'
  config.mode = config.mode === 'group' ? 'group' : 'separate'
  if (config.names !== false) delete config.names
}
