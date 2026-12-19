import { placePageInSidebar } from './lib/sidebarSections'
import { confirmAction } from './lib/confirmation'
import { availablePageTitle, pageTitleTaken, sourceNameTaken, titledSource } from './lib/pageNames'
import { renameLinks } from './lib/links'
import { creativeProject } from './lib/creativeProjects'
import { nextTaskDate, normalizeRepeat, shiftTaskReminder, validDay } from './lib/recurrence'
import { create } from 'zustand'
import { applyPatches, enablePatches, type Patch, produceWithPatches } from 'immer'
import type { AppData, Page, PageType, Task } from './types'
import { api } from './lib/api'
import { freshData, newDatabase, newPage, normalize, typeInfo, type DatabaseStarter } from './lib/defaults'
import { applyRules, revertRules, type ValueEvent } from './lib/values'
import { addDays, dayKey, friendlyDay, parseDay, today, uid } from './lib/util'

enablePatches()

export type Overlay = null | 'search' | 'newPage' | 'notionImport' | 'movePage' | 'quickAdd' | 'values' | 'history' | 'databasePreview'

export interface Toast { id: string; text: string; icon?: string; kind?: 'xp' | 'info' | 'level' | 'achievement' | 'error'; undo?: boolean }

interface Store {
  ready: boolean
  data: AppData
  current: string | null
  settingsTarget: 'top' | 'assistant' | 'updates' | null
  overlay: Overlay
  overlayArg: any
  toasts: Toast[]
  saving: 'saved' | 'saving' | 'error'
  loadError: string | null
  canUndo: boolean
  canRedo: boolean
  editGroup: number
}

export const useApp = create<Store>(() => ({
  ready: false,
  data: freshData(),
  current: null,
  overlay: null,
  overlayArg: null,
  settingsTarget: null,
  toasts: [],
  saving: 'saved',
  loadError: null,
  canUndo: false,
  canRedo: false,
  editGroup: 0
}))

export const useData = <T,>(sel: (d: AppData) => T): T => useApp((s) => sel(s.data))
export const getData = (): AppData => actionDraft ?? useApp.getState().data

// ---------- toasts ----------
export function toast(text: string, opts: Omit<Toast, 'id' | 'text'> = {}): void {
  const t: Toast = { id: uid(), text, ...opts }
  useApp.setState((s) => ({ toasts: [...s.toasts.slice(-3), t] }))
  setTimeout(() => useApp.setState((s) => ({ toasts: s.toasts.filter((x) => x.id !== t.id) })), opts.undo ? 6000 : 3200)
}

// ---------- persistence ----------
let saveTimer: ReturnType<typeof setTimeout> | null = null
let saveRevision = 0
function scheduleSave(): void {
  saveRevision++
  useApp.setState({ saving: 'saving' })
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(flushSave, 450)
}
export async function flushSave(): Promise<void> {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null }
  const revision = ++saveRevision
  useApp.setState({ saving: 'saving' })
  try {
    await api.save(getData())
    if (revision === saveRevision) useApp.setState({ saving: 'saved' })
  } catch {
    if (revision === saveRevision) useApp.setState({ saving: 'error' })
  }
}
window.addEventListener('beforeunload', () => {
  if (useApp.getState().saving !== 'saved') api.saveSync(getData())
})

export async function boot(): Promise<void> {
  const res = await api.load()
  const data = normalize(res.data)
  const s = data.settings
  let current = s.lastPage
  if (!current || !data.pages[current] || data.pages[current].deletedAt) current = data.rootOrder.find((id) => !data.pages[id]?.deletedAt) ?? null
  useApp.setState({ data, ready: true, current, loadError: res.error ?? null })
  if (!res.data) await api.save(data)
  if (res.error) toast(res.error, { kind: 'error' })
}

export function replaceData(raw: any, message: string): void {
  const data = normalize(raw)
  undoStack.length = 0
  redoStack.length = 0
  dismissedOverlay=null
  useApp.setState({ data, overlay:null, overlayArg:null, current: data.rootOrder[0] ?? null, canUndo: false, canRedo: false })
  scheduleSave()
  toast(message)
}

