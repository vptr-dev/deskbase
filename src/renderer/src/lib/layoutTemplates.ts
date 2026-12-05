import { placePageInSidebar } from './sidebarSections'
import { availablePageTitle, unusedName } from './pageNames'
import type { AppData, Block, ButtonAction, DeskWidget, Page } from '../types'
import { act, getData } from '../store'
import { newPage } from './defaults'
import { uid } from './util'
import { ensureDesktopPanelSource, type WidgetSource } from '../../../shared/page-panel-sources'
import { currentAppWorkspace } from './workspaces'

export type TemplateMode = 'linked' | 'fresh'
type PanelConfig = Record<string, any>

// A single copy table per layout keeps two widgets pointed at the same new planner.
function layoutCopier(snapshot: AppData, d: AppData, mode: TemplateMode) {
  const pages = new Map<string, string>()
  const metrics = new Map<string, string>()
  const defaults = new Map<string, string>()
  const widgetIds = new Map<string, string>()
  function source(id: string, parent: string | null): string {
    if (!id || mode === 'linked' || !snapshot.pages[id] || snapshot.pages[id].deletedAt) return id
    return pages.get(id) ?? copyPage(id, parent)
  }
  function action(a: ButtonAction | undefined, parent: string | null): void {
    if (!a) return
    if (a.pageId) a.pageId = source(a.pageId, parent)
    if (a.kind === 'page') a.target = source(a.target, parent)
    a.then?.forEach(step => action(step, parent))
  }
  function copyLink(link:WidgetSource,parent:string|null):WidgetSource {
    if (link?.page) {
      const page=source(link.page,parent)
      if (page!==link.page) return {...link,page,id:link.pageView?page:link.block?link.id:widgetIds.get(link.page+'/'+link.id) ?? link.id}
    }
    return link
  }
  function config(c: PanelConfig, parent: string | null, type: DeskWidget['type']): void {
    if (Array.isArray(c.relatedPanels)) c.relatedPanels=c.relatedPanels.map((link:WidgetSource)=>copyLink(link,parent))
    if (c.deskLink) { c.deskLink=copyLink(c.deskLink,parent); return }
    if (c.panelLink) { c.panelLink=copyLink(c.panelLink,parent); return }
    if(Array.isArray(c.extraSources))c.extraSources=c.extraSources.map((id:string)=>source(id,parent))
    if(Array.isArray(c.calendarSourceIds))c.calendarSourceIds=c.calendarSourceIds.map((id:string)=>source(id,parent))
    if(Array.isArray(c.extraPages))c.extraPages=c.extraPages.map((id:string)=>source(id,parent))
    if (mode === 'fresh' && !c.pageId && ['tasks','quickadd','wishlist','list','study','reading','workout'].includes(type)) {
      const kind = type === 'reading' || type === 'workout' || type === 'study' || type === 'list' || type === 'wishlist' ? type : 'tasks'
      const original = Object.values(snapshot.pages).find(p => p.type === kind && !p.deletedAt)
      if (original) c.pageId = original.id
      else {
        if (!defaults.has(kind)) {
          const p = newPage(kind, undefined, parent)
          p.title = availablePageTitle(d.pages, p)
          d.pages[p.id] = p; (parent ? d.pages[parent].children : d.rootOrder).push(p.id); defaults.set(kind, p.id)
        }
        c.pageId = defaults.get(kind)
      }
    }
    if (mode === 'fresh' && type === 'tracker' && !c.metricId) c.metricId = Object.values(snapshot.metrics).find(m => snapshot.pages[m.pageId] && !snapshot.pages[m.pageId].deletedAt)?.id
    for (const key of ['pageId', 'dbId', 'sourcePageId']) if (c[key]) c[key] = source(c[key], parent)
    if (mode === 'fresh' && snapshot.metrics[c.metricId]) {
      source(snapshot.metrics[c.metricId].pageId, parent)
      c.metricId = metrics.get(c.metricId) ?? c.metricId
    }
    action(c.action, parent); action(c.footerButton?.action, parent)
    if (mode==='fresh') for (const [variant,settings] of Object.entries(c.panelModes ?? {})) {
      if (settings && typeof settings==='object') config(settings as PanelConfig,parent,variant as DeskWidget['type'])
    }
  }
  function copyPage(id: string, parent: string | null, title?: string): string {
    const old = snapshot.pages[id]
    const newId = uid()
    pages.set(id, newId)
    const now = Date.now()
    const p: Page = { ...structuredClone(old), id: newId, title: title || old.title, parentId: parent, children: [],
      template: undefined, createdAt: now, updatedAt: now, source: null, favorite: false, rowOf: null, props: undefined }
    if (mode === 'fresh') p.title = availablePageTitle(d.pages, p)
    d.pages[newId] = p
    if(mode==="fresh"&&Array.isArray(p.view?.sourceIds))p.view.sourceIds=p.view.sourceIds.map((id:string)=>source(id,parent))
    if (parent && d.pages[parent]) d.pages[parent].children.push(newId)
    else d.rootOrder.push(newId)
    for (const widget of p.widgets ?? []) {
      const next=uid()
      widgetIds.set(id+'/'+widget.id,next)
      widget.id=next
    }
    // Block ids are scoped to a page. Keeping them preserves references to the copied toggles.
    if (mode === 'fresh') {
      if (p.wishlist) { p.wishlist.items = []; p.wishlist.trash = [] }
      if(p.workouts)p.workouts=[]
      if (p.entries) p.entries = p.entries.map(e=>({...e,done:0}))
      if (p.cards) p.cards = p.cards.map(c=>({...c,interval:0,due:''}))
      if (p.study) p.study = {...p.study, reviews:[],lastPaper:undefined}
      if (p.lab) p.lab = {parts:[],pins:[],runs:[]}
      if (p.home) p.home={...p.home,photos:[],scratch:undefined,notice:undefined,memory:{},shutdown:p.home.shutdown?.map(t=>({...t,day:undefined}))}
      if (p.mediaQueue) p.mediaQueue = {...p.mediaQueue,entries:[]}
      if (p.money) p.money={...p.money,expenses:[],subscriptions:[],funds:[],bills:[],budgets:[]}
      if (p.outings) p.outings={contacts:[],trips:[],occasions:[],appliances:[],errands:[],parcels:[],rooms:[]}
      if (p.household) p.household = {...p.household,meals:[],stock:[],receipts:[],care:undefined,
        routine:p.household.routine?{...p.household.routine,checkins:[]}:undefined}
      for (const m of Object.values(snapshot.metrics).filter(m => m.pageId === id)) {
        const mid = uid(); metrics.set(m.id, mid)
        d.metrics[mid] = { ...structuredClone(m), id: mid, pageId: newId, entries: [], name: unusedName(m.name,Object.values(d.metrics).map(metric=>metric.name)) }
      }
      for (const h of Object.values(snapshot.habits).filter(h => h.pageId === id)) {
        const hid = uid(); d.habits[hid] = { ...structuredClone(h), id: hid, pageId: newId, log: {} }
      }
    }
    const walk = (blocks: Block[]): void => {
      for (const b of blocks) {
        if ((b.type === 'tool' || b.type === 'database') && b.ref) b.ref = source(b.ref, newId)
        if (b.type === 'todo' && mode === 'fresh') b.checked = false
        if (b.type === 'todo' && mode === 'fresh') delete b.linkedTaskId
        if (b.type==='panel' && b.panelType && b.panelConfig) config(b.panelConfig,newId,b.panelType)
        if (b.type==='widget' && b.widgetSource) b.widgetSource=copyLink(b.widgetSource,newId)
        if (b.action?.kind === 'toggle' && b.action.pageId === id) b.action.pageId = newId
        action(b.action, newId); b.cols?.forEach(walk)
      }
    }
    walk(p.blocks)
    if (mode==='fresh') for (const entry of p.entries ?? []) walk(entry.blocks ?? [])
    for (const w of p.widgets ?? []) config(w.config, newId, w.type)
    if (p.db && mode === 'fresh') for (const row of Object.values(snapshot.pages).filter(r => r.rowOf === id && r.template && !r.deletedAt)) {
      const rid = uid(); d.pages[rid] = { ...structuredClone(row), id: rid, parentId: null, rowOf: newId, children: [], createdAt: now, updatedAt: now }
    }
    return newId
  }
  return { copyPage, config }
}

