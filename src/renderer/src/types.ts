export type PageType =
  | 'household'
  | 'money'
  | 'outings'
  | 'mediaqueue'
  | 'homehub'
  | 'doc'
  | 'today'
  | 'tasks'
  | 'board'
  | 'project'
  | 'calendar'
  | 'habits'
  | 'journal'
  | 'goals'
  | 'focus'
  | 'tracker'
  | 'wishlist'
  | 'list' | 'study' | 'reading' | 'workout'
  | 'review'
  | 'database'
  | 'dashboard'

export type BlockType =
  | 'date'
  | 'breadcrumb'
  | 'panel'
  | 'connection'
  | 'studio'
  | 'mood-board'
  | 'p'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'todo'
  | 'bullet'
  | 'number'
  | 'quote'
  | 'callout'
  | 'code'
  | 'toggle'
  | 'divider'
  | 'table'
  | 'toggle-h1'
  | 'toggle-h2'
  | 'toggle-h3'
  | 'toc'
  | 'bookmark'
  | 'image'
  | 'embed'
  | 'equation'
  | 'button'
  | 'columns'
  | 'section'
  | 'link'
  | 'synced'
  | 'tabs'
  | 'database'
  | 'tool'
  | 'widget'

export interface StudioEntry {
  id: string; title: string; notes: string; image?: string; later?: string; credit?: string
  rating?: number; color?: string; x?: number; y?: number; done?: boolean; audio?: string
  kind?: 'note' | 'image' | 'swatch' | 'link' | 'heading'
  width?: number; height?: number; angle?: number; tag?: string; url?: string; pinned?: boolean; hidden?: boolean; fit?: 'cover' | 'contain'
}
export interface BoardString { id: string; from: string; to: string; color?: string; dashed?: boolean; label?: string }
export interface MoodBoardSettings {
  layout?: 'canvas' | 'gallery'
  surface?: 'dots' | 'grid' | 'cork' | 'plain'
  ratio?: 'wide' | 'square' | 'tall'
  snap?: boolean
  shape?: 'rounded' | 'square' | 'pinned'
  captions?: boolean
  tint?: string
  ratings?: boolean
  showStrings?: boolean
}
export interface Block {
  tags?: string[]
  layoutAlign?: 'left' | 'center' | 'right'
  /** Width as a percentage of the current page or column. */
  layoutWidth?: number
  panelHeight?: number
  imageAlign?: 'left' | 'center' | 'right'
  imageAlt?: string
  embedHeight?: number
  entries?: StudioEntry[]
  moodBoard?: MoodBoardSettings
  boardStrings?: BoardString[]
  fullWidth?: boolean
  id: string
  type: BlockType
  text: string
  connectionId?: string
  panelType?: WidgetType
  panelConfig?: Record<string, any>
  widgetSource?: import('../../shared/page-panel-sources').WidgetSource
  linkedTaskId?: string
  checked?: boolean
  open?: boolean
  body?: string
  color?: string
  indent?: number
  rows?: string[][]
  /** bookmark, image and embed address */
  url?: string
  /** what a bookmark found at its address */
  meta?: { title?: string; desc?: string; site?: string; icon?: string }
  /** Columns and tabs hold one block list per group. A section holds one block list. */
  cols?: Block[][]
  /** tabs: the name of each tab */
  labels?: string[]
  /** columns: each column's share of the width (equal when missing) */
  widths?: number[]
  /** To-do checkbox color. */
  iconColor?: string
  /** callout: its icon */
  icon?: string
  /** link, database and tool: the page id; synced: "pageId/blockId" of the original block */
  ref?: string
  /** background color behind the block (a color name or #hex) */
  bg?: string
  /** divider look, image width, button look */
  style?: string
  /** what a button does */
  action?: ButtonAction
  /** to-dos from the Notion API: the Notion block id, for sending checks back */
  nid?: string
}

export interface ButtonAction {
  kind: 'link' | 'page' | 'todos' | 'toggle' | 'addValue' | 'setValue' | 'task' | 'purchase' | 'expense' | 'selectedItem'
  target: string
  pageId?: string
  amount?: number
  usePurchasePrice?: boolean
  prompt?: 'number' | 'choice'
  choices?: string
  when?: 'weekday' | 'weekend' | 'travel'

  then?: ButtonAction[]
  title?: string
}

