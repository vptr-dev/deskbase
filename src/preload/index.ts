import type { LauncherKind, LauncherPickMode, LaunchRequest } from '../shared/desktop-launcher'
import type { AudioDirection, SystemSetting } from '../shared/system-controls'
import type { DesktopGrid, PanelDragMode } from '../shared/desktop-grid'
import type { BrightnessMethod } from '../shared/brightness'
import { contextBridge, ipcRenderer } from 'electron'

const api = {
  windowsAccent: () => ipcRenderer.invoke('app:windowsAccent'),
  onWindowsAccent: (fn: (color: string | null) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, color: string | null): void => fn(color)
    ipcRenderer.on('app:windowsAccent', listener)
    return () => ipcRenderer.removeListener('app:windowsAccent', listener)
  },
  info: () => ipcRenderer.invoke('app:info'),
  load: () => ipcRenderer.invoke('data:load'),
  save: (data: unknown) => ipcRenderer.invoke('data:save', data),
  saveSync: (data: unknown) => ipcRenderer.sendSync('data:saveSync', data),
  vaultStatus:()=>ipcRenderer.invoke('vault:status'),
  vaultChange:(p:string,a:string)=>ipcRenderer.invoke('vault:change',p,a),
  exportFile: (text: string, name: string) => ipcRenderer.invoke('data:export', text, name),
  importFile: () => ipcRenderer.invoke('data:import'),
  previewCleanup: (kind: string) => ipcRenderer.invoke('data:previewCleanup', kind),
  cleanStorage: (kind: string, token: string) => ipcRenderer.invoke('data:cleanStorage', kind, token),
  storageBreakdown: () => ipcRenderer.invoke('data:breakdown'),
  listBackups: () => ipcRenderer.invoke('backups:list'),
  history: {
    list: (id: string) => ipcRenderer.invoke('history:list', id),
    workspacePreview: (keep:number,days:number)=>ipcRenderer.invoke('history:workspacePreview',keep,days),
    workspaceCleanup: (pages:{id:string;stamps:number[]}[])=>ipcRenderer.invoke('history:workspaceCleanup',pages),
    cleanup: (id:string, stamps:number[]) => ipcRenderer.invoke('history:cleanup',id,stamps),
    save: (id: string, v: unknown) => ipcRenderer.invoke('history:save', id, v)
  },
  createBackup: () => ipcRenderer.invoke('backups:create'),
  readBackup: (name: string) => ipcRenderer.invoke('backups:read', name),
  openDataFolder: () => ipcRenderer.invoke('app:openDataFolder'),
  setTheme: (t: string) => ipcRenderer.invoke('app:setTheme', t),
  setMaterial: (m: string) => ipcRenderer.invoke('app:setMaterial', m),
  notify: (title: string, body: string) => ipcRenderer.invoke('app:notify', title, body),
  alwaysOnTop: (on: boolean) => ipcRenderer.invoke('app:alwaysOnTop', on),
  loginItem: (on?: boolean) => ipcRenderer.invoke('app:loginItem', on),
  openExternal: (url: string) => ipcRenderer.invoke('app:openExternal', url),
  desktopLaunchers: {
    catalog: (kind: LauncherKind, refresh?: boolean) => ipcRenderer.invoke('desktop-launcher:catalog', kind, refresh),
    open: (request: LaunchRequest) => ipcRenderer.invoke('desktop-launcher:open', request)
  },
  launcherFiles: {
    search: (query:string,directory?:string) => ipcRenderer.invoke('launcher:search',query,directory),
    runPowerShell: (code:string) => ipcRenderer.invoke('launcher:powershell',code),
    pick: (mode: LauncherPickMode) => ipcRenderer.invoke('launcher:pick', mode),
    list: (directory: string, mode: string, excluded: string[]) => ipcRenderer.invoke('launcher:list',directory,mode,excluded)
  },
  photoFolders: {
    pick: () => ipcRenderer.invoke('photo-folders:pick'),
    list: (id: string) => ipcRenderer.invoke('photo-folders:list', id),
    read: (folder: string, name: string) => ipcRenderer.invoke('photo-folders:read', { folder, name })
  },
  screenTime: {
    read: (range: import('../shared/desktop-media').ScreenTimePeriod | number) => ipcRenderer.invoke('screen-time:read', range),
    enable: (enabled: boolean) => ipcRenderer.invoke('screen-time:enable', enabled),
    clear: () => ipcRenderer.invoke('screen-time:clear')
  },
  launch: (target: string) => ipcRenderer.invoke('app:launch', target),
  linkInfo: (url: string) => ipcRenderer.invoke('net:linkInfo', url),
  displays: () => ipcRenderer.invoke('app:displays'),
  brightness: {
    read: (force?: boolean, method?: BrightnessMethod) => ipcRenderer.invoke('brightness:read',force,method),
    set: (ids: string[], percent: number, method?: BrightnessMethod) => ipcRenderer.invoke('brightness:set',ids,percent,method),
    resetSoftware: () => ipcRenderer.invoke('brightness:reset-software')
  },
  systemControls: {
    open: (id:SystemSetting) => ipcRenderer.invoke('system:settings',id),
    audio: (direction:AudioDirection, percent?: number, muted?: boolean) => ipcRenderer.invoke('system:audio',direction,percent,muted),
    wifi: () => ipcRenderer.invoke('system:wifi')
  },
  onOpenPage: (cb: (id: string) => void) => {
    const fn = (_e: unknown, id: string): void => cb(id)
    ipcRenderer.on('app:openPage', fn)
    return () => ipcRenderer.removeListener('app:openPage', fn)
  },
  showMain: () => ipcRenderer.invoke('app:showMain'),
  win: {
    control: (action: 'min' | 'max' | 'close' | 'fullscreen') => ipcRenderer.invoke('win:control', action),
    state: () => ipcRenderer.invoke('win:state'),
    onState: (cb: (state: { maximized: boolean; fullscreen: boolean }) => void) => {
      const fn = (_e: unknown, state: Parameters<typeof cb>[0]): void => cb(state)
      ipcRenderer.on('win:state', fn)
      return () => ipcRenderer.removeListener('win:state', fn)
    }
  },
  memoryUsage: () => ipcRenderer.invoke('sys:memory'),
  performanceReading: (gpu:boolean) => ipcRenderer.invoke('sys:performance', gpu),
  sysStats: (drive?: string) => ipcRenderer.invoke('sys:stats', drive),
  netStats: () => ipcRenderer.invoke('sys:net'),
  places: (q: string) => ipcRenderer.invoke('net:places', q),
  weather: (lat: number, lon: number, f: boolean) => ipcRenderer.invoke('net:weather', lat, lon, f),
  desk: {
    active: (on: boolean, spaces?: { id: string; name: string }[], current?: string) => ipcRenderer.invoke('desk:active', on, spaces, current),
    prepare: (spec: unknown, windowKey: string) => ipcRenderer.invoke('desk:prepare', spec, windowKey),
    reassign: (previous: string, spec: unknown) => ipcRenderer.invoke('desk:reassign', previous, spec),
    show: (id: string) => ipcRenderer.invoke('desk:show', id),
    update: (spec: unknown) => ipcRenderer.invoke('desk:update', spec),
    close: (id: string) => ipcRenderer.invoke('desk:close', id),
    edit: (on: boolean) => ipcRenderer.invoke('desk:edit', on),
    grid: (config: DesktopGrid) => ipcRenderer.invoke('desk:grid', config),
    drag: (id: string, phase: 'start' | 'move', x: number, y: number, mode: PanelDragMode, free: boolean, grid: number) => ipcRenderer.send('desk:drag', id, phase, x, y, mode, free, grid),
    dragEnd: (id: string) => ipcRenderer.invoke('desk:dragEnd', id),
    bounds: (id: string) => ipcRenderer.invoke('desk:bounds', id),
    menu: (id: string, items: unknown) => ipcRenderer.invoke('desk:menu', id, items),
    menuSize: (key:string,height:number) => ipcRenderer.invoke('desk:menu-size', key, height),
    focus: (id: string) => ipcRenderer.invoke('desk:focus', id),
    backdrop: (stamp?: string) => ipcRenderer.invoke('desk:backdrop', stamp),
    onClosed: (cb: (id: string) => void) => {
      const fn = (_e: unknown, id: string): void => cb(id)
      ipcRenderer.on('desk:closed', fn)
      return () => ipcRenderer.removeListener('desk:closed', fn)
    },
    onCommand: (cb: (id: string, cmd: string) => void) => {
      const fn = (_e: unknown, id: string, cmd: string): void => cb(id, cmd)
      ipcRenderer.on('desk:command', fn)
      return () => ipcRenderer.removeListener('desk:command', fn)
    }
  },
  setShell: (p: { closeToTray?: boolean; quickAddHotkey?: boolean; quickAddKey?:string }) => ipcRenderer.invoke('app:setShell', p),
  quickAddDone: (added: boolean) => ipcRenderer.invoke('app:quickAddDone', added),
  onWindowContext: (cb: (x:number,y:number)=>void) => {
    const listener = (_:unknown,x:number,y:number) => cb(x,y)
    ipcRenderer.on('window:context', listener)
    return () => ipcRenderer.removeListener('window:context', listener)
  },
  onQuickAdd: (cb: () => void) => {
    const fn = (): void => cb()
    ipcRenderer.on('app:quickAdd', fn)
    return () => ipcRenderer.removeListener('app:quickAdd', fn)
  },
  ai: {
    getConfig: () => ipcRenderer.invoke('ai:getConfig'),
    setConfig: (patch: unknown) => ipcRenderer.invoke('ai:setConfig', patch),
    models: (provider?: string) => ipcRenderer.invoke('ai:models', provider),
    detect: () => ipcRenderer.invoke('ai:detect'),
    chat: (id: string, system: string, messages: unknown, opts?: unknown) => ipcRenderer.invoke('ai:chat', id, system, messages, opts),
    abort: (id: string) => ipcRenderer.invoke('ai:abort', id),
    onChunk: (cb: (id: string, text: string, thinking?: boolean) => void) => {
      const fn = (_e: unknown, id: string, text: string, thinking?: boolean): void => cb(id, text, thinking)
      ipcRenderer.on('ai:chunk', fn)
      return () => ipcRenderer.removeListener('ai:chunk', fn)
    }
  },
  trello: {
    read: (page: string, board: string) => ipcRenderer.invoke('trello:read', page, board),
    connect: (page: string, board: string, access: unknown) => ipcRenderer.invoke('trello:connect', page, board, access),
    edit: (page: string, board: string, edit: unknown) => ipcRenderer.invoke('trello:edit', page, board, edit),
    disconnect: (page: string) => ipcRenderer.invoke('trello:disconnect', page)
  },
  excel: {choose:()=>ipcRenderer.invoke('excel:choose'),read:(file:string,revision?:string)=>ipcRenderer.invoke('excel:read',file,revision)},
  conn: {
    checkProviderMcp:(id:string,provider:string,repos:string[])=>ipcRenderer.invoke('conn:checkProviderMcp',id,provider,repos),
    mcpTools: (id:string,url:string,call?:{name:string;args:Record<string,unknown>},useSaved=true) => ipcRenderer.invoke('conn:mcpTools',id,url,call,useSaved),
    browserAvailability: () => ipcRenderer.invoke('conn:browserAvailability'),
    cancelAccount: (id: string) => ipcRenderer.invoke('conn:cancelAccount', id),
    authorizeAccount: (id: string, provider: string, email?: string, setup?: { client: string; desktopSecret?: string }) => ipcRenderer.invoke('conn:authorizeAccount', id, provider, email, setup),
    mailGrant:(id:string)=>ipcRenderer.invoke('conn:mailGrant',id),
    mailSeen:(spec:unknown,uid:string,revision:string,seen:boolean)=>ipcRenderer.invoke('conn:mailSeen',spec,uid,revision,seen),
    authorizeProvider:(id:string,kind:string,client:string,key:string)=>ipcRenderer.invoke('conn:authorizeProvider',id,kind,client,key),
    authorizeMail:(id:string,provider:string,user:string,client:string,secret:string)=>ipcRenderer.invoke("conn:authorizeMail",id,provider,user,client,secret),
    secrets: () => ipcRenderer.invoke('conn:secrets'),
    setSecret: (id: string, value: string | null, kind?: string) => ipcRenderer.invoke('conn:setSecret', id, value, kind),
    fetch: (spec: unknown, force?: boolean) => ipcRenderer.invoke('conn:fetch', spec, force),
    notionList: (id: string) => ipcRenderer.invoke('conn:notionList', id),
    notionImport: (id: string, ids: string[]) => ipcRenderer.invoke('conn:notionImport', id, ids),
    notionPush: (id: string, op: unknown) => ipcRenderer.invoke('conn:notionPush', id, op),
    todoistClose: (id: string, task: string) => ipcRenderer.invoke('conn:todoistClose', id, task)
  },
  media: {
    watch: (on: boolean) => ipcRenderer.invoke('media:watch', on),
    control: (cmd: string) => ipcRenderer.invoke('media:control', cmd),
    onState: (cb: (s: unknown) => void) => {
      const fn = (_e: unknown, s: unknown): void => cb(s)
      ipcRenderer.on('media:state', fn)
      return () => ipcRenderer.removeListener('media:state', fn)
    }
  },
  notion: {
    available: () => ipcRenderer.invoke('notion:available'),
    list: () => ipcRenderer.invoke('notion:list'),
    importPages: (ids: string[]) => ipcRenderer.invoke('notion:import', ids),
    importExport: () => ipcRenderer.invoke('notion:importExport')
  },
  updater: {
    status: () => ipcRenderer.invoke('updater:status'),
    check: (mode?:'daily'|'startup') => ipcRenderer.invoke('updater:check',mode),
    install: () => ipcRenderer.invoke('updater:install'),
    onStatus: (cb: (s: unknown) => void) => {
      const fn = (_e: unknown, s: unknown): void => cb(s)
      ipcRenderer.on('updater:status', fn)
      return () => ipcRenderer.removeListener('updater:status', fn)
    }
  }
}

contextBridge.exposeInMainWorld('api', api)
export type Api = typeof api
