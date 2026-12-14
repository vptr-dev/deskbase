import type { WidgetType, WidgetStyle } from '../types'
import { isService } from '../../../shared/services'

export const palettes = [
  ['Carbon','#181a1e','#f5f6f7','#e0e6ee'],
  ['Tide','#0b2632','#e1f5ff','#63d7f1'],
  ['Pine','#102b25','#e1f7e8','#a6e89b'],
  ['Ember','#302019','#fff1d7','#ffa65c'],
  ['Linen','#f6f1e5','#282319','#9c421b'],
  ['Ice','#e9f1f7','#142639','#006290']
] as const

export function paletteStyle([name,tint,text,accent]:typeof palettes[number]):Partial<WidgetStyle> {
  return {theme:name==='Linen'||name==='Ice'?'light':'dark',material:'tint',opacity:90,tint,text,accent,borderColor:accent,border:25,borderWidth:1}
}

type Options = Record<string,string | boolean | number>
type Recipes = Record<string,Options>
// Only edit display fields. Source IDs, history, user text and timing state stay intact.
const recipes:Partial<Record<WidgetType,Recipes>> = {
  tracker:{'Daily ledger':{trackerLayout:'ledger',trackerDays:7,trackerLogging:true},'Today':{trackerLayout:'today',trackerLogging:true}},
  page:{'Bookmark':{shortcutLook:'bookmark',shortcutInfo:'location',pageIcon:true},'Link':{shortcutLook:'button',pageIcon:true}},
  recent:{'Grouped':{recentLayout:'groups',recentKind:true,favorites:true},'Simple list':{recentLayout:'list',recentKind:false}},
  reading:{'Reading shelf':{toolLayout:'shelf',readingStep:10},'Full list':{toolLayout:'page',toolShortcut:'hidden'}},
  list:{'Entry cards':{toolLayout:'overview',listOverviewFields:true},'Full list':{toolLayout:'page',toolShortcut:'hidden'}},
  workout:{'Sessions':{toolLayout:'sessions',workoutComparison:true},'Workout editor':{toolLayout:'page',toolShortcut:'hidden'}},
  study:{'Review card':{toolLayout:'review',studyShowNext:true},'Study desk':{toolLayout:'page',toolShortcut:'hidden'}},
  wishlist:{'Budget':{wishlistLayout:'budget',wishBudgetItems:true},'Shopping list':{wishlistLayout:'compact'}},
  goals:{'Goal cards':{goalLayout:'cards',goalDisplay:'bar',goalNext:true},'Progress list':{goalLayout:'list',goalDisplay:'percent',goalNext:false}},
  activity:{'Weekly totals':{activityLook:'weeks',weeks:12,stats:true},'Heatmap':{activityLook:'grid',weeks:20,stats:true}},
  progress:{'Dial':{progressView:'ring',progressLabel:true,progressDetails:true},'Breakdown':{progressView:'bar',progressLabel:true,progressDetails:true},'Percent':{progressView:'number',progressLabel:false,progressDetails:false}},
  'app-usage':{'Memory':{rankBy:'ram',rankLook:'bars',rowCount:5,groupApps:true},'CPU':{rankBy:'cpu',rankLook:'segments',rowCount:5,groupApps:true},'Graphics':{rankBy:'gpu',rankLook:'bars',rowCount:3,groupApps:true},'Processes':{rankBy:'ram',rankLook:'plain',groupApps:false,rowCount:8}},
  gpu:{'Recent activity':{look:'history',gpuEngines:false,gpuLoad:true,gpuMemory:true,gpuTemp:true},'Dashboard':{gpuEngines:false,gpuLoad:true,gpuMemory:true,gpuTemp:true,gpuFan:false,gpuWatts:false,look:'gauge'},'Thermals':{gpuEngines:false,gpuLoad:false,gpuMemory:false,gpuTemp:true,gpuFan:true,gpuWatts:true,look:'bars'},'Engines':{gpuEngines:true,look:'bars',engineCount:4}},
  battery:{'Disk':{look:'disk',details:true},'On the go':{look:'bar',details:true},'Glance':{look:'number',details:false},'Charging':{look:'ring',details:true}},
  network:{'Downloads':{graph:true,unit:'bytes',netDirection:'down',details:false},'Streaming':{graph:true,unit:'bits',netDirection:'up',details:false},'Two way':{graph:true,unit:'bits',netDirection:'both',details:false}},
  'screen-time':{'Daily total':{screenLook:'total',screenPeriod:'day'},'Top three':{screenLook:'apps',screenPeriod:'day',screenApps:3,screenBars:true},'Weekly report':{screenLook:'apps',screenPeriod:'week',screenApps:8,screenBars:true}},
  daylight:{'Sun path':{style:'arc',length:true,change:true},'Day bar':{style:'bar',length:false},'Travel':{style:'times',showPlace:true,length:true}},
  moon:{'Tonight':{look:'row',name:true,lit:true,next:true},'Moon only':{look:'stack',name:false,lit:false,next:false}},
  timeleft:{'Schedule':{look:'capsule',hour:true,day:true,week:true,month:false,quarter:false,year:false,life:false,timeDirection:'elapsed',left:true},'Today':{look:'disk',minute:false,hour:true,day:true,week:false,month:false,quarter:false,year:false,life:false,timeDirection:'remaining',left:true},'Workday':{look:'marks',shape:'lines',hour:true,day:true,minute:false,week:false,month:false,year:false,life:false,left:true},'Long term':{look:'rings',hour:false,day:false,minute:false,week:true,month:true,year:true,life:false}},
  chart:{'Changes':{kind:'steps',chartTotal:true},'Compare days':{kind:'stems',chartTotal:false},'Trend':{kind:'line',chartTotal:true}},
  timer:{'Draining disk':{look:'disk',timerFill:'remaining'},'Kitchen':{look:'dial',timerMarks:'five'},'Progress':{look:'bar'},'Digits':{look:'minimal'}},
  stopwatch:{'Race':{hundredths:true,lapButton:true,showLaps:true},'Simple':{hundredths:false,lapButton:false,showLaps:false}},
  deadlines:{'Due groups':{deadlineLook:'grouped',deadlineSource:true},'Next fortnight':{days:14,count:6,overdue:true},'Long range':{days:365,count:10,overdue:false}},
  countdown:{'Days':{look:'number'},'Live':{look:'clock'},'Progress':{look:'ring'}},
  text:{'Caption':{size:16,weight:450,align:'start',glass:false},'Title':{size:32,weight:650,align:'start',glass:false},'Poster':{size:48,weight:800,align:'center',glass:true}},
  quote:{'Editorial':{look:'serif'},'Callout':{look:'mark'},'Large type':{look:'big'}},
  clock:{'Timeline':{style:'timeline',seconds:false,date:true,dateFmt:'short'},'Orbit':{style:'orbit',seconds:true,date:true,dateFmt:'short'},'Day arc':{style:'arc',date:true,seconds:false},'Station':{style:'flip',date:true,seconds:false},'Quiet':{style:'minimal',date:false,seconds:false}},
  worldclock:{'Team hours':{style:'list',officeHours:true,offset:true},'Dials':{style:'analog',officeHours:false},'Travel':{style:'list',officeHours:false,offset:true,daynight:true}},
  weather:{'Rain watch':{style:'trend',hours:12,rain:true,cond:true},'Commute':{style:'hourly',hours:6,rain:true},'Now':{style:'compact',cond:true}},
  system:{'Gauges':{look:'gauge',details:false,meterColumns:3},'Diagnostics':{look:'monitor',historyPoints:40,details:true},'Trends':{look:'graph',uptime:true},'Small display':{look:'numbers',details:false,uptime:false}},
  tasks:{'Triage':{taskInsights:true,taskSort:'priority',taskSearch:true,taskGroup:'none'},'Schedule':{taskInsights:true,taskSort:'due',taskGroup:'due',taskSearch:false},'Simple':{taskInsights:false,taskSort:'source',taskSearch:false,taskGroup:'none'}},
  agenda:{'Timeline':{agendaStrip:true,agendaTimes:true,agendaOrder:'time',agendaEmpty:false,agendaWrap:true},'Brief':{agendaStrip:false,agendaWrap:false,agendaEmpty:false,agendaTimes:true}},
  habits:{'Weekly':{habitHistory:7,habitProgress:true,hideLogged:false},'Fortnight':{habitHistory:14,habitProgress:false,hideLogged:false},'Remaining':{habitHistory:0,hideLogged:true}},
  note:{'Writing':{noteStats:'words',noteWrap:true,noteMonospace:false},'Code':{noteStats:'lines',noteMonospace:true,noteWrap:false},'Simple':{noteStats:'off',noteMonospace:false,noteWrap:true}},
  focus:{'Daily target':{focusProgress:true,focusLabel:true},'Minimal':{focusProgress:false,focusLabel:false}},
  quickadd:{'Compact':{quickSchedule:false,quickSubmit:false},'Expanded':{quickSchedule:true,quickSubmit:true}},
  calendar:{'Week ahead':{look:'strip',days:7,from:'today',list:true},'Month':{look:'grid',list:false,title:true},'Today':{look:'big',title:true}},
  launcher:{'Find quickly':{look:'search',labels:true},'Dock':{look:'row',labels:false},'By folder':{look:'folders',labels:true}},
  'desktop-mode':{'Edge to edge':{modeCompact:false,switchBackground:'fill'},'Icon only':{modeCompact:true,switchBackground:'none'}},
  workspaces:{'Overview':{look:'tabs',workspaceCounts:true,workspaceIcons:true},'Compact':{look:'cycle',workspaceCounts:false,switchBackground:'none'}},
  'mood-board':{'Card strip':{boardPanelLayout:'strip',boardStripNotes:true},'Canvas':{boardPanelLayout:'canvas'},'Gallery':{boardPanelLayout:'gallery'}},
  media:{'Transport':{look:'transport',mediaControls:true,progress:true,app:false,mediaArtist:true},'Album art':{look:'big',mediaArtist:true,mediaControls:true,progress:true,app:true},'Track only':{look:'line',mediaControls:false,progress:false,mediaArtist:false,app:false}},
  checklist:{'By page':{checklistLayout:'byPage',checklistProgress:'top',subpages:true},'Remaining':{hideChecked:true,checklistProgress:'top'},'Review':{hideChecked:false,checklistProgress:'bottom'}},
  value:{'History':{showChart:true,valueLook:'bar'},'Number':{showChart:false,valueLook:'bar'},'Goal disk':{showChart:false,valueLook:'disk',valueGoal:true}}
}

export function panelRecipes(type:WidgetType):Recipes | undefined {
  if (type==='volume' || type==='brightness') return {
    'Capsule':{look:'capsule',shape:'pill'},'Disk':{look:'disk',shape:'rounded'},'Mixer':{look:'vertical',shape:'pill'},'Console':{look:'segments',shape:'square'},'Quick levels':{look:'presets',shape:'rounded'}
  }
  if (type==='game-launcher' || type==='app-launcher') return {
    'Favourites dock':{launcherView:'dock',launcherLabels:true,launcherDockCount:8},
    'Icons':{launcherView:'grid',launcherLabels:false,launcherDetails:false},
    'Library':{launcherView:'list',launcherLabels:true,launcherDetails:true}
  }
  if (isService(type) || ['feed','mail','github','todoist'].includes(type)) return {
    'Headlines':{feedTitles:'one',summary:false,feedDividers:true},
    'Reading':{feedTitles:'full',summary:true,summaryLines:3,feedDividers:false}
  }
  return recipes[type]
}
