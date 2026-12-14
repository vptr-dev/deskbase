import { useId, useState } from 'react'
import { type CustomShortcut, type LauncherKind, type ShortcutKind } from '../../../shared/desktop-launcher'
import { api, isDesktop } from '../lib/api'
import { launcherCategories, shortcutError, type LauncherConfig } from '../lib/launcherLibrary'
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

type CategoryConfig = LauncherConfig & {items?:{category?:string}[]}

export function LauncherCategoriesFields({ config, items, patch, field }: {
  config:CategoryConfig; items:{category?:string}[]; patch:(recipe:(config:CategoryConfig)=>void)=>void; field:'items'|'shortcuts'
}): JSX.Element {
  const [name,setName] = useState('')
  const categories = launcherCategories(config,items)
  const next = name.trim()
  const valid = !!next && categories.length < 100 && !categories.some(category=>category.toLowerCase()===next.toLowerCase())
  const add = ():void=>{
    if (!valid) return
    patch(current=>{current.categories=[...categories,next]})
    setName('')
  }
  const remove = (name:string):void=>patch(current=>{
    current.categories=categories.filter(category=>category!==name)
    if (current.defaultCategory===name) delete current.defaultCategory
    if (current.startCategory===name) delete current.startCategory
    for (const item of current[field] ?? []) if (item.category?.trim()===name) item.category=''
  })
  return <details className="launcher-arguments">
    <summary>Categories and defaults</summary>
    <div className="launcher-categories-settings">
      <div className="row gap-sm"><input className="input grow" aria-label="New category" placeholder="New category" maxLength={60}
        value={name} onChange={event=>setName(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();add()}}}/>
        <Button small icon="plus" disabled={!valid} onClick={add}>Add category</Button></div>
      {!!categories.length && <ul className="launcher-categories-list">{categories.map(category=><li key={category} className="row between gap-sm">
        <span>{category}</span><Button small kind="ghost" icon="x" title={`Remove ${category} category`} onClick={()=>remove(category)}/>
      </li>)}</ul>}
      <label>Default category for new shortcuts<select className="input" value={config.defaultCategory ?? ''} onChange={event=>{
        const value=event.target.value
        patch(current=>{current.defaultCategory=value})
      }}><option value="">None</option>{categories.map(category=><option key={category}>{category}</option>)}</select></label>
      <label>{field==='items'?'Open this folder by default':'Show this category by default'}<select className="input" value={config.startCategory ?? ''} onChange={event=>{
        const value=event.target.value
        patch(current=>{current.startCategory=value})
      }}><option value="">{field==='items'?'All folders closed':'All categories'}</option>{categories.map(category=><option key={category}>{category}</option>)}</select></label>
    </div>
  </details>
}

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
  const categories = launcherCategories(config,items)
  const categoryList = useId()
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
        {games ? 'Find installed games and launchers' : 'Include Windows Start menu apps'}
        <Toggle checked={config.detect !== false} onChange={value => set('detect', value)} />
      </label>
      {!hideLayout && <div className="launcher-setting-field">
        <span>Layout</span>
        <Segmented small value={config.launcherView ?? (games ? 'grid' : 'list')} onChange={value => set('launcherView', value)}
          options={[{ value: 'grid', label: 'Grid' }, { value: 'list', label: 'List' }, { value: 'dock', label: 'Favourites dock' }]} />
      </div>}
      <div className="launcher-setting-field">
        <span>Open on</span>
        <SourceSelect label="Launcher starting view" value={config.startTab ?? 'library'} onChange={value => set('startTab', value)}
          options={[{ value: 'library', label: 'Library' }, { value: 'favorites', label: 'Favourites' }, { value: 'recent', label: 'Recent' }]} />
      </div>
    </div>
    <LauncherCategoriesFields config={config} items={items} patch={patch} field="shortcuts"/>
    <details className="launcher-arguments"><summary>Display and sorting</summary>
      <div className="launcher-categories-settings">
        <label>Sort entries<select className="input" value={config.launcherSort ?? 'favorites'} onChange={event=>set('launcherSort',event.target.value)}>
          <option value="favorites">Favourites first</option><option value="name">Name</option><option value="used">Most used</option>
        </select></label>
        <label className="list-option"><input type="checkbox" checked={config.launcherDetails!==false} onChange={event=>set('launcherDetails',event.target.checked)}/> Show category or platform on entries</label>
        <label className="list-option"><input type="checkbox" checked={config.launcherLabels!==false} onChange={event=>set('launcherLabels',event.target.checked)}/> Show shortcut names</label>
      </div>
    </details>
    <div className="row between wrap gap-sm">
      <strong>{games ? 'Custom games' : 'Custom shortcuts'}</strong>
      <Button small icon="plus" disabled={!!draft || items.length >= 100} onClick={() => { setDraft({...newEntry(),category:config.defaultCategory ?? ''}); setError('') }}>
        {games ? 'Add a game' : 'Add a shortcut'}
      </Button>
    </div>
    {draft && <form className="launcher-custom-form" onSubmit={event => { event.preventDefault(); save() }}>
      <label>Name<input className="input input-sm" autoFocus maxLength={80} value={draft.name} onChange={event => edit({ name: event.target.value })} /></label>
      <div className="launcher-setting-field"><span>Type</span>
        <SourceSelect label="Shortcut type" value={draft.kind} options={games ? kinds.slice(0, 2) : kinds}
          onChange={value => edit({ kind: value as ShortcutKind, target: '', args: undefined })} />
      </div>
      <label>Category<input className="input input-sm" list={categoryList} maxLength={60} value={draft.category}
        placeholder={games ? 'e.g. Co-op' : 'e.g. Work'} onChange={event => edit({ category: event.target.value })} /></label>
      <datalist id={categoryList}>{categories.map(category=><option key={category}>{category}</option>)}</datalist>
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