export interface WishItem {
  id:string; name:string; cost:number|null; purchased:boolean; purchasedOn?:string; category?:string
  priority?:'high'|'medium'|'low'; url?:string; image?:string
  recipient?:string; privateNote?:string; quantity?:number; boughtQuantity?:number
  savingsId?:string; earmarked?:number
  preorder?:boolean; skipUntil?:string; skipReason?:string
  warrantyUntil?:string; returnBy?:string; receipt?:string
  variants?: {id:string; shop:string; size:string; color:string; price:number|null}[]
  prices?: {date:string; amount:number}[]
}
export interface WishCategory { id:string; name:string; color?:string; archived?:boolean }
export interface WishlistFilter { id:string; name:string; category:string; priority:string; tab:'wishlist'|'purchased' }
export interface PurchaseList {
  items: WishItem[]; budget: number | null; currency: string
  categories?: WishCategory[]
  delivery?: number
  discount?: number
  filters?: WishlistFilter[]
  trash?: { item: WishItem; deletedAt:number }[]
}

export interface ListEntry {
  createdAt?:number; updatedAt?:number
  category?:string; id:string; name:string; done:number; target:number; unit:string
  status?:string; mood?:string; minutes?:number; series?:string; installment?:number
  lender?:string; returnBy?:string; handover?:string; spoiler?:string
  runs?:{id:string;date:string;notes:string}[]
  fields?:Record<string,string>
  description?: string
  properties?: Record<string, import('./lib/listFields').ListValue>
  blocks?: Block[]
}
export interface WorkoutSet { routine?:string; id:string; date:string; exercise:string; sets:number; reps:number; weight:number; unit:string }
export interface DiagramMask { x:number; y:number; width:number; height:number }
export interface StudyCard {
  id:string; question:string; answer:string; due:string; interval:number
  diagram?:string
  masks?:DiagramMask[]
}
export interface StudyTopic { id:string; title:string; notePage?:string; exercisePage?:string; examDate?:string; covered?:boolean }
export interface StudyReview { id:string; card:string; session:string; date:string; confidence?:number; remembered:boolean; mistake?:string; practice?:boolean }
export interface StudyProfile {
  examDate?:string
  freeDays?:number[]
  queueLimit?:number
  formulaPage?:string
  topics?:StudyTopic[]
  reviews?:StudyReview[]
  lastPaper?: {date:string; marks:{ question:string; earned:number; total:number; reason:string }[]}
}
export interface LabPart { id:string; name:string; number:string; stock:number; needed:number; reserved:number; image?:string }
export interface LabPin { id:string; pin:string; use:string }
export interface LabRun {
  id:string; title:string; image?:string; annotations:{x:number;y:number;note:string}[]
  firmware?:string; wiring?:string; result?:string; prediction?:string
  readings?:{label:string;value:number;note?:string}[]
  open?:boolean
}
export interface LabLoan {id:string; tool:string; borrower:string; returnBy:string; returned?:boolean}
export interface LabPack {id:string; name:string; quantity:number; packed?:boolean}
export interface ProjectLab { parts:LabPart[]; pins:LabPin[]; runs:LabRun[]; loans?:LabLoan[]; packing?:LabPack[]; decisions?:string }
export interface Ingredient { name:string; quantity:number; unit:string; aisle?:string }
export interface HouseholdRecipe { id:string; name:string; servings:number; ingredients:Ingredient[]; substitutions?:{text:string; worked:boolean}[] }
export interface MealSlot { id:string; date:string; recipe:string; servings:number; leftoversFrom?:string; frozenItem?:string }
export interface PantryItem extends Ingredient { id:string; opened?:string; expires?:string; drawer?:string }
export interface GroceryReceipt { id:string; date:string; image?:string; lines:string; reviewed:boolean }
export interface HouseholdData {
  recipes:HouseholdRecipe[]; meals:MealSlot[]; stock:PantryItem[]; receipts:GroceryReceipt[]
  shops?:{id:string;name:string;aisles:string[]}[]
  routine?: {
    containers:{id:string;name:string;volume:number;unit:'ml'|'fl oz'}[]
    fields:{id:string;name:string;unit:string;goals:Partial<Record<'workday'|'rest'|'holiday',number>>}[]
    checkins:{day:string;time:string;kind:'workday'|'rest'|'holiday';water:number;sleepFrom?:string;sleepTo?:string;energy?:number;notes:string;values:Record<string,number>}[]
    breaks:{id:string;name:string;minutes:number}[]
  }
  care?: {
    meters:{id:string;name:string;date:string;value:number}[]
    plants:{id:string;name:string;species:string;room:string;watered?:string}[]
    seasonal:{id:string;name:string;monthDay:string;completedYear?:number}[]
    pets:{id:string;name:string;instructions:string}[]
    bin?:{anchor:string;every:number}
    binExceptions:{from:string;to:string}[]
  }
}
export interface MoneyExpense {
  id:string; name:string; date:string; category:string; amount:number; currency:string; rate:number
  notes?: string
  tags?: string[]
  shares?:{id:string;name:string;amount:number;repaid:number}[]
}
export interface MoneyData {
  currency:string
  categories?: string[]
  showSummary?: boolean
  expenses:MoneyExpense[]
  subscriptions:{id:string;name:string;amount:number;previous?:number;renewal:string;cancelBy:string;months:number;pausedUntil?:string}[]
  funds:{id:string;name:string;target:number;saved:number;due:string}[]
  bills:{id:string;name:string;date:string;minimum:number;maximum:number;actual?:number;paid?:boolean}[]
  budgets:{id:string;name:string;month:string;amount:number}[]
}
export interface OutingData {
  contacts:{id:string;name:string;preferred:string;zone:string;last:string;birthday:string;prepare:string;sizes:string;gifts:string}[]
  trips:{id:string;name:string;days:number;weather:string;activities:string;reference:string;packing:{id:string;name:string;packed:boolean}[];
    legs:{id:string;origin:string;destination:string;depart:string;arrive:string;originZone:string;arrivalZone:string}[];
    places:{id:string;name:string;area:string;hours:string;notes:string}[];
    highlights:{id:string;date:string;text:string}[]}[]
  occasions:{id:string;name:string;date:string;directions:string;access:string;contact:string;items:{id:string;name:string;person:string}[]}[]
  appliances:{id:string;name:string;interval:number;last:string;manual?:{name:string;data:string}}[]
  errands:{id:string;name:string;area:string;done:boolean}[]
  parcels:{id:string;name:string;status:string;deadline:string}[]
  rooms:{id:string;name:string;entries:{id:string;name:string;count:number;photo?:string;packed?:boolean}[]}[]
}
export interface MediaQueueItem {
  id:string; url:string; title:string; source:string; topic:string; savedAt:number; watched?:boolean
  duration?:number; resume?:number; transcript?:string; notes?:{id:string;at:number;text:string}[]
}
export interface MediaQueueData {
  entries:MediaQueueItem[]
  spoilerWords?:string
  spoilerUntil?:string
  podcastLimit?:number
}
export interface HomeProfile {
  mode?:'school'|'work'|'off'|'automatic'
  layouts?:Partial<Record<'school'|'work'|'off',string[]>>
  weekdayMode?:'school'|'work'
  hobbyPages?:string[]
  workConnections?:string[]
  photos?:{name:string;data:string}[]
  excludedPhotos?:string[]
  shutdown?:{id:string;text:string;day?:string}[]
  scratch?:string
  notice?:{text:string;until:string}
  memory?:Record<string,string>
  reading?:{active:boolean;page?:string;style:'paper'|'dark'|'soft';font:'serif'|'system';hidden?:string[]}
}
export interface Page {
  /** Sidebar heading for a top-level page. */
  sidebarSection?: string
  tags?: string[]
  /** Backing data for a panel owned by its parent document. */
  inlineTool?: boolean
  home?:HomeProfile
  mediaQueue?:MediaQueueData
  money?:MoneyData
  outings?:OutingData
  household?:HouseholdData
  lab?:ProjectLab
  accent?: string
  workouts?: WorkoutSet[]
  entries?: ListEntry[]
  removedEntries?: ListEntry[]
  cards?: StudyCard[]
  study?: StudyProfile
  wishlist?: PurchaseList
  id: string
  title: string
  icon: string
  /** icon color; empty = default */
  iconColor?: string
  type: PageType
  parentId: string | null
  children: string[]
  favorite?: boolean
  createdAt: number
  updatedAt: number
  deletedAt?: number | null
  blocks: Block[]
  expanded?: boolean
  fullWidth?: boolean
  /** View mode for the page layout. Existing items remain interactive. */
  locked?: boolean
  cover?: string | null
  /** per-page view preferences (filters, sort, layout) */
  view?: Record<string, any>
  /** database pages: properties and views */
  trelloBoard?: string
  db?: DbSchema
  /** set when this page is a row of the database page with this id (rows are hidden from the sidebar) */
  rowOf?: string | null
  /** row property values keyed by property id */
  props?: Record<string, any>
  /** manual row order inside its database */
  rowOrder?: number
  /** dashboard pages: widgets on the grid */
  widgets?: Widget[]
  /** where the page was imported from, for refreshing it later */
  source?: PageSource | null
  /** a template: new pages (or rows of its database) can start as a copy of it */
  template?: boolean
}

