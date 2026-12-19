import { isDesktopLauncher, type CustomShortcut } from '../../../shared/desktop-launcher'
import { migratePagePanels } from '../../../shared/page-panel-sources'
import { listOptions, type ListValue } from './listFields'
import { normalizeHousehold } from './household'
import { wishlistCategories } from './wishlist'
import { normalizeDesktopDetails } from './desktopPanelDetails'
import type { AppData, AssistantChat, AssistantMessage, AssistantPreset, AssistantSettings, Block, Connection, DbSchema, Desktop, Look, Page, PageType, Settings, WidgetStyle } from '../types'
import { emojiToIcon } from '../../../shared/emoji-icons'
import { serviceIds } from '../../../shared/services'
import { boardKey } from '../../../shared/trello'
import { normalizeRepeat, validDay } from './recurrence'
import { normalizeGoalQuantity } from './goalQuantity'
import { scrollbarStyle } from '../../../shared/scrollbar'
import { CURRENT_SCHEMA } from '../../../main/migrations'
import { normalizeSystemConfig } from './systemMetrics'
import { normalizeBrightnessConfig } from '../../../shared/brightness'
import { screenTimePeriod } from '../../../shared/desktop-media'
import { normalizePanelModes } from '../../../shared/panel-families'
import { panelLayout } from '../../../shared/panel-layout'
import { boardOptions, boardStrings, isMoodBoard } from '../../../shared/mood-board'
import { normalizeFasting, spanDuration, streakUnits, validTime } from './timeTracking'
import { uid } from './util'
import { gridAppearance, gridMode, gridOrigin } from '../../../shared/desktop-grid'
import { currencyCode, DEFAULT_CURRENCY, emptyMoney } from './money'
import { cleanTags } from './tags'
import { normalizeCatalogTags } from './catalogTags'
import { normalizePageHeader } from './pageHeader'
import { normalizeSidebarSections } from './sidebarSections'
import { blockAlignments, validBlockWidth } from './blockLayout'

/** Matches CURRENT_SCHEMA in src/main/migrations.ts (saving stamps that value anyway). */
export const SCHEMA = CURRENT_SCHEMA

export const PAGE_TYPES: { type: PageType; name: string; icon: string; desc: string }[] = [
  { type: 'doc', name: 'Page', icon: 'file-text', desc: 'Notes and documents' },
  { type: 'database', name: 'Database', icon: 'database', desc: 'Table, board, gallery, calendar' },
  { type: 'dashboard', name: 'Dashboard', icon: 'layout-dashboard', desc: 'Panels you arrange on a grid' },
  { type: 'tasks', name: 'Task planner', icon: 'square-check-big', desc: 'Schedule tasks with dates, reminders and repeats' },
  { type: 'project', name: 'Project', icon: 'briefcase', desc: 'Project tasks and a linked Trello board' },
  { type: 'board', name: 'Board', icon: 'square-kanban', desc: 'Kanban columns' },
  { type: 'calendar', name: 'Calendar', icon: 'calendar', desc: 'Month, week and agenda' },
  { type: 'habits', name: 'Habits', icon: 'repeat', desc: 'Daily habits and streaks' },
  { type: 'homehub', name:'Home', icon:'home', desc:'Morning view, photos, routines and memories' },
  { type: 'mediaqueue', name:'Media queue', icon:'play', desc:'Saved videos, articles and podcast episodes' },
  { type: 'money', name:'Money tracker', icon:'wallet', desc:'Expenses, subscriptions, bills and savings' },
  { type: 'outings', name:'People & trips', icon:'map', desc:'Contacts, trips, errands and home inventory' },
  { type: 'household', name: 'Household', icon: 'home', desc: 'Recipes, weekly meals and household stock' },
  { type: 'journal', name: 'Journal', icon: 'notebook-pen', desc: 'Daily notes and entries' },
  { type: 'goals', name: 'Goals', icon: 'target', desc: 'Goals and milestones' },
  { type: 'list', name: 'Custom list', icon: 'list-checks', desc: 'Organize entries with typed fields, categories and checklists' },
  { type:'reading',name:'Reading list',icon:'book-open',desc:'Track books and pages read' },
  { type:'workout',name:'Workout log',icon:'activity',desc:'Record sets, reps and weight by exercise' },
  { type: 'study', name: 'Study deck', icon: 'graduation-cap', desc: 'Review flashcards by subject' },
  { type: 'wishlist', name: 'Wishlist', icon: 'shopping-bag', desc: 'Plan purchases and track your budget' },
  { type: 'tracker', name: 'Tracker', icon: 'chart-line', desc: 'Weight, sleep, water, anything' },
  { type: 'focus', name: 'Focus', icon: 'timer', desc: 'Pomodoro timer' },
  { type: 'today', name: 'Today', icon: 'sun', desc: 'Your day at a glance' },
  { type: 'review', name: 'Weekly review', icon: 'calendar-days', desc: 'Your week at a glance' }
]

export const typeInfo = (t: PageType): (typeof PAGE_TYPES)[number] =>
  PAGE_TYPES.find((p) => p.type === t) ?? PAGE_TYPES[0]

export const ACCENTS: { name: string; value: string }[] = [
  { name: 'Blue', value: '#0a84ff' },
  { name: 'Indigo', value: '#5e5ce6' },
  { name: 'Purple', value: '#bf5af2' },
  { name: 'Pink', value: '#ff375f' },
  { name: 'Red', value: '#ff453a' },
  { name: 'Orange', value: '#ff9f0a' },
  { name: 'Yellow', value: '#e5b000' },
  { name: 'Green', value: '#30d158' },
  { name: 'Mint', value: '#00c7be' },
  { name: 'Teal', value: '#40c8e0' },
  { name: 'Graphite', value: '#8e8e93' }
]

/** Page cover gradients; the colors live in styles.css as --cover-<id>. */
export const COVERS = ['dawn', 'ocean', 'forest', 'sunset', 'aurora', 'dusk', 'peach', 'slate', 'mint', 'berry', 'sand', 'night']

/** How a cover paints: one of the built-in gradients, or a picture from the web or this computer. */
export function coverStyle(c: string | null | undefined): React.CSSProperties | null {
  if (!c) return null
  if (COVERS.includes(c)) return { background: `var(--cover-${c})` }
  if (/^(https?:|data:image\/)/.test(c)) return { backgroundImage: `url("${c.replace(/"/g, '%22')}")`, backgroundSize: 'cover', backgroundPosition: 'center' }
  return null
}

/** Backdrops behind the glass; colors live in styles.css as --backdrop-<id>. 'mica' = the Windows material only. */
export const BACKDROPS: { id: string; name: string }[] = [
  { id: 'mica', name: 'Desktop' },
  { id: 'sky', name: 'Sky' },
  { id: 'peach', name: 'Peach' },
  { id: 'lilac', name: 'Lilac' },
  { id: 'mint', name: 'Mint' },
  { id: 'ocean', name: 'Ocean' },
  { id: 'sunset', name: 'Sunset' },
  { id: 'rose', name: 'Rose' },
  { id: 'forest', name: 'Forest' },
  { id: 'aurora', name: 'Aurora' },
  { id: 'midnight', name: 'Midnight' },
  { id: 'graphite', name: 'Graphite' },
  { id: 'paper', name: 'Paper' },
  { id: 'custom', name: 'Gradient' },
  { id: 'image', name: 'Picture' }
]

export const DEFAULT_LOOK: Look = {
  preset: 'glass',
  surface: 'glass',
  panelSurface: 'same',
  border: 60,
  borderWidth: 1,
  radius: 16,
  blur: 28,
  shine: 70,
  shadow: 45,
  saturation: 160,
  fontFamily: '',
  headingFamily: '',
  headingWeight: 650,
  lineHeight: 1.5,
  letterSpacing: 0,
  motion: 'normal',
  controlMotion: true,
  drawerMotion: true,
  panelMotion: 'slide',
  pageTransition: 'rise',
  iconStroke: 1.75,
  backdropImage: null,
  backdropBlur: 0,
  backdropDim: 0,
  gradient: { a: '#7ab8ff', b: '#c9b6ff', c: '#ffd1dc', angle: 135 },
  customCss: '',
  textTone: 'auto',
  textLight: '#2b2d33',
  textDark: '#f2f3f8',
  textSoft: 35
}

export const DEFAULT_WIDGET_STYLE: WidgetStyle = {
  material: 'auto',
  tint: '',
  opacity: 50,
  radius: 18,
  text: '',
  accent: '',
  font: '',
  scale: 100,
  padding: 14,
  border: 60,
  borderWidth: 1,
  borderColor: '',
  titleStyle: 'caps',
  shadow: false,
  header: true,
  align: 'start',
  theme: 'auto',
  blur: 28
}

const MAIN_WORKSPACE = { id: 'main', name: 'Main', icon: 'layout' }
export const MAIN_SPACE = { id: 'main', name: 'Main', icon: 'monitor', workspaceId: MAIN_WORKSPACE.id }
export const DEFAULT_DESKTOP_STYLE: WidgetStyle = { ...DEFAULT_WIDGET_STYLE, theme:'dark', accent:'#0a84ff', material:'acrylic' }
export const DEFAULT_DESKTOP: Desktop = { enabled: true, workspaces: [MAIN_WORKSPACE], spaces: [MAIN_SPACE], active: 'main', style: { ...DEFAULT_DESKTOP_STYLE }, widgets: [], snap: true, grid: 8 }

export const COLORS = ['#0a84ff', '#5e5ce6', '#bf5af2', '#ff375f', '#ff453a', '#ff9f0a', '#e5b000', '#30d158', '#00c7be', '#40c8e0', '#8e8e93', '#a2845e']