// ---------- mutations with undo ----------
interface HistoryEntry { patches: Patch[]; inverse: Patch[]; key?: string; at: number }
const undoStack: HistoryEntry[] = []
const redoStack: HistoryEntry[] = []
const effects: (() => void)[] = []

export function clearUndoHistory(): void {
  undoStack.length = 0
  redoStack.length = 0
  useApp.setState({canUndo:false,canRedo:false})
}

let actionDraft: AppData | null = null

/** Commit all synchronous data edits from one button click as one undoable operation. */
export function batchButtonEdits(run: () => void): void {
  act(d => {
    actionDraft = d
    try { run() } finally { actionDraft = null }
  })
}

export function act(recipe: (d: AppData) => void, opts: { key?: string; history?: boolean } = {}): void {
  if (actionDraft) { recipe(actionDraft); return }
  const prev = getData()
  const [next, patches, inverse] = produceWithPatches(prev, (d: AppData) => {
    recipe(d)
  })
  if (!patches.length) return
  let editGroup = useApp.getState().editGroup
  if (opts.history !== false) {
    const last = undoStack[undoStack.length - 1]
    const now = Date.now()
    if (opts.key && last?.key === opts.key && now - last.at < 1200) {
      last.patches = [...last.patches, ...patches]
      last.inverse = [...inverse, ...last.inverse]
      last.at = now
    } else {
      undoStack.push({ patches, inverse, key: opts.key, at: now })
      editGroup++
    }
    redoStack.length = 0
  }
  const limit=next.settings.memoryUndoLimit ?? 200
  if (undoStack.length > limit) undoStack.splice(0,undoStack.length-limit)
  useApp.setState({ data: next as AppData, editGroup, canUndo: undoStack.length > 0, canRedo: false })
  scheduleSave()
  const fx = effects.splice(0)
  fx.forEach((f) => f())
}

function historyPage(data: AppData, id: string | null): string | null {
  if (!id || isView(id) || (data.pages[id] && !data.pages[id].deletedAt)) return id
  return [...data.recent, ...data.rootOrder].find(key => data.pages[key] && !data.pages[key].deletedAt) ?? null
}

export function undo(): void {
  const e = undoStack.pop()
  if (!e) return
  redoStack.push(e)
  useApp.setState(s => {
    const data = applyPatches(s.data, e.inverse) as AppData
    return { data, current: historyPage(data, s.current), canUndo: undoStack.length > 0, canRedo: true }
  })
  scheduleSave()
}

export function redo(): void {
  const e = redoStack.pop()
  if (!e) return
  undoStack.push(e)
  useApp.setState(s => {
    const data = applyPatches(s.data, e.patches) as AppData
    return { data, current: historyPage(data, s.current), canUndo: true, canRedo: redoStack.length > 0 }
  })
  scheduleSave()
}

// ---------- custom values ----------
/** Run the user's value rules for something that happened. Call inside an act() recipe. */
export function emit(d: AppData, ev: ValueEvent): void {
  const fired = applyRules(d, ev)
  if (fired.length) effects.push(() => toast(fired.join('  ·  '), { kind: 'xp', icon: 'gem' }))
}
/** Undo what rules did for an event source (e.g. a task was un-checked). */
export const unemit = (d: AppData, src: string): void => revertRules(d, src)

let confettiHandler: (() => void) | null = null
export const onConfetti = (fn: () => void): void => { confettiHandler = fn }
export const fireConfetti = (): void => {
  const s = getData().settings
  if (!s.reduceMotion && s.look.motion !== 'off' && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) confettiHandler?.()
}

// ---------- navigation ----------
/** Views that aren't pages. */
export const APP_VIEWS = {
  '@desktop': { title: 'Desktop', icon: 'monitor' },
  '@habits': { title: 'Progress', icon: 'repeat' },
  '@since': { title: 'Progress', icon: 'repeat' },
  '@time': { title: 'Time', icon: 'clock' },
  '@appearance': { title: 'Appearance', icon: 'palette' },
  '@values': { title: 'Values', icon: 'gem' },
  '@assistant': { title: 'Assistant', icon: 'sparkle' },
  '@connections': { title: 'Connections', icon: 'plug' },
  '@settings': { title: 'Settings', icon: 'settings' },
  '@keybinds': { title: 'Keybinds', icon: 'keyboard' },
  '@trash': { title: 'Trash', icon: 'trash' }
} as const
export type View = keyof typeof APP_VIEWS
export const isView = (id: string | null): id is View => !!id && Object.hasOwn(APP_VIEWS, id)

