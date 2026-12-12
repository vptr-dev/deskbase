import { execFile, spawn } from 'node:child_process'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { ipcMain, shell } from 'electron'
import { epicGames, epicPreviewGames, gameClients, ubisoftGames, gogGames, startApps, steamGames, type CatalogItem } from './launcher-catalog'
import type { CustomShortcut, InstalledEntry, LauncherKind } from '../shared/desktop-launcher'

const systemRoot = process.env.SystemRoot || 'C:\\Windows'
const powershell = path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
const windows = process.platform === 'win32'
const cache = new Map<LauncherKind, { expires: number; items: CatalogItem[] }>()
const pending = new Map<LauncherKind, Promise<CatalogItem[]>>()

// These scripts contain fixed registry paths and commands. No renderer input is passed to PowerShell.
const readJson = (command: string): Promise<unknown> => new Promise(resolve => {
  if (!windows) { resolve(null); return }
  execFile(powershell, ['-NoProfile', '-NonInteractive', '-Command',
    '[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false); ' + command],
  { windowsHide: true, encoding: 'utf8', timeout: 7000, maxBuffer: 2 * 1024 * 1024 }, (error, output) => {
    if (error) { resolve(null); return }
    try { resolve(JSON.parse(output.trim())) } catch { resolve(null) }
  })
})

const rows = (value: unknown): unknown[] => Array.isArray(value) ? value : value ? [value] : []

const startMenu = (): Promise<unknown> =>
  readJson('ConvertTo-Json -InputObject @(Get-StartApps -ErrorAction Stop | Select-Object Name,AppID) -Compress')

async function scan(kind: LauncherKind): Promise<CatalogItem[]> {
  if (!windows) return []
  if (kind === 'apps') {
    const apps = await startMenu()
    if (apps === null) throw new Error('Could not read the Windows Start menu.')
    return startApps(rows(apps))
  }
  const steamRoot = readJson([
    "$keys = @('HKCU:\\Software\\Valve\\Steam','HKLM:\\SOFTWARE\\WOW6432Node\\Valve\\Steam','HKLM:\\SOFTWARE\\Valve\\Steam')",
    '$found = foreach ($key in $keys) { $entry = Get-ItemProperty -LiteralPath $key -ErrorAction SilentlyContinue; $entry.SteamPath; $entry.InstallPath }',
    'ConvertTo-Json -InputObject @($found) -Compress'
  ].join('; '))
  const gog = readJson([
    "$keys = @('HKLM:\\SOFTWARE\\WOW6432Node\\GOG.com\\Games','HKLM:\\SOFTWARE\\GOG.com\\Games','HKCU:\\SOFTWARE\\GOG.com\\Games')",
    '$found = foreach ($key in $keys) { Get-ChildItem -LiteralPath $key -ErrorAction SilentlyContinue | ForEach-Object {',
    '$item = Get-ItemProperty -LiteralPath $_.PSPath;',
    '[PSCustomObject]@{Id=$_.PSChildName; Name=$item.gameName; Path=$item.path; Exe=$item.exe; DependsOn=$item.dependsOn}',
    '} }; ConvertTo-Json -InputObject @($found) -Compress'
  ].join(' '))
  const defaults = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.ProgramW6432].flatMap(root => root ? [path.join(root, 'Steam')] : [])
  const epicPath = process.env.ProgramData ? path.join(process.env.ProgramData, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests') : ''
  const ubisoft = readJson(String.raw`
    $roots = @('HKLM:\SOFTWARE\WOW6432Node','HKLM:\SOFTWARE','HKCU:\SOFTWARE')
    $found = foreach ($root in $roots) {
      $uninstall = "$root\Microsoft\Windows\CurrentVersion\Uninstall"
      $installs = "$root\Ubisoft\Launcher\Installs"
      foreach ($k in Get-ChildItem -LiteralPath $installs -ErrorAction SilentlyContinue) {
        $game = Get-ItemProperty -LiteralPath $k.PSPath -ErrorAction SilentlyContinue
        $info = Get-ItemProperty -LiteralPath "$uninstall\Uplay Install $($k.PSChildName)" -ErrorAction SilentlyContinue
        [PSCustomObject]@{ Id=$k.PSChildName; Name=$info.DisplayName; Path=$game.InstallDir }
      }
      foreach ($k in Get-ChildItem -LiteralPath $uninstall -ErrorAction SilentlyContinue) {
        if ($k.PSChildName -match '^Uplay Install (\d+)$') {
          $game = Get-ItemProperty -LiteralPath $k.PSPath -ErrorAction SilentlyContinue
          [PSCustomObject]@{ Id=$Matches[1]; Name=$game.DisplayName; Path=$game.InstallLocation }
        }
      }
    }
    ConvertTo-Json -InputObject @($found) -Compress
  `)
  const [steam, epic, preview, ubi, clients, gogList] = await Promise.all([
    steamRoot.then(found => steamGames([...rows(found).filter((item): item is string => typeof item === 'string'), ...defaults])),
    epicGames(epicPath),
    epicPreviewGames(process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'com.epicgames.eglv2') : ''),
    ubisoft.then(found => ubisoftGames(rows(found))),
    startMenu().then(found => gameClients(rows(found))),
    gog.then(found => gogGames(rows(found)))
  ])
  // A launcher may register only its updater in the Start menu. Check standard
  // install locations as a fallback, never run commands from a manifest.
  const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter((dir): dir is string => !!dir)
  const known = [
    ['EA app', 'Electronic Arts/EA Desktop/EA Desktop/EADesktop.exe'],
    ['Ubisoft Connect', 'Ubisoft/Ubisoft Game Launcher/UbisoftConnect.exe'],
    ['Battle.net', 'Battle.net/Battle.net Launcher.exe'],
    ['Rockstar Games Launcher', 'Rockstar Games/Launcher/LauncherPatcher.exe'],
    ['GOG Galaxy', 'GOG Galaxy/GalaxyClient.exe']
  ]
  for (const [name, file] of known) {
    if (clients.some(client => client.name === name || (name === 'EA app' && /^EA( Desktop)?$/i.test(client.name)))) continue
    for (const dir of roots) {
      const value = path.join(dir, file)
      if (await fs.stat(value).then(stat => stat.isFile(), () => false)) {
        clients.push({ name, id: 'clients:' + name.toLowerCase(), provider: 'clients', launch: { type:'exe', value } })
        break
      }
    }
  }
  return [...steam, ...epic, ...preview, ...ubi, ...clients, ...gogList]
}

