import { SeriesPlot } from './SeriesPlot'
import { ComputerShortcuts } from './ComputerShortcuts'
import { HardwarePanel } from './HardwarePanels'
import { isMetricPanel, usesCombinedMetrics } from '../lib/systemMetrics'
import { DirectMeter, Meter, Readouts, isMeter } from './DataMeters'
import { AppUsage, GraphicsPanel } from './PerformancePanels'
import { isDesktopLauncher } from '../../../shared/desktop-launcher'
import { requiresWindowsPanel } from '../../../shared/page-panel-sources'
import { BrightnessPanel } from './BrightnessPanel'
import { NetworkControls, VolumePanel } from './SystemControls'
import { MoodBoardPanel } from './MoodBoard'
import { DesktopLauncher } from './DesktopLaunchers'
import { ModeSwitch } from './ModeSwitch'
import { ToolBody } from '../pages/ToolBody'
import { WORKFLOW_BLOCKS, isWorkflowType, type WorkflowType } from '../lib/workflowBlocks'
import { WorkflowBlock } from './WorkflowBlock'
import { CustomButton, TrackerWidget, WishlistWidget } from './PersonalWidgets'
import { filterTasks, groupTasks, sortTasks } from '../pages/TasksPage'
import { defaultAction, runButtonAction } from './ButtonActions'
import { uid } from '../lib/util'
import { WidgetScope, scopedData, useWidgetData } from '../lib/widgetScope'
import { NamedToolWidget, usesAggregateSources } from './NamedSources'
import { activePanelMode, editPanelMode, panelModeConfig } from '../../../shared/panel-families'
import { ensureTaskPlanner, linkedPanel, openPanelSource } from '../lib/widgetSources'
import { EmbeddedWidget } from './EmbeddedWidget'
import { taskQuickAddDefaults } from '../lib/quickAdd'
import { blockTextColor } from '../lib/look'
import { SERVICES, isService, serviceIds } from '../../../shared/services'
import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { act, addTask, getData, openPage, openView, setOverlay, updatePage, useData } from '../store'
import type { AppData, Block, Page, Task, Widget, WidgetType } from '../types'
import { formatValue, valueNow, valueSeries } from '../lib/values'
import { habitDayTarget, habitDoneOn, habitDueToday } from '../lib/habits'
import { DAYS_SHORT, addDays, dayKey, diffDays, friendlyDay, longDate, parseDay, today, weekStartOf } from '../lib/util'
import { countRows, datedRows, rowsOf, setRowDone, type DatedRow } from '../lib/db'
import { BarChart, Button, Checkbox, Progress, Ring, SourceSelect, Sparkline, useDoc } from './ui'
import { cycleSpace, panelToggleExpanded, setDeskEditing, switchSpace, togglePanelGroup, useDesk } from '../lib/desktop'
import { desktopSpaces, panelInWorkspace } from '../lib/workspaces'
import { Glyph, Icon } from './Icon'
import { TaskSnooze } from "./TaskTiming"
import { TaskRepeatEditor } from './TaskRepeatEditor'
import { QuickAdd, TaskRow, useTaskDrawer } from './TaskItems'
import { adjustValue, setValueTo } from './Values'
import { logHabit } from '../pages/HabitsPage'
import { DaylightWidget, MonthWidget, RingClock, SectionsWidget, SystemWidget, TableWidget, TimerWidget, WeatherWidget } from './PanelKit'
import { BatteryWidget, ClockStyles, DaylightStyles, LauncherWidget, MoonWidget, QuoteWidget, SearchWidget, StopwatchWidget, SystemStyles, TimeLeftWidget, WeatherStyles, WorldClockWidget, zoned, use24, dateLine, zoneCity } from './PanelKit2'
import { focusActions, fmtClock, remainingSecs, useFocus } from '../pages/FocusPage'
import { goalProgress } from '../pages/GoalsPage'
import { goalQuantitySummary } from '../lib/goalQuantity'
import { nextDate, streakStats, timeAt } from '../lib/timeTracking'
import { DatabaseView, DesktopDatabasePanel } from '../pages/DatabasePage'
import { PhotoSlideshow, ScreenTimePanel, WordPanel, photoFoldersOf } from './DesktopMediaPanels'
import { DashboardGrid } from '../pages/DashboardPage'
import { pickImageData } from '../lib/image'
import { api, isDesktop } from '../lib/api'
import { Marks, findBlock } from './Blocks'
import { plainText } from '../lib/links'
import { NetworkWidget, RecentWidget } from './PanelKit3'
import { ActivityWidget, DbChartWidget, DeadlinesWidget } from './PanelKit4'
import { PanelSearch } from './PanelResults'
import { ListPanel, EventsWidget, FeedWidget, GitHubWidget, MailWidget, MediaWidget, TodoistWidget } from './PanelKit5'
import { eventsByDay, useCalendarEvents } from '../lib/connections'
import { openPageTab } from '../lib/tabs'

/** Partial widget used by both dashboards and desktop widgets. */
export type AnyWidget = Pick<Widget, 'id' | 'type' | 'config' | 'title'>
export type SetConfig = (key: string, value: any) => void

export const WIDGETS: { type: WidgetType; name: string; icon: string; desc: string; w: number; h: number; config?: Record<string, any>; group: 'Work' | 'Plan' | 'Track' | 'More' | 'Connections' | 'Blocks' }[] = [
  { type: 'list', name:'Custom list', icon:'list-checks', desc:'A named list with typed fields, categories and checklists', w:4,h:4,group:'Track' },
  {type:'reading',name:'Reading list',icon:'book-open',desc:'Books and reading progress',w:4,h:4,group:'Plan'},
  {type:'workout',name:'Workout log',icon:'activity',desc:'Exercise sessions and sets',w:4,h:4,group:'Plan'},
  { type: 'study', name:'Study deck', icon:'graduation-cap', desc:'Review flashcards from one subject', w:4,h:4,group:'Plan' },
  { type: 'tracker', name: 'Tracker', icon: 'activity', desc: 'Log water, calories or another daily measurement', w: 3, h: 3, group: 'Track' },
  { type: 'wishlist', name: 'Wishlist', icon: 'shopping-bag', desc: 'Plan purchases and check off what you bought', w: 4, h: 4, group: 'Plan' },
  { type: 'button', name: 'Custom button', icon: 'mouse-pointer-click', desc: 'Run an action on a page, task or value', w: 3, h: 1, group: 'Work' },
  { type: 'tasks', name: 'Tasks', icon: 'square-check-big', desc: 'Show scheduled tasks from your planners, with quick add', w: 4, h: 4, group: 'Work', config: { filter: 'today', quickAdd: true } },
  { type: 'checklist', name: 'Checklist', icon: 'list-todo', desc: 'Show to-do checkboxes from a document or section', w: 3, h: 4, group: 'Work', config: { hideChecked: true, subpages: false } },
  { type: 'pageview', name: 'Page', icon: 'file-text', desc: 'Read or edit a linked page', w: 4, h: 5, group: 'Work', config: { hideChecked: false } },
  { type: 'note', name: 'Scratchpad', icon: 'notebook-pen', desc: 'Jot things down; saved as you type', w: 3, h: 3, group: 'Work', config: { text: '' } },
  { type: 'quickadd', name: 'Quick add', icon: 'plus', desc: 'Choose a planner and add a task', w: 4, h: 3, group: 'Work', config: {} },
  { type: 'focus', name: 'Focus timer', icon: 'timer', desc: 'Start a focus session from the desktop', w: 3, h: 2, group: 'Work', config: {} },
  { type: 'database', name: 'Database', icon: 'database', desc: 'A table, board or gallery you can edit', w: 6, h: 5, group: 'Work', config: {} },
  { type: 'timer', name: 'Timer', icon: 'timer', desc: 'Start, pause or restart a countdown', w: 2, h: 2, group: 'Work', config: { minutes: 5 } },
  { type: 'stopwatch', name: 'Stopwatch', icon: 'stopwatch', desc: 'Start, pause, laps', w: 3, h: 3, group: 'Work', config: {} },
  { type: 'game-launcher', name: 'Game launcher', icon: 'gamepad-2', desc: 'Launch favourites and installed games', w: 5, h: 4, group: 'More', config: { launcherView: 'grid' } },
  { type: 'app-launcher', name: 'App launcher', icon: 'app-window', desc: 'Windows apps and shortcuts', w: 5, h: 4, group: 'More', config: { launcherView: 'list' } },
  { type: 'desktop-mode', name: 'Desktop mode switch', icon: 'toggle-left', desc: 'Switch the desktop between View and Edit', w: 3, h: 1, group: 'More', config: { pinnedEverywhere: true } },
  { type: 'brightness', name: 'Brightness', icon: 'sun', desc: 'Adjust one or several monitors', w: 4, h: 2, group: 'More', config: { look: 'slider', shape: 'rounded', mode: 'separate' } },
  { type: 'volume', name: 'Volume', icon: 'volume-2', desc: 'Adjust and mute default speakers or microphone', w: 4, h: 2, group: 'More' },
  { type: 'wifi', name: 'Wi-Fi', icon: 'wifi', desc: 'Connection status and Windows network settings', w: 4, h: 2, group: 'More' },
  { type: 'accessibility', name: 'Accessibility', icon: 'settings', desc: 'Custom shortcuts for vision, hearing and input settings', w: 4, h: 3, group: 'More' },
  { type: 'mood-board', name: 'Mood board', icon: 'layout-grid', desc: 'A linked board from a page', w: 6, h: 4, group: 'More' },
  {type:'workspaces', name:'Workspace switcher', icon:'layout', desc:'Switch desktop workspaces', w:3,h:2,group:'Work',config:{pinnedEverywhere:true,look:'cycle'}},
  { type:'shortcuts',name:'Computer shortcuts',icon:'terminal',desc:'Open files, folders, apps and saved PowerShell commands',w:4,h:2,group:'Work',config:{computerShortcuts:[]} },
  { type: 'launcher', name: 'Launcher', icon: 'rocket', desc: 'Open websites, apps, files and folders with one click', w: 4, h: 2, group: 'Work', config: { items: [], look: 'grid' } },
  { type: 'search', name: 'Search', icon: 'search', desc: 'Find local files, pages, tasks and apps or search the web', w: 4, h: 1, group: 'Work', config: { engine: 'google' } },
  { type: 'agenda', name: 'Agenda', icon: 'calendar-days', desc: 'The next days with tasks and times', w: 3, h: 4, group: 'Plan', config: { days: 5 } },
  { type: 'week', name: 'Week', icon: 'columns-3', desc: 'This week’s tasks and progress', w: 6, h: 2, group: 'Plan', config: {} },
  { type: 'calendar', name: 'Calendar', icon: 'calendar', desc: 'Browse dates, tasks and events across calendars', w: 5, h: 3, group: 'Plan', config: { list: true } },
  { type: 'goals', name: 'Goals', icon: 'target', desc: 'Active goals and how far along they are', w: 3, h: 3, group: 'Plan', config: {} },
  { type: 'habits', name: 'Habits', icon: 'repeat', desc: "Today's habits to check off", w: 3, h: 3, group: 'Plan', config: {} },
  { type: 'countdown', name: 'Deadline', icon: 'hourglass', desc: 'Days left until a date', w: 2, h: 2, group: 'Plan', config: { title: '', date: '' } },
  { type: 'timeleft', name: 'Time left', icon: 'gauge', desc: 'How much of the day, week, month and year is gone', w: 3, h: 3, group: 'Plan', config: { look: 'bars' } },
  { type: 'stat', name: 'Number', icon: 'hash', desc: 'Tasks done, overdue, focus time, rows…', w: 2, h: 2, group: 'Track', config: { stat: 'tasksToday' } },
  { type: 'chart', name: 'Chart', icon: 'chart-column', desc: 'Tasks, focus, habits or a value over time', w: 4, h: 3, group: 'Track', config: { source: 'tasks', days: 14, kind: 'bar' } },
  { type: 'progress', name: 'Progress', icon: 'gauge', desc: 'A value toward its goal, or database rows done', w: 2, h: 2, group: 'Track', config: { source: 'value' } },
  { type: 'value', name: 'Tracked value', icon: 'gem', desc: 'Display a workspace value and adjust its counter', w: 3, h: 2, group: 'Track', config: { showChart: true, step: 1 } },
  { type: 'sections', name: 'Progress by section', icon: 'listChecks', desc: 'How far along each toggle or heading is, like subjects to revise', w: 3, h: 4, group: 'Track', config: { next: 3 } },
  { type: 'table', name: 'Table', icon: 'table', desc: 'A table from a page, with a total and the next due dates', w: 4, h: 3, group: 'Track', config: { table: 0 } },
  { type:'cpu', name:'CPU', icon:'cpu', desc:'Processor load and uptime', w:3,h:2,group:'Track',config:{metricView:'graph'} },
  { type:'ram', name:'Memory', icon:'activity', desc:'RAM use and capacity', w:3,h:2,group:'Track',config:{metricView:'bars'} },
  { type:'disk', name:'Storage', icon:'hard-drive', desc:'Used and free space on a drive', w:3,h:2,group:'Track',config:{metricView:'text'} },
  { type: 'app-usage', name: 'App usage', icon: 'activity', desc: 'Top apps by RAM, CPU, GPU or video memory', w: 4, h: 3, group: 'Track', config: {} },
  { type: 'gpu', name: 'GPU', icon: 'cpu', desc: 'Graphics load, VRAM, temperature and engine activity', w: 4, h: 3, group: 'Track', config: {} },
  { type: 'system', name: 'System', icon: 'cpu', desc: 'Combine hardware, network, battery and app readings', w: 4, h: 3, group: 'Track', config: { metricView:'graph' } },
  { type: 'dbchart', name: 'Database chart', icon: 'chart-pie', desc: 'Rows of a database as a donut, bars or a line, split by any property', w: 3, h: 3, group: 'Track', config: { kind: 'donut', fn: 'count' } },
  { type: 'activity', name: 'Activity', icon: 'grid', desc: 'Every day you got things done as a heatmap, with your streak', w: 4, h: 2, group: 'Track', config: { source: 'all', weeks: 20 } },
  { type: 'events', name: 'Events', icon: 'calendarSync', desc: 'What is next on your Google, Outlook or Apple calendars', w: 3, h: 4, group: 'Plan', config: { days: 14, count: 8 } },
  { type: 'feed', name: 'News feed', icon: 'rss', desc: 'The latest posts from a blog, news site or channel', w: 3, h: 4, group: 'More', config: { count: 6, summary: true } },
  { type: 'mail', name: 'Inbox', icon: 'mail', desc: 'Unread mail and the latest messages from your inbox', w: 3, h: 4, group: 'Work', config: { count: 6 } },
  { type: 'todoist', name: 'Todoist', icon: 'checkSquare', desc: 'Todoist tasks due today, checked off from the desktop', w: 3, h: 4, group: 'Work', config: { show: 'today', count: 8 } },
  { type: 'media', name: 'Now playing', icon: 'music', desc: 'What Spotify, your browser or any player is playing, with controls', w: 4, h: 2, group: 'More', config: { look: 'card' } },
  { type: 'github', name: 'GitHub', icon: 'pr', desc: 'Open issues and pull requests', w: 4, h: 4, group: 'Work', config: { show: 'all', count: 8 } },
  { type: 'deadlines', name: 'Coming up', icon: 'hourglass', desc: 'Deadlines, due tasks and dated rows with the days left', w: 3, h: 3, group: 'Plan', config: { days: 60, count: 6 } },
  { type: 'network', name: 'Network', icon: 'wifi', desc: 'Download and upload speed with a live graph', w: 3, h: 2, group: 'Track', config: { graph: true, metricView:'graph' } },
  { type: 'battery', name: 'Battery', icon: 'battery', desc: 'Charge left and time remaining', w: 2, h: 2, group: 'Track', config: { look: 'ring' } },
  { type: 'dashboard', name: 'Dashboard', icon: 'layout-dashboard', desc: 'A whole dashboard page in one panel', w: 8, h: 6, group: 'More', config: {} },
  { type: 'page', name: 'Shortcut', icon: 'link', desc: 'Opens one of your pages', w: 2, h: 1, group: 'More', config: {} },
  { type: 'clock', name: 'Clock', icon: 'clock', desc: 'Ring, analog, digital, flip, bars, words or a sun dial; any time zone', w: 3, h: 2, group: 'More', config: { seconds: false, style: 'ring' } },
  { type: 'worldclock', name: 'World clock', icon: 'globe', desc: 'The time in several cities', w: 3, h: 3, group: 'More', config: { style: 'list' } },
  { type: 'moon', name: 'Moon', icon: 'moonStar', desc: "Tonight's moon phase and the next full moon", w: 3, h: 2, group: 'More', config: {} },
  { type: 'quote', name: 'Quotes', icon: 'quote', desc: 'Rotate through built-in quotes or your own collection', w: 4, h: 2, group: 'More', config: { every: 'day', look: 'plain' } },
  { type: 'word-definition', name: 'Words & definitions', icon: 'book-open', desc: 'Daily definitions or a custom word list', w: 4, h: 2, group: 'More', config: { wordEvery: 'day' } },
  { type: 'screen-time', name: 'Screen time', icon: 'clock', desc: 'App usage from today to all time', w: 4, h: 3, group: 'More', config: { screenPeriod: 'day', screenAuto: false } },
  { type: 'weather', name: 'Weather', icon: 'cloudSun', desc: 'Now and the next days where you are', w: 5, h: 3, group: 'More', config: { days: 4 } },
  { type: 'daylight', name: 'Daylight', icon: 'sunrise', desc: "The sun's path today, with sunrise and sunset", w: 3, h: 2, group: 'More', config: {} },
  { type: 'recent', name: 'Recent pages', icon: 'history', desc: 'Favorites and the pages you opened last', w: 3, h: 3, group: 'Work', config: { count: 8, favorites: true } },
  { type: 'text', name: 'Text', icon: 'type', desc: 'A custom label or paragraph', w: 4, h: 2, group: 'More', config: { text: '', size: 24, weight: 450, glass: false } },
  { type: 'panel-toggle', name: 'Group', icon: 'layers', desc: 'Show or hide a group of desktop panels with one control', w: 3, h: 2, group: 'More' },
  { type: 'image', name: 'Photos', icon: 'image', desc: 'One picture or a shuffled slideshow from your photo folders', w: 3, h: 3, group: 'More', config: { src: null, fit: 'cover' } },
  ...Object.entries(WORKFLOW_BLOCKS).map(([type, block]) => ({
    type: type as WorkflowType, name: type==='custom-tracker'?'Workflow':block.name, icon: block.icon, desc: block.description, w: 5, h: 5, group: 'Blocks' as const
  })),
  ...serviceIds.map(type => ({ type, name: SERVICES[type].name, icon: SERVICES[type].icon, desc: SERVICES[type].desc,
    w: 4, h: 4, group: 'Connections' as const, config: { count: 8, summary: true } }))

]
export const widgetDef = (t: WidgetType): (typeof WIDGETS)[number] => WIDGETS.find((w) => w.type === t) ?? WIDGETS[0]

