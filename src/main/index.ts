import { cleanStorage, previewCleanup, type CleanupKind } from './storage'
import { registerDesktopLaunchers } from './desktop-launchers'
import { registerLauncherFiles } from './launcher-files'
import { registerPhotoFolders } from './photo-folders'
import { registerScreenTime, syncScreenTimePanels } from './screen-time'
import { pathToFileURL } from 'node:url'
import { registerMedia } from './media'
import { registerExcelLinks } from './excel-links'
import { registerConnections } from './connections'
import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeImage, nativeTheme, Notification, screen, shell, systemPreferences, Tray } from 'electron'
import fs from 'fs'
import os from 'os'
import path from 'path'
import {protectedData,lockedData,setProtection} from './vault'
import { createBackup, dataDir, storageBreakdown, listBackups, loadData, parseImport, readBackup, saveData } from './storage'
import { checkForUpdates, getStatus, initUpdater, installUpdate } from './updater'
import { linkInfo } from './linkinfo'
import { registerAi } from './ai'
import { importNotionExport, importNotionPages, listNotionPages, notionDbPath } from './notion'
import { performanceReading } from './performance'
import { findPlace, netStats, sysStats, weather } from './sysinfo'
import { readBrightness, resetSoftwareBrightness, setBrightness, stopBrightness } from './brightness'
import { openSystemSetting, readOrSetAudio, readWifi } from './system-controls'
import { backdrop, stopBackdrop } from './wallpaper'
import { listVersions, saveVersion, removeOldVersions, workspaceHistoryPreview } from './history'
import { attachDesktopHost, sizePanelMenu, closeAllWidgets, deskBounds, deskClose, deskDrag, deskDragEnd, deskEdit, deskFocus, deskGrid, deskMenu, deskPrepare, deskReassign, deskShow, deskUpdate, listDisplays, type DeskSpec } from './desktop'
import type { DesktopGrid, PanelDragMode } from '../shared/desktop-grid'

type Material = 'mica' | 'acrylic' | 'none'

const isWin = process.platform === 'win32'
const testBuild = app.isPackaged && app.getName() === 'Deskbase Test'
const winBuild = isWin ? Number(os.release().split('.')[2] ?? 0) : 0
const micaSupported = isWin && winBuild >= 22621

let mainWindow: BrowserWindow | null = null
const windowState = () => ({
  maximized: !!mainWindow?.isMaximized(),
  fullscreen: !!mainWindow?.isFullScreen()
})
let tray: Tray | null = null
/** Workspaces, as last reported by the window (for the tray menu). */
let deskSpaces: { id: string; name: string }[] = []
let trayTasks:{title:string;pageId:string;due:string}[]=[]
function updateTrayTasks(data:any):void {
  const day=new Date();day.setMinutes(day.getMinutes()-day.getTimezoneOffset())
  const today=day.toISOString().slice(0,10)
  const next=Object.values<any>(data?.tasks??{}).filter(t=>!t.done&&!t.archived&&t.due===today&&data.pages?.[t.pageId]&&!data.pages[t.pageId].deletedAt).map(t=>({title:t.title,pageId:t.pageId,due:t.due}))
  if(JSON.stringify(next)!==JSON.stringify(trayTasks)){trayTasks=next;void applyTray()}
}
let activeSpace = ''
let quitting = false
let hiddenBeforeQuickAdd = false
let registeredQuickKey=''
const QUICK_ADD_KEY = 'CommandOrControl+Shift+Space'
/** Started by Windows at sign-in: stay in the tray and only show the desktop widgets. */
const startHidden = process.argv.includes('--hidden')

// User data lives in %APPDATA%\Deskbase (dev runs: Deskbase-dev, so they never touch a real install).
// Versions before 0.6 used the folder "Planner"; it is moved over once, before anything reads it.
function useDataFolder(): void {
  const appData = app.getPath('appData')
  if (testBuild) { app.setPath('userData',path.join(appData,'Deskbase-test')); return }
  const target = path.join(appData, app.isPackaged ? 'Deskbase' : 'Deskbase-dev')
  const legacy = path.join(appData, app.isPackaged ? 'Planner' : 'Planner-dev')
  if (!fs.existsSync(target) && fs.existsSync(path.join(legacy, 'data'))) {
    try {
      fs.renameSync(legacy, target)
    } catch {
      // Something still holds the old folder open: keep using it rather than starting empty.
      app.setPath('userData', legacy)
      return
    }
  }
  app.setPath('userData', target)
}
useDataFolder()