/** Bring the main window forward when something is opened from a desktop widget. */
function reveal(): void {
  if (!document.hasFocus()) api.showMain().catch(() => {})
}

export function openView(view: View): void {
  reveal()
  useApp.setState({ current: view, overlay: null })
}

export function openSettings(target: 'top' | 'assistant' | 'updates' = 'top'): void {
  reveal()
  useApp.setState({ current: '@settings', overlay: null, settingsTarget: target })
}

export function openPage(id: string): void {
  const d = getData()
  const page = d.pages[id]
  if (!page || page.deletedAt) return
  if (page.inlineTool && page.parentId && d.pages[page.parentId] && !d.pages[page.parentId].deletedAt) id = page.parentId
  reveal()
  useApp.setState({ current: id, overlay: null })
  act((dr) => {
    const activeProjects = new Set([id,...dr.pages[id].children].filter(key=>dr.pages[key]?.type==='project' && !dr.pages[key]?.deletedAt))
    if (activeProjects.size) for (const task of Object.values(dr.tasks)) {
      if (!task.deferredUntilProject || !activeProjects.has(task.deferredUntilProject)) continue
      delete task.deferredUntilProject
      task.archived = false
    }
    dr.settings.lastPage = id
    dr.recent = [id, ...dr.recent.filter((r) => r !== id)].slice(0, 12)
    // Expand ancestors so the page is visible in the sidebar.
    let p = dr.pages[id]?.parentId
    while (p && dr.pages[p]) { dr.pages[p].expanded = true; p = dr.pages[p].parentId }
  }, { history: false })
}

let dismissedOverlay: { overlay: NonNullable<Overlay>; arg: unknown } | null = null
export function setOverlay(overlay: Overlay, arg: any = null): void {
  if (overlay === 'values') { useApp.setState({overlayArg:arg}); openView('@values'); return }
  const current=useApp.getState()
  if(!overlay && current.overlay)dismissedOverlay={overlay:current.overlay,arg:current.overlayArg}
  useApp.setState({overlay,overlayArg:arg})
}

export function reopenOverlay(): boolean {
  if(!dismissedOverlay || useApp.getState().overlay)return false
  const {overlay,arg}=dismissedOverlay
  dismissedOverlay=null
  setOverlay(overlay,arg)
  return true
}

// ---------- pages ----------
export function createPage(type: PageType, parentId: string | null = null, title?: string, index?: number, tags?: string[], sectionId?: string | null): string {
  const page = newPage(type, title, parentId, getData().settings.defaultCurrency)
  if (tags?.length) page.tags = tags
  return insertPage(page, index, undefined, true, sectionId)
}

export function createSidebarPage(parentId: string | null, sectionId?: string | null): void {
  const data = getData()
  if (parentId && (!data.pages[parentId] || data.pages[parentId].deletedAt || data.pages[parentId].locked)) return
  const page = newPage('doc', '', parentId)
  ;(window as any).__lastCreated = page.id
  insertPage(page, undefined, undefined, true, sectionId)
}

export function createFolder(parentId: string | null, title?: string, tags?: string[], sectionId?: string | null): string {
  const folder = newPage('doc', title?.trim() || 'New folder', parentId)
  folder.icon = 'folder'
  folder.view = { folder: true, wordCount: false }
  folder.expanded = true
  if (tags?.length) folder.tags = tags
  return insertPage(folder, undefined, undefined, false, sectionId)
}

/** A tool created from New page starts inside an editable document. */
export function createToolDocument(type: PageType, parentId: string | null, title?: string, tags?: string[], databaseStarter?: DatabaseStarter, sectionId?: string | null): string {
  if (type === 'doc') return createPage(type, parentId, title, undefined, tags, sectionId)
  const info = typeInfo(type)
  const page = newPage('doc', title || info.name, parentId)
  const source = newPage(type, page.title, page.id, getData().settings.defaultCurrency)
  if (type === 'database' && databaseStarter) source.db = newDatabase(databaseStarter)
  if (tags?.length) page.tags = tags
  source.inlineTool = true
  page.icon = info.icon
  page.children.push(source.id)
  page.blocks.unshift({ id: uid(), type: type === 'database' ? 'database' : 'tool', text: '', ref: source.id })
  return insertPage(page, undefined, source, true, sectionId)
}