/** True when rendered inside a desktop widget window. */
const useInDesk = (): boolean => useDoc() !== document

const livePage = (d: AppData, id: string): boolean => !!d.pages[id] && !d.pages[id].deletedAt
const isToday = (ts?: number | null): boolean => !!ts && dayKey(new Date(ts)) === today()

/** Re-render every `ms` (clock, countdowns). */
function useTick(ms: number): number {
  const [n, setN] = useState(Date.now())
  useEffect(() => { const id = setInterval(() => setN(Date.now()), ms); return () => clearInterval(id) }, [ms])
  return n
}

// ---------- built-in numbers ----------
export const STATS: { id: string; label: string; get: (d: AppData, cfg: Record<string, any>) => number; fmt?: (n: number) => string }[] = [
  { id: 'tasksToday', label: 'Tasks done today', get: (d) => Object.values(d.tasks).filter((t) => t.done && isToday(t.doneAt)).length },
  { id: 'tasksWeek', label: 'Tasks done this week', get: (d) => { const from = weekStartOf(today(), d.settings.weekStart); return Object.values(d.tasks).filter((t) => t.done && t.doneAt && dayKey(new Date(t.doneAt)) >= from).length } },
  { id: 'open', label: 'Open tasks', get: (d) => Object.values(d.tasks).filter((t) => !t.done && !t.archived && livePage(d, t.pageId)).length },
  { id: 'dueToday', label: 'Due today', get: (d) => Object.values(d.tasks).filter((t) => !t.done && t.due === today() && livePage(d, t.pageId)).length },
  { id: 'overdue', label: 'Overdue', get: (d) => Object.values(d.tasks).filter((t) => !t.done && t.due && t.due < today() && livePage(d, t.pageId)).length },
  { id: 'focusToday', label: 'Focus today', get: (d) => Math.round(d.focus.filter((f) => f.kind === 'focus' && isToday(f.start)).reduce((a, f) => a + f.minutes, 0)), fmt: (n) => `${Math.floor(n / 60) ? Math.floor(n / 60) + 'h ' : ''}${n % 60}m` },
  { id: 'habitsToday', label: 'Habits done today', get: (d) => Object.values(d.habits).filter((h) => !h.archived && h.kind === 'good' && livePage(d, h.pageId) && habitDoneOn(h, today())).length },
  { id: 'rows', label: 'Rows in a database', get: (d, c) => (c.dbId ? countRows(c.dbId, c.prop ? { id: 'w', prop: c.prop, op: c.option ? (d.pages[c.dbId]?.db?.props.find((p) => p.id === c.prop)?.type === 'multi' ? 'contains' : 'is') : 'checked', value: c.option } : null) : 0) }
]

function series(d: AppData, cfg: Record<string, any>): { label: string; value: number }[] {
  const days: number = cfg.days ?? 14
  const keys = Array.from({ length: days }, (_, i) => addDays(today(), i - days + 1))
  const label = (k: string, i: number): string => (days <= 7 ? DAYS_SHORT[parseDay(k).getDay()].slice(0, 2) : i % Math.ceil(days / 7) === 0 ? String(parseDay(k).getDate()) : '')
  let vals: number[]
  if (cfg.source === 'value' && d.values[cfg.valueId]) {
    const s = valueSeries(d.values[cfg.valueId], days, !!cfg.cumulative)
    vals = s.map((x) => x.value)
  } else if (cfg.source === 'focus') {
    vals = keys.map((k) => Math.round(d.focus.filter((f) => f.kind === 'focus' && dayKey(new Date(f.start)) === k).reduce((a, f) => a + f.minutes, 0)))
  } else if (cfg.source === 'habits') {
    const hs = Object.values(d.habits).filter((h) => !h.archived && h.kind === 'good' && livePage(d, h.pageId))
    vals = keys.map((k) => hs.filter((h) => habitDoneOn(h, k)).length)
  } else if (cfg.source === 'metric' && d.metrics[cfg.metricId]) {
    const m = d.metrics[cfg.metricId]
    vals = keys.map((k) => { const es = m.entries.filter((e) => e.date === k); return m.aggregate === 'sum' ? es.reduce((a, e) => a + e.value, 0) : es.length ? es[es.length - 1].value : 0 })
  } else {
    vals = keys.map((k) => Object.values(d.tasks).filter((t) => t.done && t.doneAt && dayKey(new Date(t.doneAt)) === k).length)
  }
  return keys.map((k, i) => ({ label: label(k, i), value: vals[i] ?? 0 }))
}

// ---------- widget bodies ----------
function ValueSource({ choose }: { choose?: (id: string) => void }): JSX.Element {
  const values = useData(d => d.values)
  const weekStart = useData(d => d.settings.weekStart)
  return <div className="panel-value-source">
    {choose && Object.keys(values).length > 0 && <SourceSelect label="Display a value" value="" placeholder="Choose a value" onChange={choose}
      options={Object.values(values).sort((a,b) => a.order-b.order).map(v => ({value:v.id, label:v.name + ' · ' + formatValue(v,valueNow(v,weekStart))}))} />}
    <Button small kind="ghost" icon="gem" onClick={() => setOverlay('values')}>Manage values</Button>
  </div>
}

function ValueWidget({ cfg, choose }: { cfg: Record<string, any>; choose?: (id: string) => void }): JSX.Element {
  const v = useData((d) => d.values[cfg.valueId])
  const weekStart = useData((d) => d.settings.weekStart)
  if (!v) return <ValueSource choose={choose} />
  const n = valueNow(v, weekStart)
  const meter = isMeter(cfg.valueLook) && Boolean(v.goal) && cfg.valueGoal!==false
  const step = Number(cfg.step) || 1
  return (
    <div className="w-value">
      {cfg.valueName !== false && <div className="w-value-top">
        <span className="w-value-icon" style={{ background: v.color }}><Glyph value={v.icon} fallback="gem" size={13} /></span>
        <span className="w-label ellipsis">{v.name}</span>
      </div>}
      {meter && v.goal ? cfg.valueControls!==false ?
        <DirectMeter shape={cfg.valueLook} value={n} min={Math.min(0,n)} max={Math.max(v.goal,n+step)} step={Math.abs(step)} label={v.name} format={next=>formatValue(v,next)} onChange={next=>setValueTo(v.id,next)}>
          {value=><Meter shape={cfg.valueLook} fraction={value/v.goal!} text={formatValue(v,value)}/>}
        </DirectMeter> : <Meter shape={cfg.valueLook} fraction={n/v.goal} text={formatValue(v,n)}/> : <div className="w-value-num glass-text">{formatValue(v, n, false)}<span className="w-unit">{v.unit}</span></div>}
      {!isMeter(cfg.valueLook) && v.goal && cfg.valueGoal !== false ? <Progress value={n / v.goal} color={v.color} height={4} /> : null}
      {(cfg.showChart !== false || !meter && cfg.valueControls !== false) && <div className="w-value-foot">
        {cfg.showChart !== false && <Sparkline values={valueSeries(v, Number(cfg.valueDays)||14, v.reset === 'never').map((x) => x.value)} width={110} height={30} color={v.color} />}
        {!meter && cfg.valueControls !== false && <>
          <span className="spacer" />
          <button data-widget-action={'Subtract ' + step} className="w-step" onClick={() => adjustValue(v.id, -step)}><Icon name="minus" size={13} /></button>
          <button data-widget-action={'Add ' + step} className="w-step primary" onClick={() => adjustValue(v.id, step)}><Icon name="plus" size={13} /></button>
        </>}
      </div>}
    </div>
  )
}

