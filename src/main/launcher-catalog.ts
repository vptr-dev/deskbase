import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { InstalledEntry, LauncherProvider } from '../shared/desktop-launcher'

type KeyValues = { [key: string]: string | KeyValues }
export type InstalledTarget = { type: 'uri' | 'exe' | 'start'; value: string }
export type CatalogItem = InstalledEntry & { launch: InstalledTarget }

const canRead = async (file: string, directory = false): Promise<boolean> => {
  try {
    const stat = await fs.stat(file)
    return directory ? stat.isDirectory() : stat.isFile()
  } catch { return false }
}

export async function readText(file: string): Promise<string> {
  try {
    if ((await fs.stat(file)).size > 4 * 1024 * 1024) return ''
    return (await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, '')
  } catch { return '' }
}

function parseKeyValues(source: string): KeyValues {
  const root: KeyValues = Object.create(null)
  const levels = [root]
  let key: string | undefined
  for (const match of source.matchAll(/\/\/[^\r\n]*|"(?:\\.|[^"\\])*"|[{}]|[^{}\s"]+/g)) {
    const token = match[0]
    if (token.startsWith('//')) continue
    const current = levels.at(-1)!
    if (token === '{') {
      if (key === undefined || levels.length >= 32) return root
      const child: KeyValues = Object.create(null)
      current[key] = child
      levels.push(child)
      key = undefined
    } else if (token === '}') {
      if (levels.length === 1) return root
      levels.pop()
      key = undefined
    } else {
      const value = token.startsWith('"') ? token.slice(1, -1).replace(/\\(["\\])/g, '$1') : token
      if (key === undefined) key = value.toLowerCase()
      else { current[key] = value; key = undefined }
    }
  }
  return root
}

function toRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

const str = (value: unknown): string => typeof value === 'string' ? value.trim() : ''
const systemPath = (value: string): boolean => path.isAbsolute(value) && !value.startsWith('\\\\')
const gameId = (value: string): boolean => /^[a-z0-9._-]{1,180}$/i.test(value)

function contained(root: string, file: string): boolean {
  const relative = path.relative(root, file)
  return !!relative && !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep)
}

function entry(provider: LauncherProvider, id: string, name: string, type: InstalledTarget['type'], value: string): CatalogItem {
  return { provider, id: provider + ':' + id.toLowerCase(), name: name.slice(0, 140), launch: { type, value } }
}

async function manifests(directory: string, pattern: RegExp): Promise<string[]> {
  if (!systemPath(directory)) return []
  try {
    return (await fs.readdir(directory, { withFileTypes: true })).filter(file => file.isFile() && pattern.test(file.name))
      .slice(0, 2000).map(file => path.join(directory, file.name))
  } catch { return [] }
}

async function readManifests(files: string[], parse: (file: string) => Promise<CatalogItem | undefined>): Promise<CatalogItem[]> {
  const result: CatalogItem[] = []
  for (let offset = 0; offset < files.length; offset += 24) {
    const batch = await Promise.all(files.slice(offset, offset + 24).map(parse))
    for (const item of batch) if (item) result.push(item)
  }
  return result
}

export async function steamGames(roots: string[]): Promise<CatalogItem[]> {
  const libraries = new Map<string, string>()
  const add = (root: string): void => {
    if (systemPath(root)) libraries.set(path.normalize(root).toLowerCase(), root)
  }
  for (const root of roots.filter(systemPath)) {
    add(root)
    const file = parseKeyValues(await readText(path.join(root, 'steamapps', 'libraryfolders.vdf')))
    for (const [key, value] of Object.entries(toRecord(file.libraryfolders))) {
      if (/^\d+$/.test(key)) add(typeof value === 'string' ? value : str(toRecord(value).path))
    }
  }
  const files = await Promise.all([...libraries.values()].slice(0, 40).map(root => manifests(path.join(root, 'steamapps'), /^appmanifest_\d+\.acf$/i)))
  return readManifests(files.flat().slice(0, 4000), async file => {
    const meta = toRecord(parseKeyValues(await readText(file)).appstate)
    const id = str(meta.appid)
    const name = str(meta.name)
    const folder = str(meta.installdir)
    const status = Number(str(meta.stateflags))
    if (!/^\d{1,12}$/.test(id) || path.basename(file).toLowerCase() !== 'appmanifest_' + id + '.acf' ||
      id === '228980' || !name || !folder || /^(Steamworks Common Redistributables|Steam Linux Runtime|Proton\b)/i.test(name) ||
      (status && !(status & 4))) return
    const common = path.join(path.dirname(file), 'common')
    const installed = path.resolve(common, folder)
    if (contained(common, installed) && await canRead(installed, true)) return entry('steam', id, name, 'uri', 'steam://rungameid/' + id)
  })
}

export async function epicGames(directory: string): Promise<CatalogItem[]> {
  const files = await manifests(directory, /\.item$/i)
  return readManifests(files, async file => {
    let meta: Record<string, unknown>
    try { meta = toRecord(JSON.parse(await readText(file))) } catch { return }
    const id = str(meta.AppName)
    const name = str(meta.DisplayName)
    const installed = str(meta.InstallLocation)
    const namespace = str(meta.CatalogNamespace)
    const catalog = str(meta.CatalogItemId)
    const base = str(meta.MainGameAppName)
    const categories = Array.isArray(meta.AppCategories) ? meta.AppCategories : []
    if (!gameId(id) || !name || !str(meta.LaunchExecutable) || !systemPath(installed) ||
      meta.bIsIncompleteInstall === true || meta.bIsApplication === false || (base && base.toLowerCase() !== id.toLowerCase()) ||
      categories.some(value => typeof value === 'string' && /^(addons?|dlc|plugins?|engines?)$/i.test(value)) ||
      !await canRead(installed, true)) return
    const key = gameId(namespace) && gameId(catalog) ? [namespace, catalog, id].join(':') : id
    return entry('epic', id, name, 'uri', 'com.epicgames.launcher://apps/' + encodeURIComponent(key) + '?action=launch&silent=true')
  })
}

// EGL v2 appends snapshots to a journal. Only the last state of each installation counts.
export async function epicPreviewGames(root: string): Promise<CatalogItem[]> {
  if (!systemPath(root)) return []
  const journal = await readText(path.join(root, 'installations.jsonl'))
  if (!journal) return []
  const latest = new Map<string, Record<string, unknown>>()
  for (const line of journal.split('\n')) {
    try {
      const record = toRecord(JSON.parse(line))
      const key = str(record.installationId)
      if (gameId(key)) latest.set(key, record)
    } catch { /* The launcher may be in the middle of writing the last line. */ }
  }
  let items: Record<string, unknown> = {}
  try {
    items = toRecord(JSON.parse(await readText(path.join(root, 'cache', 'prod', 'catalog-cache.json'))).items)
  } catch { /* Offline installs can use the folder name. */ }
  const games: CatalogItem[] = []
  for (const meta of [...latest.values()].slice(-2000)) {
    const id = str(meta.artifactId), namespace = str(meta.namespace), item = str(meta.itemId)
    const dir = str(meta.dir)
    if (meta.complete !== true || meta.deleted || meta.platform !== 'Windows' || !str(meta.launchExecutable) ||
        ![id, namespace, item].every(gameId) || !systemPath(dir) || !await canRead(dir, true)) continue
    const title = str(toRecord(toRecord(items[item]).item).title) || str(meta.displayName) || path.basename(dir)
    const key = encodeURIComponent([namespace, item, id].join(':'))
    games.push(entry('epic', id, title, 'uri', 'com.epicgames.launcher://apps/' + key + '?action=launch&silent=true'))
  }
  return games
}

export async function ubisoftGames(records: unknown[]): Promise<CatalogItem[]> {
  const games: CatalogItem[] = []
  for (const raw of records.slice(0, 1500)) {
    const row = toRecord(raw)
    const id = str(row.Id), dir = str(row.Path)
    if (!/^\d{1,12}$/.test(id) || !systemPath(dir) || !await canRead(dir, true)) continue
    const name = str(row.Name) || path.basename(dir)
    if (name) games.push(entry('ubisoft', id, name, 'uri', 'uplay://launch/' + id))
  }
  return games
}

// Keep store clients reachable even when they expose no installed game manifest.
export function gameClients(records: unknown[]): CatalogItem[] {
  return startApps(records).filter(item =>
    /^(?:Epic Games Launcher|Ubisoft Connect|Uplay|EA(?: app| Desktop)?|Battle\.net|Blizzard Battle\.net|Rockstar Games Launcher|Riot Client|GOG Galaxy|Xbox|Amazon Games|Heroic Games Launcher|Steam)$/i.test(item.name)
  ).map(item => entry('clients', item.launch.value, item.name, 'start', item.launch.value))
}

export async function gogGames(records: unknown[]): Promise<CatalogItem[]> {
  const result: CatalogItem[] = []
  for (const raw of records.slice(0, 1500)) {
    const record = toRecord(raw)
    const id = str(record.Id)
    const name = str(record.Name)
    const root = str(record.Path)
    const target = str(record.Exe).replace(/^"|"$/g, '')
    if (!/^\d{1,20}$/.test(id) || !name || str(record.DependsOn) || !systemPath(root) || !/\.exe$/i.test(target)) continue
    const exe = path.resolve(root, target)
    if (contained(root, exe) && await canRead(exe)) result.push(entry('gog', id, name, 'exe', exe))
  }
  return result
}

export function startApps(records: unknown[]): CatalogItem[] {
  return records.slice(0, 2400).flatMap(raw => {
    const row = toRecord(raw)
    const id = str(row.AppID)
    const name = str(row.Name)
    if (!id || id.length > 260 || !name || /[\x00-\x1f"<>|]/.test(id) || id.includes('/')) return []
    return [entry('windows', id, name, 'start', id)]
  })
}
