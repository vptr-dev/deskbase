export type LauncherKind = 'games' | 'apps'
export type LauncherProvider = 'steam' | 'epic' | 'gog' | 'ubisoft' | 'clients' | 'windows'
export type ShortcutKind = 'exe' | 'shortcut' | 'folder' | 'web'
export type LauncherPickMode = 'file' | Exclude<ShortcutKind, 'web'>

export interface InstalledEntry {
  id: string
  name: string
  provider: LauncherProvider
}

export interface CustomShortcut {
  id: string
  name: string
  kind: ShortcutKind
  target: string
  category: string
  args?: string[]
}

export type LaunchRequest =
  | { kind: LauncherKind; id: string }
  | { shortcut: Pick<CustomShortcut, 'kind' | 'target' | 'args'> }

export function isDesktopLauncher(type: string): boolean {
  return type === 'game-launcher' || type === 'app-launcher'
}

export const providerNames: Record<LauncherProvider, string> = {
  steam: 'Steam', epic: 'Epic Games', gog: 'GOG', ubisoft: 'Ubisoft Connect', clients: 'Launchers', windows: 'Start menu'
}