/** `via`: the Notion connection it comes through (the API); missing for the Notion app import */
export interface PageSource { kind: 'notion'; id: string; syncedAt: number; via?: string }

// ---------- databases ----------
export type PropType = 'text' | 'number' | 'select' | 'multi' | 'status' | 'date' | 'checkbox' | 'url' | 'progress' | 'relation' | 'rollup' | 'formula'
export type RollupFn = 'count' | 'sum' | 'avg' | 'min' | 'max' | 'checked' | 'list' | 'earliest' | 'latest'
export interface PropOption { id: string; name: string; color: string }
export interface DbProp {
  id: string
  name: string
  type: PropType
  options?: PropOption[]
  /** number display */
  format?: 'plain' | 'percent' | 'currency' | 'decimal'
  /** progress: maximum value (default 100) */
  max?: number
  /** relation: the database whose rows this links to */
  relation?: string | null
  /** rollup: a value from the linked rows of one of this database's relations */
  rollup?: { rel: string; prop: string; fn: RollupFn } | null
  /** formula: an expression over the other properties, e.g. prop("Price") * 2 */
  formula?: string
}
export type ViewType = 'table' | 'board' | 'gallery' | 'list' | 'calendar' | 'timeline' | 'chart' | 'form' | 'checklist' | 'sections'
export interface DbChart { kind: 'bar' | 'hbar' | 'line' | 'donut'; by: string | null; value: string | null; fn: 'count' | 'sum' | 'avg' }
export interface DbFilter { id: string; prop: string; op: 'is' | 'not' | 'contains' | 'empty' | 'notEmpty' | 'gt' | 'lt' | 'checked' | 'unchecked'; value?: any }
export interface DbView {
  appearance?: { corners?: number; border?: boolean; stripe?: boolean; density?: 'compact' | 'comfortable' }
  id: string
  name: string
  type: ViewType
  groupBy?: string | null
  checkProp?: string
  dateProp?: string | null
  sort?: { prop: string; dir: 'asc' | 'desc' } | null
  filters?: DbFilter[]
  hidden?: string[]
  widths?: Record<string, number>
  /** gallery/board: properties shown on cards */
  cardProps?: string[]
  /** timeline: where a row ends (dateProp is where it starts) */
  endProp?: string | null
  chart?: DbChart
}
export interface DbSchema { props: DbProp[]; views: DbView[] }

