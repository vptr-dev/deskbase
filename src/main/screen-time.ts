import fs from 'node:fs'
import path from 'node:path'
import { app, ipcMain, powerMonitor } from 'electron'
import { dataDir } from './storage'
import { hasForegroundPlayback, observePlayback } from './media'
import { lockedData, readStored, writeStored } from './vault'
import { localDay, screenTimePeriod, screenTimeSummary, type ScreenTimeDays, type ScreenTimeReading } from '../shared/desktop-media'

type Foreground = () => {name:string;process:string;media:boolean} | undefined

function foregroundReader(): Foreground | undefined {
  if (process.platform !== 'win32') return
  try {
    const koffi = require('koffi')
    const user32 = koffi.load('user32.dll')
    const kernel = koffi.load('kernel32.dll')
    const foreground = user32.func('intptr_t __stdcall GetForegroundWindow()')
    const processId = user32.func('uint32_t __stdcall GetWindowThreadProcessId(intptr_t, void *)')
    const open = kernel.func('intptr_t __stdcall OpenProcess(uint32_t, bool, uint32_t)')
    const query = kernel.func('bool __stdcall QueryFullProcessImageNameW(intptr_t, uint32_t, void *, void *)')
    const close = kernel.func('bool __stdcall CloseHandle(intptr_t)')
    const getWindow = user32.func('intptr_t __stdcall GetWindow(intptr_t, uint32_t)')
    const titleOf = user32.func('int __stdcall GetWindowTextW(intptr_t, void *, int)')
    const bytes = Buffer.alloc(4096)
    const number = Buffer.alloc(4)
    const title = Buffer.alloc(1024)
    const names = new Map<number,{name:string;until:number}>()
    const executable = (window: number): string | undefined => {
      if (!processId(window, number)) return
      const pid = number.readUInt32LE(0)
      const cached = names.get(pid)
      if (cached && cached.until > Date.now()) return cached.name
      const handle = pid && open(0x1000, false, pid)
      if (!handle) return
      try {
        number.writeUInt32LE(bytes.length / 2)
        if (!query(handle, 0, bytes, number)) return
        const filename = bytes.toString('utf16le', 0, number.readUInt32LE(0) * 2)
        const name = path.win32.basename(filename).replace(/\.exe$/i, '').slice(0, 100)
        if (names.size >= 64) names.delete(names.keys().next().value!)
        names.set(pid,{name,until:Date.now()+60000})
        return name
      } finally { close(handle) }
    }
    return () => {
      const window = foreground()
      if (!window) return
      let name = executable(window)
      if (name?.toLowerCase() === 'applicationframehost') {
        let child = getWindow(window, 5)
        for (let i=0;child && i<24;i++,child=getWindow(child,2)) {
          const appName=executable(child)
          if (appName && appName.toLowerCase() !== 'applicationframehost') { name=appName;break }
        }
      }
      if (name && /^(?:msedge|msedge_proxy|chrome|chrome_proxy|firefox|brave|ApplicationFrameHost)$/i.test(name)) {
        const length=titleOf(window,title,title.length/2)
        if (length>0) {
          const caption=title.toString('utf16le',0,length*2)
          // Keep only known service names, never the page title.
          const service = /^(Netflix|Disney\+|Prime Video|Spotify|YouTube)(?:\s*[-–—|]|$)|[|–—]\s*(Netflix|Disney\+|Prime Video|Spotify|YouTube)(?:\s*[-–—]|$)/i.exec(caption)
          if (service) return {name:service[1] || service[2],process:name,media:true}
        }
      }
      return name ? {name,process:name,media:/netflix|spotify|vlc|mediaplayer/i.test(name)} : undefined
    }
  } catch { return undefined }
}

