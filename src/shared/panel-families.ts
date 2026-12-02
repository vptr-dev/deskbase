import type { WidgetType } from '../renderer/src/types'

type Config = Record<string, any>
type Family = { name: string; description: string; modes: readonly WidgetType[]; desktopOnly?: boolean }

const families: readonly Family[] = [
  { name:'Schedule', description:'Calendar, lists and upcoming dates', modes:['calendar','week','agenda','events','deadlines'] },
  { name:'Time tools', description:'Timer, stopwatch and focus sessions', modes:['timer','stopwatch','focus'] },
  { name:'Clocks', description:'Local time and time zones', modes:['clock','worldclock'] },
  { name:'Metrics', description:'Numbers, progress and charts', modes:['stat','progress','chart','dbchart'] },
  { name:'Launcher library', description:'Games, apps and custom shortcuts', modes:['game-launcher','app-launcher','launcher'], desktopOnly:true },
  { name:'Network', description:'Connection status, shortcuts and traffic', modes:['wifi','network'], desktopOnly:true }
]

export const panelFamily = (type: WidgetType, desktop: boolean): Family | undefined =>
  families.find(family => (!family.desktopOnly || desktop) && family.modes.includes(type))

export function groupPanelChoices<T extends {type:WidgetType;name:string;desc:string}>(items: T[], desktop: boolean) {
  const grouped = new Map<string,{ key:string; name:string; desc:string; items:T[] }>()
  for (const item of items) {
    const family=panelFamily(item.type,desktop)
    const key=family?.name ?? item.type
    const existing=grouped.get(key)
    if (existing) existing.items.push(item)
    else grouped.set(key,{ key,name:family?.name ?? item.name,desc:family?.description ?? item.desc,items:[item] })
  }
  return [...grouped.values()]
}

export function activePanelMode(type: WidgetType, config: Config, desktop: boolean): WidgetType {
  return panelFamily(type,desktop)?.modes.includes(config.panelMode) ? config.panelMode : type
}

export function panelModeConfig(type: WidgetType, config: Config, mode: WidgetType): Config {
  if (mode===type) return config
  return config.panelModes?.[mode] ?? {}
}

export function editPanelMode(type: WidgetType, config: Config, mode: WidgetType, edit: (config: Config)=>void): void {
  if (mode===type) edit(config)
  else {
    const modes = config.panelModes ??= {}
    edit(modes[mode] ??= {})
  }
}

export function changePanelMode(type: WidgetType, config: Config, mode: WidgetType, desktop: boolean, defaults: Config): void {
  const family = panelFamily(type,desktop)
  if (!family?.modes.includes(mode)) return
  if (mode!==type) {
    const modes = config.panelModes ??= {}
    if (!Object.hasOwn(modes,mode)) {
      const current = panelModeConfig(type,config,activePanelMode(type,config,desktop))
      const seed = { ...defaults }
      if (family.modes[0]==='calendar') {
        const scope = ['calendarSourceIds','sourcePageId','extraSources'].some(key=>Object.hasOwn(current,key)) ? current : config
        const local = scope.calendarSourceIds ?? [scope.sourcePageId,...(Array.isArray(scope.extraSources)?scope.extraSources:[])].filter(Boolean)
        if (Array.isArray(local)) {
          if (mode==='calendar' && (local.length || Array.isArray(scope.calendarSourceIds))) seed.calendarSourceIds=local.slice()
          else if (mode!=='events' && local.length) { seed.sourcePageId=local[0]; seed.extraSources=local.slice(1) }
        }
        const feeds=current.calendarFeeds ?? current.conns ?? config.calendarFeeds ?? config.conns
        if (Array.isArray(feeds) && (mode==='calendar' || mode==='events')) seed[mode==='calendar'?'calendarFeeds':'conns']=feeds.slice()
      }
      if (family.modes[0]==='stat') {
        for (const key of ['dbId','valueId','metricId','viewId']) if (current[key]) seed[key]=current[key]
        if (mode==='stat') {
          if (current.dbId) seed.stat='rows'
          else if (current.source==='focus') seed.stat='focusToday'
          else if (current.source==='habits') seed.stat='habitsToday'
        }
        if (mode==='chart') {
          if (current.stat==='focusToday') seed.source='focus'
          else if (current.stat==='habitsToday') seed.source='habits'
          else if (current.valueId) seed.source='value'
          else if (current.metricId) seed.source='metric'
        }
        if (mode==='progress' && current.dbId && current.prop) {
          seed.source='db'
          seed.prop=current.prop
          seed.option=current.option
        }
      }
      modes[mode]=seed
    }
  }
  config.panelMode=mode
}

export function normalizePanelModes(type: WidgetType, config: Config): Config {
  const family = panelFamily(type,true)
  if (config.panelMode !== undefined && !family?.modes.includes(config.panelMode)) delete config.panelMode
  if (config.panelModes && typeof config.panelModes==='object' && !Array.isArray(config.panelModes)) {
    config.panelModes = Object.fromEntries(Object.entries(config.panelModes).filter(([mode,value]) =>
      family?.modes.includes(mode as WidgetType) && mode!==type && value && typeof value==='object' && !Array.isArray(value)))
  } else delete config.panelModes
  return config
}
