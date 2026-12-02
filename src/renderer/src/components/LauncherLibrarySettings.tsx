import { useState } from 'react'
import { type CustomShortcut, type LauncherKind, type ShortcutKind } from '../../../shared/desktop-launcher'
import { api, isDesktop } from '../lib/api'
import { shortcutError, type LauncherConfig } from '../lib/launcherLibrary'
import { confirmAction } from '../lib/confirmation'
import { uid } from '../lib/util'
import { Button, Segmented, SourceSelect, Toggle } from './ui'
import { Icon } from './Icon'

const kinds: { value: ShortcutKind; label: string }[] = [
  { value: 'exe', label: 'Program (.exe)' },
  { value: 'shortcut', label: 'Windows shortcut' },
  { value: 'folder', label: 'Folder' },
  { value: 'web', label: 'Website' }
]

const newEntry = (): CustomShortcut => ({ id: 'manual:' + uid(), name: '', kind: 'exe', target: '', category: '' })

export function LauncherLibrarySettings({ kind, config, set, patch, hideLayout }: {
  kind: LauncherKind; config: LauncherConfig; set: (key: string, value: unknown) => void
  patch: (recipe: (config: LauncherConfig) => void) => void
  hideLayout?:boolean
}): JSX.Element {
  const games = kind === 'games'
  const [draft, setDraft] = useState<CustomShortcut | null>(null)
  const [browsing, setBrowsing] = useState(false)
  const [error, setError] = useState('')
  const items = config.shortcuts ?? []
  function edit(patch: Partial<CustomShortcut>): void {
    setDraft(old => old && { ...old, ...patch })
    setError('')
  }
  async function browse(): Promise<void> {
    if (!draft || draft.kind === 'web' || browsing) return
    const field = draft.kind
    setBrowsing(true)
    try {
      const target = await api.launcherFiles.pick(field)
      if (!target) return
      const name = target.split(/[\\/]/).filter(Boolean).at(-1)?.replace(/\.(exe|lnk|url)$/i, '') ?? ''
      setDraft(old => old?.id === draft.id && old.kind === field ? { ...old, target, name: old.name || name } : old)
      setError('')
    } catch {
      setError('Could not open the file picker.')
    } finally {
      setBrowsing(false)
    }
  }
  function save(): void {
    if (!draft) return
    const entry = { ...draft, name: draft.name.trim(), category: draft.category.trim(), target: draft.target.trim(),
      args: draft.kind === 'exe' ? draft.args?.filter(arg => arg.length) : undefined }
    const problem = shortcutError(entry)
    if (problem) { setError(problem); return }
    const key = (item: CustomShortcut): string => JSON.stringify([item.kind, item.kind === 'web' ? item.target : item.target.toLowerCase(), item.args ?? []])
    if (items.some(item => item.id !== entry.id && key(item) === key(entry))) {
      setError('This shortcut is already in the launcher.')
      return
    }
    patch(current => {
      const list = current.shortcuts ?? []
      current.shortcuts = list.some(item => item.id === entry.id) ? list.map(item => item.id === entry.id ? entry : item) : [...list, entry]
    })
    setDraft(null)
  }
  return <section className="launcher-library-settings" aria-label={games ? 'Game launcher settings' : 'App launcher settings'}>
    <div className="launcher-settings-modes">
      <label className="row between gap-sm">
        {games ? 'Find installed games' : 'Include Windows Start menu apps'}
        <Toggle checked={config.detect !== false} onChange={value => set('detect', value)} />
      </label>
      {!hideLayout && <div className="launcher-setting-field">
        <span>Layout</span>
        <Segmented small value={config.launcherView ?? (games ? 'grid' : 'list')} onChange={value => set('launcherView', value)}
          options={[{ value: 'grid', label: 'Grid' }, { value: 'list', label: 'List' }]} />
      </div>}
      <div className="launcher-setting-field">
        <span>Open on</span>
        <SourceSelect label="Launcher starting view" value={config.startTab ?? 'library'} onChange={value => set('startTab', value)}
          options={[{ value: 'library', label: 'Library' }, { value: 'favorites', label: 'Favourites' }, { value: 'recent', label: 'Recent' }]} />
      </div>
    </div>
    <div className="row between wrap gap-sm">
      <strong>{games ? 'Custom games' : 'Custom shortcuts'}</strong>
      <Button small icon="plus" disabled={!!draft || items.length >= 100} onClick={() => { setDraft(newEntry()); setError('') }}>
        {games ? 'Add a game' : 'Add a shortcut'}
      </Button>
    </div>
    {draft && <form className="launcher-custom-form" onSubmit={event => { event.preventDefault(); save() }}>
      <label>Name<input className="input input-sm" autoFocus maxLength={80} value={draft.name} onChange={event => edit({ name: event.target.value })} /></label>
      <div className="launcher-setting-field"><span>Type</span>
        <SourceSelect label="Shortcut type" value={draft.kind} options={games ? kinds.slice(0, 2) : kinds}
          onChange={value => edit({ kind: value as ShortcutKind, target: '', args: undefined })} />
      </div>
      <label>Category<input className="input input-sm" maxLength={60} value={draft.category}
        placeholder={games ? 'e.g. Co-op' : 'e.g. Work'} onChange={event => edit({ category: event.target.value })} /></label>
      <div className="launcher-target">
        <label>{draft.kind === 'web' ? 'Web address' : 'Path'}<input className="input input-sm" maxLength={2000} value={draft.target}
          spellCheck={false} onChange={event => edit({ target: event.target.value })} /></label>
        {draft.kind !== 'web' && <Button disabled={!isDesktop || browsing} small onClick={() => void browse()}>Browse…</Button>}
      </div>
      {draft.kind === 'exe' && <details className="launcher-arguments"><summary>Launch arguments</summary>
        <label>One argument per line<textarea className="input input-sm" rows={3} value={draft.args?.join('\n') ?? ''}
          onChange={event => edit({ args: event.target.value.split('\n') })} /></label>
      </details>}
      {error && <p role="alert" className="danger small">{error}</p>}
      <div className="launcher-form-actions row gap-sm">
        <Button type="submit" small kind="primary">Save shortcut</Button>
        <Button small onClick={() => { setDraft(null); setError('') }}>Cancel</Button>
      </div>
    </form>}
    {items.length > 0 && <div className="launcher-settings-items">{items.map(item => <div key={item.id} className="row gap-sm">
      <span className="grow min0"><strong className="d-block ellipsis">{item.name}</strong><small className="d-block ellipsis">{item.target}</small></span>
      <button type="button" className="icon-btn" aria-label={'Edit ' + item.name}
        onClick={() => { setDraft(item); setError('') }}><Icon name="edit" size={15} /></button>
      <button type="button" className="icon-btn" aria-label={'Remove ' + item.name} onClick={() => confirmAction({
        title: 'Remove this shortcut?',
        message: 'Remove "' + item.name + '" from this launcher.',
        action: 'Remove shortcut',
        confirm: () => {
          if (draft?.id === item.id) setDraft(null)
          patch(current => {
            current.shortcuts = current.shortcuts?.filter(value => value.id !== item.id)
            current.favoriteIds = current.favoriteIds?.filter(id => id !== item.id)
            current.hiddenIds = current.hiddenIds?.filter(id => id !== item.id)
            if (current.launchStats) delete current.launchStats[item.id]
          })
        }
      })}><Icon name="trash" size={15} /></button>
    </div>)}</div>}
  </section>
}
