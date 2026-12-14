import { appCommands, binding, bindingConflict, chord, commandIds, conflictingShortcuts, mainKey, modifierKeys, type AppCommand } from '../lib/keybinds'
import { focusBlock, plainText } from '../lib/links'
import type { Block } from '../types'
import { pageCatalog, pageGroups } from '../lib/pageCatalog'
import { sourceNameTaken } from '../lib/pageNames'
import { useEffect, useMemo, useRef, useState } from 'react'
import { newTab, reopenTab } from '../lib/tabs'
import { updatePage, createConnectionPage, createFolder, createCreativePage, createToolDocument, createPage, createSidebarPage, getData, openPage, openSettings, openView, setOverlay, setSettings, setAppearance, toast, useApp, useData, undo, redo } from '../store'
import { databaseStarters, PAGE_TYPES, typeInfo } from '../lib/defaults'
import { CONN_INFO, useFeeds } from '../lib/connections'
import { api, isDesktop } from '../lib/api'
import { exportAll } from '../lib/exporters'
import { createFromPageLayout, type TemplateMode } from '../lib/layoutTemplates'
import { uid } from '../lib/util'
import { Button, Empty, Modal, Segmented, SourceSelect } from './ui'
import { CatalogBrowser, connectionCatalog, pageCatalogEntry } from './CatalogBrowser'
import { Glyph, Icon } from './Icon'
import { toggleAssistant } from './Assistant'
import { QuickAdd } from './TaskItems'
import { confirmAction } from '../lib/confirmation'