// ---------- dashboards ----------
export type WidgetType =
  | 'cpu' | 'ram' | 'disk' | 'shortcuts' | 'screen-time' | 'word-definition'
  | import('./lib/workflowBlocks').WorkflowType
  | import('../../shared/services').ServiceId
  | 'value' | 'chart' | 'progress' | 'tasks' | 'habits' | 'database' | 'calendar' | 'clock'
  | 'note' | 'countdown' | 'focus' | 'quickadd' | 'stat' | 'page' | 'goals'
  | 'pageview' | 'checklist' | 'dashboard' | 'image' | 'text' | 'panel-toggle' | 'agenda' | 'week'
  | 'weather' | 'daylight' | 'app-usage' | 'gpu' | 'system' | 'brightness' | 'volume' | 'wifi' | 'accessibility' | 'mood-board' | 'timer' | 'sections' | 'table'
  | 'game-launcher' | 'app-launcher' | 'desktop-mode' | 'worldclock' | 'stopwatch' | 'timeleft' | 'moon' | 'workspaces' | 'launcher' | 'search' | 'quote' | 'battery'
  | 'tracker' | 'wishlist' | 'button' | 'list' | 'study' | 'reading' | 'workout'
  | 'network' | 'recent' | 'dbchart' | 'activity' | 'deadlines' | 'events' | 'feed' | 'github' | 'mail' | 'todoist' | 'media'
export interface Widget {
  id: string
  type: WidgetType
  /** grid position in columns/rows */
  x: number
  y: number
  w: number
  h: number
  title?: string
  config: Record<string, any>
  /** look overrides for this widget */
  style?: Partial<WidgetStyle>
}

