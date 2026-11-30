import { focusBlock, plainText } from '../lib/links'
import type { Block } from '../types'
import { pageCatalog, pageGroups, type PageGroup } from '../lib/pageCatalog'
import { sourceNameTaken } from '../lib/pageNames'
import { useEffect, useMemo, useRef, useState } from 'react'
import { newTab, reopenTab } from '../lib/tabs'
import { updatePage, createFolder, createCreativePage, createToolDocument, createPage, getData, openPage, openSettings, openView, setOverlay, setSettings, setAppearance, toast, useApp, useData, undo, redo } from '../store'
import { PAGE_TYPES, typeInfo } from '../lib/defaults'
import { useFeeds } from '../lib/connections'
import { api, isDesktop } from '../lib/api'
import { exportAll } from '../lib/exporters'
import { createFromPageLayout, type TemplateMode } from '../lib/layoutTemplates'
import { uid } from '../lib/util'
import { Button, Empty, Modal, SourceSelect } from './ui'
import { Glyph, Icon } from './Icon'
import { toggleAssistant } from './Assistant'
import { QuickAdd } from './TaskItems'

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
  const arg = useApp((s) => s.overlayArg) as { parentId: string | null; folder?: boolean } | null
  const [title, setTitle] = useState('')
  const [mode, setMode] = useState<TemplateMode>('linked')
  const [group, setGroup] = useState<PageGroup | null>(null)
  const [query, setQuery] = useState('')
  const [nameError, setNameError] = useState('')
  const searching = !!query.trim()
  const catalog = pageCatalog.filter(item => (searching || !group || item.group === group)
    && (item.name + ' ' + item.desc + ' ' + item.group).toLowerCase().includes(query.trim().toLowerCase()))
  const rejectDuplicate = (type: (typeof PAGE_TYPES)[number]['type']): boolean => {
    if (!sourceNameTaken(getData().pages, type, title)) return false
    setNameError('That source name is already in use. Choose another name.')
    return true
  }
  const templates = useData((d) => Object.values(d.pages).filter((p) => p.template && !p.rowOf && !p.deletedAt))
  const make = (type: (typeof PAGE_TYPES)[number]['type']): void => {
    if (rejectDuplicate(type)) return
    const id = createToolDocument(type, arg?.parentId ?? null, title.trim() || undefined)
    ;(window as any).__lastCreated = id
    setOverlay(null)
  }
  const fromTemplate = (tplId: string): void => {
    const id = createFromPageLayout(tplId, arg?.parentId ?? null, title.trim() || undefined, mode)
    openPage(id)
    setOverlay(null)
  }
  const makeFolder = (): void => {
    createFolder(arg?.parentId ?? null, title)
    setOverlay(null)
  }
  if (arg?.folder) return <Modal title="New folder" width={400} onClose={() => setOverlay(null)}>
    <form className="modal-body creation-fields" onSubmit={event => { event.preventDefault(); makeFolder() }}>
      <label htmlFor="folder-title">Folder name</label>
      <input autoFocus id="folder-title" className="input" value={title} placeholder="New folder" onChange={event => setTitle(event.target.value)} />
      <Button kind="primary" type="submit" icon="folder">Create folder</Button>
    </form>
  </Modal>
  return (
    <Modal onClose={() => setOverlay(null)} width={820} title="New page" className="creation-dialog">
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
      <div className="modal-body creation-browser">
        <nav className="creation-categories" aria-label="Page categories">
          {[null, ...pageGroups].map(category => <button type="button" className="chip-btn" aria-pressed={!searching && group === category}
            key={category ?? 'all'} onClick={() => { setGroup(category); setQuery('') }}>{category || 'All types'}</button>)}
          {templates.length > 0 && <button type="button" className="chip-btn" onClick={() => {
            setGroup(null); setQuery(''); requestAnimationFrame(() => document.querySelector('.creation-templates')?.scrollIntoView({ block: 'nearest' }))
          }}>Templates</button>}
        </nav>
        <div className="creation-results">
          <div className="creation-search"><Icon name="search" size={15} />
            <input className="input" type="search" aria-label="Find a page type" placeholder="Search page types" value={query} onChange={e => setQuery(e.target.value)} />
          </div>
        {pageGroups.map(category => {
          const items=catalog.filter(item => item.group===category)
          if (!items.length) return null
          return <section className="creation-group" key={category}>
            <h4>{category}</h4>
            <div className="type-grid">{items.map(item => (
              <button key={item.name} type="button" className="type-card" onClick={() => {
                if (!item.creative) { make(item.type); return }
                createCreativePage(item.name,arg?.parentId ?? null,title)
                setOverlay(null)
              }}>
                <span className="type-icon"><Icon name={item.icon} size={17}/></span>
                <span className="creation-card-text"><strong className="strong">{item.name}</strong><small className="muted">{item.desc}</small></span>
              </button>
            ))}</div>
          </section>
        })}
        {!catalog.length && <p className="small muted">No page types match.</p>}
        {!group && !searching && templates.length > 0 && <section className="creation-group creation-templates">
          <h4>Templates</h4>
          <label>Template lists<select className="input input-sm" value={mode} onChange={e => setMode(e.target.value as TemplateMode)}><option value="linked">Link to existing lists</option><option value="fresh">Start with fresh lists</option></select></label>
          <div className="type-grid">
            {templates.map((t) => (
              <button key={t.id} className="type-card" onClick={() => fromTemplate(t.id)}>
                <span className="type-icon"><Glyph value={t.icon} fallback={typeInfo(t.type).icon} size={18} /></span>
                <span className="strong">{t.title || 'Untitled'}</span>
                <span className="muted small">{typeInfo(t.type).name}</span>
              </button>
            ))}
          </div>
        </section>}
        </div>
      </div>
    </Modal>
  )
}