function ChartWidget({ cfg }: { cfg: Record<string, any> }): JSX.Element {
  const d = useWidgetData((x) => x)
  const data = series(d, cfg)
  const color = cfg.source === 'value' ? d.values[cfg.valueId]?.color : cfg.source === 'metric' ? d.metrics[cfg.metricId]?.color : undefined
  const total = data.reduce((a, x) => a + x.value, 0)
  return (
    <div className="w-chart">
      {cfg.chartTotal !== false && <div className="w-chart-total glass-text">{cfg.source === 'value' && cfg.cumulative ? data[data.length - 1]?.value ?? 0 : Math.round(total * 100) / 100}</div>}
      <div className="w-chart-body">
        {cfg.kind==='stems' || cfg.kind==='steps'
          ? <SeriesPlot kind={cfg.kind} values={data.map(x=>x.value)} accent={color}/>
          : cfg.kind === 'line'
          ? <Sparkline values={data.map((x) => x.value)} width={600} height={140} color={color ?? 'var(--accent)'} />
          : <BarChart data={data} height={140} color={color ?? 'var(--accent)'} />}
      </div>
    </div>
  )
}

function ProgressWidget({ cfg }: { cfg: Record<string, any> }): JSX.Element {
  const d = useData((x) => x)
  let pct = 0
  let label = ''
  let sub = ''
  let color: string | undefined
  if (cfg.source === 'db' && cfg.dbId && d.pages[cfg.dbId]?.db) {
    const total = rowsOf(d, cfg.dbId).length
    const done = cfg.prop ? countRows(cfg.dbId, { id: 'w', prop: cfg.prop, op: cfg.option ? 'is' : 'checked', value: cfg.option }) : 0
    pct = total ? done / total : 0
    label = d.pages[cfg.dbId].title || 'Database'
    sub = `${done} of ${total}`
  } else if (d.values[cfg.valueId]) {
    const v = d.values[cfg.valueId]
    const n = valueNow(v, d.settings.weekStart)
    pct = v.goal ? n / v.goal : 0
    label = v.name
    sub = v.goal ? `${formatValue(v, n)} / ${formatValue(v, v.goal)}` : 'No goal set'
    color = v.color
  } else return <Missing text="Choose what to track in the panel settings." />
  if (isMeter(cfg.progressView)) return <Readouts shape={cfg.progressView} items={[{
    fraction:pct,text:Math.round(pct*100)+'%',label:cfg.progressLabel!==false?label:'',detail:cfg.progressDetails!==false?sub:undefined
  }]}/>
  const percent = <span className="strong glass-text">{Math.round(pct * 100)}%</span>
  return <div className="w-progress" data-progress-view={cfg.progressView ?? 'ring'}>
    {cfg.progressView === 'bar' ? <div className="w-progress-bar">{percent}<Progress value={pct} color={color} /></div>
      : cfg.progressView === 'number' ? <div className="w-stat-num">{percent}</div>
        : <Ring value={pct} size={86} stroke={8} color={color}>{percent}</Ring>}
    {cfg.progressLabel !== false && <div className="w-label ellipsis">{label}</div>}
    {cfg.progressDetails !== false && <div className="muted small ellipsis">{sub}</div>}
  </div>
}

function StatWidget({ cfg }: { cfg: Record<string, any> }): JSX.Element {
  const d = useWidgetData((x) => x)
  const s = STATS.find((x) => x.id === cfg.stat) ?? STATS[0]
  const n = s.get(d, cfg)
  return (
    <div className="w-stat" data-label-position={cfg.statLabelPosition}>
      <div className="w-stat-num glass-text">{s.fmt ? s.fmt(n) : n.toLocaleString()}</div>
      {cfg.statLabelPosition !== 'hidden' && <div className="w-label">{cfg.label || (s.id === 'rows' && d.pages[cfg.dbId] ? d.pages[cfg.dbId].title : s.label)}</div>}
    </div>
  )
}

function TasksWidget({ cfg }: { cfg: Record<string, any> }): JSX.Element {
  const tasks = useData((d) => d.tasks)
  const pages = useData((d) => d.pages)
  const listId: string | undefined = cfg.pageId || undefined
  const missingSource = !!listId && (!pages[listId] || !!pages[listId].deletedAt)
  const inDesk = useInDesk()
  const [, setOpen, drawerEl] = useTaskDrawer()
  const showCompleted = useData(d => d.settings.showCompleted)
  const saved = (listId ? pages[listId] : undefined)?.view?.taskViews?.find((v: { id: string }) => v.id === cfg.taskViewId)?.options
  const openTask = (id: string): void => { if (inDesk) { const t = tasks[id]; if (t) openPage(t.pageId) } else setOpen(id) }
  const drawer = inDesk ? null : drawerEl
  const [snoozeId, setSnoozeId] = useState<string | null>(null)
  const [repeatId, setRepeatId] = useState<string | null>(null)
  const t = useLocalDay(true)
  const order = ['due','priority','created','title'].includes(cfg.taskSort) ? cfg.taskSort : undefined
  const list = useMemo(() => {
    const all = Object.values(tasks).filter((x) => !x.archived && pages[x.pageId] && !pages[x.pageId].deletedAt && (!listId || x.pageId === listId))
    if (saved) {
      const items = filterTasks(all, saved.filter ?? 'all', saved.query ?? '', saved.tag ?? null)
      return sortTasks(items.filter(t => t.done ? saved.filter === 'done' || !(saved.hideDone ?? !showCompleted) : true), order ?? saved.sort ?? 'manual')
    }
    const f = cfg.filter ?? 'today'
    const pick = f === 'overdue' ? all.filter((x) => !x.done && x.due && x.due < t)
      : f === 'upcoming' ? all.filter((x) => !x.done && x.due && x.due > t && x.due <= addDays(t, 7))
      : f === 'recurring' ? filterTasks(all, 'recurring', '', null)
      : f === 'all' ? all.filter((x) => !x.done)
      : all.filter((x) => (!x.done && x.due && x.due <= t) || (x.done && x.doneAt && dayKey(new Date(x.doneAt)) === t))
    return order ? sortTasks(pick, order) : pick.sort((a, b) => Number(a.done) - Number(b.done) || (a.due ?? '9').localeCompare(b.due ?? '9') || b.priority - a.priority)
  }, [tasks, pages, cfg.filter, listId, saved, showCompleted, t, order])
  // Rows of databases with a date and a checkbox or status count as tasks too.
  const rows = useMemo(() => {
    if (cfg.databaseTasks === false || listId || cfg.filter === 'recurring' || saved?.filter === 'recurring') return []
    const f = cfg.filter ?? 'today'
    return datedRows(pages).filter((r) => r.doable && (f === 'overdue' ? !r.done && r.due < t
      : f === 'upcoming' ? !r.done && r.due > t && r.due <= addDays(t, 7)
      : f === 'all' ? !r.done
      : r.due === t || (!r.done && r.due < t))).sort((a, b) => Number(a.done) - Number(b.done) || a.due.localeCompare(b.due))
  }, [pages, cfg.databaseTasks, cfg.filter, listId, saved, t])
  const [search, setSearch] = useState('')
  const query = cfg.taskSearch ? search.trim().toLowerCase() : ''
  const [lens,setLens]=useState('all')
  const matchingTasks = list.filter(task => !(cfg.taskHideDone && task.done) && (!query ||
    [task.title, task.notes, pages[task.pageId]?.title, ...task.tags].some(text => text?.toLowerCase().includes(query))))
  const matchingRows = rows.filter(r => !(cfg.taskHideDone && r.done) && (!query || r.title.toLowerCase().includes(query)))
  const currentLens=cfg.taskInsights ? lens : 'all'
  const inLens = (item:{due?:string|null;done:boolean;priority?:number}, filter:string) =>
    filter==='all' || (!item.done && (filter==='late' ? !!item.due && item.due<t :
      filter==='today' ? item.due===t : (item.priority ?? 0)>=Number(cfg.priorityFloor ?? 3)))
  const shown=matchingTasks.filter(row=>inLens(row,currentLens))
  const shownRows=matchingRows.filter(row=>inLens(row,currentLens))
  const grouping = ['due','priority','tag','none'].includes(cfg.taskGroup) ? cfg.taskGroup : saved?.group ?? 'none'
  const listPage = listId || Object.values(pages).find((p) => !p.deletedAt && p.type === 'tasks')?.id
  if (missingSource) return <Missing text="Task planner unavailable." />
  return (
    <div className="w-tasks" data-quick-add={cfg.quickAddPosition}
      data-hide-fields={[...(saved?.hiddenFields ?? []), ...(Array.isArray(cfg.taskHiddenFields) ? cfg.taskHiddenFields : [])].join(' ')}>
      {cfg.quickAdd !== false && <QuickAdd schedulePicker submitButton pageId={listPage ?? ''} resolvePage={() => ensureTaskPlanner(listPage)}
        defaults={taskQuickAddDefaults(saved?.filter ?? cfg.filter ?? 'today', saved?.tag)} placeholder="Add a task" />}
      <div className="w-scroll">
        {cfg.taskInsights && <div className="task-lenses" role="group" aria-label="Narrow this task view">
          {Object.entries({all:'All',today:'Today',late:'Late',priority:'Priority'}).map(([key,label])=>
            <button key={key} type="button" aria-pressed={key===currentLens} data-lens={key} onClick={()=>setLens(key===lens?'all':key)}>
              <strong>{matchingTasks.filter(item=>inLens(item,key)).length+matchingRows.filter(item=>inLens(item,key)).length}</strong>{label}
            </button>)}
        </div>}
        {cfg.taskSearch && <PanelSearch name="Search tasks" value={search} change={setSearch} count={shown.length + shownRows.length}/>}
        {!shown.length && !shownRows.length && <div className="small muted pad" role="status">{query || currentLens!=='all' ? 'No matching tasks.' : 'No tasks in this view.'}</div>}
        {groupTasks(shown, grouping).map(group => <div key={group.key} className="task-group">{group.label && <div className="section-label">{group.label} · {group.items.length}</div>}{group.items.map((x) => <div className="task-group-item" key={x.id}><TaskRow task={x} onOpen={openTask}
          onRepeat={id => { setSnoozeId(null); setRepeatId(old => old === id ? null : id) }}
          onSnooze={id => { setRepeatId(null); setSnoozeId(old => old === id ? null : id) }} />
          {snoozeId === x.id && <div className="panel-repeat"><TaskSnooze task={x} /><Button small onClick={() => setSnoozeId(null)}>Done</Button></div>}
          {repeatId === x.id && <div className="panel-repeat"><TaskRepeatEditor task={x} /><button className="btn btn-sm" onClick={() => setRepeatId(null)}>Done</button></div>}</div>)}</div>)}
        {!!shownRows.length && grouping !== 'none' && <div className="section-label">Database tasks · {shownRows.length}</div>}
        {shownRows.map((r) => <RowTask key={r.id} r={r} />)}
      </div>
      {drawer}
    </div>
  )
}

