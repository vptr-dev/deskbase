export interface MonitorBrightness {
  id: string
  name: string
  percent: number | null
  kind: 'internal' | 'external' | 'software'
}

export interface BrightnessReading {
  monitors: MonitorBrightness[]
  error?: string
}

export const brightnessMethods = ['auto', 'windows', 'ddc', 'software'] as const
export type BrightnessMethod = typeof brightnessMethods[number]
export type HardwareBrightnessMethod = Exclude<BrightnessMethod, 'software'>

export function brightnessMethod(value: unknown): BrightnessMethod {
  return brightnessMethods.find(method=>method===value) ?? 'auto'
}

export function brightnessMonitorIds(config: Record<string, any>, method: BrightnessMethod): string[] | null {
  const ids = method==='auto' ? config.monitorIds : config.methodMonitorIds?.[method]
  return Array.isArray(ids) ? ids.filter(id=>typeof id==='string') : null
}

export const brightnessLooks = ['slider', 'vertical', 'dial', 'segments', 'stepper', 'presets', 'disk', 'gauge', 'matrix', 'ridge', 'capsule', 'column', 'segment-ring'] as const
export const brightnessShapes = ['square', 'rounded', 'pill'] as const
export type BrightnessLook = typeof brightnessLooks[number]
export const brightnessSizes = [
  { name: 'Compact', width: 220, height: 110 },
  { name: 'Wide', width: 380, height: 142 },
  { name: 'Square', width: 240, height: 240 },
  { name: 'Tall', width: 150, height: 330 }
] as const

export const SOFTWARE_BRIGHTNESS_MAX = 125

export function brightnessPercent(value: number, max = 100): number {
  return Math.round(Math.max(0, Math.min(max, value)))
}

export function softwareBrightnessColor(value: number): {color: string; opacity: number} {
  const level = brightnessPercent(value,SOFTWARE_BRIGHTNESS_MAX)
  return { color:level>100?'#ffffff':'#000000',opacity:Math.abs(level-100)*0.008 }
}

export function brightnessRequest(ids: unknown, percent: unknown, method?:BrightnessMethod): { ids: string[]; percent: number } | undefined {
  if (!Array.isArray(ids) || !ids.length || ids.length > 32 || typeof percent !== 'number' || !Number.isFinite(percent)) return
  if (!ids.every(id => typeof id === 'string' && id.length > 0 && id.length <= 512 && !/[\u0000-\u001f]/.test(id))) return
  return { ids: [...new Set(ids)], percent: brightnessPercent(percent,method==='software'?SOFTWARE_BRIGHTNESS_MAX:100) }
}

export function normalizeBrightnessConfig(config: Record<string, any>): void {
  const method = brightnessMethod(config.method)
  if (method==='auto') delete config.method
  else config.method = method
  const normalizeIds = (ids: string[]): string[] => [...new Set(ids.filter(id=>brightnessRequest([id],0)))].slice(0,32)
  const ids = brightnessMonitorIds(config,'auto')
  if (ids) config.monitorIds = normalizeIds(ids)
  else delete config.monitorIds
  const selected = Object.fromEntries(brightnessMethods.filter(method=>method!=='auto').flatMap(method=>{
    const ids = brightnessMonitorIds(config,method)
    return ids ? [[method,normalizeIds(ids)]] : []
  }))
  if (Object.keys(selected).length) config.methodMonitorIds = selected
  else delete config.methodMonitorIds
  config.look = brightnessLooks.includes(config.look) ? config.look : 'slider'
  config.shape = brightnessShapes.includes(config.shape) ? config.shape : 'rounded'
  config.mode = config.mode === 'group' ? 'group' : 'separate'
  if (config.names !== false) delete config.names
  if (config.softwareBoost !== true) delete config.softwareBoost
}