/** After the exe was renamed, re-point an existing "start with Windows" entry at it. */
function refreshLoginItem(): void {
  if (!app.isPackaged || !isWin || testBuild) return
  try {
    const s = app.getLoginItemSettings({ args: ['--hidden'] })
    const stale = (s.launchItems ?? []).some((i) => /planner\.exe/i.test(i.path))
    if (stale && !s.executableWillLaunchAtLogin) app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] })
  } catch { /* not supported here */ }
}

// ---------- window state ----------
interface WinState { x?: number; y?: number; width: number; height: number; maximized: boolean }
const stateFile = (): string => path.join(app.getPath('userData'), 'window-state.json')

function readWinState(): WinState {
  try {
    const s = JSON.parse(fs.readFileSync(stateFile(), 'utf8')) as WinState
    const visible = screen.getAllDisplays().some((d) => {
      const b = d.workArea
      return s.x !== undefined && s.y !== undefined && s.x >= b.x - 50 && s.y >= b.y - 50 && s.x < b.x + b.width && s.y < b.y + b.height
    })
    return visible ? s : { width: s.width, height: s.height, maximized: s.maximized }
  } catch {
    return { width: 1280, height: 820, maximized: false }
  }
}

function saveWinState(w: BrowserWindow): void {
  try {
    const b = w.getNormalBounds()
    fs.writeFileSync(stateFile(), JSON.stringify({ ...b, maximized: w.isMaximized() }))
  } catch { /* ignore */ }
}

// ---------- preferences needed before the renderer loads ----------
const prefsFile = (): string => path.join(app.getPath('userData'), 'shell-prefs.json')
interface ShellPrefs { material: Material; theme: 'system' | 'light' | 'dark'; closeToTray: boolean; quickAddHotkey: boolean; quickAddKey?:string; desktop: boolean; autostartSet: boolean; lastUpdateDay?: string }
const DEFAULT_PREFS: ShellPrefs = { material: 'mica', theme: 'system', closeToTray: false, quickAddHotkey: true, desktop: false, autostartSet: false }

/** Panels belong on the desktop from sign-in: start with Windows (in the tray) unless turned off once. */
function defaultAutostart(): void {
  if (!app.isPackaged || !isWin || testBuild || readPrefs().autostartSet) return
  try { app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] }) } catch { /* not supported */ }
  writePrefs({ autostartSet: true })
}
function readPrefs(): ShellPrefs {
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(fs.readFileSync(prefsFile(), 'utf8')) }
  } catch {
    return { ...DEFAULT_PREFS }
  }
}
function writePrefs(p: Partial<ReturnType<typeof readPrefs>>): void {
  try { fs.writeFileSync(prefsFile(), JSON.stringify({ ...readPrefs(), ...p })) } catch { /* ignore */ }
}

/** Keep running in the tray when the window closes. */
const keepRunning = (): boolean => { const p = readPrefs(); return p.closeToTray || p.desktop }

function loadRenderer(w: BrowserWindow, hash?: string): void {
  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) w.loadURL(process.env['ELECTRON_RENDERER_URL'] + (hash ? '#' + hash : ''))
  else w.loadFile(path.join(__dirname, '../renderer/index.html'), hash ? { hash } : undefined)
}