function HabitsWidget({ cfg }: { cfg: Record<string, any> }): JSX.Element {
  const habits = useData((d) => d.habits)
  const pages = useData((d) => d.pages)
  const t = useLocalDay(true)
  const list = Object.values(habits).filter(h => (!cfg.pageId || h.pageId === cfg.pageId) && !h.archived &&
    pages[h.pageId] && !pages[h.pageId].deletedAt && (cfg.habitsDue !== 'all' ? habitDueToday(h, t) : true) &&
    (cfg.hideLogged !== true || !(h.log[t] > 0)))
  if (cfg.habitSort === 'name') list.sort((a,b) => a.name.localeCompare(b.name))
  if (cfg.habitSort === 'open') {
    const finished = (h: typeof list[number]) => h.kind === 'good' && (h.log[t] ?? 0) >= habitDayTarget(h)
    list.sort((a,b) => Number(finished(a)) - Number(finished(b)))
  }
  return (
    <div className="w-scroll">
      {!list.length && <Missing text="No habits for today." />}
      {list.map((h) => {
        const v = h.log[t] ?? 0
        const done = h.kind === 'good' && v >= habitDayTarget(h)
        return (
          <div key={h.id} data-widget-item={h.name} className="today-habit">
            <button data-item-action={done ? 'Undo today\'s log' : 'Log habit'} className={`habit-cell ${done ? 'done' : ''} ${h.kind === 'bad' && v ? 'slip' : ''}`} style={{ ['--c' as any]: h.color }} onClick={() => logHabit(h.id, t, h.kind === 'good' && done ? -v : 1)}>
              {done ? <Icon name="check" size={14} stroke={3} /> : h.kind === 'bad' && v ? <Icon name="x" size={14} stroke={3} /> : v ? <span className="small">{v}</span> : null}
            </button>
            {cfg.habitIcons !== false && <Glyph value={h.icon} fallback="circle-check" size={14} color={h.color} />}
            <span className="grow min0"><span className="d-block ellipsis">{h.name}</span>
              {cfg.habitHistory>0 && <span className="habit-history" aria-label="Recent habit logs">
                {Array.from({length:cfg.habitHistory===14?14:7},(_,i)=>{
                  const day=addDays(t,i-(cfg.habitHistory===14?13:6)), n=h.log[day] ?? 0
                  const color=h.kind==='bad'?'var(--danger)':h.color || 'var(--accent-ink)'
                  return <i key={day} title={day+' · '+n+' logged'} data-today={day===t} style={n?{backgroundColor:color,opacity:h.kind==='good' && n<habitDayTarget(h) ? 0.5 : 1}:undefined}/>
                })}
              </span>}
              {cfg.habitProgress && h.kind === 'good' && <progress className="habit-progress" aria-label={h.name}
                style={{ accentColor:h.color }} value={v} max={habitDayTarget(h)}/>}
            </span>
            {cfg.habitTargets && h.kind === 'good' && <span className="muted small">{v}/{habitDayTarget(h)}</span>}
          </div>
        )
      })}
      {cfg.habitManage !== false && <Button small kind="ghost" icon="repeat" onClick={()=>openView('@habits')}>Manage habits</Button>}
    </div>
  )
}


function AnalogClock({ now, seconds }: { now: Date; seconds: boolean }): JSX.Element {
  const s = now.getSeconds()
  const m = now.getMinutes() + s / 60
  const h = (now.getHours() % 12) + m / 60
  const hand = (deg: number, len: number, w: number, cls: string): JSX.Element => (
    <line className={cls} x1="50" y1="50" x2={50 + len * Math.sin((deg * Math.PI) / 180)} y2={50 - len * Math.cos((deg * Math.PI) / 180)} strokeWidth={w} strokeLinecap="round" />
  )
  return (
    <svg className="w-analog" viewBox="0 0 100 100">
      <circle cx="50" cy="50" r="47" className="face" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i * 30 * Math.PI) / 180
        return <line key={i} className="tick" x1={50 + 40 * Math.sin(a)} y1={50 - 40 * Math.cos(a)} x2={50 + 44 * Math.sin(a)} y2={50 - 44 * Math.cos(a)} strokeWidth={i % 3 ? 1.2 : 2.4} strokeLinecap="round" />
      })}
      {hand(h * 30, 24, 4, 'hand')}
      {hand(m * 6, 34, 3, 'hand')}
      {seconds && hand(s * 6, 38, 1.4, 'hand sec')}
      <circle cx="50" cy="50" r="2.6" className="pin" />
    </svg>
  )
}

function ClockPanel({cfg}:{cfg:Record<string,any>}):JSX.Element {
  const rest=cfg.style==='ring'?<RingClock cfg={cfg}/>:!cfg.style||cfg.style==='digital'||cfg.style==='big'?<ClockWidget cfg={cfg}/>:<ClockStyles cfg={cfg}/>
  return <div className="clock-composition" data-clock-align={cfg.clockAlign??'center'} data-clock-type={cfg.clockType??'system'}
    data-clock-caption={cfg.clockCaption??'bottom'} data-clock-finish={cfg.clockFinish??'ink'}
    style={{'--clock-scale':Math.max(.7,Math.min(1.3,(Number(cfg.clockScale)||100)/100))} as React.CSSProperties}>
    {cfg.clockTitle&&<div className="clock-custom-label ellipsis">{cfg.clockTitle}</div>}
    {rest}
    {cfg.clockExtraZone&&<ClockSecondZone cfg={cfg}/>}
  </div>
}

function ClockSecondZone({cfg}:{cfg:Record<string,any>}):JSX.Element {
  const now=new Date(useTick(15000))
  const city=zoned(now,cfg.clockExtraZone)
  const time=city.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit',hour12:!use24(cfg)})
  return <div className="clock-secondary"><span className="ellipsis">{zoneCity(cfg.clockExtraZone)}</span><time>{time}</time></div>
}

function ClockWidget({ cfg }: { cfg: Record<string, any> }): JSX.Element {
  const now = zoned(new Date(useTick(cfg.seconds ? 1000 : 5000)), cfg.tz || undefined)
  const use24h = use24(cfg)
  const caption = [cfg.tz ? cfg.label || zoneCity(cfg.tz) : '', cfg.date!==false ? dateLine(now, cfg.dateFmt || 'long') : ''].filter(Boolean).join(' · ')
  const time = now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: cfg.seconds ? '2-digit' : undefined, hour12: !use24h })
  if (cfg.style === 'analog') return <div className="w-clock analog"><AnalogClock now={now} seconds={!!cfg.seconds} /></div>
  if (cfg.style === 'big') {
    const [hh, mm] = [now.getHours(), now.getMinutes()]
    const h12 = use24h ? hh : hh % 12 || 12
    return (
      <div className="w-clock big">
        <div className="w-clock-stack glass-text"><span>{String(h12).padStart(2, '0')}</span><span>{String(mm).padStart(2, '0')}</span></div>
        {caption && <div className="w-label">{caption}</div>}
      </div>
    )
  }
  return (
    <div className="w-clock">
      <div className="w-clock-time glass-text">{time}</div>
      {caption && <div className="w-label">{caption}</div>}
    </div>
  )
}

function NoteWidget({ w, setConfig }: { w: AnyWidget; setConfig: SetConfig }): JSX.Element {
  const c = w.config
  const text=String(c.text ?? '')
  const stats=c.noteStats
  const count=stats==='words' ? text.match(/\S+/g)?.length ?? 0 : stats==='lines' ? text ? text.split('\n').length : 0 : text.length
  return <><textarea data-widget-action={c.noteReadOnly ? undefined : 'Write a note'} className="w-note" aria-label="Note"
    placeholder={c.notePlaceholder || 'Write something…'} value={c.text ?? ''} wrap={c.noteWrap === false ? 'off' : 'soft'}
    readOnly={!!c.noteReadOnly} style={{ fontFamily: c.noteMonospace ? 'var(--font-mono)' : undefined }}
    onChange={e => setConfig('text', e.target.value)} />
    {stats && stats!=='off' && <div className="note-count">
      <span>{count}{c.noteTarget>0?' / '+c.noteTarget:''} {stats}</span>
      {c.noteTarget>0 && <progress aria-label="Writing target" value={Math.min(count,c.noteTarget)} max={c.noteTarget}/>}
    </div>}</>
}

function CountdownWidget({ cfg }: { cfg: Record<string, any> }): JSX.Element {
  const look: string = cfg.look ?? 'number'
  const saved = useData(d=>cfg.countdownId ? d.countdowns.find(entry=>entry.id===cfg.countdownId) : undefined)
  useTick(look === 'clock' ? 1000 : 60_000)
  if (cfg.countdownId && !saved) return <Missing text="Saved date unavailable." />
  const targetDate = saved?.date || cfg.date
  if (!targetDate) return <Missing text="Set a date in the panel settings." />
  const date = nextDate(saved ?? { date: targetDate, yearly: !!cfg.yearly })
  const n = diffDays(date, today())
  const target = timeAt(date, saved ? saved.time : cfg.time)
  const title = saved?.title || cfg.title || friendlyDay(date)
  if (saved?.mode==='since') {
    const stats = streakStats(saved)
    return <div className="w-stat">
      <div className="w-stat-num glass-text">{stats.amount}</div><div className="w-label ellipsis">{stats.amount===1?stats.unit.slice(0,-1):stats.unit} · {title}</div>
      {cfg.showStart && <span className="w-label ellipsis">{longDate(saved.date)}</span>}
    </div>
  }
  if (look === 'clock') {
    const left = Math.max(0, target - Date.now())
    const parts: [number, string][] = [[Math.floor(left / 86400000), 'days'], [Math.floor(left / 3600000) % 24, 'hours'], [Math.floor(left / 60000) % 60, 'min'], [Math.floor(left / 1000) % 60, 'sec']]
    return (
      <div className="w-cd look-clock">
        <div className="w-cd-boxes">{parts.map(([v, l]) => <span key={l} className="w-cd-box"><b className="glass-text">{String(v).padStart(2, '0')}</b><em>{l}</em></span>)}</div>
        <div className="w-label ellipsis">{left ? title : `${title} is here`}</div>
      </div>
    )
  }
  if (isMeter(look) || look === 'ring' || look === 'bar') {
    const from = /^\d{4}-\d{2}-\d{2}$/.test(cfg.from ?? '') ? cfg.from : addDays(date, -Math.max(30, Number(cfg.span) || 30))
    const total = Math.max(1, diffDays(date, from))
    const done = Math.min(1, Math.max(0, diffDays(today(), from) / total))
    if (isMeter(look)) return <Readouts shape={look} items={[{label:title,fraction:done,text:Math.round(done*100)+'%',detail:n===0?'Today':Math.abs(n)+(Math.abs(n)===1?' day':' days')+(n>0?' left':' ago')}]}/>
    if (look === 'ring') return (
      <div className="w-cd look-ring">
          <Ring value={done} size={92} stroke={7}><span className="w-cd-ring-n glass-text">{n === 0 ? '!' : Math.abs(n)}</span><span className="w-cd-ring-l">{n === 0 ? 'today' : Math.abs(n) === 1 ? 'day' : 'days'}</span></Ring>
        <div className="w-label ellipsis">{title}</div>
      </div>
    )
    return (
      <div className="w-cd look-bar">
        <div className="row between"><span className="strong ellipsis">{title}</span><span className="muted small nowrap">{n === 0 ? 'Today' : n < 0 ? `${-n} days ago` : `${n} day${n === 1 ? '' : 's'} left`}</span></div>
          <Progress value={done} height={8} />
        <div className="muted small">{longDate(date)}</div>
      </div>
    )
  }
  return (
    <div className="w-stat">
      <div className="w-stat-num glass-text">{n === 0 ? 'Today' : Math.abs(n)}</div>
      <div className="w-label ellipsis">{n === 0 ? title : `${n < 0 ? 'days since' : n === 1 ? 'day until' : 'days until'} ${title}`}</div>
    </div>
  )
}

function FocusProgress({goal}:{goal:number}):JSX.Element {
  const date=useLocalDay(true)
  const sessions=useData(d=>d.focus)
  const completed=sessions.filter(s=>s.kind==='focus' && dayKey(new Date(s.start))===date)
  const minutes=Math.round(completed.reduce((sum,s)=>sum+s.minutes,0))
  return <div className="focus-today">
    <div><span>Today · {completed.length} {completed.length===1?'session':'sessions'}</span><b>{minutes} / {goal} min</b></div>
    <progress aria-label="Daily focus goal" max={goal} value={Math.min(minutes,goal)}/>
  </div>
}

function FocusWidget({ cfg }: { cfg: Record<string, any> }): JSX.Element {
  const f = useFocus()
  return (
    <div className="w-focus" data-controls-position={cfg.focusControlsPosition}>
      <div className="w-clock-time glass-text">{fmtClock(remainingSecs(f))}</div>
      {cfg.focusProgress && <FocusProgress goal={Number(cfg.focusTarget)||90}/>}
      <div className="row gap-sm">
        {f.running
          ? <button className="btn btn-default btn-sm" data-widget-action="Pause focus session" onClick={focusActions.pause}><Icon name="pause" size={14} /> Pause</button>
          : <button className="btn btn-primary btn-sm" data-widget-action="Start focus session" onClick={focusActions.start}><Icon name="play" size={14} /> Start</button>}
        {cfg.focusLabel !== false && <span className="muted small">{f.mode === 'focus' ? 'Focus' : f.mode === 'stopwatch' ? 'Stopwatch' : 'Break'}</span>}
      </div>
    </div>
  )
}

function useLocalDay(active: boolean): string {
  const [date, refresh] = useState(today)
  useEffect(() => {
    if (!active) return
    let timer: ReturnType<typeof setTimeout>
    function update(): void {
      refresh(today())
      const next = new Date()
      next.setHours(24, 0, 0, 0)
      timer = setTimeout(update, Math.max(100, next.getTime() - Date.now()))
    }
    update()
    return () => clearTimeout(timer)
  }, [active])
  return date
}