/** New data follows the system clock: 24-hour unless the locale writes 12-hour times. */
function localUses24h(): boolean {
  try {
    const hc = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hourCycle
    return hc === 'h23' || hc === 'h24'
  } catch {
    return false
  }
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  accent: '#0a84ff',
  material: 'mica',
  fontSize: 14,
  density: 'comfortable',
  font: 'system',
  sidebarWidth: 248,
  sidebarCollapsed: false,
  weekStart: 1,
  use24h: localUses24h(),
  place: null,
  defaultCurrency: DEFAULT_CURRENCY,
  fahrenheit: false,
  lastPage: null,
  focusMinutes: 25,
  breakMinutes: 5,
  longBreakMinutes: 15,
  longBreakEvery: 4,
  autoUpdate: true,
  sounds: true,
  notifications: true,
  showCompleted: true,
  confirmDelete: true,
  reduceMotion: false,
  spellcheck: true,
  glassStrength: 55,
  backdrop: 'sky',
  look: { ...DEFAULT_LOOK },
  notionSync: true,
  closeToTray: false,
  quickAddHotkey: true
}

export const databaseStarters = [
  { id:'checklist', name:'Checklist database', icon:'list-todo', description:'Track items with a completion checkbox and due date' },
  { id:'directory', name:'Directory database', icon:'folder', description:'Organize resources by category with links and notes' },
  { id:'schedule', name:'Schedule database', icon:'calendar', description:'Plan dated items in calendar and table views' }
] as const

export type DatabaseStarter = (typeof databaseStarters)[number]['id']

export function newDatabase(starter?: DatabaseStarter): DbSchema {
  const db: DbSchema = {
    props: [
      { id: uid(), name: 'Status', type: 'status', options: [
        { id: uid(), name: 'Not started', color: '#8e8e93' },
        { id: uid(), name: 'In progress', color: '#0a84ff' },
        { id: uid(), name: 'Done', color: '#30d158' }
      ] },
      { id: uid(), name: 'Tags', type: 'multi', options: [] },
      { id: uid(), name: 'Date', type: 'date' }
    ],
    views: [{ id: uid(), name: 'Table', type: 'table', filters: [], hidden: [] }]
  }
  if (starter === 'checklist') {
    const check = { id:uid(), name:'Done', type:'checkbox' as const }
    db.props = [check, db.props[2], db.props[1]]
    db.views.unshift({ id:uid(), name:'Checklist', type:'checklist', checkProp:check.id, cardProps:[db.props[1].id] })
  }
  if (starter === 'directory') {
    const category = { id:uid(), name:'Category', type:'select' as const, options:[
      { id:uid(), name:'Resources', color:COLORS[0] }, { id:uid(), name:'Reference', color:COLORS[3] }
    ] }
    const url = { id:uid(), name:'Link', type:'url' as const }
    db.props = [category, url, { id:uid(), name:'Notes', type:'text' }]
    db.views.unshift({ id:uid(), name:'By category', type:'sections', groupBy:category.id, cardProps:[url.id] })
  }
  if (starter === 'schedule') {
    db.props.push({ id:uid(), name:'Location', type:'text' })
    db.views.unshift({ id:uid(), name:'Calendar', type:'calendar', dateProp:db.props[2].id })
  }
  return db
}

export function newPage(type: PageType, title?: string, parentId: string | null = null, defaultCurrency?: string): Page {
  const info = typeInfo(type)
  const now = Date.now()
  const page: Page = {
    id: uid(),
    title: title ?? (type === 'doc' ? '' : info.name),
    icon: type === 'doc' ? '' : info.icon,
    type,
    parentId,
    children: [],
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    blocks: [{ id: uid(), type: 'p', text: '' }],
    expanded: true,
    view: {}
  }
  if (type === 'database') page.db = newDatabase()
  if (type === 'dashboard') page.widgets = []
  if (type === 'money' && defaultCurrency) page.money = emptyMoney(defaultCurrency)
  if(type==='calendar')page.view={...page.view,sourceIds:[page.id]}
  return page
}

/** A brand new workspace is empty: no pages until you make them. */
export function freshData(): AppData {
  return {
    schema: SCHEMA,
    pages: {},
    rootOrder: [],
    tasks: {},
    habits: {},
    journal: {},
    goals: {},
    metrics: {},
    focus: [],
    settings: { ...DEFAULT_SETTINGS },
    recent: [],
    tags: {},
    assistant: { chats: [], active: null, settings: { ...DEFAULT_AI_SETTINGS, presets: DEFAULT_PRESETS.map((p) => ({ ...p })) } },
    countdowns: [],
    values: {},
    rules: [],
    desktop: { ...DEFAULT_DESKTOP, workspaces: [{ ...MAIN_WORKSPACE }], spaces: [{ ...MAIN_SPACE }], style: { ...DEFAULT_DESKTOP_STYLE }, widgets: [] },
    connections: []
  }
}

const obj = (x: any): Record<string, any> => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})

/** Fill in anything missing so older or hand-edited files always load. */
/** Keeps blocks well formed: an id and a text string each; columns hold lists of blocks. */
const optionalColor = (v: unknown): string | undefined => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined

function normBlocks(list: any[]): Block[] {
  return list.filter((b) => b && typeof b === 'object').map((b) => {
    const out: Block = { ...b, id: typeof b.id === 'string' && b.id ? b.id : uid(), type: typeof b.type === 'string' ? b.type : 'p', text: typeof b.text === 'string' ? b.text : '' }
    if (b.tags !== undefined) out.tags = cleanTags(b.tags)
    if (out.imageAlign !== undefined && !['left', 'center', 'right'].includes(out.imageAlign)) delete out.imageAlign
    if (!blockAlignments.some(option => option.value === out.layoutAlign)) delete out.layoutAlign
    if (!validBlockWidth(out.layoutWidth)) delete out.layoutWidth
    if (out.panelHeight !== undefined && (!Number.isFinite(out.panelHeight) || out.panelHeight < 48 || out.panelHeight > 4000)) delete out.panelHeight
    if (out.imageAlt !== undefined && typeof out.imageAlt !== 'string') delete out.imageAlt
    if (out.type === 'embed' && out.url !== undefined && typeof out.url !== 'string') delete out.url
    if (out.embedHeight !== undefined && (!Number.isFinite(out.embedHeight) || out.embedHeight < 180 || out.embedHeight > 1000)) delete out.embedHeight
    if (out.iconColor !== undefined && !optionalColor(out.iconColor)) delete out.iconColor
    if (out.type === 'studio' || out.type === 'mood-board') out.entries = Array.isArray(b.entries) ? b.entries.filter((item:any)=>item && typeof item.id==='string').map((item:any)=>({...item,title:typeof item.title==='string'?item.title:'',notes:typeof item.notes==='string'?item.notes:''})) : []
    if (isMoodBoard(out)) {
      out.moodBoard=boardOptions(out)
      out.boardStrings=boardStrings(out.boardStrings,out.entries??[])
      out.type='mood-board'
    }
    if ((out.type === 'tool' || out.type === 'synced') && typeof out.ref !== 'string') delete out.ref
    if (out.type === 'connection' && typeof out.connectionId !== 'string') delete out.connectionId
    if (out.type === 'panel' && typeof out.panelType !== 'string') delete out.panelType
    if ((out.type === 'connection' || out.type === 'panel' || out.type === 'widget') && out.panelConfig !== undefined) {
      out.panelConfig = normalizePanelLayoutConfig(out.panelConfig)
    }
    if (out.type==='panel' && out.panelType && out.panelConfig) {
      normalizeSystemConfig(out.panelType,normalizePanelModes(out.panelType,out.panelConfig))
      if (out.panelType==='brightness') normalizeBrightnessConfig(out.panelConfig)
      if (out.panelType==='screen-time') out.panelConfig.screenPeriod=screenTimePeriod(out.panelConfig.screenPeriod).value
    }
    if (out.linkedTaskId !== undefined && (out.type!=='todo' || typeof out.linkedTaskId!=='string' || !out.linkedTaskId)) delete out.linkedTaskId
    if (out.type === 'widget' && (!out.widgetSource || typeof out.widgetSource.id !== 'string' || (out.widgetSource.page !== null && typeof out.widgetSource.page !== 'string'))) delete out.widgetSource
    if (out.type === 'section') {
      out.text = out.text.replace(/[\r\n]+/g,' ')
      out.cols = [Array.isArray(b.cols) ? b.cols.filter(Array.isArray).flatMap((group:any[])=>normBlocks(group)) : []]
      if (out.open !== false) delete out.open
    }
    if (out.type === 'columns' || out.type === 'tabs') {
      const min = out.type === 'columns' ? 2 : 1
      const cols = Array.isArray(b.cols) ? b.cols.filter(Array.isArray).map((c: any[]) => normBlocks(c)) : []
      while (cols.length < min) cols.push([])
      const filled: Block[][] = cols.map((c: Block[]) => (c.length ? c : [{ id: uid(), type: 'p', text: '' }]))
      out.cols = filled
      if (out.type === 'tabs') out.labels = filled.map((_, i) => (Array.isArray(b.labels) && typeof b.labels[i] === 'string' ? b.labels[i] : ''))
      if (out.type === 'columns') {
        const w = Array.isArray(b.widths) && b.widths.length === filled.length && b.widths.every((x: any) => Number(x) > 0) ? b.widths.map(Number) : undefined
        if (w) out.widths = w
        else delete out.widths
      }
    }
    return out
  })
}

