import type { Settings } from '../types'

export const appCommands = {
  search: ['Search and commands', 'Ctrl K', 'Workspace'],
  newPage: ['New page', 'Ctrl N', 'Workspace'],
  save: ['Save workspace', 'Ctrl S', 'Workspace'],
  fullscreen: ['Toggle full screen', 'F11', 'Workspace'],
  sidebar: ['Toggle sidebar', 'Ctrl \\', 'Workspace'],
  settings: ['Settings', 'Ctrl ,', 'Workspace'],
  assistant: ['Assistant', 'Ctrl J', 'Workspace'],
  keybinds: ['Keybinds', 'Ctrl /', 'Workspace'],
  appearance: ['Open Appearance', '', 'Workspace'],
  theme: ['Toggle dark mode', '', 'Workspace'],
  values: ['Values and rules', '', 'Workspace'],
  newTab: ['New tab', 'Ctrl T', 'Tabs and splits'],
  closeTab: ['Close tab', 'Ctrl W', 'Tabs and splits'],
  reopen: ['Reopen closed tab', 'Ctrl Shift T', 'Tabs and splits'],
  next: ['Next tab', 'Ctrl Tab', 'Tabs and splits'],
  previous: ['Previous tab', 'Ctrl Shift Tab', 'Tabs and splits'],
  back: ['Back', 'Ctrl [', 'Tabs and splits'],
  forward: ['Forward', 'Ctrl ]', 'Tabs and splits'],
  desktop: ['Open Desktop', 'Ctrl Shift D', 'Desktop panels'],
  panels: ['Toggle desktop panels', 'Ctrl Shift M', 'Desktop panels']
} as const
export type AppCommand = keyof typeof appCommands
export const commandIds = Object.keys(appCommands) as AppCommand[]

export function binding(settings: Settings, id: AppCommand): string {
  return settings.shortcuts?.[id] ?? (id === 'search' && settings.searchKey ? 'Ctrl ' + settings.searchKey.toUpperCase() : appCommands[id][1])
}

export const modifierKeys = ['Control','Alt','Shift','Meta']
const keyNames: Record<string,string> = {
  Space:'Space', Comma:',', Period:'.', Slash:'/', Backslash:'\\', BracketLeft:'[', BracketRight:']',
  Semicolon:';', Quote:"'", Minus:'-', Equal:'=', Backquote:'`'
}
export function mainKey(e: Pick<KeyboardEvent,'code'|'key'>): string {
  if (/^(?:Key[A-Z]|Digit[0-9])$/.test(e.code)) return e.code.slice(-1)
  return keyNames[e.code] ?? (e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key)
}
export function chord(e: Pick<KeyboardEvent,'ctrlKey'|'metaKey'|'altKey'|'shiftKey'|'key'|'code'>, held?: Iterable<string>): string {
  const keys = held ? [...held].sort() : modifierKeys.includes(e.key) ? [] : [mainKey(e)]
  return [e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : '', ...keys].filter(Boolean).join(' ')
}

export function conflictingShortcuts(settings: Settings, id: AppCommand, key: string): AppCommand[] {
  if (!key) return []
  return commandIds.filter(other => {
    const current = binding(settings, other)
    if (id === other || !current) return false
    if (current === key || current.startsWith(key + ', ') || key.startsWith(current + ', ')) return true
    if (current.includes(', ') || key.includes(', ')) return false
    const a = current.split(' ')
    const b = key.split(' ')
    const mods = (list: string[]) => list.filter(k => ['Ctrl','Alt','Shift'].includes(k)).join(' ')
    return mods(a) === mods(b) && (a.every(k => b.includes(k)) || b.every(k => a.includes(k)))
  })
}

export function bindingConflict(settings: Settings, id: AppCommand, key: string): string | undefined {
  if (!key || key === binding(settings, id) || key === appCommands[id][1]) return
  const reserved = /^(Ctrl (Alt )?[0-9]|Ctrl (Shift )?[ZYCXVADFR]|Ctrl (Enter|PageDown|PageUp)|Ctrl Alt (?:[PR]|Enter|Arrow(Left|Right|Up|Down))|Alt Arrow(Left|Right)|Alt F4|Alt Shift R|F6)$/
  const quickAdd = (settings.quickAddKey || 'CommandOrControl+Shift+Space').replace('CommandOrControl', 'Ctrl').replaceAll('+', ' ')
  const tokens = key.split(' ')
  const keys = tokens.filter(part => !['Ctrl','Alt','Shift'].includes(part))
  const supported = /^(?:[A-Z0-9,./;\\\[\]'=`-]|Arrow(?:Left|Right|Up|Down)|Space|Tab|Enter|Insert|Home|End|Page(?:Up|Down)|F(?:[1-9]|1[0-2]))$/
  if (tokens.length > 3 || !keys.length || !keys.every(part => supported.test(part)) ||
      tokens.length === 1 && !/^F\d{1,2}$/.test(key)) return 'Press up to three keys together. Include a modifier or use two regular keys.'
  const modifiers = tokens.filter(part => ['Ctrl','Alt','Shift'].includes(part))
  if (keys.some(part => {
    const single = [...modifiers, part].join(' ')
    return reserved.test(single) || settings.quickAddHotkey && single === quickAdd
  })) return 'This shortcut is reserved by Deskbase or Windows.'
}
