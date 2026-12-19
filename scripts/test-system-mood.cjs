const assert = require('node:assert/strict')
const Module = require('node:module')
const esbuild = require('esbuild')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

async function test() {
  global.window = { addEventListener() {}, removeEventListener() {}, setTimeout }
  global.document = { documentElement: { dataset: {} }, hasFocus: () => true }
  const bundle = await esbuild.build({
    stdin:{contents:[
      "export * from './src/shared/mood-board'",
      "export * from './src/shared/system-controls'",
      "export { brightnessMethod, brightnessMonitorIds, normalizeBrightnessConfig } from './src/shared/brightness'",
      "export * from './src/shared/desktop-media'",
      "export * from './src/shared/database-display'",
      "export { editLinkedPanel, linkedPanel, namedPagePanels } from './src/renderer/src/lib/widgetSources'",
      "export { creativeBlock } from './src/renderer/src/lib/creativeProjects'",
      "export { normalize } from './src/renderer/src/lib/defaults'",
      "export { applyNotionCopy } from './src/renderer/src/lib/importer'",
      "export { loadAssistantNotionPage, lookupAssistantConnection } from './src/renderer/src/lib/assistantConnections'",
      "export { api } from './src/renderer/src/lib/api'",
      "export { MoodBoard } from './src/renderer/src/components/MoodBoard'",
      "export { CreativeStudio } from './src/renderer/src/components/CreativeStudio'",
      "export { BlockEditor } from './src/renderer/src/pages/DocPage'",
      "export { act, getData, movePage, redo, undo, useApp } from './src/renderer/src/store'",
      "export { splitAtHeading } from './src/renderer/src/lib/documentTools'",
      "export { EmbeddedWidget, embeddablePanels } from './src/renderer/src/components/EmbeddedWidget'",
      "export { WidgetBody, widgetTitle, sectionNames, sectionBlocks } from './src/renderer/src/components/Widgets'",
      "export { blocksToText } from './src/renderer/src/lib/selection'",
      "export { nextWorkflowDate, startWorkflowRun, workflowLayout } from './src/renderer/src/lib/workflowBlocks'",
      "export { makeChecklistTask } from './src/renderer/src/lib/checklistTasks'",
      "export { newPage, newDatabase } from './src/renderer/src/lib/defaults'",
      "export * from './src/shared/panel-families'",
      "export { panelMinimum } from './src/shared/panelBounds'",
      "export { panelDock, joinedPanelEdges } from './src/shared/panel-joins'",
      "export { sourceChoices } from './src/renderer/src/components/PanelSourceChoice'",
      "export { desktopAvailability, missingPanelHint } from './src/renderer/src/lib/panelAvailability'",
      "export { workspaceQuiet, allReminders } from './src/renderer/src/lib/reminders'",
      "export { parseCards, rankedApps } from './src/shared/performance'",
      "export { Meter, meterShapes } from './src/renderer/src/components/DataMeters'",
      "export { HardwarePanel } from './src/renderer/src/components/HardwarePanels'",
      "export { metricNames, metricOptions } from './src/renderer/src/lib/systemMetrics'",
      "export { SeriesPlot } from './src/renderer/src/components/SeriesPlot'",
      "export { officeWindow, ForecastTrend } from './src/renderer/src/components/PanelInstruments'",
      "export { panelRecipes, palettes, paletteStyle } from './src/renderer/src/lib/panelDisplay'",
      "export { FeedResults } from './src/renderer/src/components/PanelResults'",
      "export { WidgetConfigFields } from './src/renderer/src/components/WidgetConfig'",
      "export { migrate } from './src/main/migrations'",
      "export { addSpace, switchAppWorkspace, switchSpace } from './src/renderer/src/lib/desktop'",
      "export { currentAppWorkspace, deleteWorkspace, desktopSpaces } from './src/renderer/src/lib/workspaces'",
      "export * from './src/shared/desktop-grid'",
      "export { expenseCategories, baseExpense } from './src/renderer/src/lib/money'",
      "export { projectTools } from './src/renderer/src/lib/projectTools'",
      "export { renameTag } from './src/renderer/src/lib/tags'",
      "export * from './src/renderer/src/lib/catalogTags'",
      "export { blockAlignment, blockWidth } from './src/renderer/src/lib/blockLayout'",
      "export { blockDropAt, placeBeside, resizeColumns } from './src/renderer/src/lib/columnLayout'",
      "export { showPageHeaderPart, setPageHeaderPart } from './src/renderer/src/lib/pageHeader'",
      "export { documentPanelCatalog } from './src/renderer/src/pages/DocPage'",
      "export { WIDGETS } from './src/renderer/src/components/Widgets'",
      "export { pageCatalog } from './src/renderer/src/lib/pageCatalog'",
      "export { CatalogBrowser } from './src/renderer/src/components/CatalogBrowser'",
      "export { MoneyPage } from './src/renderer/src/pages/MoneyPage'",
      "export { VolumePanel, NetworkControls } from './src/renderer/src/components/SystemControls'"
    ].join('\n'),resolveDir:process.cwd()},
    bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',
    loader:{'.css':'empty'},external:['react','react/jsx-runtime','react-dom']
  })
  const entry=new Module('system-mood-qa',module)
  entry.require=require
  entry._compile(bundle.outputFiles[0].text,'system-mood-qa.cjs')
  const checkNames = names => {
    const seen = new Set()
    for (const name of names) {
      assert.doesNotMatch(name, /\bpanels?\b/i)
      const key = name.toLowerCase().replace(/[^a-z0-9]/g, '')
      assert.ok(key && !seen.has(key), 'Duplicate picker name: ' + name)
      seen.add(key)
    }
  }
  checkNames(entry.exports.WIDGETS.map(widget => widget.name))
  const testPages = Object.fromEntries(['North','South','Deleted','Template'].map(id=>[id,{
    id,title:id,type:'tasks',blocks:[],deletedAt:id==='Deleted'?1:undefined,template:id==='Template'
  }]))
  for (const type of ['tasks','quickadd']) {
    assert.deepEqual(entry.exports.sourceChoices(type,{pages:testPages}).map(item=>item.config.pageId),['North','South'])
  }
  assert.match(entry.exports.missingPanelHint(entry.exports.WIDGETS,()=>false,'Quick add'), /planner/)
  assert.equal(entry.exports.missingPanelHint(entry.exports.WIDGETS,()=>true,'Quick add'),'')
  const picker = entry.exports.documentPanelCatalog()
  checkNames(picker.map(item => item.label))
  for (const item of picker) if (item.choices) checkNames(item.choices.map(choice => choice.label))
  const mood = picker.find(item => item.label === 'Mood board')
  assert.ok(mood.choices.some(item => item.creative === 'Mood board'))
  assert.ok(mood.choices.some(item => item.panel === 'mood-board'))
  console.log('Unique names verified for ' + entry.exports.WIDGETS.length + ' widgets and ' + picker.length + ' document choices.')
  const {boardCard,boardUrl,boardSettings,boardStrings,wrapBoardAngle,normalize,creativeBlock,linkedPanel,namedPagePanels,MoodBoard,CreativeStudio,BlockEditor,useApp,VolumePanel,NetworkControls,systemPanelTypes}=entry.exports
  const { photoOrder, screenTimeSummary, databaseDisplay, newDatabase } = entry.exports
  const { brightnessMethod, brightnessMonitorIds, normalizeBrightnessConfig } = entry.exports
  const brightness = { method:'software', monitorIds:['display:legacy'], methodMonitorIds:{ software:['software:1','software:1',null], ddc:[], windows:null } }
  normalizeBrightnessConfig(brightness)
  assert.equal(brightnessMethod(brightness.method),'software')
  assert.deepEqual(brightnessMonitorIds(brightness,'auto'),['display:legacy'])
  assert.deepEqual(brightnessMonitorIds(brightness,'software'),['software:1'])
  assert.deepEqual(brightnessMonitorIds(brightness,'ddc'),[])
  assert.equal(brightnessMonitorIds(brightness,'windows'),null)
  assert.equal(brightnessMethod(undefined),'auto')
  const pageBlocks = [{id:'s',type:'section',text:'Schedule',cols:[[{id:'t',type:'todo',text:'Send the draft'}]]},
    {id:'u',type:'p',text:'Outside the section'}]
  assert.deepEqual(entry.exports.sectionNames(pageBlocks),['Schedule'])
  assert.deepEqual(entry.exports.sectionBlocks(pageBlocks,'Schedule').map(block=>block.id),['t'])
  assert.match(entry.exports.blocksToText(pageBlocks),/^## Schedule\n- \[ \] Send the draft\nOutside the section$/)
  const photos = ['first.jpg', 'second.png', 'third.webp']
  assert.deepEqual(photoOrder(photos, false), photos)
  for (let i = 0; i < 10; i++) {
    const shuffled = photoOrder(photos, true, photos[0])
    assert.notEqual(shuffled[0], photos[0])
    assert.deepEqual([...shuffled].sort(), [...photos].sort())
  }
  const history = { '2026-12-02': { Editor: 95, Browser: 20 }, '2026-12-03': { Editor: 10, Browser: 50 }, '2026-11-20': { Editor: 720 }, '2026-07-01':{Editor:180}, '2024-03-01':{Browser:120}, '2026-12-04':{Future:400} }
  const date = new Date(2026, 11, 3, 12)
  assert.equal(screenTimeSummary(history, 1, date).total, 60)
  assert.deepEqual(screenTimeSummary(history, 7, date).apps, [{ name:'Editor', seconds:105 }, { name:'Browser', seconds:70 }])
  assert.equal(screenTimeSummary(history,'month',date).total,895)
  assert.equal(screenTimeSummary(history,'year',date).total,1075)
  assert.equal(screenTimeSummary(history,'all',date,false).total,1195)
  assert.deepEqual(screenTimeSummary(history,'all',date,false).days,[])
  assert.deepEqual(databaseDisplay({ mode:'invalid', showTools:true }), { mode:'inline', viewId:undefined, compact:false, hideToolbar:false })
  const checklist = newDatabase('checklist')
  assert.equal(checklist.props.find(prop => prop.id === checklist.views[0].checkProp).type, 'checkbox')
  const directory = newDatabase('directory')
  assert.equal(directory.props.find(prop => prop.id === directory.views[0].groupBy).type, 'select')
  const scheduleStarter = newDatabase('schedule')
  assert.equal(scheduleStarter.props.find(prop => prop.id === scheduleStarter.views[0].dateProp).type, 'date')
  assert.deepEqual(boardCard({x:101,y:-20,width:55,height:0,angle:800}),{x:45,y:0,width:55,height:8,angle:180})
  assert.equal(wrapBoardAngle(195),-165)
  assert.equal(boardCard({x:13},true).x,14)
  assert.equal(boardUrl('file:///C:/Windows'),undefined)
  assert.equal(boardUrl('https://example.com/ideas'),'https://example.com/ideas')
  const {block}=creativeBlock('Pegboard','page','Ideas')
  assert.equal(block.type,'mood-board')
  assert.equal(boardSettings(block.moodBoard).shape,'pinned')
  block.entries.push({id:'note',title:'Keep this card',notes:'Recent ideas',kind:'note',angle:82,x:12},
    {id:'image',title:'Second card',notes:'',kind:'image',x:57})
  block.boardStrings=[{id:'first',from:'note',to:'image',color:'#aa2233',dashed:true,label:'Related'},
    {id:'duplicate',from:'image',to:'note'},{id:'missing',from:'note',to:'deleted'}]
  assert.deepEqual(boardStrings(block.boardStrings,block.entries).map(line=>line.id),['first'])
  const legacy={...block,id:'reference',type:'studio',style:'Reference sheet',moodBoard:undefined,entries:[{id:'ref',title:'Legacy image',notes:'Source notes',credit:'Artist',rating:4,image:'data:image/png;base64,AAA='}]}
  const restored=normalize({schema:44,pages:{page:{id:'page',type:'doc',title:'Inspiration',blocks:[legacy,block]}}})
  const [reference,restoredBoard]=restored.pages.page.blocks
  assert.equal(reference.type,'mood-board')
  assert.equal(reference.moodBoard.layout,'gallery')
  assert.equal(reference.moodBoard.ratings,true)
  assert.deepEqual(reference.entries,legacy.entries)
  assert.equal(restoredBoard.entries[0].angle,82)
  assert.equal(restoredBoard.boardStrings.length,1)
  const data={pages:{page:{id:'page',title:'Inspiration',type:'doc',blocks:[{id:'outer',type:'columns',text:'',cols:[[block]]}]}}}
  const board=namedPagePanels(data.pages,panel=>panel.title).find(panel=>panel.type==='mood-board')
  assert.equal(board.name,'Ideas')
  assert.deepEqual(linkedPanel(data,board.source).config,{pageId:'page',blockId:block.id})
  block.text='Updated board'
  assert.equal(linkedPanel(data,board.source).title,'Updated board')
  data.pages.page.deletedAt=1
  assert.equal(linkedPanel(data,board.source),undefined)
  const render=(Component,props)=>renderToStaticMarkup(React.createElement(Component,props))
  const mirror=render(MoodBoard,{block,compact:true,locked:true})
  assert.match(mirror,/Keep this card/)
  assert.ok(!mirror.includes('Add images'))
  assert.match(mirror,/stroke="#aa2233".*stroke-dasharray="6 4"/)
  assert.match(mirror,/rotate:82deg/)
  const editable=render(MoodBoard,{block,set:()=>{}})
  for(const text of ['Add images','Connect with string','Hide layers','aria-label="Layers"','Rotate Keep this card','Raise Keep this card']) assert.ok(editable.includes(text),text)
  const comparison=render(CreativeStudio,{block:creativeBlock('Comparison','page').block,set:()=>{}})
  assert.match(comparison,/Compare drafts.*Compare images/)
  useApp.getInitialState().data.pages.page=restored.pages.page
  const documentEditor=render(BlockEditor,{pageId:'page'})
  assert.match(documentEditor,/data-block="reference"/)
  assert.match(documentEditor,/Legacy image/)
  assert.match(documentEditor,/aria-label="Insert a block"/)
  assert.doesNotMatch(documentEditor,/>Add block</)
  assert.deepEqual(systemPanelTypes,['brightness','volume','wifi','accessibility'])
  assert.match(render(VolumePanel,{cfg:{direction:'input',look:'dial'},preview:true}),/Microphone.*Mute/)
  assert.match(render(NetworkControls,{cfg:{},preview:true,wifi:true}),/Connected.*Wi-Fi/)
  assert.match(render(NetworkControls,{cfg:{shortcuts:['captions','filters']},preview:true}),/Captions.*Colour filters/)

  const { EmbeddedWidget, embeddablePanels, getData, redo, splitAtHeading, undo, WidgetBody, widgetTitle }=entry.exports
  const {officeWindow, ForecastTrend, panelRecipes, palettes, paletteStyle}=entry.exports
  const {parseCards, rankedApps, Meter, meterShapes, SeriesPlot}=entry.exports
  const timerData=normalize({})
  timerData.desktop.widgets.push({id:'qa-timer',type:'timer',title:'Tea',config:{endsAt:Date.now()+5000,notifyTimerEnd:true}})
  assert.ok(entry.exports.allReminders(timerData).some(item=>item.key.startsWith('panel:qa-timer:timer:')&&item.text==='Tea'))
  timerData.desktop.widgets[0].config.notifyTimerEnd=false
  assert.ok(!entry.exports.allReminders(timerData).some(item=>item.key.startsWith('panel:qa-timer:timer:')))
  const {HardwarePanel,metricOptions,metricNames}=entry.exports
  const legacyMetrics=metricOptions({extraMetrics:['ram','network'],metricColors:{cpu:'#123456'}},'cpu')
  assert.deepEqual(legacyMetrics.map(row=>row.id),['cpu','ram','network'])
  assert.equal(legacyMetrics[0].color,'#123456')
  const everyReading=Object.keys(metricNames).map(id=>({id}))
  assert.equal(metricOptions({systemReadings:[{id:'unknown'},...everyReading,...everyReading]},'system').length,everyReading.length)
  const combined=render(HardwarePanel,{primary:'system',preview:true,cfg:{metricView:'graph',metricApps:true,
    systemReadings:[{id:'cpu',label:'Workload',color:'#123456'},{id:'battery',view:'gauge',detail:true},...everyReading]}})
  assert.equal((combined.match(/class="hardware-reading"/g)||[]).length,everyReading.length)
  for(const pattern of [/Workload/,/stroke="#123456"/,/data-shape="gauge"/,/On battery/,/Top apps/,/Dedicated GPU memory/,/Download/,/Upload/])assert.match(combined,pattern)
  assert.doesNotMatch(combined,/role="slider"/)
  const splitMetrics=render(HardwarePanel,{primary:'system',cfg:{metricGraphLayout:'separate',systemReadings:[{id:'cpu'},{id:'wifi'}]},preview:true})
  assert.equal((splitMetrics.match(/class="hardware-graph"/g)||[]).length,2)
  const gpuRows = [
    {pid:1,name:'Editor',cpu:1,ram:340,gpu:20,engines:{render:20},vram:130},
    {pid:2,name:'Editor',cpu:5,ram:290,gpu:40,engines:{render:10,video:40},vram:40},
    {pid:3,name:'Browser',cpu:8,ram:440,gpu:null,vram:null}
  ]
  const by = (metric, group=true, search='', skip='') => rankedApps(gpuRows,metric,group,search,skip)
  assert.equal(by('ram')[0].ram,630)
  assert.equal(by('cpu')[0].name,'Browser')
  assert.equal(by('gpu')[0].gpu,40)
  assert.equal(by('gpu').length,1)
  assert.equal(by('vram')[0].vram,170)
  assert.equal(by('ram',false).length,3)
  assert.equal(by('ram',true,'edit')[0].cpu,6)
  assert.equal(by('ram',true,'','EDITOR').length,1)
  assert.deepEqual(gpuRows[0].engines,{render:20})
  const card=parseCards('Example, 0, 2500, 12288, 53, 85.36, [N/A]')[0]
  assert.equal(card.load,0)
  assert.equal(card.fan,null)
  assert.equal(card.temperature,53)
  for (const {value:shape} of meterShapes) {
    for (const fraction of [0,0.5,1,2,-1,NaN]) {
      const svg=render(Meter,{shape,fraction,text:'50%'})
      assert.match(svg,/50%/)
      assert.doesNotMatch(svg,/NaN|Infinity/)
    }
    const normalized={look:shape}
    normalizeBrightnessConfig(normalized)
    assert.equal(normalized.look,shape)
  }
  for (const kind of ['stems','steps']) {
    assert.doesNotMatch(render(SeriesPlot,{kind,values:[0,0,-1,2]}),/NaN|Infinity/)
  }
  console.log('App rankings, sensor availability, level controls and chart shapes passed.')
  const withLayouts = entry.exports.WIDGETS.filter(widget=>panelRecipes(widget.type))
  for (const widget of withLayouts) {
    const recipes = Object.entries(panelRecipes(widget.type))
    assert.ok(recipes.length>=2,widget.type)
    for (const [name,settings] of recipes) {
      for (const key of Object.keys(settings)) {
        if (widget.type==='calendar' && key==='title' && typeof settings.title==='boolean') continue // Month name toggle
        assert.doesNotMatch(key,/Id$|^(text|title|items|deskLink|zones|log|method|running|start|laps|shortcuts|categories|target|actions|links)$/,widget.type+' '+name+' must preserve '+key)
      }
    }
  }
  console.log('Quick layouts checked on '+withLayouts.length+' panel types.')
  for (const [hour,expected] of [[21,false],[22,true],[0,true],[5,true],[6,false]]) {
    assert.equal(officeWindow(hour,22,6),expected)
  }
  assert.equal(officeWindow(17),false)
  assert.equal(officeWindow(9),true)
  const items=[{t:'Now',temp:10,rain:10},{t:'12:00',temp:10,rain:60}]
  const trend=render(ForecastTrend,{items,rain:true,threshold:50})
  assert.match(trend,/Rain ≥ 50% · 12:00/)
  assert.doesNotMatch(trend,/NaN|Infinity/)
  assert.doesNotMatch(render(ForecastTrend,{items,rain:false,threshold:50}),/% rain|Rain ≥/)
  assert.equal(new Set(palettes.map(p=>paletteStyle(p).tint)).size,6)
  const presetView=(type,name)=>render(WidgetBody,{w:{id:type,type,config:panelRecipes(type)[name]},preview:true,setConfig:()=>{}})
  assert.match(presetView('system','Diagnostics'),/hardware-monitor/)
  assert.match(presetView('clock','Orbit'),/orbit-clock/)
  assert.match(presetView('clock','Timeline'),/timeline-clock-track/)
  assert.match(presetView('timeleft','Today'),/data-shape="disk"/)
  assert.match(presetView('timer','Draining disk'),/meter-timer/)
  assert.match(presetView('app-usage','Memory'),/Rank apps by/)
  assert.match(presetView('gpu','Dashboard'),/Reading GPU/)
  for (const type of ['app-usage','gpu']) {
    assert.ok(entry.exports.WIDGETS.some(w=>w.type===type))
    assert.match(render(WidgetBody,{w:{id:type,type,config:{}},setConfig:()=>{}}),/Open this panel in Deskbase for Windows/)
  }
  assert.match(presetView('clock','Day arc'),/instrument-clock/)
  assert.match(presetView('note','Writing'),/note-count/)
  const fixture=useApp.getInitialState().data
  const section={id:'section',type:'h2',text:'Move the board'}
  const source=fixture.pages.page
  source.blocks=[section,{id:'tabs',type:'tabs',text:'',labels:['Board'],cols:[[restoredBoard]]}]
  const desktopLink={ page:source.id, id:restoredBoard.id, block:true }
  const panel={ id:'linked-board', type:'mood-board', config:{deskLink:desktopLink}, space:fixture.desktop.active }
  fixture.desktop.widgets.push(panel)
  fixture.desktop.templates=[{ id:'layout', name:'Board layout', panels:[{...panel,config:{deskLink:{...desktopLink}}}] }]
  for (const type of [...systemPanelTypes,'game-launcher','app-launcher','desktop-mode']) {
    fixture.desktop.widgets.push({id:type,type,config:{},space:fixture.desktop.active})
    assert.match(render(WidgetBody,{w:{id:type,type,config:{}},setConfig:()=>{}}),/Open this panel in Deskbase for Windows/)
  }
  const embed={id:'embed',type:'widget',text:''}
  const options=embeddablePanels(fixture)
  assert.ok(options.some(option=>option.name==='Ideas' && option.source.block))
  for (const type of [...systemPanelTypes,'game-launcher','app-launcher','desktop-mode']) {
    assert.ok(options.some(option=>option.source.page===null && option.type===type),type+' can be linked from the desktop')
  }
  const brightnessEmbed=render(EmbeddedWidget,{block:{...embed,widgetSource:{page:null,id:'brightness'}},locked:true,select:()=>{},patchBlock:()=>{}})
  assert.match(brightnessEmbed,/Brightness/)
  assert.match(brightnessEmbed,/Open this panel in Deskbase for Windows/)

  fixture.focus=[{id:'focus',kind:'focus',start:Date.now(),minutes:27,label:'Focus'}]
  const focusChart={id:'chart',type:'chart',config:{source:'focus',sourcePageId:source.id}}
  assert.match(render(WidgetBody,{w:focusChart,setConfig:()=>{}}),/w-chart-total glass-text">27</)
  for (const kind of ['steps','stems']) {
    const chart={...focusChart,config:{...focusChart.config,kind}}
    assert.match(render(WidgetBody,{w:chart,setConfig:()=>{}}),/series-plot/)
  }
  assert.equal(widgetTitle(focusChart,fixture),'Focus minutes')
  const focusStat={id:'stat',type:'stat',config:{stat:'focusToday',sourcePageId:source.id}}
  assert.match(render(WidgetBody,{w:focusStat,setConfig:()=>{}}),/w-stat-num glass-text">27m</)

  const {nextWorkflowDate,startWorkflowRun,workflowLayout}=entry.exports
  const workflow={
    layout:'stacked',fields:[{id:'notes',label:'My notes',kind:'note',wide:true}], values:{notes:'Saved notes'},
    repeat:{unit:'day',interval:2,start:'2030-05-03',weekStart:1,days:[]}
  }
  workflow.run=startWorkflowRun('custom-tracker',workflow,'2030-05-03')
  const before=structuredClone(workflow)
  Object.assign(workflow,workflowLayout({layout:'auto',compact:true,fields:[],values:{notes:'Old value'},run:{history:[]}}))
  assert.equal(workflow.layout,'auto')
  assert.equal(workflow.compact,true)
  for (const key of ['fields','values','repeat','run']) assert.deepEqual(workflow[key],before[key])
  assert.equal(nextWorkflowDate(workflow),'2030-05-05')
  fixture.pages.page.widgets=[{id:'workflow',type:'custom-tracker',config:workflow,x:0,y:0,w:4,h:4}]

  splitAtHeading(source.id,section.id)
  const split=getData()
  const movedLink=split.desktop.widgets.find(widget=>widget.id===panel.id).config.deskLink
  assert.notEqual(movedLink.page,source.id)
  assert.deepEqual(split.desktop.templates[0].panels[0].config.deskLink,movedLink)
  assert.equal(linkedPanel(split,movedLink)?.config.blockId,restoredBoard.id)
  const reloaded=normalize(JSON.parse(JSON.stringify(split)))
  assert.equal(linkedPanel(reloaded,movedLink)?.config.blockId,restoredBoard.id)
  assert.deepEqual(reloaded.pages.page.widgets[0].config.run,workflow.run)
  assert.deepEqual(reloaded.pages.page.widgets[0].config.repeat,workflow.repeat)
  undo()
  assert.equal(getData().desktop.widgets.find(widget=>widget.id===panel.id).config.deskLink.page,source.id)
  redo()
  assert.equal(getData().desktop.widgets.find(widget=>widget.id===panel.id).config.deskLink.page,movedLink.page)

  const { act, newPage, makeChecklistTask, activePanelMode, changePanelMode, editPanelMode, panelModeConfig, groupPanelChoices, panelMinimum }=entry.exports
  const custom=newPage('list','Audit list')
  custom.entries=[{id:'entry',name:'Trip',category:'Unsorted',target:1,done:0,unit:'',blocks:[{id:'check',type:'todo',text:'Book train'}]}]
  act(d=>{d.pages[custom.id]=custom;d.rootOrder.push(custom.id)})
  const task=makeChecklistTask(custom.id,'check','entry')
  assert.equal(makeChecklistTask(custom.id,'check','entry'),task)
  assert.equal(getData().tasks[task].title,'Book train')
  assert.equal(getData().pages[custom.id].entries[0].blocks[0].linkedTaskId,task)
  undo()
  assert.equal(getData().tasks[task],undefined)
  assert.equal(getData().pages[custom.id].entries[0].blocks[0].linkedTaskId,undefined)
  redo()
  assert.equal(normalize(JSON.parse(JSON.stringify(getData()))).pages[custom.id].entries[0].blocks[0].linkedTaskId,task)

  const timer={endsAt:123456,left:12}
  changePanelMode('timer',timer,'stopwatch',false,{})
  editPanelMode('timer',timer,'stopwatch',cfg=>{cfg.laps=[26]})
  changePanelMode('timer',timer,'timer',false,{})
  assert.equal(timer.endsAt,123456)
  changePanelMode('timer',timer,'stopwatch',false,{})
  assert.deepEqual(panelModeConfig('timer',timer,'stopwatch').laps,[26])
  const schedule={calendarSourceIds:['journal','work'],calendarFeeds:['feed']}
  changePanelMode('calendar',schedule,'agenda',false,{days:7})
  assert.deepEqual(panelModeConfig('calendar',schedule,'agenda'),{days:7,sourcePageId:'journal',extraSources:['work']})
  changePanelMode('calendar',schedule,'events',false,{})
  assert.deepEqual(panelModeConfig('calendar',schedule,'events').conns,['feed'])
  changePanelMode('calendar',schedule,'calendar',false,{})
  assert.deepEqual(schedule.calendarFeeds,['feed'])
  const launcher={favoriteIds:['steam:42']}
  changePanelMode('game-launcher',launcher,'app-launcher',true,{})
  assert.equal(activePanelMode('game-launcher',launcher,true),'app-launcher')
  assert.equal(activePanelMode('game-launcher',launcher,false),'app-launcher')
  assert.deepEqual(launcher.favoriteIds,['steam:42'])
  assert.equal(groupPanelChoices([{type:'timer',name:'Timer',desc:''},{type:'focus',name:'Focus',desc:''}],true).length,1)
  assert.ok(panelMinimum('mood-board')[0]>panelMinimum('text')[0])
  const {panelDock,joinedPanelEdges,WidgetConfigFields}=entry.exports
  const left={id:'left',group:'desk',x:0,y:0,w:100,h:120}
  const right={id:'right',group:'desk',x:112,y:0,w:80,h:60}
  assert.deepEqual(panelDock(left,right,24),{dx:-12,dy:0})
  const peers=[{...right,x:100},{...right,id:'lower',x:100,y:60}]
  assert.deepEqual(joinedPanelEdges(left,peers),{top:false,right:true,bottom:false,left:false,corners:[false,true,true,false]})
  assert.deepEqual(joinedPanelEdges(left,peers.slice(0,1)),{top:false,right:false,bottom:false,left:false,corners:[false,true,false,false]})
  const grid=normalize({schema:46,pages:{},desktop:{showGrid:true,snap:false,grid:24}}).desktop
  assert.equal(grid.showGrid,true)
  assert.equal(grid.snap,false)
  assert.equal(grid.grid,24)
  const fields={desktop:true,w:{id:'wifi',type:'wifi',config:{}},set:()=>{},patch:()=>{}}
  assert.match(render(WidgetConfigFields,{...fields,section:'layout'}),/aria-label="Layout"/)
  assert.doesNotMatch(render(WidgetConfigFields,{...fields,section:'content'}),/aria-label="Layout"|Custom button/)
  testWorkspaces(entry.exports)
  testDesktopGrid(entry.exports)
  testPageTools(entry.exports)
  testSidebarSections(entry.exports)
  testColumnLayout(entry.exports)
  await testAssistantNotion(entry.exports)
  console.log('System controls and named mood-board mirrors passed.')
}

function testWorkspaces({ desktopAvailability, workspaceQuiet, allReminders, migrate, normalize, addSpace, switchAppWorkspace, switchSpace, currentAppWorkspace, deleteWorkspace, desktopSpaces, getData, useApp, act, undo, redo }) {
  global.cancelAnimationFrame = () => {}
  const link = { page: 'page', id: 'clock-source', block: true }
  const panel = { type: 'clock', x: 20, y: 40, w: 200, h: 100, group: 'joined', space: 'main' }
  const prior = { schema: 46, pages: { page: { id: 'page', type: 'doc', title: 'Shared notes', blocks: [] } },
    desktop: { active: 'second', enabled: false, spaces: [
      { id: 'main', name: 'Laptop', arrangements: [{ id: 'small', name: 'Small', positions: { left: panel } }] },
      { id: 'second', name: 'Monitor', switchAt: '09:00' }
    ], widgets: [
      { ...panel, id: 'left', config: { deskLink: link, visibleInSpaces: ['second'] } },
      { ...panel, id: 'right', config: {} },
      { ...panel, id: 'pinned', config: { pinnedEverywhere: true } }
    ] } }
  const { data: migrated } = migrate(prior)
  assert.equal(migrated.schema, 76)
  assert.equal(migrated.desktop.workspaces[0].lastDesktop, 'second')
  const original = normalize(migrated)
  assert.equal(original.settings.look.squareUI, false)
  const savedFinish = { desktopDetails:{clockDigits:'mono',dialFace:'outlined',headerMark:'rule',panelContrast:'high',controlFinish:'tint'}, texture:'dots', textureSize:12, textureStrength:7, accentEdge:'right', accentWidth:5, lighting:'spot', lightStrength:28 }
  const pointer = { pointerAway:'dim', awayDelay:3, awayOpacity:40, middleAction:'page', middlePage:'page' }
  const customized = normalize({...original,desktop:{...original.desktop,widgets:[
    {...panel,id:'custom',style:savedFinish,config:pointer},
    {...panel,id:'invalid',style:{desktopDetails:{clockDigits:'invalid',unlisted:'yes'},texture:'invalid',accentWidth:900},config:{awayOpacity:-10,middleAction:'invalid'}}
  ]}}).desktop.widgets
  assert.deepEqual(customized[0].style,savedFinish)
  for (const [lighting,texture] of [['metallic','dots'],['smooth','grid'],['ceramic','weave'],['satin','pinstripe'],['smoked','weave']]) {
    const style={ ...savedFinish, lighting, texture, lightStrength:32 }
    const reloaded=normalize({...original,desktop:{...original.desktop,style,widgets:[{...panel,id:'finish',style}]}})
    assert.equal(reloaded.desktop.style.lighting,lighting)
    assert.equal(reloaded.desktop.widgets[0].style.lightStrength,32)
    assert.equal(reloaded.desktop.widgets[0].style.lighting,lighting)
    assert.equal(reloaded.desktop.widgets[0].style.texture,texture)
  }
  for(const [key,value] of Object.entries(pointer)) assert.equal(customized[0].config[key],value)
  assert.equal(customized[1].style.desktopDetails,undefined)
  assert.equal(customized[1].style.texture,undefined)
  assert.equal(customized[1].style.accentWidth,6)
  assert.equal(customized[1].config.awayOpacity,15)
  assert.equal(customized[1].config.middleAction,undefined)
  const launcher=normalize({...original,desktop:{...original.desktop,widgets:[{
    ...panel,id:'dock',type:'app-launcher',config:{launcherView:'dock',launcherDockCount:8,favoriteIds:['manual:notes'],
      shortcuts:[{id:'manual:notes',kind:'web',name:'Notes',target:'https://example.com',category:'Work'}]}
  }]}}).desktop.widgets[0].config
  assert.equal(launcher.launcherView,'dock')
  assert.deepEqual(launcher.favoriteIds,['manual:notes'])
  assert.equal(launcher.shortcuts[0].name,'Notes')
  const eligible=desktopAvailability(original)
  assert.equal(eligible('quickadd'),false)
  assert.equal(eligible('agenda'),false)
  assert.equal(eligible('clock'),true)
  assert.equal(eligible('custom-tracker'),false)
  for (const type of ['list','tasks','database','mood-board','tracker','checklist','sections','table','week','goals','habits','value','workout','reading','study','dashboard','wishlist','progress','dbchart']) {
    assert.equal(eligible(type),false,type+' needs a source')
  }
  for (const type of ['desktop-mode','workspaces','weather','timer','text','clock']) assert.equal(eligible(type),true)
  const withDoc = blocks => desktopAvailability({...original,pages:{doc:{id:'doc',type:'doc',blocks}}})
  const nested = withDoc([{type:'section',cols:[[{type:'h2',text:'Today'},{type:'todo',text:'Read @2026-12-13'},{type:'table',rows:[['Item']]},{type:'mood-board'}]]}])
  for (const type of ['agenda','checklist','sections','table','mood-board']) assert.equal(nested(type),true,type)
  assert.equal(withDoc([{type:'panel',panelType:'agenda'}])('agenda'),false)
  assert.equal(desktopAvailability({...original,pages:{old:{id:'old',type:'tasks',blocks:[],deletedAt:1}}})('quickadd'),false)
  assert.equal(desktopAvailability({...original,connections:[{kind:'calendar',off:true}]})('agenda'),false)
  const withPlanner=desktopAvailability({...original,pages:{...original.pages,list:{id:'list',type:'tasks',blocks:[]}}})
  assert.equal(withPlanner('quickadd'),true)
  assert.equal(withPlanner('agenda'),true)
  const calendar=desktopAvailability({...original,connections:[{kind:'calendar'}]})
  assert.equal(calendar('agenda'),true)
  assert.equal(calendar('quickadd'),false)
  const muted=normalize({...original,settings:{...original.settings,alerts:{from:'22:00',until:'07:00',focus:false}},
    desktop:{...original.desktop,passThrough:true,style:{titleSize:20,sheen:42}}})
  assert.equal(muted.settings.alerts.focus,false)
  assert.equal(muted.desktop.passThrough,true)
  assert.equal(muted.desktop.style.titleSize,20)
  assert.equal(muted.desktop.style.sheen,42)
  assert.equal(workspaceQuiet(muted,new Date(2026,11,12,23)),true)
  assert.equal(workspaceQuiet(muted,new Date(2026,11,13,6)),true)
  assert.equal(workspaceQuiet(muted,new Date(2026,11,13,7)),false)
  muted.pages.page.blocks=[{id:'probe',type:'panel',text:'Weekly plan',panelConfig:{checkInTime:'08:30'}}]
  assert.ok(allReminders(muted).some(r=>r.text==='Weekly plan' && new Date(r.at).getHours()===8))
  assert.equal(original.settings.look.panelMotion, 'slide')
  const quiet = normalize({ ...original, settings:{ ...original.settings, look:{ panelMotion:'fade', drawerMotion:false, controlMotion:false } } })
  assert.equal(quiet.settings.look.panelMotion, 'fade')
  assert.equal(quiet.settings.look.drawerMotion, false)
  assert.equal(quiet.settings.look.controlMotion, false)
  assert.equal(normalize({ ...original, settings:{ ...original.settings, look:{ panelMotion:'unknown' } } }).settings.look.panelMotion, 'slide')
  assert.equal(original.desktop.style.squareUI, false)
  const squared = normalize({ ...original, settings: { ...original.settings, look: { squareUI: true } }, desktop: { ...original.desktop, style: { squareUI: true } } })
  assert.equal(squared.settings.look.squareUI, true)
  assert.equal(squared.desktop.style.squareUI, true)
  useApp.setState({ data: original })
  addSpace('Work', 'main', true)
  let desk = getData().desktop
  assert.equal(currentAppWorkspace(desk).name, 'Work')
  const workId = currentAppWorkspace(desk).id
  const [laptop, monitor] = desktopSpaces(desk)
  assert.deepEqual([laptop.name, monitor.name], ['Laptop', 'Monitor'])
  assert.equal(desk.active, monitor.id)
  assert.equal(monitor.switchAt, undefined)
  assert.equal(desk.widgets.length, 5)
  const [left, right] = desk.widgets.filter(w => w.space === laptop.id)
  assert.deepEqual(left.config.deskLink, link)
  assert.deepEqual(left.config.visibleInSpaces, [monitor.id])
  assert.equal(right.group, left.group)
  assert.notEqual(left.group, 'joined')
  assert.equal(laptop.arrangements[0].positions[left.id].x, 20)
  assert.equal(desk.enabled, false)
  switchSpace(laptop.id)
  switchAppWorkspace('main')
  assert.equal(getData().desktop.active, 'second')
  switchAppWorkspace(workId)
  assert.equal(getData().desktop.active, laptop.id)
  addSpace('Wide', 'second')
  desk = getData().desktop
  assert.equal(desk.spaces.find(s => s.id === desk.active).name, 'Wide')
  const sharedCopy = desk.widgets.find(w => w.space === desk.active)
  assert.deepEqual(sharedCopy.config.deskLink, link)
  assert.deepEqual(sharedCopy.config.visibleInSpaces, [])
  addSpace('Blank')
  desk = getData().desktop
  assert.equal(desk.widgets.filter(w => w.space === desk.active).length, 0)
  const restarted = normalize(JSON.parse(JSON.stringify(getData())))
  assert.equal(currentAppWorkspace(restarted.desktop).id, workId)
  assert.equal(desktopSpaces(restarted.desktop).length, 4)
  assert.equal(restarted.pages.page.title, 'Shared notes')
  // A panel shared to a surviving layout follows it, even when its original app workspace is removed.
  act(d => {
    const moved = d.desktop.widgets.find(w => w.id === 'left')
    moved.config.visibleInSpaces.push(laptop.id)
    assert.equal(deleteWorkspace(d.desktop, 'main', true), true)
  })
  assert.equal(getData().desktop.workspaces.length, 1)
  assert.equal(getData().desktop.widgets.find(w => w.id === 'left').space, laptop.id)
  assert.equal(getData().desktop.widgets.find(w => w.id === 'pinned').space, getData().desktop.active)
  assert.equal(getData().desktop.widgets.some(w => w.id === 'right'), false)
  assert.ok(getData().pages.page)
  undo()
  assert.equal(getData().desktop.workspaces.length, 2)
  redo()
  assert.equal(getData().desktop.workspaces.length, 1)
  act(d => {
    for (const layout of desktopSpaces(d.desktop)) assert.equal(deleteWorkspace(d.desktop, layout.id, false), true)
  })
  assert.equal(getData().desktop.workspaces[0].id, workId)
  assert.equal(getData().desktop.spaces.length, 1)
  assert.equal(getData().desktop.spaces[0].name, 'Main')
  act(d => { assert.equal(deleteWorkspace(d.desktop, workId, true), true) })
  assert.equal(getData().desktop.workspaces.length, 1)
  assert.equal(getData().desktop.workspaces[0].name, 'Main')
  assert.equal(getData().desktop.widgets.length, 1) // The panel pinned to every workspace remains.
  console.log('Workspace migration, layout copies, shared sources, switching and reload passed.')
}

function testDesktopGrid({ migrate, normalize, gridOrigin, snapGridPoint, gridInterval, dotOffset, gridPattern, snapPanel, resizePanel }) {
  const before = { schema: 48, pages: {}, desktop: { snap: false, showGrid: true, grid: 8 } }
  const legacy = normalize(migrate(before).data).desktop
  assert.equal(legacy.screenGrid, 'off')
  assert.equal(legacy.showGrid, true)
  assert.equal(legacy.snap, false)
  const saved = normalize({ schema: 49, pages: {}, desktop: { screenGrid: 'always', gridOrigin: { x: 5, y: -3 }, gridAppearance: { color: 'black', opacity: 30, lines: true } } }).desktop
  assert.equal(saved.screenGrid, 'always')
  assert.deepEqual(saved.gridOrigin, { x: 5, y: -3 })
  assert.deepEqual(gridOrigin({ x: NaN, y: -9999 }), { x: 0, y: -4096 })
  assert.equal(snapGridPoint(-1900, -1920 + saved.gridOrigin.x, 8), -1899)
  assert.equal(snapGridPoint(-1900, -1920 + saved.gridOrigin.x, 1), -1900)
  assert.equal(gridInterval(8, 12), 16)
  assert.equal(dotOffset(-3, 16), 5)
  assert.deepEqual(saved.gridAppearance, { color: 'black', opacity: 30, lines: true })
  const paint = gridPattern(saved.gridAppearance, 16, -2, 5)
  assert.match(paint.backgroundImage, /linear-gradient.*rgba\(0,0,0,/)
  assert.equal(paint.backgroundPosition, '-2px 5px')
  const area = { x: -800, y: 0, width: 800, height: 600 }
  const panel = { x: -496, y: 50, width: 100, height: 80 }
  const nearby = { x: -400, y: 50, width: 100, height: 80 }
  const distant = { ...nearby, x: -395, y: 400 }
  const origin = { x: 0, y: 0 }
  assert.equal(snapPanel(panel, area, [nearby], origin, 16, 'move').x, -500)
  assert.equal(snapPanel(panel, area, [nearby], origin, 16, 'resize').width, 96)
  assert.equal(snapPanel(panel, area, [distant], origin, 16, 'move').x, -496)
  assert.deepEqual(snapPanel(panel, area, [nearby], origin, 1, 'move'), panel)
  assert.deepEqual(resizePanel(panel, 25, 10, 'nw', 48, 36), {x:-471,y:60,width:75,height:70})
  assert.deepEqual(resizePanel(panel, 100, 100, 'nw', 48, 36), {x:-444,y:94,width:48,height:36})
  const west = snapPanel({ ...panel, x:-403 }, area, [nearby], origin, 16, 'w')
  assert.deepEqual(west, {x:-400,y:50,width:97,height:80})
  assert.deepEqual(snapPanel(panel, area, [], origin, 16, 'n'), {x:-496,y:48,width:100,height:82})
  console.log('Windows grid settings, migration, phase and negative-coordinate snapping passed.')
}

function testPageTools({ FeedResults, migrate, normalize, newPage, expenseCategories, baseExpense, renameTag, namedPagePanels, linkedPanel,
  editLinkedPanel, projectTools, CatalogBrowser, MoneyPage, useApp, addCatalogTag, assignCatalogTag, cardTags,
  catalogTagNames, deleteCatalogTag, blockAlignment, blockWidth, pageCatalog, showPageHeaderPart, setPageHeaderPart }) {
  const ledger = newPage('money', 'Travel ledger')
  const doc = newPage('doc', 'Feeds')
  ledger.tags = ['#Home', 'Home', null]
  ledger.money = {
    currency: 'GBP', categories: ['Travel', 'Travel'], showSummary: false, subscriptions: [], bills: [], funds: [], budgets: [],
    expenses: [{ id: 'expense', name: 'Train', category: 'Travel', date: '2026-11-25', amount: 36, rate: .75,
      currency: 'EUR', tags: ['#Work'], notes: 'Keep this note', shares: [{ id: 'split', name: 'Friend', amount: 5, repaid: 2 }] }]
  }
  doc.tags = ['Work']
  doc.blocks = [{ id: 'columns', type: 'columns', text: '', cols: [
    [{ id: 'source', type: 'connection', text: 'Team feed', connectionId: 'rss', tags: ['#Productivity'], panelConfig: { count: 6 } }], []
  ] }, { id: 'image', type: 'image', text: 'Photo caption', imageAlt: 'A map', imageAlign: 'center', style: '35' },
  { id: 'embed', type: 'embed', text: '', embedHeight: 240, layoutAlign: 'right', layoutWidth: 75 },
  { id: 'invalid', type: 'p', text: '', layoutAlign: 'top', layoutWidth: 200 }]
  const raw = { schema: 49, settings: { defaultCurrency: 'cad', blockPins: ['h2', 'h2', false, 'table'] }, pages: { [ledger.id]: ledger, [doc.id]: doc },
    connections: [{ id: 'rss', kind: 'rss', name: 'Updates' }], tags: { Work: '#5279c5' } }
  const data = normalize(migrate(raw).data)
  const savedLedger = data.pages[ledger.id]
  setPageHeaderPart(savedLedger, 'cover', false)
  setPageHeaderPart(savedLedger, 'icon', false)
  const reloadedHeader = normalize(JSON.parse(JSON.stringify(data))).pages[ledger.id]
  assert.equal(showPageHeaderPart(reloadedHeader, 'cover'), false)
  assert.equal(showPageHeaderPart(reloadedHeader, 'icon'), false)
  setPageHeaderPart(reloadedHeader, 'cover', true)
  assert.equal(showPageHeaderPart(reloadedHeader, 'cover'), true)
  const expense = savedLedger.money.expenses[0]
  assert.equal(data.settings.defaultCurrency, 'CAD')
  assert.deepEqual(data.settings.blockPins, ['h2', 'table'])
  const [image, embed, invalid] = data.pages[doc.id].blocks.slice(1)
  assert.equal(image.imageAlt, 'A map')
  assert.equal(image.imageAlign, 'center')
  assert.equal(image.style, '35')
  assert.equal(embed.embedHeight, 240)
  assert.equal(blockAlignment(image), 'center')
  assert.equal(blockWidth(image), 35)
  assert.equal(blockAlignment(embed), 'right')
  assert.equal(blockWidth(embed), 75)
  assert.equal(blockAlignment(invalid), undefined)
  assert.equal(blockWidth(invalid), 100)
  assert.equal(pageCatalog.find(item => item.name === 'Mood board').group, 'Creative')
  assert.equal(newPage('money', 'New ledger', null, data.settings.defaultCurrency).money.currency, 'CAD')
  assert.equal(savedLedger.money.currency, 'GBP')
  assert.deepEqual(savedLedger.tags, ['Home'])
  assert.equal(baseExpense(expense), 27)
  assert.equal(expense.shares[0].repaid, 2)
  assert.deepEqual(expenseCategories(savedLedger.money), ['Travel'])
  renameTag(data, 'Work', 'Client')
  renameTag(data, 'Productivity', 'Planning')
  assert.deepEqual(expense.tags, ['Client'])
  const source = namedPagePanels(data.pages, panel => panel.title, data.connections).find(panel => panel.connectionId === 'rss')
  assert.deepEqual(source.tags, ['Client', 'Planning'])
  assert.equal(source.type, 'feed')
  editLinkedPanel(data, source.source, config => { config.count = 12 })
  const linked = linkedPanel(data, source.source)
  assert.equal(linked.config.count, 12)
  assert.deepEqual(linked.config.conns, ['rss'])
  const project = newPage('project', 'Build')
  assert.deepEqual(projectTools(project, false), [])
  assert.deepEqual(projectTools(project, true), ['tasks'])
  project.view.projectTab = 'trello'
  assert.deepEqual(projectTools(project, true), ['tasks', 'trello'])
  project.view.projectTools = ['tasks', 'tasks', 'unknown']
  assert.deepEqual(projectTools(project, true), ['tasks'])
  useApp.setState({ data })
  const updates = Object.freeze([
    {title:'Zebra',repo:'Team',date:40}, {title:'Alpha',repo:'Team',date:20}, {title:'Apple',repo:'Personal',date:60}
  ])
  const feed = (cfg,items=updates) => renderToStaticMarkup(React.createElement(FeedResults, {
    cfg, items, fallback:2, extract:item=>item, render:item=>React.createElement('span',{key:item.title},item.title)
  }))
  assert.match(feed({mediaSort:'title',textFilter:'team',feedSearch:true}), /Search items.*Alpha.*Zebra/)
  assert.doesNotMatch(feed({mediaSort:'newest',count:1}), /Alpha|Zebra/)
  assert.match(feed({mediaSort:'newest',count:1}), /Apple.*Show 2 more/)
  assert.match(feed({textFilter:'absent'}), /No items match/)
  assert.doesNotMatch(feed({excludeWords:'PERSONAL, zeb'}), /Apple|Zebra/)
  assert.match(feed({feedAge:24}),/No items match/)
  assert.equal((feed({uniqueTitles:true},[{title:'One'},{title:'one '}]).match(/<span>/g)??[]).length,1)
  assert.equal(updates[0].title,'Zebra')
  const catalog = renderToStaticMarkup(React.createElement(CatalogBrowser, {
    groups: ['Connections'], items: [{ id: 'feed', group: 'Connections', icon: 'rss', label: source.name, tags: source.tags, choose() {} }],
    searchLabel: 'Search sources', empty: 'No sources match.', filterTags: true
  }))
  assert.match(catalog, /Filter by tag/)
  assert.match(catalog, /Manage tags/)
  assert.match(catalog, /Team feed/)
  assert.match(catalog, /<details class="creation-group catalog-collapsible" aria-label="Connections">/)
  assert.match(catalog, /class="catalog-card-tags".*class="catalog-tag-label">Client<\/span>.*class="catalog-tag-label">Planning<\/span>/)
  const money = renderToStaticMarkup(React.createElement(MoneyPage, { page: savedLedger }))
  assert.match(money, /Money tracker settings/)
  assert.match(money, /Keep this note/)
  assert.doesNotMatch(money, /Spent this month/)
  assert.doesNotMatch(money, /Edit expense tags|record-tag/)

  const settings = normalize().settings
  assert.equal(addCatalogTag(settings, '#Research'), 'Research')
  assert.equal(addCatalogTag(settings, 'research'), 'Research')
  assert.equal(catalogTagNames(settings.catalogTags, ['research']).filter(name => /research/i.test(name)).length, 1)
  assignCatalogTag(settings, 'connection:rss', 'Research', true)
  const key = 'source:block:feed'
  const fallback = 'connection:rss'
  assert.deepEqual(cardTags(settings.catalogTags, key, source.tags, fallback), ['Research', 'Client', 'Planning'])
  assignCatalogTag(settings, key, 'research', false, source.tags, fallback)
  assert.deepEqual(cardTags(settings.catalogTags, key, source.tags, fallback), ['Client', 'Planning'])
  assert.deepEqual(cardTags(settings.catalogTags, fallback), ['Research'])
  deleteCatalogTag(settings, 'CLIENT')
  deleteCatalogTag(settings, 'Research')
  addCatalogTag(settings, 'Client')
  const reloaded = normalize(JSON.parse(JSON.stringify({ pages: {}, settings }))).settings.catalogTags
  assert.deepEqual(cardTags(reloaded, fallback), [])
  assert.deepEqual(cardTags(reloaded, key, source.tags, fallback), ['Planning'])
  assert.deepEqual(cardTags(reloaded, 'other', source.tags, fallback), ['Planning'])
  assert.deepEqual(source.tags, ['Client', 'Planning'])
  console.log('Default currency, legacy amounts, picker tag assignments and reload, connection sources, shared catalog and project tools passed.')
}
function testSidebarSections({ migrate, normalize, newPage, movePage, getData, useApp, undo, redo }) {
  const notes = newPage('doc', 'Notes')
  const work = newPage('doc', 'Work')
  const saved = normalize(migrate({ schema: 54, pages: { [notes.id]: notes, [work.id]: work }, rootOrder: [notes.id, work.id] }).data)
  assert.equal(saved.pages[notes.id].sidebarSection, undefined)
  assert.equal(saved.settings.sidebarPages, undefined)
  const oldStartup = migrate({ schema: 56, settings: { startPage: work.id, lastPage: notes.id } }).data.settings
  assert.equal(oldStartup.startPage, undefined)
  assert.equal(oldStartup.lastPage, notes.id)
  saved.settings.sidebarSections = [{ id: 'projects', title: ' Projects ', collapsed: true }]
  saved.settings.sidebarPages = { hidden: true, collapsed: true }
  useApp.setState({ data: normalize(saved) })
  assert.deepEqual(getData().settings.sidebarPages, { hidden: true })
  assert.ok(getData().rootOrder.includes(notes.id))
  movePage(work.id, null, 0, 'projects')
  assert.equal(getData().pages[work.id].sidebarSection, 'projects')
  assert.equal(getData().settings.sidebarSections[0].collapsed, false)
  undo()
  assert.equal(getData().pages[work.id].sidebarSection, undefined)
  redo()
  assert.equal(normalize(JSON.parse(JSON.stringify(getData()))).pages[work.id].sidebarSection, 'projects')
  movePage(work.id, notes.id, 0)
  assert.equal(getData().pages[work.id].sidebarSection, undefined)
  assert.deepEqual(getData().pages[notes.id].children, [work.id])
  console.log('Sidebar section migration, movement, undo and reload passed.')
}

function testColumnLayout({ blockDropAt, placeBeside, resizeColumns }) {
  const box = { left: 0, right: 400, top: 0, bottom: 40, width: 400, height: 40 }
  assert.equal(blockDropAt(box, 25, 20), 'left')
  assert.equal(blockDropAt(box, 370, 20), 'right')
  assert.equal(blockDropAt(box, 25, 2), 'above')
  assert.equal(blockDropAt(box, 200, 38), 'below')
  const target = { id: 'toggle', type: 'toggle', text: 'Section', indent: 1 }
  const child = { id: 'child', type: 'p', text: 'Nested', indent: 2 }
  const moving = { id: 'moving', type: 'p', text: 'Move me' }
  const list = [moving, target, child]
  assert.equal(placeBeside(list, list, [child], target, 'left', 'blocked', () => false), false)
  assert.equal(placeBeside(list, list, [moving], target, 'right', 'columns', () => false), true)
  assert.deepEqual(list[0].cols.map(col => col.map(block => block.id)), [['toggle', 'child'], ['moving']])
  assert.equal(list[0].indent, 1)
  assert.equal(list[0].cols[0][1].indent, 1)
  assert.deepEqual(resizeColumns([230, 230, 200], 0, 150), [330, 130, 200])
  assert.deepEqual(resizeColumns([200, 200], 0, -35), [165, 235])
  console.log('Column drop directions, nested toggle moves and resize bounds passed.')
}

async function testAssistantNotion({ api, normalize, newPage, useApp, getData, applyNotionCopy, loadAssistantNotionPage, lookupAssistantConnection }) {
  const notionId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
  const nestedId = 'bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee'
  const original = newPage('doc', 'Project plan')
  original.source = { kind: 'notion', id: notionId, via: 'notion-work' }
  const result = {
    pages: [{
      notionId, title: 'Project plan', icon: '', type: 'doc',
      blocks: [{ id: 'linked', type: 'link', text: 'Notes', ref: 'notion:' + nestedId }],
      children: [{ notionId: nestedId, title: 'Notes', icon: '', type: 'doc', blocks: [], children: [] }]
    }],
    warnings: []
  }
  useApp.setState({ data: normalize({
    pages: { [original.id]: original }, rootOrder: [original.id],
    desktop: { workspaces: [{ id: 'main', name: 'Main', icon: '', iconBackground: '#537055' }] },
    connections: [{ id: 'notion-work', name: 'Work', kind: 'notion', url: '', repos: [] }]
  }) })
  assert.equal(getData().desktop.workspaces[0].icon, '')
  assert.equal(getData().desktop.workspaces[0].iconBackground, '#537055')
  const savedList = api.conn.notionList
  const savedImport = api.conn.notionImport
  try {
    api.conn.notionList = async () => [{ id: notionId, title: 'Project plan', icon: '', kind: 'page', parent: '' }]
    api.conn.notionImport = async (connection, ids) => {
      assert.equal(connection, 'notion-work')
      assert.deepEqual(ids, [notionId])
      return result
    }
    const listed = await lookupAssistantConnection(getData(), { name: 'list_notion_pages', args: { connection: 'Work', query: 'project' } })
    assert.match(listed, /Project plan/)
    const lookup = await loadAssistantNotionPage('Work', 'https://www.notion.so/Project-plan-' + notionId.replace(/-/g, ''))
    const localId = applyNotionCopy(lookup, 'Copy of project plan')
    assert.ok(localId)
    const copy = getData().pages[localId]
    assert.equal(copy.title, 'Copy of project plan')
    assert.equal(copy.source, undefined)
    assert.equal(copy.blocks[0].ref, copy.children[0])
    assert.equal(getData().pages[copy.children[0]].source, undefined)
    assert.equal(getData().pages[original.id].title, 'Project plan')
    assert.equal(getData().pages[original.id].source.id, notionId)
    await assert.rejects(() => loadAssistantNotionPage('Work', 'https://example.com/' + notionId), /not found/)
  } finally {
    api.conn.notionList = savedList
    api.conn.notionImport = savedImport
  }
  console.log('Assistant Notion lookup, independent copies and internal links passed.')
}
test().catch(error=>{console.error(error);process.exitCode=1})