export function createCreativePage(kind: string, parentId: string | null, title: string, tags?: string[], sectionId?: string | null): string {
  const {page,source} = creativeProject(kind,title,parentId)
  if (tags?.length) page.tags = tags
  return insertPage(page, undefined, source, true, sectionId)
}

export function createConnectionPage(connectionId: string | undefined, title: string, parentId: string | null = null, navigate = true, tags?: string[], sectionId?: string | null) {
  const page = newPage('doc', title.trim() || 'Connection', parentId)
  const id = uid()
  page.icon = 'plug'
  page.blocks.unshift({ id, type: 'connection', text: connectionId ? title.trim() : '', connectionId })
  if (tags?.length) page.tags = tags
  return { page: insertPage(page, undefined, undefined, navigate, sectionId), id, block: true as const }
}

function insertPage(page: Page, index?: number, source?: Page, navigate = true, sectionId?: string | null): string {
  const parentId = page.parentId
  act((d) => {
    if (source) {
      const matchingTitle = source.title === page.title
      source.title = availablePageTitle(d.pages, matchingTitle ? { ...source, inlineTool: false } : source)
      if (matchingTitle) page.title = source.title
      else page.title = availablePageTitle(d.pages, page)
    } else page.title = availablePageTitle(d.pages, page)
    placePageInSidebar(d.settings, page, sectionId)
    d.pages[page.id] = page
    if (source) d.pages[source.id] = source
    const list = parentId ? d.pages[parentId].children : d.rootOrder
    if (index === undefined) list.push(page.id)
    else list.splice(index, 0, page.id)
    if (parentId) d.pages[parentId].expanded = true
  })
  if (navigate) openPage(page.id)
  return page.id
}

export function updatePage(id: string, fn: (p: Page) => void, key?: string): void {
  act((d) => {
    const p = d.pages[id]
    if (!p) return
    fn(p)
    p.updatedAt = Date.now()
  }, { key })
}

export function renamePageTitle(id: string, text: string): boolean {
  const d = getData()
  const page = d.pages[id]
  if (!page || page.locked || page.deletedAt) return false
  const source = titledSource(d.pages, page)
  const title = text.trim()
  if (title === page.title) return true
  if (source && (!title || sourceNameTaken(d.pages, source.type, title, source.id))) {
    toast(title ? 'That source name is already in use.' : 'Enter a name for this source.', { kind: 'error' })
    return false
  }
  const parent = page.parentId ? d.pages[page.parentId] : undefined
  const ownedByParent = parent && !parent.locked && titledSource(d.pages, parent)?.id === id
  const visiblePage = ownedByParent ? parent : page
  if (visiblePage && !visiblePage.inlineTool && pageTitleTaken(d.pages, visiblePage, title, source?.id)) {
    toast('A page with that name already exists.', { kind: 'error' })
    return false
  }
  act(draft => {
    const changed = [id, ...(source && source.id !== id ? [source.id] : []), ...(ownedByParent ? [parent.id] : [])]
    for (const pageId of changed) {
      draft.pages[pageId].title = title
      draft.pages[pageId].updatedAt = Date.now()
    }
  }, { key: 'title:' + id })
  renameLinks(page.title || 'Untitled', title || 'Untitled')
  return true
}

/** Rows of a database page (pages that live inside it rather than in the sidebar). */
export const dbRows = (d: AppData, dbId: string): Page[] =>
  Object.values(d.pages).filter((p) => p.rowOf === dbId && !p.deletedAt).sort((a, b) => (a.rowOrder ?? a.createdAt) - (b.rowOrder ?? b.createdAt))