export const DEFAULT_PRESETS: AssistantPreset[] = [
  { id: 'planner', name: 'Planner', icon: 'calendar-check', instructions: 'Act as a calm planning coach. Turn plans into dated tasks with realistic times, keep days light, and point out what can wait.' },
  { id: 'writer', name: 'Writer', icon: 'pen-line', instructions: 'Act as an editor. Keep the user\'s voice, make writing clearer and shorter, and show changed text in full.' },
  { id: 'study', name: 'Study coach', icon: 'graduation-cap', instructions: 'Act as a study coach. Explain simply, quiz the user with short questions, and plan revision in small sessions.' },
  { id: 'brainstorm', name: 'Brainstorm', icon: 'lightbulb', instructions: 'Give many varied ideas quickly as a list, then say which three look best and why.' }
]
export const DEFAULT_AI_SETTINGS: AssistantSettings = { instructions: '', access: 'ask', temperature: null, length: 'normal', effort: 'medium', presets: [] }

const CONN_KINDS = [...serviceIds, 'notion', 'calendar', 'rss', 'github', 'mail', 'todoist', 'mcp']
function normalizeConnections(raw: any): Connection[] {
  if (!Array.isArray(raw)) return []
  return raw.filter((c) => c && typeof c === 'object' && typeof c.id === 'string' && CONN_KINDS.includes(c.kind)).map((c) => ({
    id: c.id, kind: c.kind, ...((c.kind==='github'||c.kind==='linear')&&c.transport==='mcp'?{transport:'mcp' as const}:{}), name: typeof c.name === 'string' ? c.name : '', url: typeof c.url === 'string' ? c.url : '',
    color: typeof c.color === 'string' ? c.color : '#0a84ff', repos: Array.isArray(c.repos) ? c.repos.filter((r: any) => typeof r === 'string') : [],
    createdAt: Number(c.createdAt) || Date.now(), pauseUntil:validDay(c.pauseUntil)?c.pauseUntil:undefined,
    offline:Object.fromEntries(Object.entries(obj(c.offline)).filter(([,v]:[string,any])=>typeof v?.signature==='string' && v.result?.ok===true && Number.isFinite(v.result.at)).slice(-6)), ...(c.off ? { off: true } : {}),
    ...(c.account && typeof c.account === 'object' ? { account: { preset: String(c.account.preset ?? 'other'), host: String(c.account.host ?? ''), port: Number(c.account.port) || 993, user: String(c.account.user ?? '') } } : {})
  }))
}

function normalizeAssistant(raw: any): AppData['assistant'] {
  const r = obj(raw)
  const msg = (m: any): AssistantMessage | null => (m && typeof m.content === 'string' && (m.role === 'user' || m.role === 'assistant') ? { id: String(m.id ?? uid()), role: m.role, content: m.content, at: Number(m.at) || Date.now(), ...(Array.isArray(m.applied) ? { applied: m.applied } : {}), ...(m.tool ? { tool: true } : {}) } : null)
  let chats: AssistantChat[] = Array.isArray(r.chats) ? r.chats.filter((c: any) => c && c.id).map((c: any) => ({
    id: String(c.id), title: typeof c.title === 'string' ? c.title : 'Chat', pinned: Boolean(c.pinned), createdAt: Number(c.createdAt) || Date.now(), updatedAt: Number(c.updatedAt) || Date.now(),
    messages: (Array.isArray(c.messages) ? c.messages : []).map(msg).filter(Boolean), provider: c.provider ?? null, model: c.model ?? null, preset: c.preset ?? null
  })) : []
  // Data saved before chats existed had one list of messages.
  if (!Array.isArray(r.chats) && Array.isArray(r.messages) && r.messages.length) {
    const messages = r.messages.map(msg).filter(Boolean) as AssistantMessage[]
    const first = messages.find((m) => m.role === 'user')
    chats = [{ id: uid(), title: first ? first.content.slice(0, 48) : 'Chat', createdAt: messages[0]?.at ?? Date.now(), updatedAt: messages[messages.length - 1]?.at ?? Date.now(), messages }]
  }
  const st = obj(r.settings)
  const presets = Array.isArray(st.presets) ? st.presets.filter((p: any) => p && p.id && typeof p.name === 'string').map((p: any) => ({ id: String(p.id), name: p.name, icon: typeof p.icon === 'string' ? p.icon : 'sparkle', instructions: typeof p.instructions === 'string' ? p.instructions : '' })) : DEFAULT_PRESETS.map((p) => ({ ...p }))
  const settings: AssistantSettings = {
    sidebarWidth: num(st.sidebarWidth,300,600,380),
    presentation: st.presentation==='compact' || st.presentation==='reading' ? st.presentation : 'default',
    includeCurrentView: st.includeCurrentView!==false,
    instructions: typeof st.instructions === 'string' ? st.instructions.slice(0, 8000) : '',
    access: ['none', 'read', 'ask', 'auto'].includes(st.access) ? st.access : 'ask',
    temperature: typeof st.temperature === 'number' ? Math.max(0, Math.min(1.5, st.temperature)) : null,
    length: st.length === 'short' || st.length === 'long' ? st.length : 'normal',
    effort: st.effort === 'low' || st.effort === 'high' ? st.effort : 'medium',
    presets
  }
  const active = typeof r.active === 'string' && chats.some((c) => c.id === r.active) ? r.active : chats[0]?.id ?? null
  return { chats, active, settings }
}

