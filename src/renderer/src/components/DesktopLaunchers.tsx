import { useEffect, useRef, useState } from 'react'
import { providerNames, type CustomShortcut, type InstalledEntry, type LauncherKind } from '../../../shared/desktop-launcher'
import { api } from '../lib/api'
import { launcherCategories, refreshLauncher, useLauncherCatalog, type LauncherConfig } from '../lib/launcherLibrary'
import { useDoc, SourceSelect } from './ui'
import { Icon } from './Icon'

type LauncherItem = { id: string; name: string; detail: string; icon: string; shortcut?: CustomShortcut }
type Tab = 'library' | 'favorites' | 'recent' | 'hidden'

const providers: Record<InstalledEntry['provider'], string> = { steam: 'gamepad-2', epic: 'gamepad-2', gog: 'gamepad-2', ubisoft: 'gamepad-2', clients: 'app-window', windows: 'app-window' }
const manualIcons: Record<CustomShortcut['kind'], string> = { exe: 'app-window', shortcut: 'link', folder: 'folder', web: 'globe' }

export function DesktopLauncher({ kind, config, patchConfig, preview }: {
  kind: LauncherKind; config: LauncherConfig; patchConfig: (recipe: (config: LauncherConfig) => void) => void; preview?: boolean
}): JSX.Element {
  const games = kind === 'games'
  const doc = useDoc()
  const discovered = useLauncherCatalog(state => state[kind])
  const detect = !preview && config.detect !== false
  const [tab, setTab] = useState<Tab | null>(null)
  const currentTab = tab ?? config.startTab ?? 'library'
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(64)
  const [group, setGroup] = useState<string|null>(null)
  const [status, setStatus] = useState('')
  const [showLibrary, setShowLibrary] = useState(false)
  const [opening, setOpening] = useState<string | null>(null)
  const [launched,setLaunched]=useState<string>()
  useEffect(()=>{if(!launched)return;const timer=setTimeout(()=>setLaunched(undefined),290);return()=>clearTimeout(timer)},[launched])
  const busy = useRef(false)

  useEffect(() => {
    if (!detect) return
    void refreshLauncher(kind)
    const win = doc.defaultView ?? window
    const tick = win.setInterval(() => { if (!doc.hidden) void refreshLauncher(kind) }, 120_000)
    return () => win.clearInterval(tick)
  }, [detect, doc, kind])

  const installed: LauncherItem[] = detect ? discovered.entries.map(item => ({
    id: item.id, name: item.name, detail: providerNames[item.provider], icon: providers[item.provider]
  })) : []
  const manual: LauncherItem[] = (config.shortcuts ?? []).map(item => ({
    id: item.id, name: item.name, detail: item.category || 'Custom', icon: games ? 'gamepad-2' : manualIcons[item.kind], shortcut: item
  }))
  const library: LauncherItem[] = [...manual, ...installed]
  if (preview && !library.length) library.push(...(games ? ['Saved game','Co-op game','New game'] : ['Files','Notes','Calendar'])
    .map((name,index)=>({id:'sample-'+index,name,detail:'Shortcuts',icon:games?'gamepad-2':'app-window'})))
  const favorites = new Set(config.favoriteIds ?? [])
  const hidden = new Set(config.hiddenIds ?? [])
  const history = config.launchStats ?? {}
  const groups = [...new Set([...launcherCategories(config,config.shortcuts ?? []),...library.map(item=>item.detail)])]
  const category = group ?? config.startCategory ?? ''
  const term = query.trim().toLocaleLowerCase()
  const visible = library.filter(item => {
    if ((currentTab === 'hidden') !== hidden.has(item.id)) return false
    if (currentTab === 'favorites' && !favorites.has(item.id)) return false
    if (currentTab === 'recent' && !history[item.id]) return false
    if (groups.includes(category) && category !== item.detail) return false
    return !term || (item.name + ' ' + item.detail).toLocaleLowerCase().includes(term)
  }).sort((a, b) => {
    const order = currentTab === 'recent' ? history[b.id].last - history[a.id].last
      : config.launcherSort === 'used' ? (history[b.id]?.count ?? 0) - (history[a.id]?.count ?? 0)
        : config.launcherSort === 'name' ? 0 : Number(favorites.has(b.id)) - Number(favorites.has(a.id))
    return order || a.name.localeCompare(b.name, undefined, { numeric: true })
  })

  function toggle(field: 'favoriteIds' | 'hiddenIds', id: string): void {
    patchConfig(current => {
      const values = current[field] ?? []
      current[field] = values.includes(id) ? values.filter(value => value !== id) : [...values, id].slice(-5000)
    })
  }

  async function open(item: LauncherItem): Promise<void> {
    if (preview || busy.current) return
    busy.current = true
    setOpening(item.id)
    setStatus('')
    const request = item.shortcut ? { shortcut: item.shortcut } : { kind, id: item.id }
    const opened = await api.desktopLaunchers.open(request).catch(() => false)
    busy.current = false
    setOpening(null)
    if (!opened) { setStatus('Could not open ' + item.name + '. Check that it is installed or update its shortcut.'); return }
    setLaunched(item.id)
    const last = Date.now()
    patchConfig(current => {
      if (item.shortcut && !current.shortcuts?.some(shortcut => shortcut.id === item.id)) return
      const stats = current.launchStats ?? (current.launchStats = {})
      stats[item.id] = { last, count: (stats[item.id]?.count ?? 0) + 1 }
    })
  }

  if (config.launcherView==='dock' && !showLibrary) {
    const pinned = library.filter(item=>!hidden.has(item.id) && (favorites.has(item.id) || preview && item.id.startsWith('sample-')))
    const maximum = Math.max(1, Math.min(20, Math.floor(Number(config.launcherDockCount)||8)))
    return <div className="launcher-dock" data-labels={config.launcherLabels!==false}>
      <div className="launcher-dock-items" aria-label="Favourite shortcuts">
        {pinned.slice(0,maximum).map(item=><button key={item.id} type="button"
          aria-label={'Open '+item.name} title={item.name} data-launched={launched===item.id} disabled={opening!==null} onClick={()=>void open(item)}>
          <Icon name={item.icon} size={20}/>
          {config.launcherLabels!==false && <span>{item.name}</span>}
        </button>)}
        {!pinned.length && <span className="muted small">Star shortcuts in the library.</span>}
      </div>
      <button type="button" className="icon-btn" aria-label="Open launcher library" title="Open library" onClick={()=>setShowLibrary(true)}>
        <Icon name="layout-grid" size={17}/>
      </button>
      {status && <span className="desktop-launcher-status small" role="status">{status}</span>}
    </div>
  }
  const empty = detect && discovered.loading ? 'Looking for installed ' + kind + '…'
    : term ? 'No matches.' : currentTab === 'favorites' ? 'Star an item to add it here.'
      : currentTab === 'recent' ? 'Items you open appear here.'
        : currentTab === 'hidden' ? 'No hidden items.'
          : !detect ? 'No custom shortcuts yet.'
            : games ? 'No installed games found.' : 'No apps found.'
  const tabs: { value: Tab; label: string }[] = [
    { value: 'library', label: 'Library' }, { value: 'favorites', label: 'Favourites' }, { value: 'recent', label: 'Recent' }
  ]
  if (hidden.size || tab === 'hidden') tabs.push({ value: 'hidden', label: 'Hidden' })
  return <div className="desktop-launcher">
    <div className="desktop-launcher-tools">
      {config.launcherView==='dock' && <button type="button" className="icon-btn" aria-label="Return to favourites dock" title="Back to dock"
        onClick={()=>setShowLibrary(false)}><Icon name="left" size={15}/></button>}
      <div className="launcher-local-tabs" role="group" aria-label={games ? 'Game library view' : 'App library view'}>
        {tabs.map(({ value, label }) => <button key={value} type="button" className="chip-btn" aria-pressed={currentTab === value}
          onClick={() => { setTab(value); setLimit(64); setStatus('') }}>{label}</button>)}
      </div>
      {detect && <button type="button" className="icon-btn" aria-label="Refresh installed library" title="Refresh installed library"
        disabled={discovered.loading} onClick={() => void refreshLauncher(kind, true)}><Icon name="refresh" size={14} /></button>}
    </div>
    <div className="desktop-launcher-search">
      <input className="input input-sm" type="search" aria-label={'Search ' + kind} placeholder={'Search ' + kind}
        value={query} onChange={event => { setQuery(event.target.value); setLimit(64) }} onKeyDown={event => {
          if (event.key === 'Enter' && visible.length && currentTab !== 'hidden') { event.preventDefault(); void open(visible[0]) }
        }} />
      {(groups.length > 1 || !!category) && <SourceSelect label={games ? 'Game platform or category' : 'App category'} value={groups.includes(category)?category:''} onChange={value => { setGroup(value); setLimit(64) }}
        options={[{ value: '', label: 'All groups' }, ...groups.map(value => ({ value, label: value }))]} />}
    </div>
    {status && <div className="desktop-launcher-status small" role="status">{status}</div>}
    {detect && discovered.failed && <div className="desktop-launcher-status small" role="status">Could not refresh the installed library.</div>}
    <div className={'desktop-launcher-items ' + ((config.launcherView ?? (games ? 'grid' : 'list')) === 'grid' ? 'tiles' : 'rows')} role="list">
      {!visible.length && <p className="small">{empty}</p>}
      {visible.slice(0, limit).map(item => {
        const favorite = favorites.has(item.id)
        const concealed = hidden.has(item.id)
        return <div className="desktop-launcher-entry" key={item.id} role="listitem" data-widget-item={item.name}>
          <button type="button" className="desktop-launcher-open" data-launched={launched===item.id} aria-label={'Open ' + item.name} title={item.name}
            disabled={concealed || opening !== null} data-item-action={games ? 'Launch game' : 'Open shortcut'} onClick={() => void open(item)}>
            <span className="desktop-launcher-icon"><Icon name={item.icon} size={18} /></span>
            {(config.launcherLabels!==false || config.launcherDetails!==false) && <span className="desktop-launcher-label">
              {config.launcherLabels!==false && <strong>{item.name}</strong>}{config.launcherDetails!==false && <small>{item.detail}</small>}
            </span>}
          </button>
          <div className="desktop-launcher-entry-actions">
            {!concealed && <button type="button" className="icon-btn" aria-pressed={favorite}
              aria-label={(favorite ? 'Unstar ' : 'Star ') + item.name} title={favorite ? 'Remove from favourites' : 'Add to favourites'}
              data-item-action={favorite ? 'Remove from favourites' : 'Add to favourites'}
              onClick={() => toggle('favoriteIds', item.id)}><Icon name="star" size={15} /></button>}
            <button type="button" className="icon-btn" aria-label={(concealed ? 'Restore ' : 'Hide ') + item.name} title={concealed ? 'Restore to library' : 'Hide from library'}
              data-item-action={concealed ? 'Restore to library' : 'Hide from library'}
              onClick={() => toggle('hiddenIds', item.id)}><Icon name={concealed ? 'eye' : 'eyeOff'} size={14} /></button>
          </div>
        </div>
      })}
      {visible.length > limit && <button type="button" className="btn btn-sm launcher-show-more" onClick={() => setLimit(value => value + 64)}>Show more</button>}
    </div>
  </div>
}
