import { BrowserWindow, screen, type Display } from 'electron'
import { softwareBrightnessColor, type BrightnessReading, type MonitorBrightness } from '../shared/brightness'

const overlays = new Map<string, { window: BrowserWindow; level: number }>()
const displayKey = (display: Display): string => `software:${display.id}`
let tracking = false

function monitor(display: Display): MonitorBrightness {
  const id = displayKey(display)
  return { id, name:display.label || (display.id===screen.getPrimaryDisplay().id ? 'Main display' : `Display ${display.id}`),
    percent:overlays.get(id)?.level ?? 100, kind:'software' }
}

function remove(id: string): void {
  const overlay = overlays.get(id)
  overlays.delete(id)
  if (overlay && !overlay.window.isDestroyed()) overlay.window.destroy()
}

function syncDisplays(): void {
  const displays = new Map(screen.getAllDisplays().map(display=>[displayKey(display),display]))
  for (const [id, overlay] of overlays) {
    const display = displays.get(id)
    if (display && !overlay.window.isDestroyed()) overlay.window.setBounds(display.bounds)
    else remove(id)
  }
}

export function readSoftwareBrightness(): BrightnessReading {
  if (process.platform!=='win32') return { monitors:[], error:'Software brightness requires the Windows app.' }
  return { monitors:screen.getAllDisplays().map(monitor) }
}

export function clearSoftwareBrightness(): BrightnessReading {
  for (const id of overlays.keys()) remove(id)
  return readSoftwareBrightness()
}

export async function setSoftwareBrightness(ids: string[], level: number): Promise<BrightnessReading> {
  if (process.platform!=='win32') return readSoftwareBrightness()
  if (!tracking) {
    screen.on('display-removed', syncDisplays)
    screen.on('display-metrics-changed', syncDisplays)
    tracking = true
  }
  const selected = screen.getAllDisplays().filter(display=>ids.includes(displayKey(display)))
  const results = await Promise.allSettled(selected.map(async display=>{
    const id = displayKey(display)
    if (level===100) { remove(id); return monitor(display) }
    const {color,opacity} = softwareBrightnessColor(level)
    const overlay = overlays.get(id)
    if (overlay && !overlay.window.isDestroyed()) {
      if ((overlay.level>100)!==(level>100)) overlay.window.setBackgroundColor(color)
      overlay.window.setOpacity(opacity)
      overlay.level = level
      return monitor(display)
    }
    const window = new BrowserWindow({ ...display.bounds, show:false, frame:false, focusable:false, skipTaskbar:true,
      hasShadow:false, resizable:false, movable:false, fullscreenable:false, backgroundColor:color, opacity,
      webPreferences:{ sandbox:true, contextIsolation:true, nodeIntegration:false, backgroundThrottling:true } })
    overlays.set(id,{window,level})
    try {
      window.setIgnoreMouseEvents(true)
      window.setAlwaysOnTop(true,'screen-saver')
      window.on('closed',()=>{if (overlays.get(id)?.window===window) overlays.delete(id)})
      await window.loadURL('data:text/html,<!doctype html><title>Software brightness</title>')
      if (window.isDestroyed()) throw Error('The display disconnected.')
      window.showInactive()
      return monitor(display)
    } catch (error) {
      if (overlays.get(id)?.window===window) remove(id)
      throw error
    }
  }))
  const monitors = results.flatMap(result=>result.status==='fulfilled' ? [result.value] : [])
  return { monitors, error:monitors.length<ids.length ? 'Could not adjust software brightness on every selected display.' : undefined }
}
