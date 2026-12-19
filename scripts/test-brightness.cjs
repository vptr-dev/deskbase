const assert = require('node:assert/strict')
const Module = require('node:module')
const esbuild = require('esbuild')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

async function test() {
  global.window = { addEventListener() {}, removeEventListener() {} }
  global.document = { documentElement: { dataset: {} } }
  const built = await esbuild.build({
    stdin: { contents: [
      "export * from './src/shared/brightness'",
      "export { isStandaloneDesktopPanel } from './src/shared/page-panel-sources'",
      "export { BrightnessPanel } from './src/renderer/src/components/BrightnessPanel'"
    ].join('\n'), resolveDir: process.cwd() },
    bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic',
    loader: { '.css': 'empty' }, external: ['react', 'react/jsx-runtime', 'react-dom']
  })
  const entry = new Module('brightness-qa', module)
  entry.require = require
  entry._compile(built.outputFiles[0].text, 'brightness-qa.cjs')
  const { brightnessRequest, softwareBrightnessColor, brightnessLooks,  normalizeBrightnessConfig, isStandaloneDesktopPanel, BrightnessPanel } = entry.exports
  assert.deepEqual(brightnessRequest(['display:one', 'display:two', 'display:one'], 67.5), {ids:['display:one','display:two'],percent:68})
  assert.equal(brightnessRequest(['display:one'], -25).percent, 0)
  assert.equal(brightnessRequest(['display:one'], 160).percent, 100)
  assert.equal(brightnessRequest(['display:one'], 160, 'software').percent, 125)
  assert.deepEqual(softwareBrightnessColor(75),{color:'#000000',opacity:.2})
  assert.deepEqual(softwareBrightnessColor(100),{color:'#000000',opacity:0})
  assert.deepEqual(softwareBrightnessColor(125),{color:'#ffffff',opacity:.2})
  assert.equal(brightnessRequest(['display:one'], Infinity), undefined)
  assert.equal(brightnessRequest(['invalid\nline'], 50), undefined)
  assert.equal(brightnessRequest([], 50), undefined)
  assert.equal(isStandaloneDesktopPanel('brightness'), true)

  const imported = {monitorIds:['display:two','display:two',3],look:'not-a-style',shape:'pill',mode:'group',names:false}
  normalizeBrightnessConfig(imported)
  assert.deepEqual(imported,{monitorIds:['display:two'],look:'slider',shape:'pill',mode:'group',names:false})

  for (const look of brightnessLooks) {
    const html = renderToStaticMarkup(React.createElement(BrightnessPanel,{ cfg:{look,shape:'pill'}, preview:true }))
    assert.ok(html.includes('data-look="' + look + '"'), look)
    assert.ok(html.includes('data-shape="pill"') && html.includes('Display 1') && html.includes('Display 2'))
    const controls = html.match(/<(?:button|input)\b[^>]*>/g) ?? []
    if (['dial','disk','gauge','matrix','ridge','capsule','column','segment-ring'].includes(look)) {
      assert.match(html,/role="slider"[^>]*aria-disabled="true"/)
      assert.equal(controls.length,0,'A direct meter has no separate buttons or range input')
    } else {
      assert.ok(controls.length>0&&controls.every(control=>control.includes('disabled=""')))
    }
  }
  const boost=renderToStaticMarkup(React.createElement(BrightnessPanel,{cfg:{method:'software',softwareBoost:true},preview:true}))
  assert.match(boost,/max="125"/)
  assert.match(boost,/Boost brightness/)
  const group = renderToStaticMarkup(React.createElement(BrightnessPanel,{ cfg:{mode:'group'}, preview:true }))
  assert.match(group, /Selected monitors.*Mixed/)
  assert.equal((group.match(/type="range"/g) ?? []).length,1)
  if (process.platform==='win32') {
    const display={id:12,label:'Mock monitor',bounds:{x:0,y:0,width:640,height:480}}
    const layers=[]
    class FakeWindow {
      constructor(options){ this.options=options; this.color=options.backgroundColor; this.opacity=options.opacity; layers.push(this) }
      isDestroyed(){return Boolean(this.destroyed)}
      destroy(){this.destroyed=true}
      setBackgroundColor(value){this.color=value}
      setOpacity(value){this.opacity=value;nativeStyle=0}
      setIgnoreMouseEvents(value){this.clickThrough=value}
      setAlwaysOnTop(){}
      moveTop(){}
      on(){}
      async loadURL(){}
      getNativeWindowHandle(){return Buffer.alloc(8,1)}
      showInactive(){this.visible=true;nativeStyle=0}
    }
    const displayApi={getPrimaryDisplay:()=>display,getAllDisplays:()=>[display],on(){}}
    let nativeStyle=0
    const mockKoffi={load:()=>({func:name=>name.includes('GetWindowLong')?()=>nativeStyle:(_window,_index,value)=>{nativeStyle=value}})}
    const native=await esbuild.build({entryPoints:['src/main/software-brightness.ts'],bundle:true,platform:'node',write:false,external:['electron','koffi']})
    const overlayEntry=new Module('software-brightness-qa',module)
    overlayEntry.require=id=>id==='electron'?{BrowserWindow:FakeWindow,screen:displayApi}:id==='koffi'?mockKoffi:require(id)
    overlayEntry._compile(native.outputFiles[0].text,'software-brightness-qa.cjs')
    const {setSoftwareBrightness,readSoftwareBrightness}=overlayEntry.exports
    await setSoftwareBrightness(['software:12'],75)
    const [layer]=layers
    assert.ok(layer.visible && layer.clickThrough)
    assert.equal(nativeStyle&0x080800a0,0x080800a0)
    assert.equal(layer.color,'#000000')
    assert.equal(layer.opacity,.2)
    assert.equal((await setSoftwareBrightness(['software:12'],125)).monitors[0].percent,125)
    assert.equal(layer.color,'#ffffff')
    assert.equal(nativeStyle&0x080800a0,0x080800a0)
    assert.equal(layer.opacity,.2)
    assert.equal(layers.length,1)
    await setSoftwareBrightness(['software:12'],100)
    assert.equal(layer.destroyed,true)
    assert.equal(readSoftwareBrightness().monitors[0].percent,100)
  }
  console.log('Brightness input, panel layouts, boost and software overlay restoration passed.')
}

test().catch(error => { console.error(error); process.exitCode = 1 })