export function normalize(raw: any): AppData {
  if (!raw || typeof raw !== 'object' || !raw.pages) return freshData()
  const base = freshData()
  const d: AppData = {
    ...base,
    ...raw,
    schema: Number.isSafeInteger(raw.schema) ? Math.max(SCHEMA, raw.schema) : SCHEMA,
    pages: obj(raw.pages),
    rootOrder: Array.isArray(raw.rootOrder) ? raw.rootOrder : Object.keys(raw.pages ?? {}),
    settings: normalizeSettings(raw.settings),
    focus: Array.isArray(raw.focus) ? raw.focus : [],
    recent: Array.isArray(raw.recent) ? raw.recent : [],
    tags: obj(raw.tags),
    assistant: normalizeAssistant(raw.assistant),
    countdowns: Array.isArray(raw.countdowns) ? raw.countdowns.filter((c: any) => c && typeof c === 'object' && c.id).map((c: any) => ({
      title:'',date:'',color:'#0a84ff',...c,icon:emojiToIcon(c.icon,'calendar'),
      mode:c.mode==='since'?'since':undefined,notes:typeof c.notes==='string'?c.notes:undefined,
      repeat:['weekly','fortnightly','monthly','yearly'].includes(c.repeat)?c.repeat:undefined,
      time:validTime(c.time)?c.time:undefined,endTime:validTime(c.endTime)?c.endTime:undefined,endDate:validDay(c.endDate)?c.endDate:undefined,
      goalDays:Number.isSafeInteger(c.goalDays) && c.goalDays>0?c.goalDays:undefined,remindAfterDays:Number.isSafeInteger(c.remindAfterDays) && c.remindAfterDays>0?c.remindAfterDays:undefined,
      unit:streakUnits.includes(c.unit)?c.unit:undefined,
      previousStarts:Array.isArray(c.previousStarts)?c.previousStarts.filter((item:any)=>item && spanDuration(item)>0):undefined,
      checklist:Array.isArray(c.checklist)?c.checklist.filter((item:any)=>item && typeof item.id==='string' && typeof item.text==='string').map((item:any)=>({...item,checked:!!item.checked})):undefined
    })) : [],
    fasting: normalizeFasting(raw.fasting),
    values: obj(raw.values),
    rules: Array.isArray(raw.rules) ? raw.rules.filter((r: any) => r && typeof r === 'object' && r.id && r.valueId) : [],
    desktop: normalizeDesktop(raw.desktop),
    connections: normalizeConnections(raw.connections),
    routineRuns:Array.isArray(raw.routineRuns)?raw.routineRuns.filter((r:any)=>r && typeof r.id==='string' && typeof r.name==='string' && Number.isFinite(r.at) && Array.isArray(r.steps)).map((r:any)=>({...r,steps:r.steps.filter((step:unknown)=>typeof step==='string')})).slice(-100):[]
  }
  for (const k of ['tasks', 'habits', 'journal', 'goals', 'metrics'] as const) {
    ;(d as any)[k] = obj(raw[k])
  }
  for (const p of Object.values(d.pages)) {
    if (p.tags !== undefined) p.tags = cleanTags(p.tags)
    p.icon = p.icon ? emojiToIcon(p.icon, typeInfo(p.type).icon) : ''
    p.children = Array.isArray(p.children) ? [...new Set(p.children.filter((c: unknown) => typeof c === 'string'))] : []
    if(p.type==='workout')p.workouts=(Array.isArray(p.workouts)?p.workouts:[]).filter(w=>w&&typeof w.exercise==='string'&&Number.isFinite(w.reps)&&Number.isFinite(w.sets)&&Number.isFinite(w.weight))
    if (p.type === 'list' || p.type === 'reading') {
      const entries = (rawEntries: Page['entries']): NonNullable<Page['entries']> => (Array.isArray(rawEntries) ? rawEntries : []).filter(e => e && typeof e.name === 'string').map(e => {
        const target = Number.isFinite(e.target) ? Math.max(1,e.target) : 1
        const validValue = (value: unknown): value is ListValue => typeof value === 'string' || typeof value === 'boolean' ||
          typeof value === 'number' && Number.isFinite(value) || Array.isArray(value) && value.every(item => typeof item === 'string')
        return { ...e, id: e.id || uid(), name: e.name, category:typeof e.category==='string'?e.category:undefined, target,
          done: Number.isFinite(e.done) ? Math.max(0,Math.min(target,e.done)) : 0, unit: typeof e.unit === 'string' ? e.unit : '',
          description: typeof e.description === 'string' ? e.description : undefined,
          properties: Object.fromEntries(Object.entries(obj(e.properties)).filter((entry): entry is [string,ListValue] => validValue(entry[1]))),
          blocks: Array.isArray(e.blocks) ? normBlocks(e.blocks) : undefined }
      })
      p.entries = entries(p.entries)
      p.removedEntries = entries(p.removedEntries)
      if (p.view?.collection || p.type==='reading') p.view = { ...p.view, collection: listOptions(p) }
    }
    if (p.type==='homehub') {
      const home=p.home || {}
      const photos=Array.isArray(home.photos)?home.photos.filter(p=>p && typeof p.name==='string' && typeof p.data==='string' && /^data:image\//.test(p.data)).slice(0,32):[]
      p.home={...home,photos,
        hobbyPages:Array.isArray(home.hobbyPages)?home.hobbyPages.filter(id=>typeof id==='string'):[],
        workConnections:Array.isArray(home.workConnections)?home.workConnections.filter(id=>typeof id==='string'):[],
        excludedPhotos:Array.isArray(home.excludedPhotos)?home.excludedPhotos.filter(n=>typeof n==='string'):[],
        shutdown:Array.isArray(home.shutdown)?home.shutdown.filter(t=>t && typeof t.id==='string' && typeof t.text==='string'):[],
        memory:Object.fromEntries(Object.entries(obj(home.memory)).filter(([date,text])=>validDay(date)&&typeof text==='string'))
      }
    }
    if (p.type==='mediaqueue') {
      const queue=p.mediaQueue
      const time=(n?:number)=>typeof n==='number' && Number.isFinite(n) && n>=0 ? Math.min(n,604800):undefined
      p.mediaQueue={
        ...queue,
        entries:(Array.isArray(queue?.entries)?queue.entries:[]).filter(e=>e&&typeof e.id==='string'&&typeof e.title==='string'&&typeof e.url==='string'&&/^https?:\/\//i.test(e.url)).map(e=>({
          ...e,source:typeof e.source==='string'?e.source:'',topic:typeof e.topic==='string'?e.topic:'',
          savedAt:typeof e.savedAt==='number' && Number.isFinite(e.savedAt)?e.savedAt:Date.now(),
          duration:time(e.duration),resume:time(e.resume),transcript:typeof e.transcript==='string'?e.transcript.slice(0,200000):undefined,
          notes:Array.isArray(e.notes)?e.notes.filter(n=>n&&typeof n.id==='string'&&typeof n.text==='string'&&time(n.at)!=null):[]
        }))
      }
    }
    if (p.type==='money') {
      const money=p.money
      const ledger = currencyCode(money?.currency, money ? DEFAULT_CURRENCY : d.settings.defaultCurrency)
      const clean=<T extends {id:string;name:string}>(list:T[]|undefined):T[]=>Array.isArray(list)?list.filter(i=>i && typeof i.id==='string'&&typeof i.name==='string'):[]
      const amount=(v:number)=>Number.isFinite(v)?Math.max(0,Math.min(1e9,v)):0
      p.money={
        currency: ledger,
        categories: Array.isArray(money?.categories) ? [...new Set(money.categories.filter(s => typeof s === 'string' && s.trim()).map(s => s.trim()))] : undefined,
        showSummary: money?.showSummary !== false,
        expenses:clean(money?.expenses).filter(e=>validDay(e.date)).map(e=>({
          ...e,category:typeof e.category==='string'?e.category:'Other',amount:amount(e.amount),
          currency:currencyCode(e.currency, ledger),rate:Number.isFinite(e.rate)&&e.rate>0?Math.min(e.rate,1e9):1,
          tags: cleanTags(e.tags), notes: typeof e.notes === 'string' ? e.notes : undefined,
          shares:clean(e.shares).map(s=>({...s,amount:amount(s.amount),repaid:Math.min(amount(s.amount),amount(s.repaid))}))
        })),
        subscriptions:clean(money?.subscriptions).map(s=>({...s,amount:amount(s.amount),months:Math.max(1,Math.min(24,Math.round(amount(s.months))))})),
        funds:clean(money?.funds).map(f=>({...f,target:amount(f.target),saved:amount(f.saved)})),
        bills:clean(money?.bills).map(b=>({...b,minimum:amount(b.minimum),maximum:Math.max(amount(b.minimum),amount(b.maximum)),actual:b.actual==null?undefined:amount(b.actual)})),
        budgets:clean(money?.budgets).map(b=>({...b,amount:amount(b.amount)}))
      }
    }
    if (p.type==='outings') {
      const outings=p.outings
      const list=<T extends {id:string}>(items:T[]|undefined)=>Array.isArray(items)?items.filter(i=>i&&typeof i.id==='string'):[]
      p.outings={
        contacts:list(outings?.contacts),occasions:list(outings?.occasions).map(o=>({...o,items:list(o.items)})),
        trips:list(outings?.trips).map(t=>({...t,days:Math.max(1,Math.min(365,Number(t.days)||1)),weather:String(t.weather || ''),activities:String(t.activities || ''),
          packing:list(t.packing),legs:list(t.legs),places:list(t.places),highlights:list(t.highlights)})),
        appliances:list(outings?.appliances),errands:list(outings?.errands).map(e=>({...e,area:String(e.area || '')})),
        parcels:list(outings?.parcels),rooms:list(outings?.rooms).map(r=>({...r,entries:list(r.entries)}))
      }
    }
    if (p.type==='household') p.household=normalizeHousehold(p.household)
    if (p.type==='project' && p.lab) {
      const number=(value:unknown)=>typeof value==='number' && Number.isSafeInteger(value) && value>=0?value:0
      const lab=p.lab
      p.lab={
        decisions:typeof lab.decisions==='string'?lab.decisions:'',
        loans:Array.isArray(lab.loans)?lab.loans.filter(l=>l && typeof l.id==='string' && typeof l.tool==='string' && typeof l.borrower==='string' && validDay(l.returnBy)):[],
        packing:Array.isArray(lab.packing)?lab.packing.filter(l=>l && typeof l.id==='string' && typeof l.name==='string').map(l=>({...l,quantity:Math.max(1,number(l.quantity))})):[],
        parts:Array.isArray(lab.parts)?lab.parts.filter(p=>p && typeof p.id==='string' && typeof p.name==='string').map(p=>({
          id:p.id,name:p.name,number:typeof p.number==='string'?p.number:'',stock:number(p.stock),needed:number(p.needed),
          reserved:Math.min(number(p.reserved),number(p.stock)),image:typeof p.image==='string' && /^data:image\//.test(p.image)?p.image:undefined
        })):[],
        pins:Array.isArray(lab.pins)?lab.pins.filter(p=>p && typeof p.id==='string' && typeof p.pin==='string' && typeof p.use==='string'):[],
        runs:Array.isArray(lab.runs)?lab.runs.filter(r=>r && typeof r.id==='string' && typeof r.title==='string').map(r=>({
          id:r.id,title:r.title,firmware:typeof r.firmware==='string'?r.firmware:undefined,wiring:typeof r.wiring==='string'?r.wiring:undefined,
          result:typeof r.result==='string'?r.result:undefined,prediction:typeof r.prediction==='string'?r.prediction:undefined,open:r.open===true,
          readings:Array.isArray(r.readings)?r.readings.filter(x=>x && typeof x.label==='string' && Number.isFinite(x.value)).slice(0,2500):[],
          image:typeof r.image==='string' && /^data:image\//.test(r.image)?r.image:undefined,
          annotations:Array.isArray(r.annotations)?r.annotations.filter(a=>a && [a.x,a.y].every(v=>Number.isFinite(v)&&v>=0&&v<=100) && typeof a.note==='string'):[]
        })):[]
      }
    }
    if (p.type === 'study') {
      p.cards = (Array.isArray(p.cards) ? p.cards : []).filter(c=>c&&typeof c.question==='string'&&typeof c.answer==='string').map(c=>({
        id:c.id || uid(),question:c.question,answer:c.answer,due:validDay(c.due)?c.due:'',interval:Math.max(0,Number(c.interval)||0),
        diagram:typeof c.diagram==='string' && /^data:image\//.test(c.diagram) ? c.diagram : undefined,
        masks:Array.isArray(c.masks) ? c.masks.filter(m=>m && [m.x,m.y,m.width,m.height].every(v=>Number.isFinite(v)&&v>=0&&v<=100) && m.width>0&&m.height>0&&m.x+m.width<=100.01&&m.y+m.height<=100.01) : []
      }))
      const study=p.study || {}
      p.study={
        ...study,
        examDate:validDay(study.examDate)?study.examDate:undefined,
        freeDays:Array.isArray(study.freeDays)?study.freeDays.filter(d=>Number.isInteger(d)&&d>=0&&d<=6):[],
        queueLimit:Number.isSafeInteger(study.queueLimit)&&study.queueLimit!>0?study.queueLimit:undefined,
        topics:Array.isArray(study.topics)?study.topics.filter(t=>t&&typeof t.title==='string'&&typeof t.id==='string'):[],
        reviews:Array.isArray(study.reviews)?study.reviews.filter(r=>r&&typeof r.id==='string'&&typeof r.card==='string'&&typeof r.session==='string'&&validDay(r.date)).slice(-300):[]
      }
    }
    if (p.type === 'wishlist') {
      const list = p.wishlist
      const cost = (v:unknown):v is number=>typeof v==='number' && Number.isFinite(v) && v>=0
      const cleanItem = (item: NonNullable<Page['wishlist']>['items'][number]) => ({
        savingsId: typeof item.savingsId==='string' ? item.savingsId : undefined,
        earmarked: cost(item.earmarked) ? item.earmarked : undefined,
        recipient: typeof item.recipient==='string' ? item.recipient : undefined,
        privateNote: typeof item.privateNote==='string' ? item.privateNote : undefined,
        skipReason: typeof item.skipReason==='string' ? item.skipReason : undefined,
        skipUntil: validDay(item.skipUntil) ? item.skipUntil : undefined,
        warrantyUntil: validDay(item.warrantyUntil) ? item.warrantyUntil : undefined,
        returnBy: validDay(item.returnBy) ? item.returnBy : undefined,
        receipt: typeof item.receipt==='string' && /^(data:image\/|https?:\/\/)/i.test(item.receipt) ? item.receipt : undefined,
        quantity: Number.isSafeInteger(item.quantity) && item.quantity!>0 ? item.quantity : undefined,
        boughtQuantity: Number.isSafeInteger(item.boughtQuantity) && item.boughtQuantity!>=0 ? Math.min(Number.isSafeInteger(item.quantity) && item.quantity!>0 ? item.quantity! : 1,item.boughtQuantity!) : undefined,
        preorder: item.preorder===true,
        variants: Array.isArray(item.variants) ? item.variants.filter(v=>v && typeof v.id==='string').map(v=>({
          id:v.id,shop:typeof v.shop==='string'?v.shop:'',size:typeof v.size==='string'?v.size:'',color:typeof v.color==='string'?v.color:'',price:cost(v.price)?v.price:null
        })) : [],
        prices: Array.isArray(item.prices) ? item.prices.filter(p=>p && validDay(p.date) && cost(p.amount)).sort((a,b)=>a.date.localeCompare(b.date)) : [],
        id: typeof item.id === 'string' && item.id ? item.id : uid(), name: item.name,
        category: typeof item.category === 'string' ? item.category : undefined,
        priority: item.priority === 'high' || item.priority === 'medium' || item.priority === 'low' ? item.priority : undefined,
        url: typeof item.url === 'string' && /^https?:\/\//i.test(item.url) ? item.url : undefined,
        image: typeof item.image === 'string' && /^(data:image\/|https?:\/\/)/i.test(item.image) ? item.image : undefined,
        cost: typeof item.cost === 'number' && Number.isFinite(item.cost) && item.cost >= 0 ? item.cost : null,
        purchased: item.purchased === true, purchasedOn: validDay(item.purchasedOn) ? item.purchasedOn : undefined
      })
      p.wishlist = {
        items: Array.isArray(list?.items) ? list.items.filter(item => item && typeof item.name === 'string').map(cleanItem) : [],
        currency: ['GBP','USD','EUR','CAD','AUD','JPY','INR'].includes(list?.currency ?? '') ? list!.currency : 'GBP',
        budget: typeof list?.budget === 'number' && Number.isFinite(list.budget) && list.budget >= 0 ? list.budget : null,
        delivery: cost(list?.delivery) ? list!.delivery : undefined,
        discount: cost(list?.discount) ? list!.discount : undefined,
        categories: Array.isArray(list?.categories) ? list.categories.filter(c=>c && typeof c.id==='string' && typeof c.name==='string' && c.name.trim()).map(c=>({
          id:c.id,name:c.name,color:optionalColor(c.color) || undefined,archived:c.archived===true
        })) : [],
        filters: Array.isArray(list?.filters) ? list.filters.filter(v=>v && typeof v.id==='string' && typeof v.name==='string' && typeof v.category==='string' && typeof v.priority==='string' && (v.tab==='wishlist'||v.tab==='purchased')) : [],
        trash: Array.isArray(list?.trash) ? list.trash.filter(t=>t?.item && typeof t.item.name==='string').map(t=>({item:cleanItem(t.item),deletedAt:Number(t.deletedAt)||Date.now()})) : []
      }
      p.wishlist.categories = wishlistCategories(p.wishlist)
    }
    if (p.inlineTool !== true || !p.parentId || p.type === 'doc') delete p.inlineTool
    p.blocks = Array.isArray(p.blocks) ? normBlocks(p.blocks) : []
    if (!p.blocks.length) p.blocks = [{ id: uid(), type: 'p', text: '' }]
    p.view = p.view ?? {}
    normalizePageHeader(p)
    if (p.type === 'dashboard' && ![6, 12, 20].includes(p.view.dashboardGap)) delete p.view.dashboardGap
    if (p.type === 'database') {
      const db = obj(p.db)
      p.db = { props: Array.isArray(db.props) ? db.props.filter((x: any) => x && x.id) : [], views: Array.isArray(db.views) ? db.views.filter((x: any) => x && x.id) : [] }
      for (const view of p.db?.views ?? []) {
        if (view.checkProp && !p.db.props.some(prop => prop.id === view.checkProp && prop.type === 'checkbox')) delete view.checkProp
        if (!view.appearance) continue
        const a = obj(view.appearance)
        view.appearance = {
          corners: typeof a.corners === 'number' && Number.isFinite(a.corners) ? Math.max(0, Math.min(32, a.corners)) : undefined,
          border: typeof a.border === 'boolean' ? a.border : undefined,
          stripe: a.stripe === true,
          density: a.density === 'compact' ? 'compact' : 'comfortable'
        }
      }
      for (const pr of p.db.props) if (['select', 'multi', 'status'].includes(pr.type)) pr.options = Array.isArray(pr.options) ? pr.options : []
      for (const pr of p.db.props) {
        if (pr.type === 'formula') pr.formula = typeof pr.formula === 'string' ? pr.formula : ''
        if (pr.type === 'rollup') pr.rollup = pr.rollup && typeof pr.rollup === 'object' && pr.rollup.rel ? pr.rollup : null
      }
      if (!p.db.views.length) p.db.views.push({ id: uid(), name: 'Table', type: 'table', filters: [], hidden: [] })
    }
    if (p.trelloBoard !== undefined) {
      const key = p.type === 'project' && typeof p.trelloBoard === 'string' ? boardKey(p.trelloBoard) : null
      if (key) p.trelloBoard = key
      else delete p.trelloBoard
    }
    if (p.type === 'dashboard') p.widgets = Array.isArray(p.widgets) ? p.widgets.filter((w) => w && w.id && w.type).map((w) => {
      const config = normalizeSystemConfig(w.type,normalizePanelModes(w.type,normalizePanelLayoutConfig(w.config)))
      if (w.type==='brightness') normalizeBrightnessConfig(config)
      if (w.type==='screen-time') config.screenPeriod=screenTimePeriod(config.screenPeriod).value
      return { ...w, config, style:normalizeStyle(w.style,true) }
    }) : []
    if (p.source && (p.source.kind !== 'notion' || typeof p.source.id !== 'string')) p.source = null
    if (p.rowOf) p.props = obj(p.props)
  }
  // Rows whose database is gone become normal pages again.
  for (const p of Object.values(d.pages)) {
    if (p.rowOf && d.pages[p.rowOf]?.type !== 'database') { p.rowOf = null; p.parentId = null }
  }
  // Repair the tree: drop missing ids and rows, re-attach orphans at the root.
  const inTree = (id: string): boolean => Boolean(d.pages[id]) && !d.pages[id].rowOf && !d.pages[id].view?.desktopPanelSources
  d.rootOrder = [...new Set(d.rootOrder.filter(inTree))]
  const sidebarSections = new Set(d.settings.sidebarSections?.map(section => section.id))
  for (const p of Object.values(d.pages)) {
    p.children = p.children.filter(inTree)
    if (p.parentId || p.rowOf || p.inlineTool || !p.sidebarSection || !sidebarSections.has(p.sidebarSection)) delete p.sidebarSection
    if (p.rowOf || p.view?.desktopPanelSources) continue
    if (p.parentId && !inTree(p.parentId)) p.parentId = null
    if (!p.parentId && !d.rootOrder.includes(p.id)) d.rootOrder.push(p.id)
  }
  for (const t of Object.values(d.tasks)) {
    if (t.textColor !== undefined && !optionalColor(t.textColor)) delete t.textColor
    if (t.iconColor !== undefined && !optionalColor(t.iconColor)) delete t.iconColor
    t.tags = t.tags ?? []
    t.subtasks = Array.isArray(t.subtasks) ? t.subtasks.filter(step=>step && typeof step.id==='string').map(step=>({
      ...step, minutes:Number.isFinite(step.minutes) && step.minutes!>0 ? Math.min(720,step.minutes!) : undefined,
      startedAt:Number.isFinite(step.startedAt) && step.startedAt!>0 && step.startedAt!<=Date.now() ? step.startedAt : undefined,
      elapsedMs:Number.isFinite(step.elapsedMs) && step.elapsedMs!>=0 ? step.elapsedMs : undefined
    })) : []
    if (![1,2,3].includes(t.energy ?? 0)) delete t.energy
    if (typeof t.assignee!=='string') delete t.assignee
    if (t.deferredUntilProject && (d.pages[t.deferredUntilProject]?.type!=='project' || d.pages[t.deferredUntilProject].deletedAt)) {
      delete t.deferredUntilProject
      t.archived=false
    }
    t.repeat = normalizeRepeat(t.repeat)
    if (!validDay(t.scheduledFor) || t.repeat === 'none') delete t.scheduledFor
    if (t.repeat === 'none' || (t.scheduledTime !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t.scheduledTime ?? ''))) {
      delete t.scheduledTime
    }
    const lead = t.reminderBeforeMinutes
    if (lead != null && (!Number.isSafeInteger(lead) || lead < 0 || lead > 525600)) delete t.reminderBeforeMinutes
    t.status = t.status ?? (t.done ? 'done' : 'todo')
    t.difficulty = t.difficulty ?? 'easy'
    t.priority = t.priority ?? 0
    t.goalId = t.goalId && d.goals[t.goalId] ? t.goalId : null
  }
  for (const h of Object.values(d.habits)) {
    h.log = h.log ?? {}
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(h.reminderTime ?? '')) delete h.reminderTime
    if (typeof h.unit!=='string') delete h.unit
    h.pauses=Array.isArray(h.pauses)?h.pauses.filter(p=>p&&validDay(p.from)&&validDay(p.until)&&p.from<=p.until):[]
    if(!validDay(h.restartOn))delete h.restartOn
    if (h.schedule) {
      const rule = normalizeRepeat(h.schedule)
      if (typeof rule === 'object' && h.kind === 'good' && h.period !== 'week') h.schedule = rule
      else delete h.schedule
    }
    h.days = h.days ?? [0, 1, 2, 3, 4, 5, 6]
    h.period = h.period === 'week' ? 'week' : 'day'
    h.dayNotes = h.dayNotes ?? {}
    h.frozen = Array.isArray(h.frozen) ? h.frozen : []
    h.icon = emojiToIcon(h.icon, 'circle-check')
  }
  for (const g of Object.values(d.goals)) {
    g.icon = emojiToIcon(g.icon, 'target')
    if (g.progressMode === 'quantity' || g.quantity) g.quantity = normalizeGoalQuantity(g.quantity)
  }
  for (const m of Object.values(d.metrics)) m.icon = emojiToIcon(m.icon, 'activity')
  delete (d as any).profile
  for (const v of Object.values(d.values)) {
    v.log = Array.isArray(v.log) ? v.log : []
    v.base = Number(v.base) || 0
    v.decimals = Math.max(0, Math.min(4, Number(v.decimals) || 0))
    v.reset = ['day', 'week', 'month'].includes(v.reset) ? v.reset : 'never'
    v.unit = v.unit ?? ''
    v.icon = emojiToIcon(v.icon, 'gem')
    v.color = v.color ?? '#0a84ff'
  }
  d.rules = d.rules.filter((r) => d.values[r.valueId])
  relinkReplaced(d)
  migratePagePanels(d)
  return d
}

