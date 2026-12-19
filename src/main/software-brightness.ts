import { BrowserWindow, screen, type Display } from 'electron'
import { softwareBrightnessColor, type BrightnessReading, type MonitorBrightness } from '../shared/brightness'

const overlays = new Map<string, { window: BrowserWindow; level: number }>()
const displayKey = (display: Display): string => `software:${display.id}`
let tracking = false

const GWL_EXSTYLE = -20
const inputTransparentStyles = 0x08000000 | 0x00080000 | 0x00000080 | 0x00000020
const appWindowStyle = 0x00040000
let windowStyles: {get:(handle:bigint,index:number)=>number|bigint;set:(handle:bigint,index:number,value:number)=>unknown}|undefined

function makeInputTransparent(window:BrowserWindow):void {
  window.setIgnoreMouseEvents(true)
  if(!windowStyles){
    const user32=require('koffi').load('user32.dll')
    const suffix=process.arch==='ia32'?'LongW':'LongPtrW'
    windowStyles={
      get:user32.func('intptr_t __stdcall GetWindow'+suffix+'(intptr_t, int)'),
      set:user32.func('intptr_t __stdcall SetWindow'+suffix+'(intptr_t, int, intptr_t)')
    }
  }
  const buffer=window.getNativeWindowHandle()
  const handle=buffer.length>=8?buffer.readBigInt64LE():BigInt(buffer.readInt32LE())
  const old=Number(windowStyles.get(handle,GWL_EXSTYLE))
  const desired=(old|inputTransparentStyles)&~appWindowStyle
  if(desired!==old)windowStyles.set(handle,GWL_EXSTYLE,desired)
  const applied=Number(windowStyles.get(handle,GWL_EXSTYLE))
  if((applied&inputTransparentStyles)!==inputTransparentStyles||(applied&appWindowStyle)!==0)
    throw Error('Windows could not apply a non-interactive brightness layer.')
}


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
    if (!display || overlay.window.isDestroyed()){remove(id);continue}
    try{
      overlay.window.setBounds(display.bounds)
      makeInputTransparent(overlay.window)
    }catch{remove(id)}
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
      try {
        if ((overlay.level>100)!==(level>100)) overlay.window.setBackgroundColor(color)
        overlay.window.setOpacity(opacity)
        overlay.window.moveTop()
        makeInputTransparent(overlay.window)
        overlay.level = level
        return monitor(display)
      } catch (error) { remove(id); throw error }
    }
    const window = new BrowserWindow({ ...display.bounds, show:false, frame:false, focusable:false, skipTaskbar:true,
      hasShadow:false, resizable:false, movable:false, fullscreenable:false, backgroundColor:color, opacity,
      webPreferences:{ sandbox:true, contextIsolation:true, nodeIntegration:false, backgroundThrottling:true } })
    overlays.set(id,{window,level})
    try {
      window.setAlwaysOnTop(true,'floating')
      makeInputTransparent(window)
      window.on('closed',()=>{if (overlays.get(id)?.window===window) overlays.delete(id)})
      await window.loadURL('data:text/html,<!doctype html><title>Software brightness</title>')
      if (window.isDestroyed()) throw Error('The display disconnected.')
      makeInputTransparent(window)
      window.showInactive()
      makeInputTransparent(window)
      return monitor(display)
    } catch (error) {
      if (overlays.get(id)?.window===window) remove(id)
      throw error
    }
  }))
  const monitors = results.flatMap(result=>result.status==='fulfilled' ? [result.value] : [])
  return { monitors, error:monitors.length<ids.length ? 'Could not adjust software brightness on every selected display.' : undefined }
}