// ---------- desktop widgets ----------
/** auto: follows the surface picked in Appearance; glass: clear tinted card; blur / acrylic: real blur of what is behind; tint: solid card; clear: no card at all */
export type DeskMaterial = 'auto' | 'glass' | 'blur' | 'acrylic' | 'tint' | 'clear'
/** The look of every window, card and panel: clear glass, blurred glass, heavily frosted glass or solid. */
export type Surface = 'clear' | 'glass' | 'solid'
export interface WidgetStyle {
  scrollbar?: import('../../shared/scrollbar').ScrollbarStyle
  shadowKind?: 'inner' | 'outer'
  shadowDepth?: number
  shadowSpread?: number
  shadowOffset?: number
  wallpaperBrightness?: number
  wallpaperContrast?: number
  wallpaperColor?: number
  desktopDetails?: Record<string, string>
  texture?: 'none' | 'dots' | 'grid' | 'lines' | 'weave' | 'pinstripe'
  textureStrength?: number
  textureSize?: number
  accentEdge?: 'none' | 'left' | 'top' | 'right' | 'bottom'
  accentWidth?: number
  lighting?: 'none' | 'top' | 'side' | 'spot' | 'metallic' | 'smooth' | 'ceramic' | 'satin' | 'smoked'
  lightStrength?: number
  titleSize?: number
  titleWeight?: number
  titleDivider?: boolean
  contentWeight?: number
  lineSpacing?: number
  sheen?: number
  cornerShape?: 'round' | 'squircle'
  material: DeskMaterial
  /** card color; '' follows the theme */
  tint: string
  /** card opacity 0-100 */
  opacity: number
  squareUI?: boolean
  radius: number
  /** text color; '' follows the theme */
  text: string
  /** accent color; '' uses the app accent */
  accent: string
  /** font family; '' uses the app font */
  font: string
  /** content size in percent */
  scale: number
  padding: number
  /** border strength 0-100 */
  border: number
  /** border width in px (desktop panels) */
  borderWidth: number
  /** border color; '' is a light edge on glass and a line on solid */
  borderColor: string
  /** title: small caps, plain or large */
  titleStyle: 'caps' | 'plain' | 'large'
  shadow: boolean
  /** how much Blur and Frosted panels blur what is behind them, px */
  blur: number
  header: boolean
  align: 'start' | 'center'
  theme: 'auto' | 'light' | 'dark'
}
export type DeskLayer = 'desktop' | 'normal' | 'top'
export interface DeskWidget {
  id: string
  type: WidgetType
  title?: string
  config: Record<string, any>
  /** screen position and size in device-independent pixels; w <= 0 fills the display in config.displayId */
  x: number
  y: number
  w: number
  h: number
  style: Partial<WidgetStyle>
  layer: DeskLayer
  locked?: boolean
  hidden?: boolean
  /** panels sharing a group id move together */
  group?: string | null
  /** workspace this panel belongs to */
  space: string
  createdAt: number
}
/** App workspaces group desktop layouts. The page library is shared. */
export interface AppWorkspace { id: string; name: string; icon: string; iconColor?: string; iconBackground?: string; lastDesktop?: string }
export interface PanelPlacement { x: number; y: number; w: number; h: number }
export interface WorkspaceArrangement { id: string; name: string; positions: Record<string, PanelPlacement> }
export interface WorkspaceSwitchRule { id: string; time: string; days: number[]; zone?: string }

export interface DeskSpace {
  workspaceId: string
  landingPage?: string
  arrangements?: WorkspaceArrangement[]
  archived?: boolean
  quietFrom?: string
  quietUntil?: string
  switchAt?: string
  switchRules?: WorkspaceSwitchRule[]
  switchPaused?: boolean
  iconColor?: string
  id: string
  name: string
  icon: string
}
export interface Desktop {
  themes?: { name:string; style:WidgetStyle }[]
  activeTheme?: string
  hiddenThemePresets?: string[]
  passThrough?: boolean
  hiddenDisplays?: number[]
  animatedWallpaper?: boolean
  workspaces: AppWorkspace[]
  schedulePaused?: boolean
  scheduleCatchUp?: boolean
  templates?: { id: string; name: string; panels: DeskWidget[] }[]
  enabled: boolean
  spaces: DeskSpace[]
  /** id of the workspace on screen */
  active: string
  /** style every widget starts from */
  style: WidgetStyle
  widgets: DeskWidget[]
  /** snap to edges and other widgets while moving */
  snap: boolean
  /** grid step in px when snapping */
  grid: number
  showGrid?: boolean
  screenGrid?: import('../../shared/desktop-grid').DesktopGridMode
  gridOrigin?: import('../../shared/desktop-grid').GridOrigin
  gridAppearance?: import('../../shared/desktop-grid').GridAppearance
}

