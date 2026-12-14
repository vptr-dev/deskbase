import type { WidgetType } from '../types'

interface DetailControl {
  key: string
  label: string
  types: readonly WidgetType[] | 'all'
  options: readonly (readonly [value: string, label: string])[]
}

const clocks = ['clock','worldclock','timer','stopwatch','focus','countdown'] as const
const launchers = ['launcher','app-launcher','game-launcher'] as const
const photos = ['image','media'] as const
const readings = ['weather','system','app-usage','gpu','network','brightness','volume','battery','screen-time','value','stat','tracker'] as const

export const desktopDetailControls: readonly DetailControl[] = [
  { key:'headerMark', label:'Title treatment', types:'all', options:[['icon','Icon and name'],['rule','Accent rule'],['tag','Color label']] },
  { key:'panelContrast', label:'Secondary text', types:'all', options:[['high','Stronger'],['quiet','Quieter']] },
  { key:'controlFinish', label:'Buttons and inputs', types:'all', options:[['outline','Outline'],['tint','Accent wash']] },
  { key:'clockDigits', label:'Time digits', types:clocks, options:[['mono','Monospaced'],['heavy','Bold'],['light','Light']] },
  { key:'dialFace', label:'Dial finish', types:['clock','timer'], options:[['tinted','Tinted'],['outlined','Outlined']] },
  { key:'cityRows', label:'City rows', types:['worldclock'], options:[['separated','Divided'],['tiles','Tiles']] },
  { key:'calendarToday', label:'Today highlight', types:['calendar','week'], options:[['outline','Outline'],['subtle','Soft tint']] },
  { key:'calendarEvents', label:'Dates with entries', types:['calendar'], options:[['tint','Tint the date'],['emphasis','Bold and accent'],['hide','Hide marker']] },
  { key:'calendarCells', label:'Date cells', types:['calendar','week'], options:[['ruled','Grid'],['soft','Tinted tiles']] },
  { key:'agendaHeader', label:'Date headings', types:['agenda'], options:[['band','Tinted band'],['rule','Underline']] },
  { key:'agendaTime', label:'Times', types:['agenda'], options:[['pill','Badges'],['tabular','Monospaced']] },
  { key:'plannerRows', label:'Entry rows', types:['agenda','tasks','checklist','recent'], options:[['rules','Dividers'],['alternate','Alternating tint']] },
  { key:'doneTasks', label:'Completed tasks', types:['tasks'], options:[['quiet','Faded'],['clean','Dim, no strike-through']] },
  { key:'habitMarks', label:'Habit completion', types:['habits'], options:[['outline','Colored outline'],['fill','Solid tint']] },
  { key:'weatherDays', label:'Forecast styling', types:['weather'], options:[['ruled','Dividers'],['tiles','Tinted tiles']] },
  { key:'weatherArt', label:'Weather icons', types:['weather'], options:[['accent','Accent color'],['muted','Muted']] },
  { key:'daylightCurve', label:'Daylight lines', types:['daylight'], options:[['fine','Fine'],['bold','Bold']] },
  { key:'moonDisc', label:'Moon tone', types:['moon'], options:[['silver','Silver'],['accent','Accent color']] },
  { key:'readings', label:'Reading emphasis', types:readings, options:[['accent','Accent color'],['mono','Monospaced']] },
  { key:'batteryFill', label:'Charge color', types:['battery'], options:[['accent','Accent color'],['neutral','Monochrome']] },
  { key:'meterTrack', label:'Meter tracks', types:['system','battery','timeleft','progress','goals','tracker','checklist','value','countdown'], options:[['square','Square ends'],['segments','Segmented']] },
  { key:'graphBars', label:'Chart bars', types:['chart'], options:[['square','Square'],['outlined','Outlined']] },
  { key:'trace', label:'Graph lines', types:['chart','value','network'], options:[['thin','Fine'],['thick','Bold']] },
  { key:'launcherIcons', label:'Icon shape', types:launchers, options:[['round','Circle'],['square','Square']] },
  { key:'launcherTiles', label:'Shortcut surface', types:launchers, options:[['plain','Plain'],['tint','Tinted'],['outline','Outlined']] },
  { key:'photoFrame', label:'Image frame', types:photos, options:[['square','Flush square'],['mat','Matted'],['round','Rounded']] },
  { key:'photoTone', label:'Image tone', types:photos, options:[['gray','Monochrome'],['soft','Muted colors']] },
  { key:'quoteType', label:'Quote typography', types:['quote'], options:[['serif','Serif'],['italic','Serif italic']] },
  { key:'notePaper', label:'Writing surface', types:['note'], options:[['ruled','Ruled lines'],['plain','Clear']] },
  { key:'textCase', label:'Display text case', types:['text'], options:[['upper','Uppercase'],['smallCaps','Small caps']] },
  { key:'searchOutline', label:'Search field', types:['search','quickadd'], options:[['outline','Outlined'],['lozenge','Rounded']] },
  { key:'buttonShape', label:'Button corners', types:['button','panel-toggle'], options:[['square','Square'],['pill','Pill']] },
  { key:'buttonType', label:'Button label', types:['button','panel-toggle'], options:[['heavy','Bold'],['upper','Uppercase']] },
  { key:'wordType', label:'Headword typography', types:['word-definition'], options:[['serif','Serif'],['mono','Monospaced']] },
  { key:'wordLine', label:'Definition divider', types:['word-definition'], options:[['line','Line'],['tint','Tinted definition']] },
  { key:'usageRows', label:'App usage rows', types:['screen-time'], options:[['ruled','Dividers'],['alternate','Alternating tint']] },
  { key:'pageEmblem', label:'Page icon', types:['page'], options:[['round','Round tile'],['bare','Bare icon']] }
]

export function desktopDetailsFor(type: WidgetType): readonly DetailControl[] {
  return desktopDetailControls.filter(control => control.types==='all' || control.types.includes(type))
}

/** Keep the saved values from the desktop catalog. Default choices aren't stored. */
export function normalizeDesktopDetails(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== 'object') return
  const raw = value as Record<string, unknown>
  const details: Record<string, string> = {}
  for (const { key, options } of desktopDetailControls) {
    const choice = options.find(([option]) => option === raw[key])
    if (choice) details[key] = choice[0]
  }
  return Object.keys(details).length ? details : undefined
}

export function desktopDetailTokens(type: WidgetType, details: Record<string, string> | undefined): string | undefined {
  if (!details) return
  return desktopDetailsFor(type).flatMap(({ key, options }) => {
    const choice = options.find(([option]) => option === details[key])
    return choice ? [key + '-' + choice[0]] : []
  }).join(' ') || undefined
}