let panelSettings: { present: boolean; auto?: boolean } = { present: false }
export function syncScreenTimePanels(data: any): void {
  const panels: any[] = Array.isArray(data?.desktop?.widgets) ? data.desktop.widgets.filter((panel: any) => panel?.type === 'screen-time') : []
  panelSettings = {
    present: panels.length > 0,
    auto: panels.some(panel => panel.config?.screenAuto === true) ? true
      : panels.some(panel => panel.config?.screenAuto === false) ? false : undefined
  }
}

export function registerScreenTime(): void {
  const readForeground = foregroundReader()
  const dir = dataDir()
  const file = path.join(dir, 'screen-time.json')
  let saved: { days: ScreenTimeDays } | undefined
  let manual: boolean | undefined
  const running = (state?: { days: ScreenTimeDays }): boolean => panelSettings.present && !!state && (manual ?? panelSettings.auto ?? false)
  let previous: { at: number; name: string } | undefined
  let written = 0
  let dirty = false
  const load = (): typeof saved => {
    if (lockedData(dir)) return
    if (!saved) {
      try {
        const stored = JSON.parse(readStored(dir, file))
        saved = { days: stored.days && typeof stored.days === 'object' ? stored.days : {} }
      } catch { saved = { days: {} } }
    }
    return saved
  }
  const flush = (): boolean => {
    if (!dirty || !saved) return true
    try {
      fs.mkdirSync(dir, { recursive: true })
      writeStored(dir, file, JSON.stringify(saved))
      written = Date.now()
      dirty = false
      return true
    } catch { return false }
  }
  const sample = (): void => {
    const state = panelSettings.present && readForeground ? load() : undefined
    const idle = powerMonitor.getSystemIdleState(60)
    if (!state || !running(state) || idle === 'locked') {
      observePlayback(false)
      if (previous && !lockedData(dir)) flush()
      previous = undefined
      return
    }
    const at = Date.now()
    let foreground: ReturnType<Foreground>
    try { foreground = readForeground?.() } catch { /* The foreground process can exit during sampling. */ }
    observePlayback(foreground?.media===true && powerMonitor.getSystemIdleTime()>=30)
    const name=foreground && (idle==='active' || foreground.media && hasForegroundPlayback(foreground.process,foreground.name)) ? foreground.name : undefined
    const last = previous
    previous = name ? { name, at } : undefined
    const seconds = last ? Math.floor((at - last.at) / 1000) : 0
    if (!last || !name || seconds <= 0 || seconds > 10) return
    const bucket = state.days[localDay(new Date(last.at))] ??= {}
    const before = Object.hasOwn(bucket, last.name) ? bucket[last.name] : 0
    Object.defineProperty(bucket, last.name, { value: before + seconds, writable: true, enumerable: true, configurable: true })
    dirty = true
    if (at - written > 30000) flush()
  }
  ipcMain.handle('screen-time:read', (_event, range: unknown): ScreenTimeReading => {
    const state = load()
    const period=screenTimePeriod(range)
    const summary=screenTimeSummary(state?.days??{},period.value,new Date(),typeof range==='number')
    return {available:!!readForeground&&!!state,enabled:running(state),...summary,apps:summary.apps.slice(0,12)}
  })
  ipcMain.handle('screen-time:enable', (_event, enabled: boolean): boolean => {
    const state = readForeground && typeof enabled === 'boolean' ? load() : undefined
    if (!state) return false
    previous = undefined
    manual = enabled
    if (!enabled) flush()
    return true
  })
  ipcMain.handle('screen-time:clear', (): boolean => {
    const state = load()
    if (!state) return false
    const backup = state.days
    state.days = {}
    previous = undefined
    dirty = true
    if (flush()) return true
    state.days = backup
    return false
  })
  const timer = setInterval(sample, 5000)
  timer.unref()
  powerMonitor.on('lock-screen', () => { previous = undefined; observePlayback(false); flush() })
  powerMonitor.on('suspend', () => { previous = undefined; observePlayback(false); flush() })
  app.on('will-quit', () => { clearInterval(timer); flush() })
}
