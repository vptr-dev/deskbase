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
      "export { MoodBoard } from './src/renderer/src/components/MoodBoard'",
      "export { VolumePanel, NetworkControls } from './src/renderer/src/components/SystemControls'"
    ].join('\n'),resolveDir:process.cwd()},
    bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',
    loader:{'.css':'empty'},external:['react','react/jsx-runtime','react-dom']
  })
  const entry=new Module('system-mood-qa',module)
  entry.require=require
  entry._compile(bundle.outputFiles[0].text,'system-mood-qa.cjs')
  const {boardCard,boardUrl,boardSettings,creativeBlock,linkedPanel,namedPagePanels,MoodBoard,VolumePanel,NetworkControls,systemPanelTypes}=entry.exports
  assert.deepEqual(boardCard({x:101,y:-20,width:55,height:0,angle:800}),{x:45,y:0,width:55,height:8,angle:45})
  assert.equal(boardCard({x:13},true).x,14)
  assert.equal(boardUrl('file:///C:/Windows'),undefined)
  assert.equal(boardUrl('https://example.com/ideas'),'https://example.com/ideas')
  const {block}=creativeBlock('Pegboard','page','Ideas')
  assert.equal(boardSettings(block.moodBoard).shape,'pinned')
  block.entries.push({id:'note',title:'Keep this card',notes:'Recent ideas',kind:'note'})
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
  assert.match(render(MoodBoard,{block,set:()=>{}}),/Add images/)
  assert.deepEqual(systemPanelTypes,['brightness','volume','wifi','accessibility'])
  assert.match(render(VolumePanel,{cfg:{direction:'input',look:'dial'},preview:true}),/Microphone.*Mute/)
  assert.match(render(NetworkControls,{cfg:{},preview:true,wifi:true}),/Connected.*Wi-Fi/)
  assert.match(render(NetworkControls,{cfg:{shortcuts:['captions','filters']},preview:true}),/Captions.*Colour filters/)
  console.log('System controls and named mood-board mirrors passed.')
}
test().catch(error=>{console.error(error);process.exitCode=1})
