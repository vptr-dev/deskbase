import { create } from 'zustand'
import { api } from './api'
import type { CustomShortcut, InstalledEntry, LauncherKind } from '../../../shared/desktop-launcher'

export type LauncherHistory = Record<string, { last: number; count: number }>
export type LauncherConfig = {
  detect?: boolean
  favoriteIds?: string[]
  hiddenIds?: string[]
  launchStats?: LauncherHistory
  shortcuts?: CustomShortcut[]
  launcherView?: 'grid' | 'list' | 'dock'
  launcherDockCount?: number
  startTab?: 'library' | 'favorites' | 'recent'
  categories?: string[]
  defaultCategory?: string
  startCategory?: string
  launcherSort?: 'name' | 'favorites' | 'used'
  launcherLabels?: boolean
  launcherDetails?: boolean
}

export function launcherCategories(config: LauncherConfig, items: { category?: string }[]): string[] {
  const saved = Array.isArray(config.categories) ? config.categories : []
  return [...new Set([...saved, ...items.map(item=>item.category)].flatMap(name=>typeof name==='string' && name.trim() ? [name.trim()] : []))]
}

type Catalog = { entries: InstalledEntry[]; loading: boolean; failed: boolean; checkedAt: number }
const empty: Catalog = { entries: [], loading: false, failed: false, checkedAt: 0 }
export const useLauncherCatalog = create<Record<LauncherKind, Catalog>>(() => ({ games: empty, apps: empty }))

export async function refreshLauncher(kind: LauncherKind, force = false): Promise<void> {
  const old = useLauncherCatalog.getState()[kind]
  if (old.loading || (!force && Date.now() - old.checkedAt < 120_000)) return
  useLauncherCatalog.setState({ [kind]: { ...old, loading: true, failed: false } })
  try {
    const entries = await api.desktopLaunchers.catalog(kind, force)
    useLauncherCatalog.setState({ [kind]: { entries, loading: false, failed: false, checkedAt: Date.now() } })
  } catch {
    useLauncherCatalog.setState({ [kind]: { ...old, loading: false, failed: true, checkedAt: Date.now() } })
  }
}

export function shortcutError(item: Pick<CustomShortcut, 'name' | 'kind' | 'target' | 'args'>): string {
  if (!item.name.trim()) return 'Enter a name.'
  if (item.target.length > 2000 || /[\x00-\x1f]/.test(item.target)) return 'Enter a valid target.'
  if (item.kind === 'web') {
    try {
      if (['https:', 'http:'].includes(new URL(item.target).protocol)) return ''
    } catch { /* Invalid or incomplete address. */ }
    return 'Enter a full web address beginning with https:// or http://.'
  }
  if (!/^[a-z]:[\\/]/i.test(item.target)) return 'Choose a local Windows path.'
  if (item.kind === 'exe' && !/\.exe$/i.test(item.target)) return 'Choose a Windows executable (.exe).'
  if (item.kind === 'shortcut' && !/\.(lnk|url)$/i.test(item.target)) return 'Choose a Windows shortcut (.lnk or .url).'
  if (item.kind === 'exe' && (item.args ?? []).some(arg => arg.length > 500 || arg.includes('\0'))) return 'Keep individual arguments under 500 characters.'
  if (item.kind === 'exe' && (item.args?.length ?? 0) > 24) return 'Use up to 24 arguments.'
  return ''
}
