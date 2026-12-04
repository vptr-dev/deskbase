import type { Settings } from '../types'

export const appCommands = {
  search: ['Search and commands', 'Ctrl K', 'Workspace'],
  newPage: ['New page', 'Ctrl N', 'Workspace'],
  save: ['Save workspace', 'Ctrl S', 'Workspace'],
  sidebar: ['Toggle sidebar', 'Ctrl \\', 'Workspace'],
  settings: ['Settings', 'Ctrl ,', 'Workspace'],
  assistant: ['Assistant', 'Ctrl J', 'Workspace'],
  keybinds: ['Keybinds', 'Ctrl /', 'Workspace'],
  appearance: ['Open Appearance', 'Ctrl Shift A', 'Workspace'],
  theme: ['Toggle dark mode', 'Ctrl Shift L', 'Workspace'],
  values: ['Values and rules', 'Ctrl Shift G', 'Workspace'],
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

export function chord(e: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'key'>): string {
  return [e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : '',
    e.key.length === 1 ? e.key.toUpperCase() : e.key].filter(Boolean).join(' ')
}

export function bindingConflict(settings: Settings, id: AppCommand, key: string): string | undefined {
  const owner = commandIds.find(other => other !== id && binding(settings, other) === key)
  if (owner) return 'Already assigned to ' + appCommands[owner][0] + '.'
  if (key === binding(settings, id) || key === appCommands[id][1]) return
  if (/^(Ctrl (Alt )?[1-9]|Ctrl (Shift )?[ZYCXVADFR]|Ctrl (Enter|0|PageDown|PageUp)|Ctrl Alt [PR]|Alt Shift R)$/.test(key) ||
      key === (settings.quickAddKey || 'CommandOrControl+Shift+Space').replace('CommandOrControl','Ctrl').replaceAll('+',' ')) return 'This shortcut is already in use.'
  if (!/^(Ctrl (Alt )?(Shift )?|Alt (Shift )?)[A-Z0-9,./;\\[\]'-]$/.test(key) && !/^F([34789])$/.test(key)) return 'Use Ctrl or Alt with a letter, or a free function key.'
}