/** Subpages and database rows below a page, recursively. */
export function descendants(d: AppData, id: string): string[] {
  const out: string[] = []
  const walk = (pid: string): void => {
    for (const c of d.pages[pid]?.children ?? []) { out.push(c); walk(c) }
    if (d.pages[pid]?.type === 'database') for (const r of Object.values(d.pages)) if (r.rowOf === pid) { out.push(r.id); walk(r.id) }
  }
  walk(id)
  return out
}

export function trashPage(id: string): void {
  const page = getData().pages[id]
  if (!page || page.deletedAt) return
  confirmAction({
    title: 'Move page to Trash?',
    message: 'Move "' + (page.title || 'Untitled') + '" and any subpages to Trash? You can restore them from Trash.',
    action: 'Move to Trash',
    confirm: () => movePageToTrash(id)
  })
}

function movePageToTrash(id: string): void {
  const title = getData().pages[id]?.title || 'Untitled'
  act((d) => {
    const now = Date.now()
    for (const pid of [id, ...descendants(d, id)]) if (d.pages[pid]) d.pages[pid].deletedAt = now
  })
  const s = useApp.getState()
  if (s.current && (s.current === id || descendants(s.data, id).includes(s.current))) {
    const next = s.data.rootOrder.find((r) => !s.data.pages[r]?.deletedAt)
    useApp.setState({ current: next ?? null })
  }
  toast(`Moved “${title}” to trash`, { undo: true })
}

export function restorePage(id: string): void {
  act((d) => {
    const p = d.pages[id]
    if (!p) return
    const restore = (page: Page): void => {
      if (!page.deletedAt) return
      const oldTitle = page.title
      page.deletedAt = null
      const parent = page.parentId ? d.pages[page.parentId] : undefined
      const ownsSource = parent && !parent.deletedAt && parent.title === oldTitle && titledSource(d.pages, parent)?.id === page.id
      page.title = availablePageTitle(d.pages, page)
      if (parent && ownsSource) parent.title = page.title
    }
    for (const pid of [id, ...descendants(d, id)]) {
      if (d.pages[pid]) restore(d.pages[pid])
    }
    if (p.rowOf && d.pages[p.rowOf]) restore(d.pages[p.rowOf])
    if (!p.rowOf && p.parentId && d.pages[p.parentId]?.deletedAt) {
      // Parent is still in trash: move to root.
      d.pages[p.parentId].children = d.pages[p.parentId].children.filter((c) => c !== id)
      p.parentId = null
      d.rootOrder.push(id)
    }
  })
}

export function purgePages(roots: string[]): void {
  act(d => {
    const ids = new Set<string>()
    for (const id of roots) {
      if (!d.pages[id]?.deletedAt) continue
      for (const child of [id, ...descendants(d, id)]) if (d.pages[child]?.deletedAt) ids.add(child)
    }
    if (!ids.size) return
    for (const id of ids) {
      const parent = d.pages[id]?.parentId
      if (parent && !ids.has(parent) && d.pages[parent]) {
        d.pages[parent].children = d.pages[parent].children.filter(child => !ids.has(child))
      }
      delete d.pages[id]
    }
    for (const coll of ['tasks', 'habits', 'journal', 'goals', 'metrics'] as const) {
      const items = d[coll]
      for (const [key, item] of Object.entries(items)) if (ids.has(item.pageId)) delete items[key]
    }
    for (const page of Object.values(d.pages)) {
      if ((page.parentId && ids.has(page.parentId)) || (page.rowOf && ids.has(page.rowOf))) {
        page.parentId = null
        delete page.rowOf
        if (!d.rootOrder.includes(page.id)) d.rootOrder.push(page.id)
      }
    }
    d.rootOrder = d.rootOrder.filter(id => !ids.has(id))
    d.recent = d.recent.filter(id => !ids.has(id))
  })
}

