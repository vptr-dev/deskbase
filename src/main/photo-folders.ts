import fs from 'node:fs'
import { promises as files } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { dialog, ipcMain, nativeImage, type BrowserWindow } from 'electron'
import { dataDir } from './storage'
import { lockedData, readStored, writeStored } from './vault'
import type { PhotoFile, PhotoFolder } from '../shared/desktop-media'

const imageName = (name: string): boolean => /\.(avif|bmp|gif|heic|jpe?g|png|tiff?|webp)$/i.test(name)

export function registerPhotoFolders(win: () => BrowserWindow | null): void {
  const directory = (): string => path.join(dataDir(), 'photo-folders.json')
  const grants = (): Record<string, string> => {
    try {
      const saved = JSON.parse(readStored(dataDir(), directory()))
      return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
    } catch { return {} }
  }
  const resolve = async (id: unknown): Promise<string | undefined> => {
    if (typeof id !== 'string' || !/^[\da-f-]{36}$/.test(id) || lockedData(dataDir())) return
    const folder = grants()[id]
    if (typeof folder === 'string' && path.isAbsolute(folder) && await files.realpath(folder).catch(() => null) === folder) return folder
  }
  ipcMain.handle('photo-folders:pick', async (): Promise<PhotoFolder | null> => {
    const window = win()
    if (!window || lockedData(dataDir())) return null
    const choice = await dialog.showOpenDialog(window, { title: 'Choose a photo folder', properties: ['openDirectory'] })
    if (choice.canceled || !choice.filePaths[0]) return null
    const folder = await files.realpath(choice.filePaths[0])
    const saved = grants()
    const id = Object.keys(saved).find(key => saved[key] === folder) ?? randomUUID()
    saved[id] = folder
    fs.mkdirSync(dataDir(), { recursive: true })
    writeStored(dataDir(), directory(), JSON.stringify(saved))
    return { id, name: path.basename(folder) || folder }
  })
  ipcMain.handle('photo-folders:list', async (_event, id: string): Promise<PhotoFile[]> => {
    const folder = await resolve(id)
    if (!folder) return []
    const entries = await files.readdir(folder, { withFileTypes: true }).catch(() => [])
    return entries.filter(entry => entry.isFile() && imageName(entry.name)).map(entry => ({ folder: id, name: entry.name }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).slice(0, 3000)
  })
  ipcMain.handle('photo-folders:read', async (_event, image: PhotoFile): Promise<string | null> => {
    const folder = await resolve(image?.folder)
    const name = image?.name
    if (!folder || typeof name !== 'string' || /[:/\\]/.test(name) || name !== path.basename(name) || !imageName(name)) return null
    try {
      const file = path.join(folder, name)
      const stat = await files.lstat(file)
      if (!stat.isFile() || stat.size > 50_000_000 || await files.realpath(file) !== file) return null
      const thumbnail = await nativeImage.createThumbnailFromPath(file, { width: 1100, height: 900 })
      return thumbnail.isEmpty() ? null : thumbnail.toDataURL()
    } catch { return null }
  })
}