// ---------- appearance ----------
export type Motion = 'off' | 'subtle' | 'normal' | 'lively'
export interface Look {
  scrollbar?: import('../../shared/scrollbar').ScrollbarStyle
  /** id of the theme preset this look started from */
  preset: string
  /** surface of the app and, unless panelSurface says otherwise, the desktop panels */
  surface: Surface
  panelSurface: 'same' | Surface
  /** border strength 0-100 for windows, cards and panels */
  border: number
  /** border width in px (0 hides borders) */
  borderWidth: number
  squareUI?: boolean
  radius: number
  /** blur of glass panels in px */
  blur: number
  /** border highlight 0-100 */
  shine: number
  /** shadow depth 0-100 */
  shadow: number
  /** saturation boost behind glass, percent */
  saturation: number
  /** custom font family names; '' = the choice in settings.font */
  fontFamily: string
  headingFamily: string
  headingWeight: number
  lineHeight: number
  /** letter spacing in hundredths of an em */
  letterSpacing: number
  motion: Motion
  controlMotion: boolean
  drawerMotion: boolean
  panelMotion: 'slide' | 'fade' | 'none'
  controlStyle?: 'simple' | 'soft'
  pageTransition: 'fade' | 'slide' | 'rise' | 'none'
  sidebarIconColor?: string
  sidebarSubtitleColor?: string
  pagesSubtitle?: string
  iconStroke: number
  /** picture behind the glass (data URL) */
  backdropImage: string | null
  backdropContrast?: number
  backdropColor?: number
  backdropBlur: number
  /** -60 (lighter) to 60 (darker) */
  backdropDim: number
  gradient: { a: string; b: string; c: string; angle: number }
  /** extra CSS applied to the app and widgets */
  customCss: string
  /** text color: a ready-made tone or your own colors for light and dark */
  textTone: 'auto' | 'soft' | 'ink' | 'warm' | 'cool' | 'custom'
  textLight: string
  textDark: string
  /** 0-100: how soft the edges of letters look */
  textSoft: number
}

// ---------- custom values ----------
export interface ValueEntry { id: string; at: number; delta: number; note: string; src?: string }
export interface TrackedValue {
  id: string
  name: string
  icon: string
  color: string
  unit: string
  /** starting value when the value never resets */
  base: number
  goal?: number | null
  decimals: number
  /** 'day' etc: the shown value counts only changes since the start of that period */
  reset: 'never' | 'day' | 'week' | 'month'
  log: ValueEntry[]
  order: number
  createdAt: number
}
export type RuleTrigger = 'task' | 'habit' | 'focus' | 'journal' | 'row' | 'metric' | 'goal'
export interface ValueRule {
  id: string
  valueId: string
  on: RuleTrigger
  /** task: list page; habit: habit id; row: database page id; metric: metric id; empty = any */
  scope?: string | null
  /** task: only tasks with this tag */
  tag?: string | null
  /** row: property id that must change to `option` (status/select) or become checked (checkbox) */
  prop?: string | null
  option?: string | null
  mode: 'add' | 'set'
  amount: number
  /** focus: multiply the amount by minutes focused */
  perMinute?: boolean
  enabled: boolean
}

export type Difficulty = 'trivial' | 'easy' | 'medium' | 'hard' | 'epic'
export interface CustomRepeat {
  excludedDates?: string[]
  afterCompletion?: boolean
  rotation?: string[]
  remaining?: number
  unit: 'day' | 'week' | 'month' | 'year'
  interval: number
  start: string
  days: number[]
  weekStart: 0 | 1
  until?: string
}
export type RepeatPreset = 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly'
export type Repeat = RepeatPreset | CustomRepeat
export type TaskStatus = 'todo' | 'doing' | 'done'
export type StatKey = 'str' | 'int' | 'wis' | 'cha' | 'vit' | 'cre'

export interface Subtask { id: string; title: string; done: boolean; minutes?: number; startedAt?: number; elapsedMs?: number }

export interface Task {
  agendaId?: string
  scheduledTime?: string | null
  scheduledFor?: string
  assignee?: string
  energy?: 1 | 2 | 3
  deferredUntilProject?: string
  calendarFollowup?: string
  blockedBy?: string
  textColor?: string
  iconColor?: string
  id: string
  pageId: string
  title: string
  notes: string
  status: TaskStatus
  done: boolean
  doneAt?: number | null
  createdAt: number
  due?: string | null
  time?: string | null
  priority: 0 | 1 | 2 | 3
  difficulty: Difficulty
  stat?: StatKey | null
  tags: string[]
  subtasks: Subtask[]
  repeat: Repeat
  order: number
  estimate?: number | null
  pinned?: boolean
  archived?: boolean
  remindAt?: number | null
  reminderBeforeMinutes?: number
  remindedFor?: number
  reminded?: boolean
  /** goal this task counts toward */
  goalId?: string | null
}