function QuickAddWidget({ cfg }: { cfg: Record<string, any> }): JSX.Element {
  const pages = useData((d) => d.pages)
  const date = useLocalDay(cfg.quickDue==='today' || cfg.quickDue==='tomorrow')
  const planners = Object.values(pages).filter(p => !p.deletedAt && !p.template && !p.rowOf && ['tasks','board','project'].includes(p.type))
  const [choice, choose] = useState('')
  const id = planners.find(p=>p.id===choice)?.id ?? planners.find(p=>p.id===cfg.pageId)?.id ?? planners[0]?.id
  if (!id) return <Missing text="Create a task planner to use Quick Add."/>
  return <div className="quick-capture w-scroll">
    <label><span className="field-label">Add to</span>
      <select className="input" aria-label="Destination planner" value={id} onChange={e=>choose(e.target.value)}>
        {planners.map(page=><option key={page.id} value={page.id}>{page.title || 'Untitled planner'}</option>)}
      </select>
    </label>
    <QuickAdd defaults={{due:cfg.quickDue==='today'?date:cfg.quickDue==='tomorrow'?addDays(date,1):null,
        priority:cfg.quickPriority ?? 0,tags:cfg.quickTag?.trim()?[cfg.quickTag.trim().replace(/^#/,'')]:[]}}
      schedulePicker={cfg.quickSchedule !== false} submitButton={cfg.quickSubmit !== false}
      pageId={id} placeholder={cfg.quickPlaceholder || 'Add a task'} />
  </div>
}

function GoalsWidget({ cfg }: { cfg: Record<string, any> }): JSX.Element {
  const goals = useData((d) => d.goals)
  const tasks = useData((d) => d.tasks)
  const pages = useData((d) => d.pages)
  const list = Object.values(goals).filter(g => (!cfg.pageId || g.pageId === cfg.pageId) && (cfg.goalCompleted || !g.done) && pages[g.pageId] && !pages[g.pageId].deletedAt && !pages[g.pageId].template &&
    (cfg.goalKind==='measured' ? g.progressMode==='quantity' : cfg.goalKind==='steps' ? g.progressMode!=='quantity' : true))
  if (cfg.goalSort==='deadline') list.sort((a,b)=>(a.deadline||'9999').localeCompare(b.deadline||'9999'))
  if (cfg.goalSort==='progress') list.sort((a,b)=>goalProgress(a,tasks)-goalProgress(b,tasks))
  if (!list.length) return <Missing text="No active goals." />
  return (
    <div className="w-scroll">
      <div className={cfg.goalLayout==='cards'?'goal-card-grid':undefined}>
      {list.map(g => {
        const progress = goalProgress(g, tasks)
        return (
        <button key={g.id} className={cfg.goalLayout==='cards'?'today-goal goal-summary-card':'today-goal'} onClick={() => openPanelSource({page:g.pageId,id:g.pageId,pageView:true},true)}>
          {cfg.goalIcons !== false && <Glyph value={g.icon} fallback="target" size={15} color={g.color} />}<span className="grow min0 text-left"><span className="ellipsis d-block">{g.title}</span>
            {cfg.goalDates!==false && g.deadline && !g.done && <small className={g.deadline<today()?'danger':'muted'}>{friendlyDay(g.deadline)}</small>}
            {cfg.goalNext && g.progressMode==='milestones' && <small className="d-block ellipsis muted">{g.milestones.find(m=>!m.done)?.title}</small>}
          </span>
          {cfg.goalQuantity !== false && g.progressMode === 'quantity' && g.quantity && <span className="goal-quantity-summary muted small">{goalQuantitySummary(g.quantity)}</span>}
          {cfg.goalDisplay === 'ring' ? <Ring value={progress} color={g.color} size={26} stroke={3} />
            : cfg.goalDisplay === 'percent' ? <span className="tabular small">{Math.round(progress * 100)}%</span>
              : <Progress value={progress} color={g.color} className="w-80" />}
        </button>
        )
      })}
      </div>
    </div>
  )
}

function PageWidget({ cfg }: { cfg: Record<string, any> }): JSX.Element {
  const p: Page | undefined = useData((d) => d.pages[cfg.pageId])
  const parent = useData(d=>p?.parentId ? d.pages[p.parentId] : undefined)
  const desktop = useDoc() !== document
  if (!p || p.deletedAt) return <Missing text="Choose a page in the panel settings." />
  const heading = cfg.pageLabel || p.title || 'Untitled'
  const open = () => {
    if (cfg.pageNewTab) openPageTab(p.id)
    else openPage(p.id)
    if (desktop) void api.showMain()
  }
  return (
    <button className="w-page" data-shortcut-look={cfg.shortcutLook} onClick={open}>
      {cfg.pageIcon !== false && <span className="w-page-icon"><Glyph value={p.icon} fallback="file-text" size={20} /></span>}
      <span className="page-shortcut-copy">
        <span className="ellipsis strong">{heading}</span>
        {cfg.shortcutLook==='bookmark' && cfg.shortcutInfo!=='none' &&
          <small className="muted ellipsis">{cfg.shortcutInfo==='updated' ? 'Updated '+friendlyDay(dayKey(new Date(p.updatedAt))).toLowerCase() :
            parent?.title || 'Workspace page'}</small>}
      </span>
      {cfg.pageArrow !== false && <Icon name="right" size={14} />}
    </button>
  )
}

function Missing({ text, action, actionLabel }: { text: string; action?: () => void; actionLabel?: string }): JSX.Element {
  return <div className="w-missing"><span>{text}</span>{action && <button className="link small" onClick={action}>{actionLabel}</button>}</div>
}

function DesktopModePanel({ cfg }: { cfg: Record<string, any> }): JSX.Element {
  const editing = useDesk(state => state.editing)
  return <div className="desktop-mode-panel" data-switch-bg={cfg.switchBackground}><ModeSwitch scope="Desktop" editing={editing} onChange={setDeskEditing}
    compact={!!cfg.modeCompact} wheelSwitch={cfg.modeWheel!==false} /></div>
}

type WidgetBodyProps = {
  w: AnyWidget; setConfig: SetConfig; locked?: boolean; desktop?: boolean; preview?: boolean; databaseDisplay?: unknown
  groupId?: string
  patchConfig?: (edit: (config: Record<string, any>) => void) => void
}

const RenderingWidgets = createContext<string[]>([])

export function WidgetBody(props: WidgetBodyProps): JSX.Element {
  const mode=activePanelMode(props.w.type,props.w.config,!!props.desktop)
  if (mode===props.w.type) return <ScopedWidgetBody {...props}/>
  const config=panelModeConfig(props.w.type,props.w.config,mode)
  const patch=props.patchConfig
  return <ScopedWidgetBody key={mode} {...props} w={{...props.w,type:mode,config}}
    patchConfig={patch && (edit=>patch(root=>editPanelMode(props.w.type,root,mode,edit)))}
    setConfig={(key,value)=>patch?.(root=>editPanelMode(props.w.type,root,mode,c=>{c[key]=value}))} />
}

function ScopedWidgetBody(props: WidgetBodyProps): JSX.Element {
  const ancestors = useContext(RenderingWidgets)
  const data=useData(d=>d)
  const id = props.w.config.sourcePageId
  const extra = props.w.config.extraSources
  const calendars = props.w.type === 'calendar' ? props.w.config.calendarSourceIds : undefined
  const aggregateSources = usesAggregateSources(props.w)
  const scope = useMemo(() => {
    if (Array.isArray(calendars)) return scopedData(data, calendars, false)
    return (id || extra?.length) && aggregateSources ? scopedData(data, [id, ...(extra ?? [])].filter(Boolean)) : null
  }, [id, data, aggregateSources, extra, calendars])
  if (ancestors.includes(props.w.id)) return <div className="small muted">This widget is already displayed above.</div>
  return <RenderingWidgets.Provider value={[...ancestors,props.w.id]}><WidgetScope.Provider value={scope}><WidgetContent {...props} /></WidgetScope.Provider></RenderingWidgets.Provider>
}

function WidgetContent({ w, setConfig, locked, desktop, preview, databaseDisplay, patchConfig, groupId }: WidgetBodyProps): JSX.Element {
  const c = w.config
  if (!isDesktop && !preview && requiresWindowsPanel(w.type)) return <Missing text="Open this panel in Deskbase for Windows to use its controls." />
  if (preview && ['dashboard','pageview','mail','github','feed','todoist','events','media'].includes(w.type)) {
    return <Missing text={widgetDef(w.type).desc} />
  }
  if (isDesktopLauncher(w.type)) return <DesktopLauncher key={w.id + ':' + w.type} kind={w.type === 'game-launcher' ? 'games' : 'apps'}
    config={c} patchConfig={patchConfig ?? (()=>{})} preview={preview} />
  if (isMetricPanel(w.type) && usesCombinedMetrics(w.type,c)) return <HardwarePanel primary={w.type} cfg={c} preview={preview} set={locked?undefined:setConfig}/>
  if (isWorkflowType(w.type)) return <WorkflowBlock type={w.type} config={c} set={setConfig} locked={locked} />
  if (isService(w.type)) return <ListPanel cfg={c} kind={w.type} />
  switch (w.type) {
    case 'button': return <CustomButton config={c} />
    case 'tracker': return <TrackerWidget key={c.metricId} metricId={c.metricId} step={c.step} goal={c.trackerGoal !== false}
      logging={c.trackerLogging !== false} controls={c.trackerControls} layout={c.trackerLayout} days={c.trackerDays} />
    case 'reading': case 'workout': case 'list': case 'study': return <NamedToolWidget settings={c} type={w.type} id={c.pageId}
      setId={id=>setConfig('pageId',id)} shortcut={c.toolShortcut} />
    case 'wishlist': return <WishlistWidget pageId={c.pageId} setPage={id => setConfig('pageId', id)} layout={c.wishlistLayout} showPrices={c.wishBudgetItems} />
    case 'value': return <ValueWidget cfg={c} choose={locked ? undefined : id => setConfig('valueId', id)} />
    case 'chart': return <ChartWidget cfg={c} />
    case 'progress': return <ProgressWidget cfg={c} />
    case 'stat': return <StatWidget cfg={c} />
    case 'tasks': return <TasksWidget cfg={c} />
    case 'habits': return <HabitsWidget cfg={c} />
    case 'database': return !c.dbId ? <Missing text="Choose a database in the panel settings." />
      : desktop ? <DesktopDatabasePanel key={c.dbId} dbId={c.dbId} viewId={c.viewId || undefined} display={databaseDisplay} preview={preview} />
        : <div className="w-scroll"><DatabaseView dbId={c.dbId} viewId={c.viewId || undefined} embedded
            compact={!!c.appDatabaseCompact} hideToolbar={c.appDatabaseToolbar === false} /></div>
    case 'calendar': return <MonthWidget cfg={c} />
    case 'clock': return <ClockPanel cfg={c}/>
    case 'weather': return !c.style || c.style === 'standard' ? <WeatherWidget cfg={c} /> : <WeatherStyles cfg={c} />
    case 'daylight': return !c.style || c.style === 'curve' ? <DaylightWidget cfg={c} /> : <DaylightStyles cfg={c} />
    case 'app-usage': return <AppUsage cfg={c} preview={preview} set={locked?undefined:setConfig}/>
    case 'gpu': return <GraphicsPanel cfg={c} />
    case 'system': return c.metricExpanded?<SystemStyles cfg={{...c,look:'monitor',details:c.details!==false,net:c.net!==false,uptime:c.uptime!==false}}/>:isMeter(c.look) || ['numbers', 'graph', 'monitor'].includes(c.look) ? <SystemStyles cfg={c} /> : <SystemWidget cfg={c} />
    case 'worldclock': return <WorldClockWidget cfg={c} />
    case 'stopwatch': return <StopwatchWidget cfg={c} setConfig={setConfig} />
    case 'timeleft': return <TimeLeftWidget cfg={c} />
    case 'moon': return <MoonWidget cfg={c} />
    case 'desktop-mode': return <DesktopModePanel cfg={c} />
    case 'brightness': return <BrightnessPanel cfg={c} preview={preview} />
    case 'volume': return <VolumePanel key={c.direction} cfg={c} preview={preview} />
    case 'wifi': case 'accessibility': return <NetworkControls cfg={c} preview={preview} wifi={w.type==='wifi'} />
    case 'mood-board': return <MoodBoardPanel pageId={c.pageId} blockId={c.blockId} preview={preview} layout={c.boardPanelLayout} notes={c.boardStripNotes!==false} openButton={c.boardOpenButton !== false} />
    case 'workspaces': return <WorkspaceSwitcher config={c}/>
    case 'launcher': return <LauncherWidget cfg={c} id={w.id} preview={preview} />
    case 'shortcuts': return <ComputerShortcuts config={c} preview={preview}/>
    case 'search': return <SearchWidget cfg={c} preview={preview}/>
    case 'quote': return <QuoteWidget cfg={c} setConfig={setConfig} />
    case 'word-definition': return <WordPanel config={c} set={setConfig} />
    case 'screen-time': return <ScreenTimePanel config={c} preview={preview} set={locked ? undefined : setConfig} />
    case 'battery': return <BatteryWidget cfg={c} />
    case 'network': return c.metricExpanded ? <HardwarePanel primary="network" cfg={c} preview={preview} set={locked?undefined:setConfig}/> : <NetworkWidget cfg={c} />
    case 'dbchart': return <DbChartWidget cfg={c} />
    case 'activity': return <ActivityWidget cfg={c} />
    case 'deadlines': return <DeadlinesWidget cfg={c} />
    case 'events': return <EventsWidget cfg={c} />
    case 'feed': return <FeedWidget cfg={c} />
    case 'github': return <GitHubWidget cfg={c} />
    case 'mail': return <MailWidget cfg={c} />
    case 'todoist': return <TodoistWidget cfg={c} />
    case 'media': return <MediaWidget cfg={c} />
    case 'recent': return <RecentWidget cfg={c} />
    case 'timer': return <TimerWidget cfg={c} setConfig={setConfig} />
    case 'sections': return <SectionsPanel cfg={c} />
    case 'table': return <TablePanel cfg={c} />
    case 'note': return <NoteWidget w={w} setConfig={setConfig} />
    case 'countdown': return <CountdownWidget cfg={c} />
    case 'focus': return <FocusWidget cfg={c} />
    case 'quickadd': return <QuickAddWidget cfg={c} />
    case 'goals': return <GoalsWidget cfg={c} />
    case 'page': return <PageWidget cfg={c} />
    case 'pageview': return <PageViewWidget cfg={c} />
    case 'checklist': return <ChecklistWidget cfg={c} />
    case 'dashboard': return <DashboardWidget cfg={c} />
    case 'image': return photoFoldersOf(c).length ? <PhotoSlideshow config={c} /> : <ImageWidget cfg={c} setConfig={setConfig} />
    case 'text': return <TextWidget cfg={c} />
    case 'panel-toggle': return <PanelGroup id={groupId ?? w.id} cfg={c} preview={preview} save={value=>setConfig('toggleExpanded',value)} />
    case 'agenda': return <AgendaWidget cfg={{ ...c, agendaId: c.agendaId ?? w.id }} />
    case 'week': return <WeekWidget cfg={c} />
    default: return <Missing text="This panel is not available." />
  }
}
/** Title shown in the widget header (empty = no header). */
export function widgetTitle(w: AnyWidget, d: AppData, desktop = false): string {
  if (w.title !== undefined && w.title !== null) return w.title
  const mode=activePanelMode(w.type,w.config,desktop)
  if (mode!==w.type) return widgetTitle({...w,type:mode,config:panelModeConfig(w.type,w.config,mode)},d,desktop) || widgetDef(mode).name
  const sourceName=d.pages[w.config.sourcePageId ?? w.config.pageId]?.title
  if(sourceName && (usesAggregateSources(w) || ['tasks','list','study','reading','workout','habits','goals','table','wishlist','tracker'].includes(w.type)))return sourceName
  switch (w.type) {
    case 'value': case 'progress': case 'stat': case 'clock': case 'countdown': case 'quickadd': case 'page': case 'focus': case 'image': case 'text': case 'dashboard': case 'week':
    case 'calendar': case 'weather': case 'daylight': case 'system': case 'timer':
    case 'cpu': case 'ram': case 'disk': case 'shortcuts':
    case 'desktop-mode': case 'workspaces': case 'worldclock': case 'stopwatch': case 'timeleft': case 'moon': case 'search': case 'quote': case 'battery': case 'launcher': case 'network': case 'panel-toggle': return ''
    case 'button': case 'tracker': case 'word-definition': case 'screen-time': return ''
    case 'wishlist': return d.pages[w.config.pageId]?.title || 'Wishlist'
    case 'sections': return w.config.section || d.pages[w.config.pageId]?.title || 'Progress'
    case 'dbchart': return d.pages[w.config.dbId]?.title || 'Chart'
    case 'activity': return 'Activity'
    case 'deadlines': return 'Coming up'
    case 'events': return 'Events'
    case 'media': return ''
    case 'brightness': return 'Brightness'
    case 'mail': { const cn = d.connections.find((x) => x.id === w.config.conn) ?? d.connections.find((x) => x.kind === 'mail'); return cn?.name || 'Inbox' }
    case 'todoist': return w.config.show === 'all' ? 'Todoist' : w.config.show === 'week' ? 'This week' : 'Today'
    case 'feed': { const cn = d.connections.find((x) => x.id === w.config.conn) ?? d.connections.find((x) => x.kind === 'rss'); return cn?.name || 'News' }
    case 'github': { const cn = d.connections.find((x) => x.id === w.config.conn) ?? d.connections.find((x) => x.kind === 'github'); return cn?.name || 'GitHub' }
    case 'table': return d.pages[w.config.pageId]?.title || 'Table'
    case 'chart': return w.config.source === 'value' ? d.values[w.config.valueId]?.name ?? 'Chart' : w.config.source === 'focus' ? 'Focus minutes' : w.config.source === 'habits' ? 'Habits done' : w.config.source === 'metric' ? d.metrics[w.config.metricId]?.name ?? 'Tracker' : 'Tasks done'
    case 'tasks': return { today: 'Today', overdue: 'Overdue', upcoming: 'Next 7 days', all: 'Open tasks' }[w.config.filter as string] ?? 'Tasks'
    case 'database': return d.pages[w.config.dbId]?.title || 'Database'
    case 'pageview': return (w.config.today ? 'Today · ' : '') + (w.config.section || d.pages[w.config.pageId]?.title || 'Page')
    case 'checklist': return w.config.section || d.pages[w.config.pageId]?.title || 'Checklist'
    case 'agenda': return 'Agenda'
    default: return widgetDef(w.type).name
  }
}

// ---------- page widgets ----------
const setBlock = (pageId: string, blockId: string, fn: (b: Block) => void): void =>
  updatePage(pageId, (p) => { const b = findBlock(p.blocks, blockId); if (b) fn(b) }, 'wblock:' + blockId)

/** Heading level of a block, toggle headings included (0 when it is not a heading). */
export const headingLevel = (b: Block): number => {
  if (b.type==='section') return 2
  const m = /^(?:toggle-)?h([123])$/.exec(b.type)
  return m ? Number(m[1]) : 0
}

const TAB_HEAD = 'tabhead:'

/**
 * Every block in reading order with columns and tabs opened up, so panels see what the page shows.
 * A tab's name reads as a heading in front of its blocks.
 */
export function flatBlocks(blocks: Block[]): Block[] {
  if (!blocks.some((b) => b.cols)) return blocks
  const out: Block[] = []
  for (const b of blocks) {
    if (b.type === 'columns') for (const c of b.cols ?? []) out.push(...flatBlocks(c))
    else if (b.type === 'tabs') {
      ;(b.cols ?? []).forEach((c, i) => {
        out.push({ id: `${TAB_HEAD}${b.id}:${i}`, type: 'h2', text: b.labels?.[i] || `Tab ${i + 1}`, indent: b.indent })
        out.push(...flatBlocks(c))
      })
    } else if (b.type==='section') {
      out.push(b,...flatBlocks(b.cols?.[0] ?? []))
    } else out.push(b)
  }
  return out
}

/** Names a panel can show a section of: headings, toggles and tabs. */
export function sectionNames(blocks: Block[]): string[] {
  return [...new Set(flatBlocks(blocks).filter((b) => (headingLevel(b) || b.type === 'toggle') && b.text.trim()).map((b) => plainText(b.text).trim()))]
}

/** Blocks under a heading (up to the next heading of the same or higher level), inside a toggle, or in a tab. */
export function sectionBlocks(all: Block[], section?: string | null): Block[] {
  if (!section) return flatBlocks(all)
  const out: Block[] = []
  // A named section or tab ends at its own boundary, even when followed by plain text.
  const groups = (list: Block[]): void => {
    for (const b of list) {
      if (b.type === 'tabs') (b.cols ?? []).forEach((c, i) => { if (plainText(b.labels?.[i] || `Tab ${i + 1}`).trim() === section) out.push(...flatBlocks(c)); else groups(c) })
      else if (b.type==='section' && plainText(b.text).trim()===section) out.push(...flatBlocks(b.cols?.[0] ?? []))
      else if (b.type==='columns' || b.type==='section') (b.cols ?? []).forEach(groups)
    }
  }
  groups(all)
  const blocks = flatBlocks(all)
  const lvl = headingLevel
  // Every heading or toggle with that name counts (Notion pages often repeat a heading).
  blocks.forEach((h, i) => {
    if (h.type==='section' || h.id.startsWith(TAB_HEAD)) return
    if (!((lvl(h) || h.type === 'toggle') && plainText(h.text).trim() === section)) return
    const ind = h.indent ?? 0
    for (let j = i + 1; j < blocks.length; j++) {
      const b = blocks[j]
      if (h.type === 'toggle') { if ((b.indent ?? 0) <= ind) break }
      else if (lvl(b) && lvl(b) <= lvl(h) && (b.indent ?? 0) <= ind) break
      out.push(b)
    }
  })
  return out
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const dayAt = (text: string): number => {
  const m = /^\s*([a-z]+)/i.exec(text)
  return m ? WEEKDAYS.indexOf(m[1].toLowerCase()) : -1
}

/** Only today's part: a heading or a paragraph that starts with today's weekday, and what follows it. */
export function todayBlocks(blocks: Block[], date = new Date()): Block[] {
  const want = date.getDay()
  const lvl = headingLevel
  const i = blocks.findIndex((b) => b.type !== 'todo' && dayAt(b.text) === want)
  if (i < 0) return []
  const start = blocks[i]
  const ind = start.indent ?? 0
  const out: Block[] = lvl(start) ? [] : [start]
  for (let j = i + 1; j < blocks.length; j++) {
    const b = blocks[j]
    if ((b.indent ?? 0) < ind) break
    if (lvl(start) ? lvl(b) && lvl(b) <= lvl(start) : lvl(b) || b.type === 'divider' || /^\s*[\u2E3B\u2014\u2013-]{1,3}\s*$/.test(b.text) || dayAt(b.text) >= 0) break
    out.push(b)
  }
  return out
}

function scoped(page: Page, cfg: Record<string, any>): Block[] {
  const b = sectionBlocks(page.blocks, cfg.section)
  return cfg.today ? todayBlocks(b) : b
}

function SectionsPanel({ cfg }: { cfg: Record<string, any> }): JSX.Element {
  const page = useData((d) => (cfg.pageId ? d.pages[cfg.pageId] : undefined))
  if (!page || page.deletedAt) return <Missing text="Choose a page in the panel settings." />
  return <SectionsWidget cfg={cfg} blocks={sectionBlocks(page.blocks, cfg.section)} pageId={page.id} />
}

function TablePanel({ cfg }: { cfg: Record<string, any> }): JSX.Element {
  const page = useData((d) => (cfg.pageId ? d.pages[cfg.pageId] : undefined))
  if (!page || page.deletedAt) return <Missing text="Choose a page in the panel settings." />
  const tables=flatBlocks(page.blocks).filter(b=>b.type==='table')
  return <TableWidget cfg={cfg} block={cfg.tableId ? tables.find(b=>b.id===cfg.tableId) : tables[Number(cfg.table)||0]} />
}


function MiniBlock({ b, pageId, n }: { b: Block; pageId: string; n: number }): JSX.Element | null {
  const ind = { paddingLeft: (b.indent ?? 0) * 16 }
  const desktop = useDoc() !== document
  switch (b.type) {
    case 'panel': case 'connection': case 'studio': case 'tool': case 'widget':
      return <PageViewPanelBlock pageId={pageId} block={b} />
    case 'columns': case 'tabs':
      return <PageViewBlockGroup pageId={pageId} block={b} />
    case 'button': return <button className={b.style === 'plain' ? 'btn' : 'btn btn-primary'} onClick={e => runButtonAction(b.action ?? defaultAction, e, lines => {
      updatePage(pageId, p => {
        const insert = (blocks: Block[]): boolean => {
          const index = blocks.findIndex(x => x.id === b.id)
          if (index >= 0) {
            blocks.splice(index + 1, 0, ...lines.map(text => ({ id: uid(), type: 'todo' as const, text, indent: b.indent })))
            return true
          }
          return blocks.some(x => x.cols?.some(insert))
        }
        insert(p.blocks)
      })
    })}>{b.text || 'Button'}</button>
    case 'h1': return <div className="mb-h1" style={ind}><Marks text={b.text} /></div>
    case 'h2': return <div className="mb-h2" style={ind}><Marks text={b.text} /></div>
    case 'section': return <div className="mb-h2" style={ind}>{b.text || 'Untitled section'}</div>
    case 'h3': return <div className="mb-h3" style={ind}><Marks text={b.text} /></div>
    case 'toggle-h1': case 'toggle-h2': case 'toggle-h3': return (
      <button className={`mb-toggle mb-${b.type.slice(-2)}`} style={ind} onClick={() => setBlock(pageId, b.id, (x) => { x.open = !x.open })}>
        <Icon name="chevron" size={12} className={b.open ? 'open' : ''} /><Marks text={b.text} />
      </button>
    )
    case 'todo': return (
      <label data-widget-item={b.text} className={`mb-todo ${b.checked ? 'done' : ''}`} style={ind}>
        <Checkbox color={b.iconColor} checked={!!b.checked} size={16} onChange={(v) => setBlock(pageId, b.id, (x) => { x.checked = v })} />
        <span><Marks text={b.text} /></span>
      </label>
    )
    case 'bullet': return <div className="mb-li" style={ind}><span className="mb-dot" /><span><Marks text={b.text} /></span></div>
    case 'number': return <div className="mb-li" style={ind}><span className="mb-num">{n}.</span><span><Marks text={b.text} /></span></div>
    case 'quote': return <div className="mb-quote" style={ind}><Marks text={b.text} /></div>
    case 'callout': return <div className="mb-callout" style={ind}><Glyph value={b.icon || 'lightbulb'} size={14} /><span><Marks text={b.text} /></span></div>
    case 'equation': return <div className="mb-code" style={ind}>{b.text}</div>
    case 'image': return b.url ? <img className="mb-img" style={ind} src={b.url} alt={b.text || ''} /> : null
    case 'bookmark': case 'embed': return b.url ? <button className="mb-p mb-link" style={ind} onClick={() => api.launch(b.url!)}>{b.meta?.title || plainText(b.text) || b.url.replace(/^https?:\/\/(www\.)?/, '')}</button> : null
    case 'database': return <PageViewPanelBlock pageId={pageId} block={b} />
    case 'link': return b.ref ? <button className="mb-p mb-link" style={ind} onClick={() => openPanelSource({ page: b.ref!, id: b.ref!, pageView: true }, desktop)}>{b.text || 'Open page'}</button> : null
    case 'toc': return null
    case 'code': return <pre className="mb-code" style={ind}>{b.text}</pre>
    case 'date': return <time className="mb-p" dateTime={b.text}>{b.text}</time>
    case 'divider': return b.style === 'space' ? <div className="mb-gap" /> : <hr className="mb-hr" />
    case 'toggle': return (
      <button className="mb-toggle" style={ind} onClick={() => setBlock(pageId, b.id, (x) => { x.open = !x.open })}>
        <Icon name="chevron" size={12} className={b.open ? 'open' : ''} /><Marks text={b.text} />
      </button>
    )
    case 'table': return (
      <div className="mb-table" style={ind}>
        <table><tbody>{(b.rows ?? []).slice(0, 30).map((r, i) => <tr key={i} className={i === 0 ? 'head' : ''}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table>
      </div>
    )
    default: return b.text ? <div className="mb-p" style={ind}><Marks text={b.text} /></div> : <div className="mb-gap" />
  }
}

function PageViewPanelBlock({ pageId, block }: { pageId: string; block: Block }): JSX.Element | null {
  const data = useData(d => d)
  const link = { page: pageId, id: block.id, block: true }
  const panel = linkedPanel(data, link)
  if (!panel) return block.text ? <div className="mb-p"><Marks text={block.text} /></div> : null
  return <section className="pageview-panel">
    <EmbeddedWidget pageId={pageId} locked block={block.type==='widget' ? block : {...block,widgetSource:link}}
      select={()=>{}} patchBlock={()=>{}}/>
  </section>
}

function PageViewBlockGroup({ pageId, block }: { pageId: string; block: Block }): JSX.Element {
  const [active, setActive] = useState(0)
  const columns = block.cols ?? []
  const index = Math.min(active, columns.length - 1)
  return <div className="pageview-panel">
    {block.type === 'tabs' && <div className="row wrap gap-xs" role="tablist">{columns.map((_, i) => <button type="button" role="tab" aria-selected={i === index}
      className={i === index ? 'chip-btn active' : 'chip-btn'} key={i} onClick={() => setActive(i)}>{block.labels?.[i] || `Tab ${i + 1}`}</button>)}</div>}
    {(block.type === 'tabs' ? [columns[index] ?? []] : columns).map((column, i) =>
      <div key={i}>{visibleBlocks(column).map((child, n) => <MiniBlock key={child.id} b={child} pageId={pageId} n={n + 1} />)}</div>)}
  </div>
}

/** Hides blocks inside closed toggles (deeper indent right after the toggle). */
function visibleBlocks(blocks: Block[]): Block[] {
  const out: Block[] = []
  let hideBelow: number | null = null
  for (const b of blocks) {
    const ind = b.indent ?? 0
    if (hideBelow !== null) { if (ind > hideBelow) continue; hideBelow = null }
    out.push(b)
    if ((b.type === 'toggle' || b.type.startsWith('toggle-h')) && !b.open) hideBelow = ind
  }
  return out
}

function PageViewWidget({ cfg }: { cfg: Record<string, any> }): JSX.Element {
  const [active,setActive]=useState('')
  const pages=useData(d=>d.pages)
  const ids:string[]=[...new Set<string>([cfg.pageId,...(Array.isArray(cfg.extraPages)?cfg.extraPages:[])])].filter(id=>pages[id]&&!pages[id].deletedAt)
  const id=ids.includes(active)?active:ids[0]
  return <div className="w-pageview">
    {ids.length > 1 && (cfg.pageSwitcher === 'picker'
      ? <SourceSelect label="Panel page" value={id} options={ids.map(key => ({ value:key, label:pages[key].title || 'Untitled' }))} onChange={setActive} />
      : <div className="row wrap gap-xs" role="tablist">{ids.map(key => <button type="button" role="tab"
        aria-selected={key === id} className={'chip-btn ' + (key === id ? 'active' : '')} key={key} onClick={() => setActive(key)}>{pages[key].title}</button>)}</div>)}
    <PageTabContent cfg={{ ...cfg, pageId:id }} />
  </div>
}
function PageTabContent({ cfg }: { cfg: Record<string, any> }): JSX.Element {
  const page = useData((d) => (cfg.pageId ? d.pages[cfg.pageId] : undefined))
  if (!page || page.deletedAt) return <Missing text="Choose a page in the panel settings." />
  if (page.type === 'dashboard') return <div className="w-scroll"><DashboardGrid pageId={page.id} bare /></div>
  if (page.type !== 'doc') return <div className="w-scroll linked-tool-widget"><ToolBody key={page.id} page={page} embedded /></div>
  let blocks = visibleBlocks(scoped(page, cfg))
  if (cfg.hideChecked) blocks = blocks.filter((b) => !(b.type === 'todo' && b.checked))
  let n = 0
  return (
    <div className="w-pageview">
      <div className="w-scroll">
        {blocks.map((b) => { n = b.type === 'number' ? n + 1 : 0; return <MiniBlock key={b.id} b={b} pageId={page.id} n={n} /> })}
      </div>
    </div>
  )
}

function collectTodos(d: AppData, pageId: string, subpages: boolean, cfg: Record<string, any>, visited = new Set<string>()): { b: Block; pageId: string }[] {
  const p = d.pages[pageId]
  if (!p || p.deletedAt || visited.has(pageId)) return []
  visited.add(pageId)
  const own = scoped(p, cfg).filter((b) => b.type === 'todo' && b.text.trim()).map((b) => ({ b, pageId }))
  if (!subpages) return own
  return [...own, ...p.children.flatMap(c=>collectTodos(d,c,true,{},visited))]
}

function ChecklistWidget({ cfg }: { cfg: Record<string, any> }): JSX.Element {
  const d = useData((x) => x)
  const page = cfg.pageId ? d.pages[cfg.pageId] : undefined
  if (!page || page.deletedAt) return <Missing text="Choose a page in the panel settings." />
  const all = collectTodos(d, page.id, !!cfg.subpages, cfg)
  const done = all.filter((x) => x.b.checked).length
  const list = (cfg.hideChecked ? all.filter((x) => !x.b.checked) : all).slice(0,300)
  const groups = new Map<string,typeof list>()
  for (const item of list) {
    const key = cfg.checklistLayout==='byPage' ? item.pageId : ''
    const rows = groups.get(key) ?? []
    rows.push(item)
    groups.set(key,rows)
  }
  return (
    <div className="w-checklist" data-progress-position={cfg.checklistProgress}>
      {cfg.checklistProgress !== 'hidden' && <div className="w-check-top">
        <Progress value={all.length ? done / all.length : 0} height={4} />
        <span className="muted small">{done}/{all.length}</span>
      </div>}
      <div className="w-scroll">
        {[...groups].map(([group,items])=><div key={group} className={group?'checklist-page-group':undefined}>
          {group && <strong>{d.pages[group]?.title || 'Untitled page'}</strong>}
          {items.map(({ b, pageId }) => (
          <label key={pageId+'/'+b.id} data-widget-item={b.text} data-checklist-page={pageId} data-checklist-id={b.id}
            data-checklist-task={b.linkedTaskId && d.tasks[b.linkedTaskId] ? b.linkedTaskId : undefined} className={`mb-todo ${b.checked ? 'done' : ''}`}>
            <Checkbox color={b.iconColor} checked={!!b.checked} size={16} onChange={(v) => setBlock(pageId, b.id, (x) => { x.checked = v })} />
            <span><Marks text={b.text} /></span>
          </label>
          ))}
        </div>)}
        {list.length === 0 && <div className="w-missing"><Icon name="circle-check" size={22} /><span>{all.length ? 'All done' : 'No checklist items yet.'}</span></div>}
      </div>
    </div>
  )
}

function DashboardWidget({ cfg }: { cfg: Record<string, any> }): JSX.Element {
  const page = useData((d) => (cfg.pageId ? d.pages[cfg.pageId] : undefined))
  if (!page || page.deletedAt || page.type !== 'dashboard') return <Missing text="Choose a dashboard in the panel settings." />
  return <div className="w-scroll w-dash"><DashboardGrid pageId={page.id} bare /></div>
}

function ImageWidget({ cfg, setConfig }: { cfg: Record<string, any>; setConfig: SetConfig }): JSX.Element {
  if (!cfg.src) {
    return (
      <button className="w-missing w-image-pick" onClick={async () => { const src = await pickImageData(); if (src) setConfig('src', src) }}>
        <Icon name="image" size={24} /><span>Choose a picture</span>
      </button>
    )
  }
  const position = cfg.photoPosition === 'top' ? 'center top' : cfg.photoPosition === 'bottom' ? 'center bottom' : 'center'
  return <div className="w-image" style={{ backgroundImage: `url("${cfg.src}")`, backgroundSize: cfg.fit === 'contain' ? 'contain' : 'cover', backgroundPosition: position }} />
}

function TextWidget({ cfg }: { cfg: Record<string, any> }): JSX.Element {
  return (
    <div className="w-text" data-wrap={cfg.headingWrap ?? 'wrap'} data-position={cfg.textPosition} style={{
      fontSize: Number(cfg.size) || 28, fontWeight: Number(cfg.weight) || 650,
      fontStyle: cfg.textItalic ? 'italic' : undefined, lineHeight: Number(cfg.textLineHeight) || 1.25,
      textAlign: cfg.align === 'center' ? 'center' : cfg.align === 'end' ? 'right' : 'left'
    }}>
      {cfg.text ? <span className={cfg.glass === false ? '' : 'glass-text'} title={cfg.headingWrap === 'single' ? cfg.text : undefined}>{cfg.text}</span> : <span className="muted small">Write the text in the panel settings.</span>}
      {cfg.sub && <div className="w-label">{cfg.sub}</div>}
    </div>
  )
}

function PanelGroup({ id, cfg, preview, save }: { id: string; cfg: Record<string, any>; preview?: boolean; save:(expanded:boolean)=>void }): JSX.Element {
  const expanded = useDesk(state => panelToggleExpanded(cfg, state.expandedGroups[id]))
  const count = useData(data=>Array.isArray(cfg.toggleTargets) ? data.desktop.widgets.filter(panel=>cfg.toggleTargets.includes(panel.id)).length : 0)
  return <button type="button" className="panel-group-toggle" data-look={cfg.toggleLook ?? 'full'}
    aria-expanded={expanded} disabled={preview || !count}
    aria-label={expanded ? cfg.toggleCloseLabel || 'Hide panels' : cfg.toggleOpenLabel || 'Show panels'}
    onClick={() => togglePanelGroup(id,cfg,save)}>
    {cfg.toggleLook !== 'text' && <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={16}/>}
    {cfg.toggleLook !== 'icon' && <span>{!count ? 'Choose panels in settings' : expanded ? cfg.toggleCloseLabel || 'Hide panels' : cfg.toggleOpenLabel || 'Show panels'}</span>}
    {cfg.toggleCount && <small>{count}</small>}
  </button>
}

/** A database row in a task list: tick it off, or open it. */
function RowTask({ r }: { r: DatedRow }): JSX.Element {
  return (
    <div data-widget-item={r.title} className={`row-task ${r.done ? 'done' : ''}`}>
      <Checkbox checked={r.done} size={17} onChange={(v) => setRowDone(r, v)} />
      <button className="row-task-title ellipsis" onClick={() => openPage(r.id)}>{r.title}</button>
      <span className="row-task-db ellipsis">{r.db}</span>
    </div>
  )
}

function AgendaWidget({ cfg }: { cfg: Record<string, any> }): JSX.Element {
  const tasks = useWidgetData(d => d.tasks)
  const allTasks = useData(d => d.tasks)
  const scopedPages = useWidgetData(d => d.pages)
  const allPages = useData(d => d.pages)
  const use24h = useWidgetData(d => d.settings.use24h)
  const desktop = useDoc() !== document
  const t = useLocalDay(true)
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(t)
  const [time, setTime] = useState('')
  const [planner, setPlanner] = useState('')
  const planners = Object.values(scopedPages).filter(p => !p.deletedAt && !p.template && ['tasks','board','project'].includes(p.type))
  const chosen = planners.some(p => p.id === planner) ? planner : planners[0]?.id
  const localEntries = Object.values(allTasks).filter(task => task.agendaId === cfg.agendaId && !!cfg.agendaId)
  const days = Math.max(1, Math.min(14, Number(cfg.days) || 5))
  const keys = Array.from({ length: days }, (_, i) => addDays(t, i))
  const events = useCalendarEvents()
  const [selectedDay,selectDay]=useState('')
  const [showLate, setShowLate] = useState(false)
  const evBy = useMemo(() => cfg.events === false ? {} :
    eventsByDay(cfg.agendaAllDay === false ? events.filter(e => !e.allDay) : events), [events, cfg.events, cfg.agendaAllDay])
  const fmtTime = (value?: string | null): string => {
    if (!value) return ''
    if (use24h) return value
    const [h, m] = value.split(':').map(Number)
    return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
  }
  const openAt = (id: string): void => {
    openPage(id)
    if (desktop) void api.showMain()
  }
  const entries = [...new Map([...(cfg.agendaTasks===false ? [] : Object.values(tasks)), ...localEntries].map(task => [task.id, task])).values()]
    .filter(task => task.due && !task.archived && !task.done && allPages[task.pageId] && !allPages[task.pageId].deletedAt)
    .map(task => ({ id: task.id, title: task.title, due: task.due!, time: task.time || '', overdue: true, open: () => openAt(task.pageId) }))
  for (const row of cfg.agendaRows === false ? [] : datedRows(scopedPages)) {
    if (!row.done) entries.push({ id: row.id, title: row.title, due: row.due, time: '', overdue: row.doable, open: () => openAt(row.id) })
  }
  for (const page of cfg.agendaChecklists === false ? [] : Object.values(scopedPages)) {
    if (page.deletedAt || page.template) continue
    for (const block of flatBlocks(page.blocks)) {
      if (block.type !== 'todo' || block.checked || (block.linkedTaskId && allTasks[block.linkedTaskId])) continue
      const mention = block.text.match(/@(\d{4}-\d{2}-\d{2})(?: ((?:[01]?\d|2[0-3]):[0-5]\d))?(?![\w:-])/)
      if (!mention || dayKey(parseDay(mention[1])) !== mention[1]) continue
      entries.push({ id: page.id + '/' + block.id, title: plainText(block.text.replace(mention[0], '')).trim() || 'Checklist item',
        due: mention[1], time: mention[2]?.padStart(5, '0') ?? '', overdue: true,
        open: () => openPanelSource({ page: page.id, id: block.id, block: true }, desktop) })
    }
  }
  const order = (a: typeof entries[number], b: typeof entries[number]): number => a.due.localeCompare(b.due) || (a.time || '99').localeCompare(b.time || '99')
  const overdue = cfg.agendaOverdue === false ? [] : entries.filter(entry => entry.overdue && entry.due < t).sort(order)
  const row = (entry: typeof entries[number]): JSX.Element => (
    <button key={entry.id} className="ag-row" onClick={entry.open}>{cfg.agendaTimes!==false && <span className="ag-time">{fmtTime(entry.time)}</span>}<span className="ellipsis">{entry.title}
        {entry.due < t && <small className="muted d-block">{friendlyDay(entry.due)}</small>}
      </span></button>
  )
  const lateLimit = Math.max(1, Number(cfg.agendaOverdueLimit) || 5)
  const showEmpty = cfg.agendaEmpty !== false && cfg.agendaDateStyle !== 'none'
  const chosenDay=cfg.agendaStrip && keys.includes(selectedDay) ? selectedDay : ''
  const visibleDays=chosenDay?[chosenDay]:keys
  const empty = !chosenDay && !showEmpty && !overdue.length && !keys.some(k => evBy[k]?.length || entries.some(item => item.due === k))
  return <div className="w-agenda" data-wrap={!!cfg.agendaWrap} data-quick-add={cfg.agendaAddPosition} data-density={cfg.agendaDensity}>
    {cfg.agendaAddPosition !== 'hidden' && <div className="agenda-actions">
      <Button small kind="ghost" icon={adding ? 'x' : 'plus'} onClick={() => { if (!adding && !title) setDate(chosenDay || t); setAdding(open => !open) }}>{adding ? 'Close' : 'Add entry'}</Button>
    </div>}
    <div className="w-scroll">
      {cfg.agendaStrip && <div className="agenda-strip" role="group" aria-label="Filter by day">
        {keys.map(day=>{
          const count=entries.filter(entry=>entry.due===day).length+(evBy[day]?.length ?? 0)
          return <button type="button" key={day} aria-pressed={chosenDay===day}
            title={friendlyDay(day)+' · '+count+' planned'} onClick={()=>{selectDay(day===chosenDay?'':day);setDate(day===chosenDay?t:day)}}>
            <small>{DAYS_SHORT[parseDay(day).getDay()]}</small><b>{parseDay(day).getDate()}</b>
            <i style={{width:Math.min(100,count*18)+'%'}}/>
          </button>
        })}
      </div>}
      {adding && <form className="agenda-entry-form" onSubmit={e => {
        e.preventDefault()
        if (!title.trim() || !date) return
        addTask(ensureTaskPlanner(chosen), { title: title.trim(), due: date, time: time || null, agendaId: cfg.agendaId })
        setTitle(''); setTime(''); setAdding(false)
      }}>
        <input className="input input-sm" autoFocus placeholder="What’s planned?" aria-label="Entry name" value={title} onChange={e => setTitle(e.target.value)} required />
        <div className="agenda-entry-time"><input className="input input-sm" type="date" aria-label="Date" value={date} onChange={e => setDate(e.target.value)} required />
          <input className="input input-sm" type="time" aria-label="Time (optional)" value={time} onChange={e => setTime(e.target.value)} /></div>
        {planners.length > 1 && <select className="input input-sm" aria-label="Task planner" value={chosen} onChange={e => setPlanner(e.target.value)}>{planners.map(page => <option key={page.id} value={page.id}>{page.title}</option>)}</select>}
        <Button small kind="primary" type="submit">Add entry</Button>
      </form>}
      {!chosenDay && overdue.length > 0 && <div className="ag-day"><div className="ag-head danger">Overdue <span className="muted">{overdue.length}</span></div>
        {(showLate ? overdue : overdue.slice(0, lateLimit)).map(row)}
        {overdue.length > lateLimit && <button type="button" className="panel-more" aria-expanded={showLate}
          onClick={() => setShowLate(!showLate)}>{showLate ? 'Show fewer' : 'Show ' + (overdue.length - lateLimit) + ' more overdue'}</button>}
      </div>}
      {empty && <div className="small muted pad">{days === 1 ? 'Nothing planned today.' : `Nothing planned for the next ${days} days.`}</div>}
      {chosenDay && !showEmpty && !evBy[chosenDay]?.length && !entries.some(e=>e.due===chosenDay) && <div className="muted small pad">Nothing planned for {friendlyDay(chosenDay)}.</div>}
      {visibleDays.map(k => {
        const list = entries.filter(entry => entry.due === k).sort(order)
        const es = evBy[k] ?? []
        if (!showEmpty && !list.length && !es.length) return null
        const timeline = es.map(e => ({
          time: e.allDay || e.start !== k ? '' : e.time || '',
          node: <button key={e.id + e.conn} className="ag-row ag-event" onClick={() => { if (e.url) void api.openExternal(e.url) }} title={e.location ?? e.title}>
            {cfg.agendaTimes!==false && <span className="ag-time">{e.allDay || e.start !== k ? '' : fmtTime(e.time)}</span>}
            <span className="ellipsis"><i className="ag-dot" style={{ background: e.color }} />{e.title}
              {cfg.agendaLocations && e.location && <small className="d-block muted ellipsis">{e.location}</small>}
            </span></button>
        }))
        for (const item of list) timeline.push({ time:item.time || '99', node:row(item) })
        if (cfg.agendaOrder === 'time') timeline.sort((a,b) => a.time.localeCompare(b.time))
        return <div key={k} className="ag-day">
          {cfg.agendaDateStyle!=='none' && <div className={`ag-head ${k === t ? 'today' : ''}`}>{cfg.agendaDateStyle==='date'
            ? parseDay(k).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'}) : k === t ? 'Today' : friendlyDay(k)}
            {cfg.agendaCounts && <span className="muted">{timeline.length}</span>}</div>}
          {timeline.map(item => item.node)}
          {!list.length && !es.length && <div className="ag-empty">No plans</div>}
        </div>
      })}
    </div>
  </div>
}

function WeekWidget({ cfg }: { cfg: Record<string, any> }): JSX.Element {
  const tasks = useWidgetData((d) => d.tasks)
  const habits = useWidgetData((d) => d.habits)
  const weekStart = useWidgetData((d) => d.settings.weekStart)
  const t = useLocalDay(true)
  const start = cfg.weekRange === 'rolling' ? t : weekStartOf(t, weekStart)
  const keys = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  const hs = Object.values(habits).filter((h) => !h.archived && h.kind === 'good')
  return (
    <div className="w-week" data-layout={cfg.weekLayout}>
      {keys.map((k) => {
        const due = Object.values(tasks).filter((x) => !x.done && x.due === k).length
        const done = Object.values(tasks).filter((x) => x.done && x.doneAt && dayKey(new Date(x.doneAt)) === k).length
        const hab = hs.length ? hs.filter((h) => habitDoneOn(h, k)).length / hs.length : 0
        return (
          <div key={k} className={`wk-day ${k === t ? 'today' : ''} ${k < t ? 'past' : ''}`}>
            <span className="wk-dow">{DAYS_SHORT[parseDay(k).getDay()]}</span>
            <span className="wk-num">{parseDay(k).getDate()}</span>
            {cfg.weekTasks !== false && <span className="wk-meta">{due ? `${due} due` : done ? `${done} done` : ''}</span>}
            {cfg.weekHabits !== false && hs.length > 0 && <span className="wk-bar"><span style={{ width: `${Math.round(hab * 100)}%` }} /></span>}
          </div>
        )
      })}
    </div>
  )
}

function WorkspaceSwitcher({ config }: { config: Record<string, any> }): JSX.Element {
 const desk=useData(d=>d.desktop)
 const spaces=desktopSpaces(desk)
 const current=spaces.find(s=>s.id===desk.active)
 const label = (space: typeof spaces[number]): string => {
   if (!config.workspaceCounts) return space.name
   const count = desk.widgets.filter(panel => !panel.hidden && panelInWorkspace(panel,space.id)).length
   return `${space.name} (${count})`
 }
 const options = spaces.map(space => <option key={space.id} value={space.id}>{label(space)}</option>)
 if(config.look==='picker')return <select className="input input-sm space-picker" data-switch-bg={config.switchBackground} aria-label="Switch workspace" value={desk.active} onChange={e=>switchSpace(e.target.value)}>{options}</select>
 if(config.look==='cycle' || !config.look)return <div className="space-stepper" data-switch-bg={config.switchBackground} aria-label="Workspaces">
    <button className="icon-btn" disabled={spaces.length<2} aria-label="Previous workspace" onClick={()=>cycleSpace(-1)}><Icon name="left" size={14}/></button>
    <select className="space-picker" aria-label="Switch workspace" title={current?.name} value={desk.active} onChange={e=>switchSpace(e.target.value)}>
      {options}
    </select>
    <button className="icon-btn space-cycle" disabled={spaces.length<2} aria-label="Next workspace" onClick={()=>cycleSpace(1)}><Icon name="right" size={14}/></button>
  </div>
 return <div className="space-switcher" data-switch-bg={config.switchBackground}>{spaces.map(s=><button key={s.id} aria-pressed={s.id===desk.active} className={'chip-btn '+(s.id===desk.active?'active':'')} onClick={()=>switchSpace(s.id)}>
   {s.icon && config.workspaceIcons !== false && <Glyph value={s.icon} color={s.iconColor} size={14}/>} {label(s)}
 </button>)}</div>
}