export function duplicatePage(id: string): void {
  const snapshot = getData()
  const src = snapshot.pages[id]
  if (!src) return
  let newId = ''
  act((d) => {
    const copies = new Map<string, string>()
    const panelIds = new Map<string, string>()
    const clone = (pid: string, parent: string | null): string => {
      const o = snapshot.pages[pid]
      const nid = uid()
      const copy: Page = { ...structuredClone(o), id: nid, parentId: parent, children: [], createdAt: Date.now(), updatedAt: Date.now(), favorite: false }
      if (pid === id) copy.title = (o.title || 'Untitled') + ' (copy)'
      copy.title = availablePageTitle(d.pages, copy)
      copies.set(pid, nid)
      const renew = (blocks: Page['blocks']): void => {
        for (const b of blocks) {
          const fresh=uid()
          panelIds.set(pid+'/block/'+b.id,fresh)
          b.id=fresh
          b.cols?.forEach(renew)
        }
      }
      renew(copy.blocks)
      for (const panel of copy.widgets ?? []) {
        const fresh=uid()
        panelIds.set(pid+'/widget/'+panel.id,fresh)
        panel.id=fresh
      }
      d.pages[nid] = copy
      for (const coll of ['tasks', 'habits', 'goals', 'metrics', 'journal'] as const) {
        const c = d[coll] as Record<string, any>
        for (const v of Object.values(snapshot[coll]).filter(x => x.pageId === pid)) {
          const cid = uid()
          c[cid] = { ...structuredClone(v), id: cid, pageId: nid }
        }
      }
      copy.children = o.children.filter((c) => !d.pages[c]?.deletedAt).map((c) => clone(c, nid))
      if (o.type === 'database') {
        for (const r of Object.values(d.pages).filter((x) => x.rowOf === pid && !x.deletedAt)) {
          const rid = clone(r.id, null)
          d.pages[rid].rowOf = nid
          d.pages[rid].favorite = false
        }
      }
      return nid
    }
    newId = clone(id, src.parentId)
    const relinkPanel = (link: import('../../shared/page-panel-sources').WidgetSource): import('../../shared/page-panel-sources').WidgetSource => {
      const page = link.page && copies.get(link.page)
      if (!page) return link
      const next = link.pageView ? page : panelIds.get(link.page+(link.block?'/block/':'/widget/')+link.id)
      return next ? {...link,page,id:next} : link
    }
    const relink = (blocks: Page['blocks']): void => {
      for (const b of blocks) {
        if ((b.type === 'tool' || b.type === 'database') && b.ref) b.ref = copies.get(b.ref) ?? b.ref
        if (b.widgetSource) b.widgetSource=relinkPanel(b.widgetSource)
        b.cols?.forEach(relink)
      }
    }
    for (const copied of copies.values()) {
      const page = d.pages[copied]
      relink(page.blocks)
      for (const panel of page.widgets ?? []) if (panel.config.panelLink) panel.config.panelLink=relinkPanel(panel.config.panelLink)
    }
    if (src.type === 'doc') {
      const oldSource = titledSource(snapshot.pages, src)
      const newSource = oldSource && copies.get(oldSource.id)
      if (newSource) {
        const title = availablePageTitle(d.pages, { ...d.pages[newId], title: d.pages[newSource].title })
        d.pages[newId].title = d.pages[newSource].title = title
      }
    }
    const list = src.parentId ? d.pages[src.parentId].children : d.rootOrder
    list.splice(list.indexOf(id) + 1, 0, newId)
  })
  if (newId) openPage(newId)
}

/** Move page `id` to be a child of `parentId` (null = root) at `index`. */
export function movePage(id: string, parentId: string | null, index: number, sidebarSection?: string | null): void {
  act((d) => {
    if (id === parentId) return
    if (parentId && descendants(d, id).includes(parentId)) return
    const p = d.pages[id]
    if (!p || p.deletedAt || (parentId && (!d.pages[parentId] || d.pages[parentId].deletedAt))) return
    p.rowOf = null
    const fromList = p.parentId ? d.pages[p.parentId].children : d.rootOrder
    const fromIdx = fromList.indexOf(id)
    if (fromIdx >= 0) fromList.splice(fromIdx, 1)
    const toList = parentId ? d.pages[parentId].children : d.rootOrder
    let i = index
    if (fromList === toList && fromIdx >= 0 && fromIdx < index) i -= 1
    toList.splice(Math.max(0, Math.min(i, toList.length)), 0, id)
    p.parentId = parentId
    if (parentId) {
      d.pages[parentId].expanded = true
      delete p.sidebarSection
    } else if (sidebarSection !== undefined) placePageInSidebar(d.settings, p, sidebarSection)
  })
}

