import fs from 'node:fs'
import path from 'node:path'
import { app, ipcMain, powerMonitor } from 'electron'
import { dataDir } from './storage'
import { lockedData, readStored, writeStored } from './vault'
import { localDay, screenTimeSummary, type ScreenTimeDays, type ScreenTimeReading } from '../shared/desktop-media'

type Foreground = () => string | undefined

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
    return () => {
      const window = foreground()
      if (!window) return
      const id = Buffer.alloc(4)
      if (!processId(window, id)) return
      const pid = id.readUInt32LE(0)
      if (!pid) return
      // PROCESS_QUERY_LIMITED_INFORMATION reads only the executable name.
      const handle = open(0x1000, false, pid)
      if (!handle) return
      try {
        const buffer = Buffer.alloc(4096)
        const length = Buffer.alloc(4)
        length.writeUInt32LE(buffer.length / 2)
        if (!query(handle, 0, buffer, length)) return
        const filename = buffer.toString('utf16le', 0, length.readUInt32LE(0) * 2)
        return path.win32.basename(filename, '.exe').replace(/\.exe$/i, '').slice(0, 100)
      } finally { close(handle) }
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
    if (!state || !running(state) || powerMonitor.getSystemIdleState(60) !== 'active') {
      if (previous && !lockedData(dir)) flush()
      previous = undefined
      return
    }
    const at = Date.now()
    let name: string | undefined
    try { name = readForeground?.() } catch { /* The foreground process can exit during sampling. */ }
    const last = previous
    previous = name ? { name, at } : undefined
    const seconds = last ? Math.floor((at - last.at) / 1000) : 0
    if (!last || !name || seconds <= 0 || seconds > 10) return
    const bucket = state.days[localDay(new Date(last.at))] ??= {}
    const before = Object.hasOwn(bucket, last.name) ? bucket[last.name] : 0
    Object.defineProperty(bucket, last.name, { value: before + seconds, writable: true, enumerable: true, configurable: true })
    const cutoff = new Date(at)
    cutoff.setDate(cutoff.getDate() - 30)
    for (const day of Object.keys(state.days)) if (day < localDay(cutoff)) delete state.days[day]
    dirty = true
    if (at - written > 15000) flush()
  }
  ipcMain.handle('screen-time:read', (_event, days: number): ScreenTimeReading => {
    const state = load()
    return { available: !!readForeground && !!state, enabled: running(state), ...screenTimeSummary(state?.days ?? {}, days === 7 ? 7 : 1) }
  })
  ipcMain.handle('screen-time:enable', (_event, enabled: boolean): boolean => {
    const state = readForeground && typeof enabled === 'boolean' ? load() : undefined
    if (!state) return false
    previous = undefined
    manual = enabled
    if (!enabled) flush()
    return true
  })
  const timer = setInterval(sample, 5000)
  timer.unref()
  powerMonitor.on('lock-screen', () => { previous = undefined; flush() })
  powerMonitor.on('suspend', () => { previous = undefined; flush() })
  app.on('will-quit', () => { clearInterval(timer); flush() })
}