/**
 * A page imported again used to arrive as a new copy while the old one went to the trash, leaving
 * panels and dashboard cards pointing at the trashed copy. They now follow the live copy.
 */
export function relinkReplaced(d: AppData): void {
  const live = new Map<string, string>()
  for (const p of Object.values(d.pages)) {
    if (p.deletedAt || !p.source?.id) continue
    const had = live.get(p.source.id)
    if (!had || d.pages[had].createdAt < p.createdAt) live.set(p.source.id, p.id)
  }
  if (!live.size) return
  const follow = (id: unknown): string | undefined => {
    if (typeof id !== 'string') return undefined
    const p = d.pages[id]
    if (p && !p.deletedAt) return undefined
    const to = p?.source?.id ? live.get(p.source.id) : undefined
    return to && to !== id ? to : undefined
  }
  const fix = (cfg: Record<string, any> | undefined): void => {
    if (!cfg) return
    for (const k of ['pageId', 'dbId', 'page']) { const to = follow(cfg[k]); if (to) cfg[k] = to }
  }
  for (const w of d.desktop?.widgets ?? []) fix(w.config)
  for (const p of Object.values(d.pages)) for (const w of p.widgets ?? []) fix(w.config)
}

const num = (v: any, lo: number, hi: number, dflt: number): number => {
  const n = Number(v)
  return v !== null && v !== '' && Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt
}
const color = (v: any, dflt: string): string => (typeof v === 'string' && /^(#[0-9a-fA-F]{3,8})?$/.test(v) ? v : dflt)

const surfaceValue = (raw: unknown): Look['surface'] => raw === 'solid' ? 'solid' : raw === 'clear' || raw === 'blur' ? 'clear' : 'glass'
export function normalizeLook(raw: any): Look {
  const l = { ...DEFAULT_LOOK, ...obj(raw) }
  const g = obj(raw?.gradient)
  const D = DEFAULT_LOOK
  return {
    preset: typeof l.preset === 'string' ? l.preset : D.preset,
    surface: surfaceValue(l.surface),
    panelSurface: !l.panelSurface || l.panelSurface === 'same' ? 'same' : surfaceValue(l.panelSurface),
    border: num(l.border, 0, 100, D.border),
    borderWidth: num(l.borderWidth, 0, 3, D.borderWidth),
    squareUI: l.squareUI === true,
    scrollbar: raw?.scrollbar ? scrollbarStyle(raw.scrollbar) : undefined,
    radius: num(l.radius, 0, 32, D.radius),
    blur: num(l.blur, 0, 80, D.blur),
    shine: num(l.shine, 0, 100, D.shine),
    shadow: num(l.shadow, 0, 100, D.shadow),
    saturation: num(l.saturation, 100, 220, D.saturation),
    fontFamily: typeof l.fontFamily === 'string' ? l.fontFamily.slice(0, 80) : '',
    headingFamily: typeof l.headingFamily === 'string' ? l.headingFamily.slice(0, 80) : '',
    headingWeight: num(l.headingWeight, 400, 900, D.headingWeight),
    lineHeight: num(l.lineHeight, 1.2, 2, D.lineHeight),
    letterSpacing: num(l.letterSpacing, -4, 8, 0),
    motion: ['off', 'subtle', 'normal', 'lively'].includes(l.motion) ? l.motion : D.motion,
    controlStyle: l.controlStyle === 'soft' ? 'soft' : 'simple',
    controlMotion: l.controlMotion !== false,
    drawerMotion: l.drawerMotion !== false,
    panelMotion: ['slide', 'fade', 'none'].includes(l.panelMotion) ? l.panelMotion : D.panelMotion,
    pageTransition: ['fade', 'slide', 'rise', 'none'].includes(l.pageTransition) ? l.pageTransition : D.pageTransition,
    sidebarIconColor: optionalColor(l.sidebarIconColor),
    sidebarSubtitleColor: optionalColor(l.sidebarSubtitleColor),
    pagesSubtitle: typeof l.pagesSubtitle === 'string' ? l.pagesSubtitle.slice(0, 60) : undefined,
    iconStroke: num(l.iconStroke, 1, 2.75, D.iconStroke),
    backdropImage: typeof l.backdropImage === 'string' && l.backdropImage.startsWith('data:image/') ? l.backdropImage : null,
    backdropContrast: num(l.backdropContrast,25,175,100),
    backdropColor: num(l.backdropColor,0,250,100),
    backdropBlur: num(l.backdropBlur, 0, 60, 0),
    backdropDim: num(l.backdropDim, -60, 60, 0),
    gradient: { a: color(g.a, D.gradient.a) || D.gradient.a, b: color(g.b, D.gradient.b) || D.gradient.b, c: color(g.c, D.gradient.c) || D.gradient.c, angle: num(g.angle, 0, 360, 135) },
    customCss: typeof l.customCss === 'string' ? l.customCss.slice(0, 50000) : '',
    textTone: ['auto', 'soft', 'ink', 'warm', 'cool', 'custom'].includes(l.textTone) ? l.textTone : 'auto',
    textLight: color(l.textLight, D.textLight) || D.textLight,
    textDark: color(l.textDark, D.textDark) || D.textDark,
    textSoft: num(l.textSoft, 0, 100, D.textSoft)
  }
}

function normalizeSettings(raw: any): Settings {
  const s = { ...DEFAULT_SETTINGS, ...obj(raw) } as Settings & { widget?: unknown; startPage?: unknown }
  delete s.widget
  delete s.startPage
  s.showHelp = s.showHelp !== false
  s.updateSchedule = s.updateSchedule==='manual'||s.updateSchedule==='startup'||s.updateSchedule==='daily' ? s.updateSchedule : s.autoUpdate===false?'manual':'daily'
  s.efficientPanels = s.efficientPanels === true || undefined
  s.memoryUndoLimit = s.memoryUndoLimit === 30 || s.memoryUndoLimit === 80 ? s.memoryUndoLimit : 200
  s.saveFeedSnapshots = s.saveFeedSnapshots !== false
  s.refreshBackgroundFeeds = s.refreshBackgroundFeeds !== false
  s.defaultCurrency = currencyCode(s.defaultCurrency)
  s.catalogTags = normalizeCatalogTags(s.catalogTags)
  s.sidebarSections = normalizeSidebarSections(s.sidebarSections)
  const pagesHeading = obj(s.sidebarPages)
  const hidden = pagesHeading.hidden === true
  s.sidebarPages = hidden ? { hidden: true } : pagesHeading.collapsed === true ? { collapsed: true } : undefined
  s.blockPins = Array.isArray(s.blockPins) ? [...new Set(s.blockPins.filter(id => typeof id === 'string'))] : undefined
  if (s.accent !== 'windows' && (typeof s.accent !== 'string' || !/^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.test(s.accent))) s.accent = DEFAULT_SETTINGS.accent
  s.submenuSide=s.submenuSide==='left'?'left':'right'
  const menuLabels=(list:unknown):string[]=>Array.isArray(list)?[...new Set(list.filter((v):v is string=>typeof v==='string' && v.length>0 && v.length<=140))]:[]
  s.panelMenus=Object.fromEntries(Object.entries(obj(raw?.panelMenus)).map(([type,value])=>{
    const menu=obj(value)
    const pinned=menuLabels(menu.pinned).slice(0,3)
    return [type,{pinned,hidden:menuLabels(menu.hidden).filter(label=>!pinned.includes(label)).slice(0,30)}]
  }))
  s.panelViews=Array.isArray(s.panelViews)?s.panelViews.filter(v=>v&&typeof v.name==='string'&&typeof v.type==='string'&&v.config&&typeof v.config==='object'):[]
  s.repeatPatterns=Array.isArray(s.repeatPatterns)?s.repeatPatterns.flatMap(v=>{const rule=normalizeRepeat(v?.rule);return v&&typeof v.name==='string'&&typeof rule==='object'?[{name:v.name,rule}]:[]}):[]
  s.blockSnippets = Array.isArray(s.blockSnippets) ? s.blockSnippets.filter(x => x && typeof x.id === 'string' && typeof x.name === 'string' && typeof x.pageId === 'string' && Array.isArray(x.blocks)).map(x => ({ ...x, blocks: normBlocks(x.blocks) })) : []
  if (s.timeAwareness) {
    const time=s.timeAwareness
    s.timeAwareness={
      layout:time.layout==='bars'||time.layout==='rings' ? time.layout : 'marks',
      shape:time.shape==='dots'||time.shape==='squares' ? time.shape : 'lines',
      lifeStart:validDay(time.lifeStart)?time.lifeStart:undefined,
      horizonYears:Number.isInteger(time.horizonYears)?Math.max(1,Math.min(150,time.horizonYears!)):85
    }
  }
  if (s.focusStyle && !['ring','bar','segments','numbers'].includes(s.focusStyle)) delete s.focusStyle
  s.savedThemes=Array.isArray(s.savedThemes)?s.savedThemes.filter(t=>t&&typeof t.name==='string'&&typeof t.json==='string'):[]
  s.hiddenThemePresets = Array.isArray(s.hiddenThemePresets) ? [...new Set(s.hiddenThemePresets.filter(v => typeof v === 'string'))] : []
  s.themeDirty = s.themeDirty === true
  if (!s.savedThemes?.some(theme => theme.name === s.activeTheme)) delete s.activeTheme
  const alerts = obj(raw?.alerts)
  const validTime = (v:unknown) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : ''
  s.alerts = {tasks:alerts.tasks!==false, focus:alerts.focus!==false, reminders:alerts.reminders!==false,
    habits:alerts.habits!==false, panels:alerts.panels!==false, weekdays:alerts.weekdays===true,
    from:validTime(alerts.from),until:validTime(alerts.until)}
  s.look = normalizeLook(raw?.look)
  s.notionSync = s.notionSync !== false
  const pl = raw?.place
  s.place = pl && typeof pl === 'object' && Number.isFinite(pl.lat) && Number.isFinite(pl.lon) ? { name: String(pl.name ?? '').slice(0, 80), lat: Number(pl.lat), lon: Number(pl.lon) } : null
  s.fahrenheit = s.fahrenheit === true
  s.backdrop = BACKDROPS.some((b) => b.id === s.backdrop) ? s.backdrop : 'sky'
  return s
}

const MATERIALS = ['auto', 'glass', 'blur', 'acrylic', 'tint', 'clear']

/** Cleans a widget style. With `partial`, only keys that are present are kept (overrides). */
export function normalizeStyle(raw: any, partial: true): Partial<WidgetStyle>
export function normalizeStyle(raw: any, partial?: false): WidgetStyle
export function normalizeStyle(raw: any, partial = false): Partial<WidgetStyle> | WidgetStyle {
  const r = obj(raw)
  const d = DEFAULT_WIDGET_STYLE
  const out: Partial<WidgetStyle> = {}
  if(r.scrollbar)out.scrollbar=scrollbarStyle(r.scrollbar)
  if (r.shadowKind === 'inner' || r.shadowKind === 'outer') out.shadowKind = r.shadowKind
  if (r.shadowDepth != null) out.shadowDepth = num(r.shadowDepth,0,90,25)
  if (r.shadowSpread != null) out.shadowSpread = num(r.shadowSpread,1,50,12)
  if (r.shadowOffset != null) out.shadowOffset = num(r.shadowOffset,-16,16,3)
  if (r.wallpaperBrightness != null) out.wallpaperBrightness = num(r.wallpaperBrightness,25,175,100)
  if (r.wallpaperContrast != null) out.wallpaperContrast = num(r.wallpaperContrast,25,175,100)
  if (r.wallpaperColor != null) out.wallpaperColor = num(r.wallpaperColor,0,250,100)
  const desktopDetails = normalizeDesktopDetails(r.desktopDetails)
  if (desktopDetails) out.desktopDetails = desktopDetails
  const has = (k: string): boolean => !partial || r[k] !== undefined
  if (['none','dots','grid','lines','weave','pinstripe'].includes(r.texture)) out.texture = r.texture
  if (r.textureStrength != null) out.textureStrength = num(r.textureStrength, 1, 30, 8)
  if (r.textureSize != null) out.textureSize = num(r.textureSize, 6, 32, 14)
  if (['none','left','top','right','bottom'].includes(r.accentEdge)) out.accentEdge = r.accentEdge
  if (r.accentWidth != null) out.accentWidth = num(r.accentWidth, 1, 6, 3)
  if (['none','top','side','spot','metallic','smooth','ceramic','satin','smoked'].includes(r.lighting)) out.lighting = r.lighting
  if (r.lightStrength != null) out.lightStrength = num(r.lightStrength, 1, 45, 18)
  if (has('titleSize') && r.titleSize!=null) out.titleSize=num(r.titleSize,10,32,13)
  if (has('titleWeight') && r.titleWeight!=null) out.titleWeight=num(r.titleWeight,400,800,600)
  if (has('contentWeight') && r.contentWeight!=null) out.contentWeight=num(r.contentWeight,300,800,400)
  if (has('lineSpacing') && r.lineSpacing!=null) out.lineSpacing=num(r.lineSpacing,100,200,140)
  if (has('titleDivider')) out.titleDivider=r.titleDivider===true
  if (has('sheen') && r.sheen!=null) out.sheen=num(r.sheen,0,100,55)
  if (has('material')) out.material = MATERIALS.includes(r.material) ? r.material : d.material
  if (has('tint')) out.tint = color(r.tint, '')
  if (has('opacity')) out.opacity = num(r.opacity, 0, 100, d.opacity)
  if (has('squareUI')) out.squareUI = r.squareUI === true
  if (has('radius')) out.radius = num(r.radius, 0, 40, d.radius)
  if (r.cornerShape === 'round' || r.cornerShape === 'squircle') out.cornerShape = r.cornerShape
  if (has('text')) out.text = color(r.text, '')
  if (has('accent')) out.accent = color(r.accent, '')
  if (has('font')) out.font = typeof r.font === 'string' ? r.font.slice(0, 80) : ''
  if (has('scale')) out.scale = num(r.scale, 60, 200, 100)
  if (has('padding')) out.padding = num(r.padding, 0, 40, d.padding)
  if (has('border')) out.border = num(r.border, 0, 100, d.border)
  if (has('borderWidth')) out.borderWidth = num(r.borderWidth, 0, 4, d.borderWidth)
  if (has('borderColor')) out.borderColor = color(r.borderColor, '')
  if (has('titleStyle')) out.titleStyle = r.titleStyle === 'plain' || r.titleStyle === 'large' ? r.titleStyle : 'caps'
  if (has('shadow')) out.shadow = r.shadow === undefined ? d.shadow : Boolean(r.shadow)
  if (has('header')) out.header = r.header === undefined ? d.header : Boolean(r.header)
  if (has('align')) out.align = r.align === 'center' ? 'center' : 'start'
  if (has('theme')) out.theme = r.theme === 'light' || r.theme === 'dark' ? r.theme : 'auto'
  if (has('blur')) out.blur = num(r.blur, 0, 80, d.blur)
  return out
}

const workspaceTime = (value: unknown): string | undefined =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : undefined

function normalizeLauncher(config: Record<string, any>, game: boolean): void {
  const validId = (id: unknown): id is string => typeof id === 'string' && id.length <= 300 &&
    /^(manual|steam|epic|gog|ubisoft|clients|windows):\S/i.test(id) && !/[\x00-\x1f]/.test(id)
  for (const key of ['favoriteIds', 'hiddenIds']) {
    if (config[key] !== undefined) config[key] = Array.isArray(config[key]) ? [...new Set(config[key].filter(validId))].slice(-5000) : []
  }
  if (config.launchStats !== undefined) {
    config.launchStats = Object.fromEntries(Object.entries(obj(config.launchStats)).flatMap(([id, raw]) => {
      const value = obj(raw)
      return validId(id) && Number.isFinite(value.last) && value.last > 0 && Number.isSafeInteger(value.count) && value.count > 0
        ? [[id, { last: value.last, count: value.count }]] : []
    }))
  }
  if (!['library', 'favorites', 'recent'].includes(config.startTab)) delete config.startTab
  if (!['grid', 'list', 'dock'].includes(config.launcherView)) delete config.launcherView
  if (typeof config.detect !== 'boolean') delete config.detect
  if (!Array.isArray(config.shortcuts)) { delete config.shortcuts; return }
  const kinds = game ? ['exe', 'shortcut'] : ['exe', 'shortcut', 'folder', 'web']
  const shortcuts: CustomShortcut[] = []
  for (const raw of config.shortcuts) {
    const entry = obj(raw)
    if (!validId(entry.id) || !entry.id.startsWith('manual:') || shortcuts.some(item => item.id === entry.id) ||
      typeof entry.name !== 'string' || !entry.name.trim() || !kinds.includes(entry.kind) ||
      typeof entry.target !== 'string' || !entry.target.trim() || entry.target.length > 2000) continue
    shortcuts.push({
      id: entry.id, name: entry.name.slice(0, 80), kind: entry.kind, target: entry.target,
      category: typeof entry.category === 'string' ? entry.category.slice(0, 60) : '',
      ...(entry.kind === 'exe' && Array.isArray(entry.args) ? {
        args: entry.args.filter((arg: unknown): arg is string => typeof arg === 'string' && arg.length <= 500 && !arg.includes('\0')).slice(0, 24)
      } : {})
    })
    if (shortcuts.length >= 100) break
  }
  config.shortcuts = shortcuts
}

function normalizePanelLayoutConfig(raw: unknown): Record<string, any> {
  const config = { ...obj(raw) }
  if (config.panelLayout !== undefined) config.panelLayout = panelLayout(config.panelLayout)
  if (config.panelStyle !== undefined) config.panelStyle = normalizeStyle(config.panelStyle, true)
  return config
}

function normalizeDesktopConfig(raw: unknown, type: string): Record<string, any> {
  const config = normalizeSystemConfig(type,normalizePanelModes(type as import('../types').WidgetType, normalizePanelLayoutConfig(raw)))
  if (config.presentation !== undefined) config.presentation = normalizePanelLayoutConfig(config.presentation)
  if (config.sourceView !== undefined) {
    const { pageId, dbId, calendarSourceIds, ...view } = normalizePanelLayoutConfig(config.sourceView)
    config.sourceView = view
  }
  if (!['top', 'bottom', 'hidden'].includes(config.titlePosition)) delete config.titlePosition
  if (!['left', 'center', 'right'].includes(config.titleAlign)) delete config.titleAlign
  if (!Number.isSafeInteger(config.stackOrder) || config.stackOrder < 1) delete config.stackOrder
  if (!['left', 'right', 'top', 'bottom'].includes(config.stackControls)) delete config.stackControls
  if (!['dim','cover'].includes(config.pointerAway)) delete config.pointerAway
  if (config.awayOpacity != null) config.awayOpacity = num(config.awayOpacity, 15, 95, 45)
  if (![0,1,3,5].includes(config.awayDelay)) delete config.awayDelay
  if (!['settings','page','app','edit'].includes(config.middleAction)) delete config.middleAction
  if (typeof config.middlePage !== 'string') delete config.middlePage
  if (typeof config.stackWheel !== 'boolean') delete config.stackWheel
  if (isDesktopLauncher(type)) normalizeLauncher(config, type === 'game-launcher')
  for (const [mode,view] of Object.entries(config.panelModes ?? {})) {
    if (isDesktopLauncher(mode)) normalizeLauncher(view as Record<string,any>,mode==='game-launcher')
  }
  if (type === 'brightness') normalizeBrightnessConfig(config)
  if (type === 'screen-time') config.screenPeriod=screenTimePeriod(config.screenPeriod).value
  if (!config.deskLink) return config
  const link = obj(config.deskLink)
  if (typeof link.page === 'string' && link.page && typeof link.id === 'string' && link.id) {
    config.deskLink = { page: link.page, id: link.id, ...(link.block === true ? { block: true } : {}), ...(link.pageView === true ? { pageView: true } : {}), ...(link.whole === true ? { whole: true } : {}) }
  } else delete config.deskLink
  return config
}

function normalizeDesktop(raw: any): Desktop {
  const r = obj(raw)
  const workspaces: Desktop['workspaces'] = (Array.isArray(r.workspaces) ? r.workspaces : [])
    .filter((s: any) => s && typeof s.id === 'string' && s.id)
    .map((s: any) => ({
      id: s.id, name: typeof s.name === 'string' && s.name.trim() ? s.name : 'Workspace',
      icon: s.icon === '' ? '' : emojiToIcon(s.icon, 'layout'),
      iconColor: typeof s.iconColor === 'string' ? s.iconColor : undefined,
      iconBackground: typeof s.iconBackground === 'string' && /^#[\da-f]{6}$/i.test(s.iconBackground) ? s.iconBackground : undefined,
      lastDesktop: typeof s.lastDesktop === 'string' ? s.lastDesktop : undefined
    }))
  if (!workspaces.length) workspaces.push({ ...MAIN_WORKSPACE })
  const owners = new Set(workspaces.map(s => s.id))
  const spaces: Desktop['spaces'] = (Array.isArray(r.spaces) ? r.spaces : [])
    .filter((s: any) => s && typeof s.id === 'string' && s.id)
    .map((s: any) => ({
      id: s.id, name: typeof s.name === 'string' && s.name.trim() ? s.name : 'Workspace',
      workspaceId: owners.has(s.workspaceId) ? s.workspaceId : workspaces[0].id,
      icon: s.icon === '' ? '' : emojiToIcon(s.icon, 'monitor'),
      iconColor: typeof s.iconColor === 'string' ? s.iconColor : undefined,
      switchAt: workspaceTime(s.switchAt),
      switchPaused: s.switchPaused === true,
      switchRules: Array.isArray(s.switchRules) ? s.switchRules.flatMap((r: any) => {
        const time = workspaceTime(r?.time)
        if (!time || typeof r.id !== 'string') return []
        const days = Array.isArray(r.days) ? [...new Set<number>(r.days.filter((n: unknown) => Number.isInteger(n) && Number(n) >= 0 && Number(n) <= 6))] : [0, 1, 2, 3, 4, 5, 6]
        let zone: string | undefined
        try { if (typeof r.zone === 'string' && r.zone) zone = new Intl.DateTimeFormat(undefined, { timeZone: r.zone }).resolvedOptions().timeZone } catch { /* use local time */ }
        return [{ id: r.id, time, days, zone }]
      }) : undefined, quietFrom: workspaceTime(s.quietFrom), quietUntil: workspaceTime(s.quietUntil),
      landingPage: typeof s.landingPage === 'string' ? s.landingPage : undefined,
      archived: s.archived === true,
      arrangements: (Array.isArray(s.arrangements) ? s.arrangements : [])
        .filter((a: any) => a && typeof a.id === 'string' && typeof a.name === 'string')
        .map((a: any) => ({
          id: a.id, name: a.name,
          positions: Object.fromEntries(Object.entries(obj(a.positions)).flatMap(([id, value]) => {
            const p = obj(value)
            return [p.x, p.y, p.w, p.h].every(Number.isFinite) && p.w > 0 && p.h > 0 ? [[id, { x:p.x, y:p.y, w:p.w, h:p.h }]] : []
          }))
        }))
    }))
  for (const workspace of workspaces) {
    const children = spaces.filter(s => s.workspaceId === workspace.id)
    if (!children.length) {
      const id = spaces.length ? uid() : MAIN_SPACE.id
      spaces.push({ ...MAIN_SPACE, id, workspaceId: workspace.id })
      workspace.lastDesktop = id
    } else if (!children.some(s => !s.archived)) children[0].archived = false
    if (!spaces.some(s => s.workspaceId === workspace.id && s.id === workspace.lastDesktop && !s.archived)) {
      workspace.lastDesktop = spaces.find(s => s.workspaceId === workspace.id && !s.archived)?.id
    }
  }
  const active = spaces.some(s => s.id === r.active && !s.archived) ? r.active : spaces.find(s => !s.archived)!.id
  const known = new Set(spaces.map((s: any) => s.id))
  return {
    templates: Array.isArray(r.templates) ? r.templates.filter((t: any) => t && typeof t.id === 'string' && typeof t.name === 'string' && Array.isArray(t.panels)).map((t: any) => ({
      id: t.id, name: t.name, panels: t.panels.filter((w: any) => w && typeof w.type === 'string' && w.config && typeof w.config === 'object')
    })) : [],
    schedulePaused: raw?.schedulePaused === true,
    scheduleCatchUp: raw?.scheduleCatchUp === true,
    enabled: r.enabled !== false,
    workspaces,
    spaces,
    active,
    snap: r.snap !== false,
    grid: num(r.grid, 1, 64, 8),
    showGrid: r.showGrid === true,
    screenGrid: gridMode(r.screenGrid),
    hiddenDisplays: Array.isArray(r.hiddenDisplays) ? [...new Set<number>(r.hiddenDisplays.filter(Number.isSafeInteger))] : undefined,
    passThrough: r.passThrough === true,
    animatedWallpaper: r.animatedWallpaper === true,
    gridAppearance: gridAppearance(r.gridAppearance),
    gridOrigin: gridOrigin(r.gridOrigin),
    style: normalizeStyle({ ...DEFAULT_DESKTOP_STYLE, ...r.style }),
    themes: Array.isArray(r.themes) ? r.themes.filter((theme:any)=>typeof theme?.name==='string' && theme.style)
      .map((theme:any)=>({name:theme.name,style:normalizeStyle({...DEFAULT_DESKTOP_STYLE,...theme.style})})) : [],
    hiddenThemePresets: Array.isArray(r.hiddenThemePresets) ? r.hiddenThemePresets.filter((id:unknown)=>typeof id==='string') : [],
    activeTheme: typeof r.activeTheme==='string' ? r.activeTheme : undefined,
    widgets: (Array.isArray(r.widgets) ? r.widgets : [])
      .filter((w: any) => w && typeof w === 'object' && w.id && w.type)
      .map((w: any) => ({
        id: String(w.id),
        type: w.type,
        ...(typeof w.title === 'string' ? { title: w.title } : {}),
        config: normalizeDesktopConfig(w.config, w.type),
        x: num(w.x, -100000, 100000, 0),
        y: num(w.y, -100000, 100000, 0),
        // Panels are always a set size now (no full-screen panels).
        w: Number(w.w) > 0 ? num(w.w, 1, 20000, 300) : 900,
        h: Number(w.h) > 0 ? num(w.h, 1, 20000, 200) : 600,
        style: normalizeStyle(w.style, true),
        layer: 'desktop',
        locked: Boolean(w.locked),
        group: typeof w.group === 'string' && w.group ? w.group : null,
        hidden: Boolean(w.hidden),
        space: known.has(w.space) ? w.space : active,
        createdAt: Number(w.createdAt) || Date.now()
      }))
  }
}