// ---------- Quick add (global hotkey / tray) ----------
export function QuickAddDialog(): JSX.Element {
  const lists = useData((d) => Object.values(d.pages).filter((p) => !p.deletedAt && (p.type === 'tasks' || p.type === 'board' || p.type === 'project')))
  const last = useData((d) => d.settings.lastPage)
  const [pageId, setPageId] = useState(() => (lists.find((p) => p.id === last) ?? lists[0])?.id ?? '')
  const added = useRef(0)
  const close = (): void => { setOverlay(null); api.quickAddDone(added.current > 0) }
  return (
    <Modal onClose={close} width={560} className="quickadd-modal">
      <div className="modal-body form">
        {lists.length === 0 ? (
          <div className="row between"><span className="muted">No task planner yet.</span><Button small kind="primary" onClick={() => { setOverlay(null); createPage('tasks', null, 'Task planner') }}>Create one</Button></div>
        ) : (
          <>
            <QuickAdd key={pageId} pageId={pageId} autoFocus placeholder="Add a task  ·  Enter to save, Esc to close" onAdded={(id) => { added.current++; const t = getData().tasks[id]; toast(`Added “${t?.title ?? 'task'}”`) }} onEscape={close} />
            {lists.length > 1 && (
              <div className="row gap-sm">
                <span className="muted small">Add to</span>
                <SourceSelect label="Planner" value={pageId} onChange={setPageId} options={lists.filter(p=>!p.template)
                  .map(page=>({value:page.id,label:page.title || 'Untitled'}))}/>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}

// ---------- New page ----------
export function NewPageDialog(): JSX.Element {
  const arg = useApp((s) => s.overlayArg) as { parentId: string | null; folder?: boolean; sectionId?: string | null } | null
  const [title, setTitle] = useState('')
  const [mode, setMode] = useState<TemplateMode>('linked')
  const [nameError, setNameError] = useState('')
  const rejectDuplicate = (type: (typeof PAGE_TYPES)[number]['type']): boolean => {
    if (!sourceNameTaken(getData().pages, type, title)) return false
    setNameError('That source name is already in use. Choose another name.')
    return true
  }
  const templates = useData((d) => Object.values(d.pages).filter((p) => p.template && !p.rowOf && !p.deletedAt))
  const connections = useData(d => d.connections)
  const make = (type: (typeof PAGE_TYPES)[number]['type']): void => {
    if (rejectDuplicate(type)) return
    const id = createToolDocument(type, arg?.parentId ?? null, title.trim() || undefined, undefined, undefined, arg?.sectionId)
    ;(window as any).__lastCreated = id
    setOverlay(null)
  }
  const fromTemplate = (tplId: string): void => {
    const id = createFromPageLayout(tplId, arg?.parentId ?? null, title.trim() || undefined, mode, undefined, arg?.sectionId)
    openPage(id)
    setOverlay(null)
  }
  const makeFolder = (): void => {
    createFolder(arg?.parentId ?? null, title, undefined, arg?.sectionId)
    setOverlay(null)
  }
  if (arg?.folder) return <Modal title="New folder" width={400} onClose={() => setOverlay(null)}>
    <form className="modal-body creation-fields" onSubmit={event => { event.preventDefault(); makeFolder() }}>
      <label htmlFor="folder-title">Folder name</label>
      <input autoFocus id="folder-title" className="input" value={title} placeholder="New folder" onChange={event => setTitle(event.target.value)} />
      <Button kind="primary" type="submit" icon="folder">Create folder</Button>
    </form>
  </Modal>
  const withConnection = (id?: string, name = 'Connection'): void => {
    createConnectionPage(id, title.trim() || name, arg?.parentId ?? null, true, undefined, arg?.sectionId)
    setOverlay(null)
  }
  const items = pageCatalog.map(item => pageCatalogEntry(item, () => {
    if (!item.creative) { make(item.type); return }
    createCreativePage(item.name, arg?.parentId ?? null, title, undefined, arg?.sectionId)
    setOverlay(null)
  }))
  items.push({ id: 'folder', tagKey: 'page-type:folder', group: 'Writing', icon: 'folder', label: 'Folder',
    description: 'Group related pages', choose: makeFolder })
  items.push({ id:'database', tagKey:'page-type:database', group:'Databases', icon:'database', label:'Database',
    description:'Create a database and choose its fields and views', choose:() => make('database') })
  items.push(...databaseStarters.map(starter => ({
    id: 'database-' + starter.id, tagKey:'page-preset:database-' + starter.id, group:'Databases', icon:starter.icon,
    label:starter.name, description:starter.description, choose:() => {
      if (rejectDuplicate('database')) return
      createToolDocument('database', arg?.parentId ?? null, title.trim() || starter.name, undefined, starter.id, arg?.sectionId)
      setOverlay(null)
    }
  })))
  items.push(...connectionCatalog(connections, withConnection))
  items.push(...templates.map(t => ({ id: t.id, tagKey: 'page:' + t.id, group: 'Templates', icon: t.icon || typeInfo(t.type).icon,
    label: t.title || 'Untitled', description: typeInfo(t.type).name, tags: t.tags, choose: () => fromTemplate(t.id) })))
  return (
    <Modal onClose={() => setOverlay(null)} width={820} title="Add a page" className="creation-dialog">
      <div className="creation-fields">
        <label htmlFor="newpage-title">Page name</label>
        <div className="creation-name">
          <input id="newpage-title" className="input" autoFocus placeholder="Untitled" value={title}
            onChange={e => { setTitle(e.target.value); setNameError('') }} onKeyDown={e => { if (e.key === 'Enter') make('doc') }} />
          <Button small kind="primary" icon="plus" onClick={() => make('doc')}>Blank page</Button>
          <Button small icon="folder" onClick={makeFolder}>Folder</Button>
        </div>
        {nameError && <p className="source-error" role="alert">{nameError}</p>}
      </div>
      <CatalogBrowser items={items} groups={[...pageGroups, 'Databases', 'Connections', ...(templates.length ? ['Templates'] : [])]}
        searchLabel="Search page types" empty="No page types match." filterTags groupContent={group => group === 'Templates' ? (
          <label className="row gap-xs small">Template lists<select className="input input-sm" value={mode} onChange={e => setMode(e.target.value as TemplateMode)}>
            <option value="linked">Link to existing lists</option><option value="fresh">Start with fresh lists</option>
          </select></label>
        ) : undefined} />
    </Modal>
  )
}

// ---------- Search / command palette ----------
interface Result { id: string; icon: string; title: string; sub?: string; run: () => void; page?: string; group?: string }

function matchingContent(blocks: Block[], terms: string[]): Block | undefined {
  for (const block of blocks) {
    const text = block.text.toLowerCase()
    if (terms.every(term => text.includes(term))) return block
    for (const column of block.cols ?? []) {
      const match = matchingContent(column, terms)
      if (match) return match
    }
  }
  return undefined
}

export function CommandPalette(): JSX.Element {
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const data = useApp((s) => s.data)
  const listRef = useRef<HTMLDivElement>(null)
  const feeds=useFeeds(s=>s.results)
  const results = useMemo<Result[]>(() => {
    const ql = q.trim().toLowerCase()
    const out: Result[] = []
    const pages = Object.values(data.pages).filter(p => !p.deletedAt && !p.inlineTool && !p.view?.desktopPanelSources)
    const terms = ql.split(/\s+/).map(term => term.replace(/^#(?=\w)/, '')).filter(Boolean)
    const matches = (text: string): boolean => terms.every(term => text.toLowerCase().includes(term))
    const pageResults = (group: string, items: typeof pages): void => {
      for (const p of items) out.push({
        id: 'p' + p.id, icon: p.icon || typeInfo(p.type).icon, title: p.title || 'Untitled', page: p.id,
        sub: p.rowOf || p.parentId ? data.pages[p.rowOf || p.parentId!]?.title || typeInfo(p.type).name : typeInfo(p.type).name,
        run: () => openPage(p.id), group
      })
    }
    if (!terms.length) {
      const pinned = pages.filter(page => page.favorite).slice(0, 5)
      const recent = data.recent.flatMap(id => {
        const page = data.pages[id]
        return page && !page.deletedAt && !page.inlineTool && !pinned.includes(page) ? [page] : []
      }).slice(0, 7)
      pageResults('Pinned pages', pinned)
      pageResults('Recent pages', recent)
    } else {
      const hits = pages.flatMap(page => {
        const title = (page.title || 'Untitled').toLowerCase()
        const rank = title === ql ? 0 : title.startsWith(ql) ? 1 : matches(title) ? 2 : 3
        const block = rank === 3 ? matchingContent(page.blocks, terms) : undefined
        return rank < 3 || block ? [{ page, rank, block }] : []
      }).sort((a, b) => a.rank - b.rank || Number(!!b.page.favorite) - Number(!!a.page.favorite) ||
        b.page.updatedAt - a.page.updatedAt)
      for (const { page, block } of hits.slice(0, 12)) {
        pageResults('Pages', [page])
        if (block) {
          const result = out.at(-1)!
          const text = plainText(block.text)
          const at = text.toLowerCase().indexOf(terms[0])
          const start = Math.max(0, at - 28)
          result.sub = (start ? '…' : '') + text.slice(start, start + 108)
          result.run = () => { openPage(page.id); focusBlock(block.id, 'start') }
        }
      }
    }
    if (ql) {
      for (const t of Object.values(data.tasks).filter((t) => data.pages[t.pageId] && !data.pages[t.pageId].deletedAt
        && matches([t.title, t.notes, ...t.tags ?? []].join(' '))).slice(0, 8)) {
        out.push({ id: 't' + t.id, icon: t.done ? 'circle-check' : 'circle', title: t.title, sub: data.pages[t.pageId]?.title, group: 'Tasks', run: () => openPage(t.pageId) })
      }
      for (const j of Object.values(data.journal).filter((j) => data.pages[j.pageId] && !data.pages[j.pageId].deletedAt
        && matches([j.title, j.text, ...j.tags ?? []].join(' '))).slice(0, 5)) {
        out.push({ id: 'j' + j.id, icon: 'notebook-pen', title: j.title || j.date, sub: j.text.slice(0, 80), group: 'Journal', run: () => openPage(j.pageId) })
      }
      for (const h of Object.values(data.habits).filter((h) => data.pages[h.pageId] && !data.pages[h.pageId].deletedAt && matches(h.name)).slice(0, 5)) {
        out.push({ id: 'h' + h.id, icon: h.icon, title: h.name, sub: data.pages[h.pageId].title, group: 'Habits', run: () => openPage(h.pageId) })
      }
    }
    if(ql){
      for(const p of pages){
        const items=[...(p.entries??[]).map(x=>x.name),...(p.cards??[]).map(x=>x.question),...(p.wishlist?.items??[]).map(x=>x.name)]
        for(const [i,title] of items.entries())if(matches(title)&&out.length<35)out.push({id:p.id+'-entry-'+i,icon:typeInfo(p.type).icon,title,sub:p.title,page:p.id,group:'Lists and cards',run:()=>openPage(p.id)})
      }
      for(const c of data.connections){
        if(c.off)continue
        const feed=feeds[c.id]
        for(const item of [...(feed?.items??[]),...(feed?.events??[])]){
          if(out.length>=45)break
          if(matches(item.title))out.push({id:c.id+'-'+item.id,icon:'plug',title:item.title,sub:c.name,group:'Connections',run:()=>{if(item.url&&(item.url.startsWith('https://')||item.url.startsWith('http://')))void api.openExternal(item.url);else openView('@connections')}})
        }
      }
    }
    const cmds: Result[] = [
      {id:'c-clip',icon:'bookmark',title:'Save clipboard link as a page',run:async()=>{
        try{const url=new URL((await navigator.clipboard.readText()).trim());if(!['http:','https:'].includes(url.protocol))throw Error()
          const id=createPage('doc',null,url.hostname);updatePage(id,p=>{p.blocks=[{id:uid(),type:'bookmark',text:url.hostname,url:url.href},{id:uid(),type:'p',text:''}]})
        }catch{toast('Copy a web address first and allow clipboard access',{kind:'error'})}
      }},
      { id: 'c-new', icon: 'plus', title: 'New page', sub: binding(data.settings, 'newPage'), run: () => createSidebarPage(null) },
      { id: 'c-tab', icon: 'app-window', title: 'New tab', sub: binding(data.settings, 'newTab'), run: () => newTab() },
      { id: 'c-reopen', icon: 'rotate-ccw', title: 'Reopen closed tab', sub: binding(data.settings, 'reopen'), run: () => reopenTab() },
      { id: 'c-desktop', icon: 'monitor', title: 'Desktop', sub: 'Panels and workspaces', run: () => openView('@desktop') },
      { id: 'c-look', icon: 'palette', title: 'Appearance', sub: 'Themes, surface, fonts', run: () => openView('@appearance') },
      { id: 'c-assistant', icon: 'sparkle', title: 'Assistant', sub: 'Chats', run: () => openView('@assistant') },
      { id: 'c-connections', icon: 'plug', title: 'Connections', sub: 'Calendars, feeds, GitHub, Notion', run: () => openView('@connections') },
      ...(['clear', 'glass', 'solid'] as const).map((v) => ({ id: 'c-surface-' + v, icon: 'layers', title: 'Surface: ' + v[0].toUpperCase() + v.slice(1), run: () => setAppearance(x => { x.look.surface = v; if (v !== 'solid' && !x.look.blur) x.look.blur = 28 }) })),
      { id: 'c-values', icon: 'gem', title: 'Values and rules', sub: 'Your own numbers', run: () => setOverlay('values') },
      { id: 'c-quickadd', icon: 'square-check-big', title: 'Quick add task', sub: 'Ctrl Shift Space', run: () => setOverlay('quickAdd') },
      { id: 'c-settings', icon: 'settings', title: 'Open settings', sub: binding(data.settings, 'settings'), run: () => openSettings() },
      { id: 'c-trash', icon: 'trash', title: 'Open trash', run: () => openView('@trash') },
      { id: 'c-theme', icon: 'contrast', title: 'Toggle dark mode', run: () => { const dark = document.documentElement.dataset.theme === 'dark'; setAppearance((s) => { s.theme = dark ? 'light' : 'dark' }) } },
      { id: 'c-sidebar', icon: 'sidebar', title: 'Toggle sidebar', sub: binding(data.settings, 'sidebar'), run: () => setSettings((s) => { s.sidebarCollapsed = !s.sidebarCollapsed }) },
      { id: 'c-export', icon: 'download', title: 'Export all data', run: () => exportAll() },
      { id: 'c-ai', icon: 'sparkles', title: 'Ask the assistant', sub: binding(data.settings, 'assistant'), run: () => toggleAssistant() },
      { id: 'c-notion', icon: 'file-input', title: 'Import from Notion', run: () => setTimeout(() => setOverlay('notionImport'), 0) },
      { id: 'c-undo', icon: 'undo', title: 'Undo', sub: 'Ctrl Z', run: undo },
      { id: 'c-redo', icon: 'redo', title: 'Redo', sub: 'Ctrl Shift Z', run: redo },
      { id: 'c-keys', icon: 'keyboard', title: 'Keybinds', sub: binding(data.settings, 'keybinds'), run: () => openView('@keybinds') },
      ...PAGE_TYPES.filter(t => t.type !== 'list' && t.type !== 'database').map((t) => ({ id: 'c-new-' + t.type, icon: t.icon, title: `New ${t.name.toLowerCase()} page`, run: () => { createToolDocument(t.type, null); setOverlay(null) } }))
    ]
    out.push(...cmds.filter((c) => !ql || matches(c.title)).slice(0, ql ? 6 : 4).map(c => ({ ...c, group: 'Commands' })))
    return out
  }, [q, data, feeds])
  const highlight = results.length ? Math.max(0, Math.min(sel, results.length - 1)) : -1
  useEffect(() => setSel(0), [q])
  useEffect(() => { listRef.current?.querySelector('.active')?.scrollIntoView({ block: 'nearest' }) }, [highlight])
  const run = (r?: Result, inTab = false): void => { if (!r) return; setOverlay(null); if (inTab && r.page) newTab(r.page); else r.run() }
  return (
    <Modal onClose={() => setOverlay(null)} width={600} className="palette" label="Search workspace">
      <div className="palette-input">
        <Icon name="search" size={18} />
        <input id="palette-q" autoFocus role="combobox" aria-label="Search workspace"
          aria-controls="palette-results" aria-expanded="true" aria-autocomplete="list"
          aria-activedescendant={highlight >= 0 ? 'palette-item-' + highlight : undefined}
          placeholder="Search pages, tasks, or commands" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => {
            if (e.nativeEvent.isComposing || !results.length) return
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              setSel((highlight + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length)
            }
            if (e.key === 'Enter') { e.preventDefault(); run(results[highlight], e.ctrlKey || e.metaKey) }
          }} />
      </div>
      <div id="palette-results" className="palette-list" role="listbox" aria-label="Search results" ref={listRef}>
        {results.map((r, i) => (
          <div key={r.id} role="presentation">
            {r.group && (i === 0 || results[i - 1].group !== r.group) && <div className="palette-section">{r.group}</div>}
            <button id={'palette-item-' + i} role="option" aria-selected={i === highlight} className={'palette-item' + (i === highlight ? ' active' : '')}
              onMouseEnter={() => setSel(i)} onClick={e => run(r, e.ctrlKey || e.metaKey)} onAuxClick={e => { if (e.button === 1) run(r, true) }}>
              <span className="palette-icon"><Glyph value={r.icon} size={16} /></span>
              <span className="palette-text"><span className="palette-title">{r.title}</span>{r.sub && <span className="palette-sub">{r.sub}</span>}</span>
            </button>
          </div>
        ))}
        {results.length === 0 && <div className="muted pad" role="status">No results</div>}
      </div>
    </Modal>
  )
}

// ---------- Shortcuts ----------
const shortcutGroups: Record<string, [string, string][]> = {
  Workspace: [
    ['Ctrl + / Ctrl -', 'Zoom text'], ['Ctrl 1…9', 'Open sidebar page 1…9'],
    ['Ctrl Shift Space', 'Quick add task (anywhere)'], ['F6 / Shift F6', 'Move focus between sidebar, page and panel'],
    ['Alt Shift R', 'Reopen last dialog']
  ],
  'Tabs and splits': [
    ['Ctrl Page Down / Ctrl Page Up', 'Next tab / previous tab'],
    ['Ctrl or middle click', 'Open a page in a new tab'], ['Delete', 'Close the focused tab'],
    ['Ctrl Alt ↑ ↓ ← →', 'Split with another tab'], ['Ctrl Alt 1…9', 'Focus a split pane'], ['Ctrl Alt Enter', 'Separate the active tab']
  ],
  'Desktop panels': [
    ['Ctrl Alt P', 'Customize the selected desktop panel'], ['Ctrl Alt R', 'Reset selected panel position on the Desktop page'],
    ['Shift F10', 'Open panel actions'], ['↑ ↓ ← →', 'Move selected panel on the monitor map'],
    ['Shift ↑ ↓ ← →', 'Resize selected panel on the monitor map'], ['Delete', 'Remove the selected panel in Edit mode']
  ],
  'Dashboard panels': [
    ['↑ ↓ ← →', 'Move a focused dashboard panel'], ['Shift ↑ ↓ ← →', 'Resize a focused dashboard panel']
  ],
  'Editing and blocks': [
    ['Ctrl Z / Ctrl Shift Z', 'Undo / redo'], ['Ctrl Y', 'Redo change'], ['Ctrl / Shift click', 'Select several tasks'],
    ['/', 'Block menu (in a page)'], ['Alt Enter', 'Browse blocks to insert'], ['Alt Shift Enter', 'Browse panels to insert'],
    ['Tab / Shift Tab', 'Indent block'], ['Alt ↑ / Alt ↓', 'Move block'], ['Alt Shift ← / →', 'Outdent or indent block'],
    ['Ctrl D', 'Duplicate block'], ['Ctrl Enter', 'Check a to-do block'], ['F2', 'Rename page or block tab'],
    ['Delete', 'Remove a focused page, block, task, row or panel'], ['Alt + drag', 'Drop a block beside another to create columns']
  ],
  'Type at the start of a block': [
    ['# , ## , ###', 'Headings'], ['- or *', 'Bulleted list'], ['[]', 'To-do block'],
    ['1.', 'Numbered list'], ['>>', 'Toggle block'], ['"', 'Quote'], ['---', 'Divider']
  ]
}
export function KeybindsPage(): JSX.Element {
  const [query,setQuery]=useState('')
  const [recording, setRecording] = useState<AppCommand | null>(null)
  const held = useRef(new Set<string>())
  const [captured, setCaptured] = useState('')
  const latestChord=useRef('')
  const [status,setStatus]=useState('')
  const settings=useData(d=>d.settings)
  const quick=settings.quickAddKey || 'CommandOrControl+Shift+Space'
  const groups = Object.entries(shortcutGroups).map(([name, items]) => ({
    name,
    keys: [
      ...commandIds.filter(id => appCommands[id][2] === name).map(id => ({key: binding(settings,id), label:appCommands[id][0], id})),
      ...items.map(([key, label]) => ({key: label.startsWith('Quick add task') ? quick.replace('CommandOrControl','Ctrl').split('+').join(' ') : key, label, id: undefined}))
    ]
  }))
  function assign(id: AppCommand, key: string): void {
    const live = getData().settings
    const error = bindingConflict(live, id, key)
    setRecording(null)
    setCaptured('')
    held.current.clear()
    if (error) { setStatus(error); return }
    const owners = conflictingShortcuts(live,id,key)
    const apply = (): void => {
      setSettings(s => {
        const shortcuts = s.shortcuts ??= {}
        for (const owner of conflictingShortcuts(s,id,key)) shortcuts[owner] = ''
        shortcuts[id] = key
      })
      setStatus(key ? 'Shortcut saved.' : 'Shortcut cleared.')
    }
    if (owners.length) confirmAction({
      title: 'Move this shortcut?',
      message: 'Clear ' + owners.map(owner => appCommands[owner][0]).join(', ') + ' and assign ' + key + ' to ' + appCommands[id][0] + '?',
      action: 'Reassign shortcut', danger: false, confirm: apply
    })
    else apply()
  }
  return (
    <section className="page keybinds-page">
      <h1>Keybinds</h1>
      <div className="shortcuts doc-tool-dialog">
        <input className="input" type="search" value={query} onChange={e=>setQuery(e.target.value)} aria-label="Find shortcut" placeholder="Find shortcut"/>
        {groups.map(({ name, keys }) => {
          const matches = keys.filter(({key, label}) => (key + ' ' + label + ' ' + name).toLowerCase().includes(query.trim().toLowerCase()))
          return matches.length > 0 && <section className="keybinds-group" key={name}>
            <h2>{name}</h2>
            {matches.map(({key, label, id}) => <div key={label} className="shortcut"><span>{label}</span>
              {id ? <div className="row gap-xs"><button type="button" className="btn btn-sm shortcut-record" aria-label={'Change ' + label + ' shortcut'}
                aria-pressed={recording === id} onClick={() => { held.current.clear(); latestChord.current=''; setRecording(id); setCaptured(''); setStatus('') }}
                onBlur={() => { if (recording === id) { held.current.clear(); setRecording(null); setCaptured('') } }}
                onKeyDown={e => {
                  if (recording !== id) return
                  e.preventDefault(); e.stopPropagation()
                  if (e.key === 'Escape') { held.current.clear(); setRecording(null); setCaptured(''); return }
                  if (e.repeat) return
                  if (!modifierKeys.includes(e.key)) held.current.add(mainKey(e.nativeEvent))
                  if (held.current.size) { latestChord.current=chord(e.nativeEvent,held.current);setCaptured(latestChord.current) }
                }} onKeyUp={e => {
                  if (recording !== id || !latestChord.current) return
                  e.preventDefault(); e.stopPropagation()
                  const next=latestChord.current
                  latestChord.current=''
                  assign(id,next)
                }}>{recording === id ? captured || 'Press keys together…' : key || 'Unassigned'}</button>
                {!!key && <Button small kind="ghost" icon="x" title={'Clear '+label+' shortcut'} onClick={()=>assign(id,'')}/>}
              </div> : <kbd>{key}</kbd>}
            </div>)}
          </section>
        })}
        <Button small disabled={!settings.shortcuts && !settings.searchKey} onClick={() => {
          setSettings(s => { delete s.shortcuts; delete s.searchKey })
          setStatus('App shortcuts restored.')
        }}>Restore default app shortcuts</Button>
        {isDesktop && settings.quickAddHotkey && <label>Quick add key<select className="input input-sm" value={quick} onChange={async e=>{
          const value=e.target.value
          const key=value.replace('CommandOrControl','Ctrl').replaceAll('+',' ')
          const owners=commandIds.filter(id=>binding(getData().settings,id)===key)
          const save=async():Promise<void>=>{
            try{
              const result=await api.setShell({quickAddHotkey:true,quickAddKey:value})
              if(result.hotkey){
                setSettings(s=>{
                  for(const owner of commandIds.filter(id=>binding(s,id)===key))(s.shortcuts??={})[owner]=''
                  s.quickAddKey=value
                })
                setStatus('Shortcut saved.')
              }else{
                await api.setShell({quickAddHotkey:true,quickAddKey:quick})
                setStatus('That key is already in use. Your previous shortcut was kept.')
              }
            }catch{setStatus('Could not change the shortcut.')}
          }
          if(owners.length) confirmAction({title:'Move this shortcut?',message:'Clear '+owners.map(id=>appCommands[id][0]).join(', ')+' and assign '+key+' to Quick add task?',
            action:'Reassign shortcut',danger:false,confirm:()=>{void save()}})
          else void save()
        }}>
          {['CommandOrControl+Shift+Space','CommandOrControl+Alt+Q','Alt+Shift+Q'].map(k=><option key={k} value={k}>{k.replace('CommandOrControl','Ctrl')}</option>)}
        </select></label>}
        {status && <span role="status">{status}</span>}
      </div>
    </section>
  )
}

export { getData }