function createWindow(): void {
  const prefs = readPrefs()
  nativeTheme.themeSource = prefs.theme
  const st = readWinState()
  const material: Material = micaSupported ? prefs.material : 'none'

  mainWindow = new BrowserWindow({
    x: st.x,
    y: st.y,
    width: st.width,
    height: st.height,
    minWidth: 720,
    minHeight: 480,
    show: false,
    title: 'Deskbase',
    ...(app.isPackaged ? {} : { icon: path.join(__dirname, '../../build/icon.png') }),
    autoHideMenuBar: true,
    // No native caption buttons: the app draws its own (WindowControls) so they follow the theme.
    titleBarStyle: 'hidden',
    trafficLightPosition: { x: 14, y: 13 },
    backgroundColor: material === 'none' ? (nativeTheme.shouldUseDarkColors ? '#1c1c20' : '#f3f3f5') : '#00000000',
    ...(isWin && material !== 'none' ? { backgroundMaterial: material } : {}),
    ...(process.platform === 'darwin' ? { vibrancy: 'under-window' as const, visualEffectState: 'active' as const } : {}),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: true,
      // Desktop widgets live in this renderer and keep running while the window is hidden.
      backgroundThrottling: false
    }
  })
  const allowed = new Set(['local-fonts', 'notifications', 'clipboard-sanitized-write', 'fullscreen'])
  const appDocument = (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) || pathToFileURL(path.join(__dirname,'../renderer/index.html')).href
  const isAppFrame = (wc: Electron.WebContents | null, details: { isMainFrame:boolean; requestingUrl?:string }) =>
    !!mainWindow && wc === mainWindow.webContents && details.isMainFrame &&
    !!details.requestingUrl && URL.canParse(details.requestingUrl) && new URL(details.requestingUrl).href.split('#')[0] === new URL(appDocument).href.split('#')[0]
  mainWindow.webContents.session.setPermissionRequestHandler((wc,permission,cb,details)=>{
    if(permission !== 'media')return cb(allowed.has(permission))
    const media = details as Electron.MediaAccessPermissionRequest
    cb(isAppFrame(wc,media) && media.mediaTypes?.length===1 && media.mediaTypes[0]==='audio')
  })
  mainWindow.webContents.session.setPermissionCheckHandler((wc,permission,_origin,details)=>
    permission==='media' ? isAppFrame(wc,details) && details.mediaType==='audio' : allowed.has(permission))
  // Video players in embed blocks refuse to play without a web address naming the page that shows them;
  // the app's pages have none (file://), so embeds name the app's home page instead.
  mainWindow.webContents.session.webRequest.onBeforeSendHeaders(
    { urls: ['https://www.youtube-nocookie.com/*', 'https://www.youtube.com/*', 'https://player.vimeo.com/*'] },
    (d, cb) => {
      const ref = d.requestHeaders.Referer ?? d.requestHeaders.referer
      if (!ref || /^(file:|http:\/\/(localhost|127\.0\.0\.1))/i.test(ref)) d.requestHeaders.Referer = 'https://github.com/vptr-dev/deskbase'
      cb({ requestHeaders: d.requestHeaders })
    }
  )

  if (st.maximized) mainWindow.maximize()
  mainWindow.once('ready-to-show', () => { if (!(startHidden && keepRunning())) mainWindow?.show() })
  mainWindow.on('close', (e) => {
    if (mainWindow) saveWinState(mainWindow)
    if (!quitting && tray && keepRunning()) {
      e.preventDefault()
      mainWindow?.hide()
    }
  })
  mainWindow.on('closed', () => { mainWindow = null; closeAllWidgets(); void resetSoftwareBrightness() })

  // Links open in the default browser; window.open('', 'pw-…') creates desktop widget windows.
  attachDesktopHost(mainWindow, (url) => shell.openExternal(url))
  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('http://localhost') && !url.startsWith('file://')) {
      e.preventDefault()
      if (/^https?:\/\//i.test(url)) shell.openExternal(url)
    }
  })

  const notifyWindowState = (): void => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('win:state', windowState())
  }
  mainWindow.on('system-context-menu', (event, point) => {
    if (!mainWindow || process.platform !== 'win32') return
    event.preventDefault()
    const { x, y } = screen.screenToDipPoint(point)
    const bounds = mainWindow.getContentBounds()
    const zoom = mainWindow.webContents.getZoomFactor()
    mainWindow.webContents.send('window:context', (x - bounds.x) / zoom, (y - bounds.y) / zoom)
  })
  mainWindow.on('maximize', notifyWindowState)
  mainWindow.on('unmaximize', notifyWindowState)
  mainWindow.on('enter-full-screen', notifyWindowState)
  mainWindow.on('leave-full-screen', notifyWindowState)

  loadRenderer(mainWindow)
  if (testBuild) {
    mainWindow.setTitle('Deskbase Test')
    mainWindow.on('page-title-updated',event=>event.preventDefault())
  }

  initUpdater(mainWindow,testBuild)
}
// ---------- tray & quick add ----------
/** Brings the app window in front of other windows (Windows refuses focus() from the tray otherwise). */
function showWindow(): void {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  if (isWin) {
    mainWindow.setAlwaysOnTop(true)
    mainWindow.moveTop()
    mainWindow.focus()
    setTimeout(() => mainWindow?.setAlwaysOnTop(false), 80)
  } else mainWindow.focus()
}