// ---------- Search / command palette ----------
interface Result { id: string; icon: string; title: string; sub?: string; run: () => void; page?: string; group?: string }

function matchingContent(blocks: Block[], terms: string[]): Block | undefined {
  for (const block of blocks) {
    if (terms.every(term => block.text.toLowerCase().includes(term))) return block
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
    const pages = Object.values(data.pages).filter(p => !p.deletedAt && !p.inlineTool)
    const terms = ql.split(/\s+/).filter(Boolean)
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
      for (const t of Object.values(data.tasks).filter((t) => data.pages[t.pageId] && !data.pages[t.pageId].deletedAt && matches(t.title + ' ' + t.notes)).slice(0, 8)) {
        out.push({ id: 't' + t.id, icon: t.done ? 'circle-check' : 'circle', title: t.title, sub: data.pages[t.pageId]?.title, group: 'Tasks', run: () => openPage(t.pageId) })
      }
      for (const j of Object.values(data.journal).filter((j) => data.pages[j.pageId] && !data.pages[j.pageId].deletedAt && matches(j.title + ' ' + j.text)).slice(0, 5)) {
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
      { id: 'c-new', icon: 'plus', title: 'New page', sub: 'Ctrl N', run: () => setOverlay('newPage', { parentId: null }) },
      { id: 'c-tab', icon: 'app-window', title: 'New tab', sub: 'Ctrl T', run: () => newTab() },
      { id: 'c-reopen', icon: 'rotate-ccw', title: 'Reopen closed tab', sub: 'Ctrl Shift T', run: () => reopenTab() },
      { id: 'c-desktop', icon: 'monitor', title: 'Desktop', sub: 'Panels and workspaces', run: () => openView('@desktop') },
      { id: 'c-look', icon: 'palette', title: 'Appearance', sub: 'Themes, surface, fonts', run: () => openView('@appearance') },
      { id: 'c-assistant', icon: 'sparkle', title: 'Assistant', sub: 'Chats', run: () => openView('@assistant') },
      { id: 'c-connections', icon: 'plug', title: 'Connections', sub: 'Calendars, feeds, GitHub, Notion', run: () => openView('@connections') },
      ...(['clear', 'glass', 'solid'] as const).map((v) => ({ id: 'c-surface-' + v, icon: 'layers', title: 'Surface: ' + v[0].toUpperCase() + v.slice(1), run: () => setAppearance(x => { x.look.surface = v; if (v !== 'solid' && !x.look.blur) x.look.blur = 28 }) })),
      { id: 'c-values', icon: 'gem', title: 'Values and rules', sub: 'Your own numbers', run: () => setOverlay('values') },
      { id: 'c-quickadd', icon: 'square-check-big', title: 'Quick add task', sub: 'Ctrl Shift Space', run: () => setOverlay('quickAdd') },
      { id: 'c-settings', icon: 'settings', title: 'Open settings', sub: 'Ctrl ,', run: () => openSettings() },
      { id: 'c-trash', icon: 'trash', title: 'Open trash', run: () => openView('@trash') },
      { id: 'c-theme', icon: 'contrast', title: 'Toggle dark mode', run: () => { const dark = document.documentElement.dataset.theme === 'dark'; setAppearance((s) => { s.theme = dark ? 'light' : 'dark' }) } },
      { id: 'c-sidebar', icon: 'sidebar', title: 'Toggle sidebar', sub: 'Ctrl \\', run: () => setSettings((s) => { s.sidebarCollapsed = !s.sidebarCollapsed }) },
      { id: 'c-export', icon: 'download', title: 'Export all data', run: () => exportAll() },
      { id: 'c-ai', icon: 'sparkles', title: 'Ask the assistant', sub: 'Ctrl J', run: () => toggleAssistant() },
      { id: 'c-notion', icon: 'file-input', title: 'Import from Notion', run: () => setTimeout(() => setOverlay('notionImport'), 0) },
      { id: 'c-undo', icon: 'undo', title: 'Undo', sub: 'Ctrl Z', run: undo },
      { id: 'c-redo', icon: 'redo', title: 'Redo', sub: 'Ctrl Shift Z', run: redo },
      { id: 'c-keys', icon: 'keyboard', title: 'Keyboard shortcuts', sub: 'Ctrl /', run: () => setOverlay('shortcuts') },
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
export const SHORTCUTS: [string, string][] = [
  ['Ctrl K', 'Search and commands'], ['Ctrl N', 'New page'], ['Ctrl S','Save workspace'], ['Ctrl Y','Redo change'], ['Ctrl \\', 'Toggle sidebar'], ['Ctrl ,', 'Settings'],
  ['Ctrl J', 'Assistant'], ['Ctrl Z / Ctrl Shift Z', 'Undo / redo'], ['Ctrl [ / Ctrl ]', 'Back / forward'], ['Ctrl T / Ctrl W', 'New tab / close tab'], ['Ctrl Tab', 'Next tab'], ['Ctrl Shift T', 'Reopen closed tab'], ['Ctrl or middle click', 'Open a page in a new tab'], ['Ctrl /', 'Shortcuts'], ['Ctrl Shift L', 'Toggle dark mode'], ['Ctrl Shift Space', 'Quick add task (anywhere)'], ['Ctrl / Shift click', 'Select several tasks'],
  ['Ctrl + / Ctrl -', 'Zoom text'], ['Ctrl 1…9', 'Open sidebar page 1…9'], ['/', 'Block menu (in a page)'], ['# , ## , ###', 'Headings'], ['- or *', 'Bulleted list'],
  ['[]', 'To-do block'], ['1.', 'Numbered list'], ['>>', 'Toggle block'], ['"', 'Quote'], ['---', 'Divider'], ['Tab / Shift Tab', 'Indent block'],
  ['Alt ↑ / Alt ↓', 'Move block'], ['Ctrl D', 'Duplicate block'], ['Ctrl Enter', 'Check a to-do block'], ['F2', 'Rename page in sidebar'], ['F6 / Shift F6','Move focus between sidebar, page and panel'],
  ['Alt Shift R','Reopen last dialog'], ['Shift F10','Open panel actions']
]
export function ShortcutsDialog(): JSX.Element {
  const [query,setQuery]=useState('')
  const [proposed,setProposed]=useState('')
  const [status,setStatus]=useState('')
  const settings=useData(d=>d.settings)
  const search=settings.searchKey || 'k'
  const quick=settings.quickAddKey || 'CommandOrControl+Shift+Space'
  const keys=SHORTCUTS.map(([k,v])=>[v==='Search and commands'?'Ctrl '+search.toUpperCase():v.startsWith('Quick add task')?quick.replace('CommandOrControl','Ctrl').split('+').join(' '):k,v])
  const occupied=new Map<string,string>()
  for(const [combo,label] of keys){
    for(const item of combo.split(' / ').filter(x=>/^Ctrl [A-Z1-9]$/i.test(x)))occupied.set(item.slice(-1).toLowerCase(),label)
  }
  for (const key of '123456789')occupied.set(key,'Open sidebar page')
  const reserved:Record<string,string>={a:'Select all',c:'Copy',d:'Duplicate block',v:'Paste',x:'Cut',r:'Reload window'}
  const conflict=occupied.get(proposed) || reserved[proposed]
  function changeSearch():void{
    if(!/^[a-z]$/.test(proposed) || (conflict && conflict!=='Search and commands'))return
    setSettings(s=>{s.searchKey=proposed})
    setProposed('')
  }
  return (
    <Modal onClose={() => setOverlay(null)} width={540} title="Keyboard shortcuts">
      <div className="modal-body shortcuts doc-tool-dialog">
        <input className="input" type="search" value={query} onChange={e=>setQuery(e.target.value)} aria-label="Find shortcut" placeholder="Find shortcut"/>
        {keys.filter(([k,v])=>(k+' '+v).toLowerCase().includes(query.trim().toLowerCase())).map(([k,v])=>
          <div key={v} className="shortcut"><span>{v}</span><kbd>{k}</kbd></div>)}
        <form className="row gap-sm wrap" onSubmit={e=>{e.preventDefault();changeSearch()}}>
          <label>Search key · Ctrl + <input className="input input-sm w-80" aria-label="New search key" maxLength={1} value={proposed} onChange={e=>setProposed(e.target.value.toLowerCase())}/></label>
          <Button small type="submit" disabled={!/^[a-z]$/.test(proposed) || !!conflict && conflict!=='Search and commands'}>Set search key</Button>
          {conflict && conflict!=='Search and commands' && <span role="status">Already used by {conflict}</span>}
        </form>
        {isDesktop && settings.quickAddHotkey && <label>Quick add key<select className="input input-sm" value={quick} onChange={async e=>{
          const value=e.target.value
          try{
            const result=await api.setShell({quickAddHotkey:true,quickAddKey:value})
            if(result.hotkey){
              setSettings(s=>{s.quickAddKey=value})
              setStatus('')
            }else{
              await api.setShell({quickAddHotkey:true,quickAddKey:quick})
              setStatus('That key is already in use. Your previous shortcut was kept.')
            }
          }catch{setStatus('Could not change the shortcut.')}
        }}>
          {['CommandOrControl+Shift+Space','CommandOrControl+Alt+Q','Alt+Shift+Q'].map(k=><option key={k} value={k}>{k.replace('CommandOrControl','Ctrl')}</option>)}
        </select></label>}
        {status && <span role="status">{status}</span>}
      </div>
    </Modal>
  )
}

export { getData }
