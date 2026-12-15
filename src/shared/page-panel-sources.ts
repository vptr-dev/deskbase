import type { AppData, Block, DeskWidget, Page, Widget, WidgetType } from '../renderer/src/types'
import { isDesktopLauncher } from './desktop-launcher'
import { isSystemPanel } from './system-controls'

export interface WidgetSource { page: string | null; id: string; block?: boolean; pageView?: boolean; whole?: boolean }

// These settings belong to the desktop placement, even when content moves to a page.
export function resetDesktopPanelAppearance(panel: DeskWidget): void {
  const { desktopDetails } = panel.style
  panel.style = desktopDetails ? { desktopDetails } : {}
  panel.config.followDesktopAppearance = true
}

export const desktopPointerKeys = ['pointerAway','awayOpacity','awayDelay','middleAction','middlePage'] as const

const standalone = new Set<WidgetType>([
  'desktop-mode','clock','worldclock','timeleft','moon','weather','daylight','system','app-usage','gpu','battery','brightness','network','media',
  'focus','timer','stopwatch','search','launcher','game-launcher','app-launcher','workspaces','text','panel-toggle','image','quote','countdown','volume','wifi','accessibility','button',
  'cpu','ram','disk','shortcuts','screen-time','word-definition','agenda'
])
export const isStandaloneDesktopPanel = (type: WidgetType): boolean => standalone.has(type)
export const requiresWindowsPanel = (type: WidgetType): boolean =>
  ['desktop-mode','screen-time','panel-toggle','system','cpu','ram','disk','app-usage','gpu','network','battery','media'].includes(type) || isDesktopLauncher(type) || isSystemPanel(type)

export function pagePanel(page: Page, whole = false): Widget | undefined {
  const map: Partial<Record<Page['type'], WidgetType>> = {
    doc:'pageview', tasks:'tasks', board:'tasks', project:'tasks', calendar:'calendar', list:'list', reading:'reading',
    habits:'habits', goals:'goals', dashboard:'dashboard', database:'database', wishlist:'wishlist', workout:'workout', study:'study'
  }
  const type = !whole && Object.hasOwn(map, page.type) ? map[page.type]! : 'pageview'
  if (!type || (page.type==='doc' && page.view?.folder)) return
  const config=type==='database'?{dbId:page.id}:type==='calendar'?{calendarSourceIds:[page.id]}:{pageId:page.id}
  return { id:page.id, type,title:page.title || 'Untitled page',config:{...config,...(type==='tasks'?{filter:'all'}:{})},x:0,y:0,w:4,h:4 }
}

export function ensureDesktopPanelSource(data: Pick<AppData,'pages'|'rootOrder'>, panel: DeskWidget, name?: string): void {
  if (panel.config?.deskLink || isStandaloneDesktopPanel(panel.type)) return
  let page=Object.values(data.pages).find(page=>page?.type==='dashboard' && page.view?.desktopPanelSources && !page.deletedAt)
  if (!page) {
    let id='desktop-panel-sources'
    for(let index=2;Object.hasOwn(data.pages,id);index++)id='desktop-panel-sources-'+index
    let title='Desktop panels'
    const names=new Set(Object.values(data.pages).map(page=>page?.title))
    for(let index=2;names.has(title);index++)title='Desktop panels '+index
    page={id,title,type:'dashboard',icon:'monitor',parentId:null,children:[],blocks:[],widgets:[],view:{desktopPanelSources:true,cols:12},
      createdAt:panel.createdAt || 1,updatedAt:panel.createdAt || 1}
    data.pages[id]=page
  }
  const widgets=page.widgets??=[]
  let id='panel-'+panel.id
  for(let index=2;widgets.some(widget=>widget.id===id);index++)id='panel-'+panel.id+'-'+index
  const base=panel.title?.trim() || name?.trim() || panel.type.split('-').map(word=>word[0].toUpperCase()+word.slice(1)).join(' ')
  let title=base
  for(let index=2;widgets.some(widget=>widget.title===title);index++)title=base+' '+index
  const content = { ...panel.config }
  const placement: Record<string, any> = {}
  for (const key of ['pinnedEverywhere','visibleInSpaces','displayId','clickThrough','databaseDisplay','followDesktopAppearance',...desktopPointerKeys]) {
    if (Object.hasOwn(content,key)) placement[key] = content[key]
    delete content[key]
  }
  const y=widgets.reduce((max,widget)=>Math.max(max,widget.y+widget.h),0)
  widgets.push({id,type:panel.type,config:content,title,x:0,y,w:5,h:4})
  panel.config={...placement,deskLink:{page:page.id,id}}
}

const legacyGameFields = [
  { id:'field-0',label:'Game or group',kind:'text' }, { id:'field-1',label:'Start time',kind:'time' },
  { id:'field-2',label:'Setup',kind:'checklist' }, { id:'field-3',label:'Ideas for next time',kind:'note' }
]

export function migratePagePanels(data: Pick<AppData,'pages'|'rootOrder'|'desktop'>): void {
  const isCalculator = (type: unknown): boolean => type === 'calculator'
  const retainFields = (config: Record<string, any>): void => {
    if (!Array.isArray(config.fields)) config.fields=legacyGameFields.map(field=>({...field}))
  }
  const convert = (panel: Widget | DeskWidget): void => {
    if ((panel.type as string)!=='game-session') return
    panel.type='custom-tracker'
    retainFields(panel.config??={})
  }
  const walk = (blocks: Block[]): void => {
    for (let index = blocks.length - 1; index >= 0; index--) {
      if (isCalculator(blocks[index]?.panelType)) blocks.splice(index, 1)
    }
    for(const block of blocks){
      if(!block || typeof block!=='object')continue
      if ((block.panelType as string)==='game-session') {
        block.panelType='custom-tracker'
        retainFields(block.panelConfig??={})
      }
      for (const nested of Array.isArray(block.cols)?block.cols:[]) if (Array.isArray(nested)) walk(nested)
    }
  }
  for (const page of Object.values(data.pages)) {
    if (!page || typeof page!=='object') continue
    if (Array.isArray(page.blocks)) walk(page.blocks)
    if (Array.isArray(page.widgets)) {
      page.widgets = page.widgets.filter(panel => panel && !isCalculator(panel.type))
      page.widgets.forEach(convert)
    }
  }
  for (const set of Array.isArray(data.desktop?.templates)?data.desktop.templates:[]) if (Array.isArray(set?.panels)) {
    set.panels = set.panels.filter(panel => panel && !isCalculator(panel.type))
    set.panels.forEach(convert)
  }
  if (Array.isArray(data.desktop?.widgets)) data.desktop.widgets = data.desktop.widgets.filter(panel => panel && !isCalculator(panel.type))
  for (const panel of Array.isArray(data.desktop?.widgets)?data.desktop.widgets:[]) {
    if (!panel || typeof panel.id!=='string' || typeof panel.type!=='string' || !panel.type) continue
    convert(panel)
    ensureDesktopPanelSource(data,panel)
  }
}
