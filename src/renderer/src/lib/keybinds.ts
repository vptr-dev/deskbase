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

export function chord(e: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'key'>): string {
  const key = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key
  return [e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : '',
    key].filter(Boolean).join(' ')
}

export function bindingConflict(settings: Settings, id: AppCommand, key: string, recordingPrefix = false): string | undefined {
  if (!key) return
  const owner = commandIds.find(other => {
    const current = binding(settings, other)
    return other !== id && current && (current === key || !recordingPrefix && (current.startsWith(key + ', ') || key.startsWith(current + ', ')))
  })
  if (owner) return 'Already assigned to ' + appCommands[owner][0] + '.'
  if (!recordingPrefix && (key === binding(settings, id) || key === appCommands[id][1])) return
  const pieces = key.split(', ')
  const [first, second] = pieces
  const reserved = /^(Ctrl (Alt )?[1-9]|Ctrl (Shift )?[ZYCXVADFR]|Ctrl (Enter|0|PageDown|PageUp)|Ctrl Alt [PR]|Alt Shift R)$/
  const quickAdd = (settings.quickAddKey || 'CommandOrControl+Shift+Space').replace('CommandOrControl', 'Ctrl').replaceAll('+', ' ')
  if (reserved.test(first) || first === quickAdd) return recordingPrefix || second ? 'The first shortcut is already in use.' : 'This shortcut is already in use.'
  const modified = /^(Ctrl (Alt )?(Shift )?|Alt (Shift )?)([A-Z0-9,./;\\[\]'-]|Arrow(Left|Right|Up|Down)|Space|Home|End|Page(Up|Down)|F\d{1,2})$/
  if (pieces.length > 2 || !(modified.test(first) || /^F[34789]$/.test(first))) return 'Start with Ctrl or Alt plus a key, or a free function key.'
  if (second && !(modified.test(second) || /^[A-Z0-9]$/.test(second) || /^F[34789]$/.test(second))) return 'Use a letter, number or shortcut as the second key.'
}