export function createFromPageLayout(templateId: string, parent: string | null, title: string | undefined, mode: TemplateMode, tags?: string[], sectionId?: string | null): string {
  const snapshot = getData()
  let id = ''
  act(d => {
    const page = snapshot.pages[templateId]
    const copier = layoutCopier(snapshot, d, mode)
    id = copier.copyPage(templateId, parent, title)
    if (sectionId !== undefined) placePageInSidebar(d.settings, d.pages[id], sectionId)
    if (tags?.length) d.pages[id].tags = [...new Set([...d.pages[id].tags ?? [], ...tags])]
    if (mode === 'linked' && !['doc','dashboard'].includes(page.type)) {
      const copy = d.pages[id]
      copy.type = 'doc'; delete copy.db; delete copy.wishlist
      copy.blocks = [{ id: uid(), type: page.type === 'database' ? 'database' : 'tool', text: '', ref: page.id }]
    }
  })
  return id
}

export function createFromPanelLayout(templateId: string, name: string): string | undefined {
  const snapshot = getData()
  const template = snapshot.desktop.templates?.find(t => t.id === templateId)
  if (!template) return
  const space = uid()
  act(d => {
    const groups = new Map<string, string>()
    const ids = new Map(template.panels.map(panel=>[panel.id,uid()]))
    d.desktop.spaces.push({ id: space, workspaceId: currentAppWorkspace(snapshot.desktop).id, name: name.trim() || template.name, icon: 'monitor' })
    for (const original of template.panels) {
      const w: DeskWidget = structuredClone(original)
      w.id = ids.get(original.id)!; w.space = space; w.createdAt = Date.now()
      if (w.group) { if (!groups.has(w.group)) groups.set(w.group, uid()); w.group = groups.get(w.group) }
      delete w.config.pinnedEverywhere
      delete w.config.visibleInSpaces
      if (w.config.deskLink?.page===null && ids.has(w.config.deskLink.id)) w.config.deskLink.id=ids.get(w.config.deskLink.id)
      if (Array.isArray(w.config.toggleTargets)) w.config.toggleTargets=w.config.toggleTargets.map((id:string)=>ids.get(id) ?? id)
      ensureDesktopPanelSource(d,w)
      d.desktop.widgets.push(w)
    }
  })
  return space
}