export interface Habit {
  reminderTime?: string
  unit?: string
  pauses?: {from:string;until:string}[]
  restartOn?: string
  id: string
  pageId: string
  name: string
  icon: string
  color: string
  kind: 'good' | 'bad'
  target: number
  days: number[]
  log: Record<string, number>
  difficulty: Difficulty
  stat?: StatKey | null
  createdAt: number
  order: number
  archived?: boolean
  notes?: string
  /** 'week': `target` is times per week, any day counts */
  schedule?: CustomRepeat
  period?: 'day' | 'week'
  dayNotes?: Record<string, string>
  /** days covered by a streak freeze */
  frozen?: string[]
}

export interface JournalEntry {
  id: string
  pageId: string
  date: string
  title: string
  mood: number
  energy: number
  text: string
  tags: string[]
  gratitude: string[]
  createdAt: number
  updatedAt: number
  pinned?: boolean
}

export interface Milestone { id: string; title: string; done: boolean }

export interface GoalQuantityEntry {
  id: string
  date: string
  delta: number
  note?: string
}

export interface GoalQuantity {
  direction: 'up' | 'down'
  start: number
  target: number
  step: number
  unit: string
  startDate: string
  entries: GoalQuantityEntry[]
}

export interface Goal {
  habitIds?: string[]
  id: string
  pageId: string
  title: string
  why: string
  icon: string
  deadline?: string | null
  milestones: Milestone[]
  progressMode: 'milestones' | 'manual' | 'tasks' | 'quantity'
  manual: number
  quantity?: GoalQuantity
  color: string
  done: boolean
  doneAt?: number | null
  createdAt: number
  category: string
  difficulty: Difficulty
  order: number
}

export interface Metric {
  id: string
  pageId: string
  name: string
  icon: string
  unit: string
  goal?: number | null
  direction: 'up' | 'down' | 'none'
  color: string
  entries: { date: string; value: number }[]
  aggregate: 'last' | 'sum'
  order: number
}

export interface FocusSession {
  id: string
  start: number
  minutes: number
  label: string
  taskId?: string | null
  kind: 'focus' | 'break'
}


/** A place for weather and daylight. */
export interface Place { name: string; lat: number; lon: number }
export interface Settings {
  catalogTags?: import('./lib/catalogTags').CatalogTags
  blockPins?: string[]
  timeAwareness?: { layout?: 'marks' | 'bars' | 'rings'; lifeStart?: string; horizonYears?: number; shape?: 'lines' | 'squares' | 'dots' }
  submenuSide?:'left'|'right'
  panelMenus?:Partial<Record<WidgetType,{pinned:string[];hidden:string[]}>>
  blockSnippets?: { id:string; name:string; pageId:string; blocks:Block[] }[]
  repeatPatterns?: {name:string;rule:CustomRepeat}[]
  panelViews?: {name:string;type:WidgetType;config:Record<string,any>}[]
  hiddenThemePresets?: string[]
  activeTheme?: string
  themeDirty?: boolean
  savedThemes?: {name:string; json:string; panels?:WidgetStyle}[]
  searchKey?: string
  shortcuts?: Record<string, string>
  quickAddKey?: string
  theme: 'system' | 'light' | 'dark'
  /** where weather and daylight panels look, unless a panel picks its own place */
  place: Place | null
  defaultCurrency: string
  fahrenheit: boolean
  accent: string
  material: 'mica' | 'acrylic' | 'none'
  fontSize: number
  density: 'comfortable' | 'compact'
  font: 'system' | 'serif' | 'mono'
  sidebarWidth: number
  sidebarQuickActions?: { order: string[]; hidden: string[]; presentation: 'icons' | 'labels' }
  sidebarSections?: import('./lib/sidebarSections').SidebarSection[]
  sidebarPages?: { hidden?: boolean; collapsed?: boolean }
  sidebarCollapsed: boolean
  weekStart: 0 | 1
  use24h: boolean
  lastPage: string | null
  focusMinutes: number
  focusStyle?: 'ring' | 'bar' | 'segments' | 'numbers'
  breakMinutes: number
  longBreakMinutes: number
  longBreakEvery: number
  autoUpdate: boolean
  showHelp?: boolean
  updateSchedule?: 'daily' | 'startup' | 'manual'
  sounds: boolean
  notifications: boolean
  alerts?: { tasks?:boolean; focus?:boolean; habits?:boolean; reminders?:boolean; panels?:boolean; from?:string; until?:string; weekdays?:boolean }
  showCompleted: boolean
  confirmDelete: boolean
  reduceMotion: boolean
  efficientPanels?: boolean
  memoryUndoLimit?: 30 | 80 | 200
  saveFeedSnapshots?: boolean
  refreshBackgroundFeeds?: boolean
  spellcheck: boolean
  glassStrength: number
  /** backdrop behind the glass: 'mica' shows the desktop tint, others are gradients from styles.css */
  backdrop: string
  look: Look
  /** refresh pages imported from the Notion app when the app starts and every 30 minutes */
  notionSync: boolean
  closeToTray: boolean
  quickAddHotkey: boolean
}