function catalog(kind: LauncherKind, refresh = false): Promise<CatalogItem[]> {
  const running = pending.get(kind)
  if (running) return running
  const last = cache.get(kind)
  if (last && !refresh && last.expires > Date.now()) return Promise.resolve(last.items)
  const next = scan(kind).then(items => {
    const unique = [...new Map(items.map(item => [item.id, item])).values()]
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    cache.set(kind, { expires: Date.now() + 120_000, items: unique })
    return unique
  }).finally(() => { pending.delete(kind) })
  pending.set(kind, next)
  return next
}

const absoluteLocal = (value: string): boolean => /^[a-z]:[\\/]/i.test(value) && !/[\x00-\x1f]/.test(value)

function startProcess(exe: string, args: string[], cwd?: string): Promise<boolean> {
  return new Promise(resolve => {
    const child = spawn(exe, args, { cwd, detached: true, stdio: 'ignore', windowsHide: false, shell: false })
    child.once('error', () => resolve(false))
    child.once('spawn', () => { child.unref(); resolve(true) })
  })
}

async function launchShortcut(raw: unknown): Promise<boolean> {
  if (!windows || !raw || typeof raw !== 'object') return false
  const { kind, target, args } = raw as CustomShortcut
  if (typeof target !== 'string' || target.length > 2000 || /[\x00-\x1f]/.test(target)) return false
  if (kind === 'web') {
    const url = new URL(target)
    if (!['http:', 'https:'].includes(url.protocol)) return false
    await shell.openExternal(url.href)
    return true
  }
  if (!absoluteLocal(target)) return false
  const file = await fs.stat(target)
  if (kind === 'folder') return file.isDirectory() && (await shell.openPath(target)) === ''
  if (!file.isFile()) return false
  if (kind === 'shortcut') return /\.(lnk|url)$/i.test(target) && (await shell.openPath(target)) === ''
  if (kind !== 'exe' || !/\.exe$/i.test(target)) return false
  if (args !== undefined && (!Array.isArray(args) || args.length > 24 ||
    args.some(arg => typeof arg !== 'string' || arg.length > 500 || arg.includes('\0')))) return false
  return startProcess(target, args ?? [], path.dirname(target))
}

export function registerDesktopLaunchers(): void {
  ipcMain.handle('desktop-launcher:catalog', async (_event, kind: unknown, refresh: unknown): Promise<InstalledEntry[]> => {
    if (kind !== 'apps' && kind !== 'games') return []
    return (await catalog(kind, refresh === true)).map(({ id, name, provider }) => ({ id, name, provider }))
  })
  ipcMain.handle('desktop-launcher:open', async (_event, raw: unknown): Promise<boolean> => {
    if (!raw || typeof raw !== 'object') return false
    try {
      if ('shortcut' in raw) return await launchShortcut(raw.shortcut)
      if (!('kind' in raw) || (raw.kind !== 'games' && raw.kind !== 'apps') || !('id' in raw) ||
        typeof raw.id !== 'string' || raw.id.length > 300) return false
      const launch = (await catalog(raw.kind)).find(item => item.id === raw.id)?.launch
      if (!launch) return false
      if (launch.type === 'start') return startProcess(path.join(systemRoot, 'explorer.exe'), ['shell:AppsFolder\\' + launch.value])
      if (launch.type === 'exe') return launchShortcut({ kind: 'exe', target: launch.value })
      await shell.openExternal(launch.value)
      return true
    } catch { return false }
  })
}