// ---------- tasks ----------
export function addTask(pageId: string, partial: Partial<Task> & { title: string }): string {
  const id = uid()
  act((d) => {
    const orders = Object.values(d.tasks).filter((t) => t.pageId === pageId).map((t) => t.order)
    d.tasks[id] = {
      id,
      pageId,
      notes: '',
      status: 'todo',
      done: false,
      createdAt: Date.now(),
      due: null,
      time: null,
      priority: 0,
      difficulty: 'easy',
      stat: null,
      tags: [],
      subtasks: [],
      repeat: 'none',
      order: orders.length ? Math.max(...orders) + 1 : 0,
      ...partial
    }
    const added = d.tasks[id]
    if (!added.assignee && typeof added.repeat === 'object') added.assignee = added.repeat.rotation?.[0]
    for (const t of partial.tags ?? []) if (!d.tags[t]) d.tags[t] = '#8e8e93'
  })
  return id
}

export function updateTask(id: string, fn: (t: Task) => void, key?: string): void {
  act(d => {
    const task = d.tasks[id]
    if (!task) return
    const oldDue = task.due
    const oldRemindAt = task.remindAt
    const repeat = task.repeat
    fn(task)
    if (repeat !== task.repeat) {
      delete task.scheduledFor
      delete task.scheduledTime
    }
    if (task.due !== oldDue) {
      if (repeat === task.repeat && task.repeat !== 'none' && validDay(oldDue) && !task.scheduledFor) task.scheduledFor = oldDue
      if (task.remindAt === oldRemindAt && validDay(oldDue) && validDay(task.due)) task.remindAt = shiftTaskReminder(task.remindAt,oldDue,task.due)
      task.reminded = false
      delete task.remindedFor
    }
  }, {key})
}

export function moveTaskToPlanner(id:string, pageId:string):void {
  let name:string|undefined
  act(data=>{
    const task=data.tasks[id]
    const page=data.pages[pageId]
    if (!task || task.pageId===pageId || !page || page.deletedAt || page.template || page.locked ||
        !['tasks','board','project','today'].includes(page.type)) return
    task.order=Object.values(data.tasks).reduce((max,item)=>item.pageId===pageId?Math.max(max,item.order):max,-1)+1
    task.pageId=pageId
    name=page.title || 'Untitled planner'
  })
  if (name) toast('Moved to '+name,{undo:true})
}

export function wouldCycle(tasks:AppData['tasks'], id:string, parent:string):boolean {
  const seen=new Set([id])
  for(let next:string|undefined=parent;next;next=tasks[next]?.blockedBy){if(seen.has(next))return true;seen.add(next)}
  return false
}
export function setTaskDone(id: string, done: boolean): void {
  const data=getData(), parent=data.tasks[data.tasks[id]?.blockedBy??'']
  if(done&&parent&&!parent.done&&!parent.archived&&!data.pages[parent.pageId]?.deletedAt){toast('Complete '+parent.title+' first');return}
  act((d) => {
    const t = d.tasks[id]
    if (!t || t.done === done) return
    t.done = done
    if (done) for (const step of t.subtasks) {
      if (step.startedAt) {
        step.elapsedMs = (step.elapsedMs || 0) + Math.max(0,Date.now()-step.startedAt)
        delete step.startedAt
      }
    }
    t.status = done ? 'done' : 'todo'
    t.doneAt = done ? Date.now() : null
    if (done) {
      emit(d, { on: 'task', src: 'task:' + t.id, label: t.title || 'Task', scope: t.pageId, tags: t.tags })
      if (t.repeat !== 'none') {
        const due = t.due ?? today()
        const next = nextTaskDate(t.repeat, t.scheduledFor || due, today())
        if (next) {
          const nid = uid()
          const people = typeof t.repeat === 'object' ? t.repeat.rotation : undefined
          const assignee = people?.length ? people[(people.indexOf(t.assignee || '')+1)%people.length] : t.assignee
          d.tasks[nid] = {
            ...t, assignee, id: nid, time: t.scheduledTime === undefined ? t.time : t.scheduledTime, scheduledTime: undefined, done: false, status: 'todo', doneAt: null, due: next, createdAt: Date.now(),
            remindAt: shiftTaskReminder(t.remindAt, due, next), reminded: false, remindedFor: undefined, scheduledFor: undefined,
            tags: [...t.tags], repeat: normalizeRepeat(typeof t.repeat==='object'&&t.repeat.remaining?{...t.repeat,remaining:t.repeat.remaining-1}:t.repeat),
            subtasks: t.subtasks.map(s => ({ ...s, done: false, startedAt: undefined, elapsedMs: undefined }))
          }
        }
        t.repeat = 'none'
        delete t.scheduledFor
        delete t.scheduledTime
      }
    } else {
      unemit(d, 'task:' + t.id)
    }
  })
}

