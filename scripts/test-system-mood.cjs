const assert = require('node:assert/strict')
const Module = require('node:module')
const esbuild = require('esbuild')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

async function test() {
  global.window = { addEventListener() {}, removeEventListener() {} }
  global.document = { documentElement: { dataset: {} } }
  const bundle = await esbuild.build({
    stdin:{contents:[
      "export * from './src/shared/mood-board'",
      "export * from './src/shared/system-controls'",
      "export { linkedPanel, namedPagePanels } from './src/renderer/src/lib/widgetSources'",
      "export { creativeBlock } from './src/renderer/src/lib/creativeProjects'",
      "export { normalize } from './src/renderer/src/lib/defaults'",
      "export { MoodBoard } from './src/renderer/src/components/MoodBoard'",
      "export { CreativeStudio } from './src/renderer/src/components/CreativeStudio'",
      "export { BlockEditor } from './src/renderer/src/pages/DocPage'",
      "export { act, getData, redo, undo, useApp } from './src/renderer/src/store'",
      "export { splitAtHeading } from './src/renderer/src/lib/documentTools'",
      "export { EmbeddedWidget, embeddablePanels } from './src/renderer/src/components/EmbeddedWidget'",
      "export { WidgetBody, widgetTitle } from './src/renderer/src/components/Widgets'",
      "export { nextWorkflowDate, startWorkflowRun, workflowLayout } from './src/renderer/src/lib/workflowBlocks'",
      "export { makeChecklistTask } from './src/renderer/src/lib/checklistTasks'",
      "export { newPage } from './src/renderer/src/lib/defaults'",
      "export * from './src/shared/panel-families'",
      "export { panelMinimum } from './src/shared/panelBounds'",
      "export { panelDock, joinedPanelEdges } from './src/shared/panel-joins'",
      "export { WidgetConfigFields } from './src/renderer/src/components/WidgetConfig'",
      "export { migrate } from './src/main/migrations'",
      "export { addSpace, switchAppWorkspace, switchSpace } from './src/renderer/src/lib/desktop'",
      "export { currentAppWorkspace, desktopSpaces } from './src/renderer/src/lib/workspaces'",
      "export { VolumePanel, NetworkControls } from './src/renderer/src/components/SystemControls'"
    ].join('\n'),resolveDir:process.cwd()},
    bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',
    loader:{'.css':'empty'},external:['react','react/jsx-runtime','react-dom']
  })
  const entry=new Module('system-mood-qa',module)
  entry.require=require
  entry._compile(bundle.outputFiles[0].text,'system-mood-qa.cjs')
  const {boardCard,boardUrl,boardSettings,boardStrings,wrapBoardAngle,normalize,creativeBlock,linkedPanel,namedPagePanels,MoodBoard,CreativeStudio,BlockEditor,useApp,VolumePanel,NetworkControls,systemPanelTypes}=entry.exports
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
    assert.match(render(WidgetBody,{w:{id:type,type,config:{}},setConfig:()=>{}}),/Available on the desktop/)
  }
  const embed={id:'embed',type:'widget',text:''}
  const options=embeddablePanels(fixture)
  assert.ok(options.some(option=>option.name==='Ideas' && option.source.block))
  assert.ok(!options.some(option=>[...systemPanelTypes,'game-launcher','app-launcher','desktop-mode'].includes(option.type)))
  assert.match(render(EmbeddedWidget,{block:{...embed,widgetSource:{page:null,id:'brightness'}},locked:true,select:()=>{}}),/Panel unavailable/)

  fixture.focus=[{id:'focus',kind:'focus',start:Date.now(),minutes:27,label:'Focus'}]
  const focusChart={id:'chart',type:'chart',config:{source:'focus',sourcePageId:source.id}}
  assert.match(render(WidgetBody,{w:focusChart,setConfig:()=>{}}),/w-chart-total glass-text">27</)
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
  assert.equal(activePanelMode('game-launcher',launcher,false),'game-launcher')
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
  console.log('System controls and named mood-board mirrors passed.')
}

function testWorkspaces({ migrate, normalize, addSpace, switchAppWorkspace, switchSpace, currentAppWorkspace, desktopSpaces, getData, useApp }) {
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
  assert.equal(migrated.schema, 48)
  assert.equal(migrated.desktop.workspaces[0].lastDesktop, 'second')
  const original = normalize(migrated)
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
  console.log('Workspace migration, layout copies, shared sources, switching and reload passed.')
}
test().catch(error=>{console.error(error);process.exitCode=1})