function openQuickAdd(): void {
  if (!mainWindow) return
  hiddenBeforeQuickAdd = !mainWindow.isVisible() || mainWindow.isMinimized()
  showWindow()
  mainWindow.webContents.send('app:quickAdd')
}

async function trayIcon(): Promise<Electron.NativeImage> {
  // tray.png with @1.5x / @2x siblings, picked by display scale
  const file = app.isPackaged ? path.join(process.resourcesPath, 'tray.png') : path.join(__dirname, '../../build/tray.png')
  const img = nativeImage.createFromPath(file)
  if (!img.isEmpty()) return img
  try { return await app.getFileIcon(process.execPath, { size: 'small' }) } catch { return nativeImage.createEmpty() }
}

async function applyTray(): Promise<void> {
  const p = readPrefs()
  const want = keepRunning()
  if (want && !tray) {
    tray = new Tray(await trayIcon())
    tray.setToolTip(testBuild ? 'Deskbase Test' : 'Deskbase')
    tray.on('click', showWindow)
    tray.on('double-click',()=>mainWindow?.webContents.send('desk:command','','next-space'))
  } else if (!want && tray) {
    tray.destroy()
    tray = null
  }
  if (tray) {
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Open', click: showWindow },
      { label: 'Quick add task…', click: openQuickAdd },
      { type: 'separator' },
      ...deskSpaces.map((s) => ({ label: s.name, type: 'radio' as const, checked: s.id === activeSpace, click: () => mainWindow?.webContents.send('desk:command', '', 'space:' + s.id) })),
      ...(deskSpaces.length ? [{ type: 'separator' as const }] : []),
      { label: 'Show panels on the desktop', type: 'checkbox' as const, checked: p.desktop, click: () => mainWindow?.webContents.send('desk:command', '', 'toggle') },
      { label: 'Switch desktop Edit / View', enabled: p.desktop, click: () => mainWindow?.webContents.send('desk:command', '', 'arrange') },
      ...(process.platform==='win32' ? [{ label:'Reset software brightness', click:()=>{void resetSoftwareBrightness()} }] : []),
      { label: 'Delete current desktop workspace…', enabled: deskSpaces.length > 0, click: () => {
        showWindow()
        mainWindow?.webContents.send('desk:command', '', 'delete-space')
      } },
      { type: 'separator' },
      { label: 'Quit', click: () => { quitting = true; app.quit() } }
    ]))
  }
  if(registeredQuickKey)globalShortcut.unregister(registeredQuickKey)
  registeredQuickKey=p.quickAddKey||QUICK_ADD_KEY
  if (p.quickAddHotkey && !testBuild) {
    try { globalShortcut.register(registeredQuickKey, openQuickAdd) } catch { /* taken by another app */ }
  }
}