export type CountdownRepeat = 'weekly' | 'fortnightly' | 'monthly' | 'yearly'
export type StreakUnit = 'hours' | 'days' | 'weeks' | 'months' | 'years'
export interface StreakSpan { from: string; until: string; fromTime?: string; untilTime?: string }
export interface Countdown {
  id: string; title: string; date: string; icon: string; color: string; yearly?: boolean
  mode?: 'until' | 'since'; notes?: string
  checklist?: { id: string; text: string; checked: boolean }[]
  repeat?: CountdownRepeat
  time?: string
  unit?: StreakUnit
  goalDays?: number
  remindAfterDays?: number
  endDate?: string
  endTime?: string
  previousStarts?: StreakSpan[]
}

export interface FastingSession { id: string; start: number; end?: number; target?: number; note?: string }
export interface FastingSchedule { days: number[]; start: string; end: string; automatic: boolean; reminders: boolean; lastStart?: number }
export interface FastingLog { sessions: FastingSession[]; schedule?: FastingSchedule }

export interface AssistantMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  at: number
  /** actions in this reply that were applied */
  applied?: number[]
  /** results of lookups the assistant asked for; sent to the model, shown only as a note */
  tool?: boolean
}
/** Nothing: no workspace data. Read: can look things up. Ask: suggests changes to approve. Auto: makes changes itself (with undo). */
export type AiAccess = 'none' | 'read' | 'ask' | 'auto'
export interface AssistantChat {
  id: string
  title: string
  pinned?: boolean
  createdAt: number
  updatedAt: number
  messages: AssistantMessage[]
  /** provider and model for this chat; empty uses the default */
  provider?: string | null
  model?: string | null
  preset?: string | null
}
export interface AssistantPreset { id: string; name: string; icon: string; instructions: string }
export interface AssistantSettings {
  sidebarWidth?: number
  presentation?: 'default' | 'compact' | 'reading'
  includeCurrentView?: boolean
  /** always sent: who the user is, how to answer */
  instructions: string
  access: AiAccess
  /** 0–1.5; null leaves it to the model (Claude models take none) */
  temperature: number | null
  length: 'short' | 'normal' | 'long'
  /** how hard Claude models think */
  effort: 'low' | 'medium' | 'high'
  presets: AssistantPreset[]
}

export interface RoutineRun { id:string; at:number; name:string; ok:boolean; steps:string[] }
export interface AppData {
  routineRuns?:RoutineRun[]
  schema: number
  pages: Record<string, Page>
  rootOrder: string[]
  tasks: Record<string, Task>
  habits: Record<string, Habit>
  journal: Record<string, JournalEntry>
  goals: Record<string, Goal>
  metrics: Record<string, Metric>
  focus: FocusSession[]
  settings: Settings
  recent: string[]
  tags: Record<string, string>
  assistant: { chats: AssistantChat[]; active: string | null; settings: AssistantSettings }
  countdowns: Countdown[]
  fasting?: FastingLog
  values: Record<string, TrackedValue>
  rules: ValueRule[]
  desktop: Desktop
  connections: Connection[]
  /** data from removed features, kept so nothing is ever lost */
  legacy?: Record<string, any>
}

// ---------- connections ----------
export type ConnectionKind = import('../../shared/feeds').ConnKind
export interface Connection {
  transport?:'mcp'
  pauseUntil?: string
  offline?: Record<string,{ signature:string; result:import('../../shared/feeds').FeedResult }>

  id: string
  kind: ConnectionKind
  name: string
  /** calendar (ICS) or feed address */
  url: string
  color: string
  /** GitHub: owner/name of each repository; none = what is assigned to you */
  repos: string[]
  /** mail: the IMAP account (the app password is kept encrypted elsewhere) */
  account?: { preset: string; host: string; port: number; user: string }
  createdAt: number
  /** paused: not fetched or shown */
  off?: boolean
}