/** Move every open overdue task (optionally only on one page) to today. */
export function moveOverdueToToday(pageId?: string): number {
  const t0 = today()
  const ids = Object.values(getData().tasks).filter((t) => !t.done && !t.archived && t.due && t.due < t0 && (!pageId || t.pageId === pageId)).map((t) => t.id)
  if (!ids.length) return 0
  act((d) => {
    for (const id of ids) {
      const t = d.tasks[id]
      if (t.repeat !== 'none' && validDay(t.due) && !t.scheduledFor) t.scheduledFor = t.due
      if (t.remindAt) {
        t.remindAt = shiftTaskReminder(t.remindAt, t.due ?? dayKey(new Date(t.remindAt)), t0)
        t.reminded = false
      }
      t.due = t0
    }
  })
  toast(`Moved ${ids.length} task${ids.length === 1 ? '' : 's'} to today`, { undo: true })
  return ids.length
}

export function snoozeTask(id: string, due: string, time?: string | null): void {
  const task = getData().tasks[id]
  if (!task || task.done) return
  if (!validDay(due) || due < today() || (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) return
  updateTask(id,t=>{
    if (t.remindAt && !t.due) t.remindAt = shiftTaskReminder(t.remindAt,dayKey(new Date(t.remindAt)),due)
    if (time !== undefined && time !== t.time) {
      if (t.repeat !== 'none' && t.scheduledTime === undefined) t.scheduledTime = t.time ?? null
      t.time = time
      t.reminded = false
      delete t.remindedFor
    }
    t.due = due
  })
  toast(`Snoozed to ${friendlyDay(due).toLowerCase() === 'tomorrow' ? 'tomorrow' : friendlyDay(due)}`, { undo: true })
}

export function deleteTask(id: string): void {
  const task = getData().tasks[id]
  if (!task) return
  confirmAction({
    title: 'Delete task?',
    message: 'Delete "' + (task.title || 'Untitled') + '" from its planner?',
    action: 'Delete task',
    confirm: () => {
      act(d => { delete d.tasks[id] })
      toast('Task deleted', { undo: true })
    }
  })
}

// ---------- generic collections ----------
type Coll = 'habits' | 'journal' | 'goals' | 'metrics'
export function upsert<K extends Coll>(coll: K, item: AppData[K][string]): void {
  act((d) => { (d[coll] as any)[(item as any).id] = item })
}
export function patch<K extends Coll>(coll: K, id: string, fn: (x: AppData[K][string]) => void, key?: string): void {
  act((d) => { const x = (d[coll] as any)[id]; if (x) fn(x) }, { key })
}
export function removeItem(coll: Coll, id: string, label = 'item'): void {
  if (!getData()[coll][id]) return
  confirmAction({
    title: 'Delete ' + label + '?',
    message: 'This removes the ' + label + ' and its saved history. You can use Undo to restore it.',
    action: 'Delete ' + label,
    confirm: () => {
      act(d => { delete d[coll][id] })
      toast('Deleted ' + label, { undo: true })
    }
  })
}

export function setSettings(fn: (s: AppData['settings']) => void, _key?: string): void {
  act((d) => fn(d.settings), { history: false })
}

export function setAppearance(edit: (s: AppData['settings']) => void, key?: string): void {
  setSettings(settings => {
    edit(settings)
    settings.look.preset = 'custom'
    settings.themeDirty = true
    delete settings.activeTheme
  }, key)
}

export function pageItems<T extends { pageId: string; order?: number }>(c: Record<string, T>, pageId: string): T[] {
  return Object.values(c).filter((x) => x.pageId === pageId).sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
}