// ---------- IPC ----------
function registerIpc(): void {
  const windowsAccent = (): string | null => {
    if (process.platform !== 'win32') return null
    const color = systemPreferences.getAccentColor()
    return /^[\da-f]{6}([\da-f]{2})?$/i.test(color) ? '#' + color.slice(0, 6) : null
  }
  ipcMain.handle('app:windowsAccent', windowsAccent)
  if (process.platform === 'win32') systemPreferences.on('accent-color-changed', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('app:windowsAccent', windowsAccent())
  })

  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    micaSupported,
    material: micaSupported ? readPrefs().material : 'none',
    dataPath: dataDir(),
    packaged: app.isPackaged
  }))

  ipcMain.handle('vault:status',()=>({enabled:protectedData(dataDir()),locked:lockedData(dataDir())}))
  ipcMain.handle('vault:change',(_e,password:string,action:'enable'|'disable'|'unlock')=>setProtection(dataDir(),password,action))
  ipcMain.handle('data:load', () => {const result=loadData();updateTrayTasks(result.data);syncScreenTimePanels(result.data);return result})
  ipcMain.handle('data:save', (_e, data) => { saveData(data); updateTrayTasks(data); syncScreenTimePanels(data); return true })
  ipcMain.on('data:saveSync', (e, data) => {
    try { saveData(data); syncScreenTimePanels(data); e.returnValue = true } catch { e.returnValue = false }
  })

  ipcMain.handle('data:export', async (_e, text: string, defaultName: string) => {
    const r = await dialog.showSaveDialog(mainWindow!, {
      defaultPath: path.join(app.getPath('documents'), defaultName),
      filters: [{ name: defaultName.split('.').pop()!.toUpperCase(), extensions: [defaultName.split('.').pop()!] }]
    })
    if (r.canceled || !r.filePath) return null
    fs.writeFileSync(r.filePath, text, 'utf8')
    return r.filePath
  })

  ipcMain.handle('data:import', async () => {
    const r = await dialog.showOpenDialog(mainWindow!, { properties: ['openFile'], filters: [{ name: 'Backup', extensions: ['json'] }] })
    if (r.canceled || !r.filePaths[0]) return null
    createBackup('before-import')
    return parseImport(fs.readFileSync(r.filePaths[0], 'utf8'))
  })

  ipcMain.handle('data:breakdown', () => storageBreakdown())
  ipcMain.handle('data:previewCleanup', (_event, kind: CleanupKind) => previewCleanup(kind))
  ipcMain.handle('data:cleanStorage', (_event, kind: CleanupKind, token: string) => cleanStorage(kind, token))
  ipcMain.handle('backups:list', () => listBackups())
  ipcMain.handle('backups:create', () => createBackup('manual'))
  ipcMain.handle('backups:read', (_e, name: string) => readBackup(name))
  ipcMain.handle('app:openDataFolder', () => shell.openPath(dataDir()))
  ipcMain.handle('history:list', (_e, id: string) => listVersions(String(id)))
  ipcMain.handle('history:workspacePreview', (_e, keep:number, days:number)=>workspaceHistoryPreview(keep,days))
  ipcMain.handle('history:workspaceCleanup',(_e, pages:{id:string;stamps:number[]}[])=>{
    if(!Array.isArray(pages)||pages.length>10000)throw Error('Invalid history selection')
    for(const page of pages)removeOldVersions(page.id,page.stamps)
  })
  ipcMain.handle('history:cleanup', (_e, id: string, stamps: number[]) => removeOldVersions(String(id),stamps))
  ipcMain.handle('history:save', (_e, id: string, v) => saveVersion(String(id), v))

  ipcMain.handle('app:setTheme', (_e, theme: 'system' | 'light' | 'dark') => {
    nativeTheme.themeSource = theme
    writePrefs({ theme })
    return nativeTheme.shouldUseDarkColors
  })

  ipcMain.handle('app:setMaterial', (_e, material: Material) => {
    if (readPrefs().material === material) return true
    writePrefs({ material })
    if (micaSupported && mainWindow) {
      mainWindow.setBackgroundMaterial(material)
      if (material === 'none') mainWindow.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#1c1c20' : '#f3f3f5')
      else mainWindow.setBackgroundColor('#00000000')
    }
    return true
  })

  ipcMain.handle('app:notify', (_e, title: string, body: string) => {
    if (Notification.isSupported()) {
      const n = new Notification({ title, body, silent: false })
      n.on('click', () => showWindow())
      n.show()
    }
  })

  ipcMain.handle('app:loginItem', (_e, on?: boolean) => {
    if (typeof on === 'boolean' && app.isPackaged && !testBuild) { app.setLoginItemSettings({ openAtLogin: on, args: ['--hidden'] }); writePrefs({ autostartSet: true }) }
    return app.getLoginItemSettings({ args: ['--hidden'] }).openAtLogin
  })
  ipcMain.handle('sys:memory', () => {
    const metrics=app.getAppMetrics()
    return {processes:metrics.length, workingSet:metrics.reduce((total,item)=>total+item.memory.workingSetSize*1024,0),
      privateBytes:metrics.reduce((total,item)=>total+(item.memory.privateBytes??0)*1024,0)}
  })
  ipcMain.handle('sys:performance', (_e, gpu: boolean) => performanceReading(gpu === true))
  ipcMain.handle('sys:stats', (_e, drive?: string) => sysStats(drive))
  ipcMain.handle('sys:net', () => netStats())
  ipcMain.handle('brightness:read', (_event, force: unknown, method: unknown) => readBrightness(force === true,method))
  ipcMain.handle('brightness:set', (_event, ids: unknown, percent: unknown, method: unknown) => setBrightness(ids,percent,method))
  ipcMain.handle('brightness:reset-software', () => resetSoftwareBrightness())
  ipcMain.handle('system:settings', (_event, id: unknown) => openSystemSetting(id))
  ipcMain.handle('system:audio', (_event, direction: unknown, percent?: unknown, muted?: unknown) => readOrSetAudio(direction,percent,muted))
  ipcMain.handle('system:wifi', () => readWifi())
  ipcMain.handle('net:places', (_e, q: string) => findPlace(String(q ?? '')))
  ipcMain.handle('net:weather', (_e, lat: number, lon: number, f: boolean) => weather(Number(lat), Number(lon), !!f))
  ipcMain.handle('app:setShell', async (_e, p: { closeToTray?: boolean; quickAddHotkey?: boolean; quickAddKey?:string }) => {
    const next: Partial<ShellPrefs> = {}
    if (typeof p.closeToTray === 'boolean') next.closeToTray = p.closeToTray
    if(p.quickAddKey&&[QUICK_ADD_KEY,'CommandOrControl+Alt+Q','Alt+Shift+Q'].includes(p.quickAddKey))next.quickAddKey=p.quickAddKey
    if (typeof p.quickAddHotkey === 'boolean') next.quickAddHotkey = p.quickAddHotkey
    writePrefs(next)
    await applyTray()
    return { closeToTray: Boolean(tray), hotkey: globalShortcut.isRegistered(registeredQuickKey||QUICK_ADD_KEY) }
  })
  ipcMain.handle('app:quickAddDone', (_e, added: boolean) => {
    if (hiddenBeforeQuickAdd && added && tray) mainWindow?.hide()
    hiddenBeforeQuickAdd = false
  })
  ipcMain.handle('app:displays', () => listDisplays())
  ipcMain.handle('app:showMain', () => showWindow())
  ipcMain.handle('win:state', windowState)
  ipcMain.handle('win:control', (_e, action: string) => {
    if (!mainWindow) return
    if (action === 'fullscreen') mainWindow.setFullScreen(!mainWindow.isFullScreen())
    else if (mainWindow.isFullScreen() && action !== 'close') return
    else if (action === 'min') mainWindow.minimize()
    else if (action === 'max') { if (mainWindow.isMaximized()) mainWindow.unmaximize(); else mainWindow.maximize() }
    else if (action === 'close') mainWindow.close()
  })
  ipcMain.handle('desk:active', async (_e, on: boolean, spaces?: { id: string; name: string }[], current?: string) => {
    const nextSpaces = Array.isArray(spaces) ? spaces.slice(0, 30).map((s) => ({ id: String(s.id), name: String(s.name).slice(0, 60) })) : deskSpaces
    const changed = JSON.stringify(nextSpaces) !== JSON.stringify(deskSpaces) || (current ?? activeSpace) !== activeSpace
    deskSpaces = nextSpaces
    activeSpace = current ?? activeSpace
    if (readPrefs().desktop !== on) { writePrefs({ desktop: on }); await applyTray() } else if (changed) await applyTray()
  })
  ipcMain.handle('desk:prepare', (_e, spec: DeskSpec, windowKey: string) => deskPrepare(spec, windowKey))
  ipcMain.handle('desk:reassign', (_e, previous: string, spec: DeskSpec) => deskReassign(previous, spec))
  ipcMain.handle('desk:show', (_e, id: string) => deskShow(id))
  ipcMain.handle('desk:update', (_e, spec: DeskSpec) => deskUpdate(spec))
  ipcMain.handle('desk:close', (_e, id: string) => deskClose(id))
  ipcMain.handle('desk:edit', (_e, on: boolean) => deskEdit(on))
  ipcMain.handle('desk:grid', (e, config: DesktopGrid) => {
    if (e.sender === mainWindow?.webContents) deskGrid(config)
  })
  ipcMain.on('desk:drag', (_e, id: string, phase: 'start' | 'move', x: number, y: number, mode: PanelDragMode, free: boolean, grid: number) => deskDrag(id, phase, x, y, mode, free, grid))
  ipcMain.handle('desk:dragEnd', (_e, id: string) => deskDragEnd(id))
  ipcMain.handle('desk:bounds', (_e, id: string) => deskBounds(id))
  ipcMain.handle('desk:menu', (_e, id: string, items) => deskMenu(id, items))
  ipcMain.handle('desk:menu-size', (_e, key, height) => sizePanelMenu(key, height))
  ipcMain.handle('desk:focus', (_e, id: string) => deskFocus(id))
  ipcMain.handle('desk:backdrop', (_e, stamp?: string) => backdrop(stamp))
  ipcMain.handle('app:alwaysOnTop', (_e, on: boolean) => { mainWindow?.setAlwaysOnTop(on); return on })
  ipcMain.handle('app:openExternal', (_e, url: string) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url) })
  // Launcher panels: a website, an app link (mailto:, spotify:, steam:…) or a file, folder or program on this PC.
  ipcMain.handle('net:linkInfo', (_e, url: string) => linkInfo(String(url ?? '')))
  registerLauncherFiles(() => mainWindow)
  registerPhotoFolders(() => mainWindow)
  registerDesktopLaunchers()
  ipcMain.handle('app:launch', async (_e, target: string) => {
    const t = String(target ?? '').trim()
    if (!t) return false
    if (/^(https?|mailto|spotify|steam|discord|ms-settings|obsidian|notion|vscode|zoommtg|msteams|slack):/i.test(t)) { await shell.openExternal(t); return true }
    if (/^[a-z]:[\\/]/i.test(t) || t.startsWith('\\\\')) { if (!fs.existsSync(t)) return false; return (await shell.openPath(t)) === '' }
    if (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(t)) { await shell.openExternal('https://' + t); return true }
    return false
  })

  ipcMain.handle('notion:available', () => Boolean(notionDbPath()))
  ipcMain.handle('notion:list', () => listNotionPages())
  ipcMain.handle('notion:import', (_e, ids: string[]) => importNotionPages(ids))
  ipcMain.handle('notion:importExport', async () => {
    const r = await dialog.showOpenDialog(mainWindow!, { title: 'Choose a Notion export', properties: ['openFile'], filters: [{ name: 'Notion export', extensions: ['zip', 'md', 'csv'] }] })
    if (r.canceled || !r.filePaths[0]) return null
    return importNotionExport(r.filePaths[0])
  })

  ipcMain.handle('updater:status', () => getStatus())
  ipcMain.handle('updater:check', async (_event, mode:unknown) => {
    if(testBuild)return
    if(mode==='daily'){
      const today=new Date().toLocaleDateString('en-CA')
      if(readPrefs().lastUpdateDay===today)return
      writePrefs({lastUpdateDay:today})
    }
    return checkForUpdates()
  })
  ipcMain.handle('updater:install', () => installUpdate())
}

// ---------- lifecycle ----------
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => showWindow())
  let waitingForBackdrop = false
  app.on('before-quit', event=>{
    quitting = true
    if (waitingForBackdrop) { event.preventDefault(); return }
    const drained = stopBackdrop()
    if (drained) {
      event.preventDefault()
      waitingForBackdrop = true
      void drained.then(()=>{waitingForBackdrop=false;app.quit()})
    }
  })
  app.on('will-quit', () => globalShortcut.unregisterAll())
  app.on('will-quit', stopBrightness)
  app.whenReady().then(() => {
    // Same id as the first releases, so the taskbar pin, notifications and the sign-in entry carry over.
    if (isWin) app.setAppUserModelId(testBuild ? 'com.vptrdev.deskbase.test' : 'com.vptrdev.planner')
    refreshLoginItem()
    defaultAutostart()
    registerIpc()
    registerAi()
    registerConnections()
  registerExcelLinks()
    registerMedia()
    registerScreenTime()
    createWindow()
    applyTray()
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
  })
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
}
