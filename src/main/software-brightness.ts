import { BrowserWindow, screen, type Display } from 'electron'
import type { BrightnessReading, MonitorBrightness } from '../shared/brightness'

const overlays = new Map<string, { window: BrowserWindow; level: number }>()
const displayKey = (display: Display): string => `software:${display.id}`
// Keep the screen readable at the bottom of the slider. At 100% there is no window.
const opacity = (level: number): number => (100-level)*0.008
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
  if (process.platform!=='win32') return { monitors:[], error:'Software dimming requires the Windows app.' }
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
    const overlay = overlays.get(id)
    if (overlay && !overlay.window.isDestroyed()) {
      overlay.window.setOpacity(opacity(level))
      overlay.level = level
      return monitor(display)
    }
    const window = new BrowserWindow({ ...display.bounds, show:false, frame:false, focusable:false, skipTaskbar:true,
      hasShadow:false, resizable:false, movable:false, fullscreenable:false, backgroundColor:'#000000', opacity:opacity(level),
      webPreferences:{ sandbox:true, contextIsolation:true, nodeIntegration:false, backgroundThrottling:true } })
    overlays.set(id,{window,level})
    try {
      window.setIgnoreMouseEvents(true)
      window.setAlwaysOnTop(true,'screen-saver')
      window.on('closed',()=>{if (overlays.get(id)?.window===window) overlays.delete(id)})
      await window.loadURL('data:text/html,<!doctype html><title>Software dimming</title><body style="background:black"></body>')
      if (!window.isDestroyed()) window.showInactive()
      return monitor(display)
    } catch (error) {
      if (overlays.get(id)?.window===window) remove(id)
      throw error
    }
  }))
  const monitors = results.flatMap(result=>result.status==='fulfilled' ? [result.value] : [])
  return { monitors, error:monitors.length<ids.length ? 'Could not dim every selected display.' : undefined }
}
