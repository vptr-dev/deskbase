const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

// Test the built app using its actual preload, desktop windows and keyboard routing.
if (!process.versions.electron) {
  if (process.platform !== 'win32') throw new Error('Desktop panel tests require Windows.')
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'deskbase-menu-'))
  try {
    const env = { ...process.env, DESKBASE_WIDGET_QA: profile, APPDATA: profile, LOCALAPPDATA: profile }
    delete env.ELECTRON_RUN_AS_NODE
    const audit = ['brightness','layout','sections','bulk-panels','local-changes'].find(name=>process.argv.includes('--'+name+'-audit'))
    const phases = audit ? [audit] : ['create','restore']
    for (const phase of phases) {
      const result = spawnSync(require('electron'), [__filename,'--hidden','--disable-gpu','--user-data-dir='+profile], {
        env:{...env,DESKBASE_QA_PHASE:phase}, stdio:'inherit',windowsHide:true,timeout:phase==='layout'||phase==='create'?180000:105000
      })
      if(result.error)throw result.error
      assert.equal(result.status,0,'Electron checks failed during '+phase)
    }
  } finally {
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 })
  }
} else {
  const { app, BrowserWindow, screen, nativeImage } = require('electron')
  const profile = process.env.DESKBASE_WIDGET_QA
  if (!profile) throw new Error('Start the widget checks with Node.')
  for (const key of ['appData', 'userData', 'sessionData', 'logs', 'crashDumps']) {
    const dir = path.join(profile, key)
    fs.mkdirSync(dir, { recursive: true })
    app.setPath(key, dir)
  }
  app.commandLine.appendSwitch('use-fake-device-for-media-stream')
  app.disableHardwareAcceleration()
  require('../out/main/index.js')

  const pause = ms => new Promise(done => setTimeout(done, ms))
  async function waitFor(label, read, attempts=150) {
    for (let attempt = 0; attempt < attempts; attempt++) {
      const value = await read()
      if (value) return value
      await pause(100)
    }
    throw new Error('Timed out waiting for ' + label)
  }
  const evaluate = async (win, code) => {
    try { return await win.webContents.executeJavaScript(code) }
    catch (cause) { throw new Error('Renderer command failed in ' + win.getTitle() + ': ' + code, { cause }) }
  }
  async function setInput(win, selector, value) {
    await evaluate(win, `(() => {
      const input = document.querySelector(${JSON.stringify(selector)})
      const prototype = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(prototype, 'value').set.call(input, ${JSON.stringify(value)})
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
  }
  async function capture(win,name) {
    if (!process.env.DESKBASE_LAYOUT_SHOTS) return
    await pause(320)
    const shot = await win.webContents.capturePage()
    fs.writeFileSync(path.join(process.env.DESKBASE_LAYOUT_SHOTS,name+'.png'),shot.toPNG())
  }
  function setSelect(win, selector, value) {
    return evaluate(win, `(() => {
      const select = document.querySelector(${JSON.stringify(selector)})
      select.value = ${JSON.stringify(value)}
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
  }
  const desktopGrids = () => BrowserWindow.getAllWindows().filter(w => w.getTitle() === 'Desktop grid' && w.isVisible())
  const actionWindow = () => BrowserWindow.getAllWindows().find(w=>!w.isDestroyed() && w.isVisible() && w.webContents.getTitle()==='Panel actions')
  async function rightClick(win, selector) {
    const desktop = await evaluate(win,'!!document.querySelector(".dw")')
    const code = 'document.querySelector(' + JSON.stringify(selector) + ').dispatchEvent(new MouseEvent("contextmenu", {bubbles:true,cancelable:true,clientX:24,clientY:22}))'
    await evaluate(win, code)
    await waitFor('styled menu for ' + selector, () => desktop ? actionWindow() : evaluate(win, '!!document.querySelector(".widget-action-popover")'))
  }
  async function wheel(win, selector, deltaY) {
    const point = await evaluate(win, `(() => {
      const rect = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect()
      return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) }
    })()`)
    win.webContents.debugger.attach('1.3')
    try {
      await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseWheel', ...point, deltaX: 0, deltaY })
    } finally {
      if (!win.isDestroyed() && win.webContents.debugger.isAttached()) win.webContents.debugger.detach()
    }
  }
  async function mouseDrag(win, from, to) {
    const debuggerApi = win.webContents.debugger
    debuggerApi.attach('1.3')
    try {
      await debuggerApi.sendCommand('Input.dispatchMouseEvent', { type:'mousePressed', ...from, button:'left', buttons:1, clickCount:1 })
      await debuggerApi.sendCommand('Input.dispatchMouseEvent', { type:'mouseMoved', ...to, button:'left', buttons:1 })
      await debuggerApi.sendCommand('Input.dispatchMouseEvent', { type:'mouseReleased', ...to, button:'left', buttons:0, clickCount:1 })
    } finally { debuggerApi.detach() }
  }
  async function choose(win, label) {
    win = actionWindow() || win
    const action = '[...document.querySelectorAll(".widget-action-popover button")].find(b => b.innerText.trim() === ' + JSON.stringify(label) + ')'
    const code = action + '.click()'
    try {
      if (win === actionWindow()) {
        await waitFor('desktop action ' + label, () => evaluate(win, '!!' + action))
        // Closing a separate BrowserWindow destroys its JS context before executeJavaScript can resolve.
        await evaluate(win, 'setTimeout(()=>{'+code+'},0); true')
        await pause(100)
      } else await evaluate(win,code)
    } catch(error) {
      console.error('Available actions:',await evaluate(win,'[...document.querySelectorAll(".widget-action-popover button")].map(b=>b.textContent)'));throw error
    }
  }
  async function createPanel(main, type, config) {
    const before = new Set(BrowserWindow.getAllWindows().map(w => w.id))
    const id = await evaluate(main, '__desk.addDesktopWidget(' + JSON.stringify(type) + ',' + JSON.stringify({
      config, x: 32, y: 32, w: 300, h: 220
    }) + ')')
    const win = await waitFor(type + ' window', async () => {
      for(const candidate of BrowserWindow.getAllWindows().filter(w=>!before.has(w.id))){
        if(await evaluate(candidate,'!!document.querySelector(".dw.wt-'+type+'")'))return candidate
      }
    })
    await waitFor(type + ' window to be visible', () => win.isVisible())
    await waitFor(type + ' content', () => evaluate(win, '!!document.querySelector(".dw")'))
    return { id, win }
  }
  async function auditPanelLayouts(main) {
    const desktop = await createPanel(main,'text',{text:'Compact desktop panel',pointerAway:'dim',awayOpacity:40,awayDelay:0,middleAction:'edit'})
    await waitFor('desktop pointer options applied', () => evaluate(desktop.win, `document.querySelector('.dw[data-away="dim"]')?.style.getPropertyValue('--away-opacity') === '0.4'`))
    await evaluate(desktop.win,`document.querySelector('.dw-body').dispatchEvent(new MouseEvent('auxclick',{button:1,bubbles:true,cancelable:true}))`)
    await waitFor('middle click enters Edit and suspends dimming', () => evaluate(desktop.win, `!!document.querySelector('.dw.editing.selected:not([data-away])')`))
    await rightClick(desktop.win,'.dw')
    await choose(desktop.win,'Switch to desktop View')
    await waitFor('leaving Edit restores dimming', () => evaluate(desktop.win, `!!document.querySelector('.dw[data-away="dim"]')`))
    const catalog = await evaluate(main,'__desk.panelCatalog()')
    await evaluate(main,`__desk.act(d=>{
      d.pages['qa-layout']={id:'qa-layout',title:'Panel layouts',type:'dashboard',parentId:null,children:[],blocks:[],createdAt:1,updatedAt:1,widgets:[]}
      d.rootOrder.push('qa-layout')
      d.desktop.style={...d.desktop.style,cornerShape:'squircle',material:'tint',texture:'grid',textureSize:16,lighting:'spot',accentEdge:'left',accentWidth:3}
    }); __desk.openPage('qa-layout')`)
    const measurement = selector => `(() => {
      const card=document.querySelector(${JSON.stringify(selector)}), body=card?.querySelector('.fit-panel')
      if (!body || !body.clientWidth || !body.clientHeight) return null
      const overflow=body.scrollWidth-body.clientWidth
      const edge=body.getBoundingClientRect().left+body.clientWidth*Number(getComputedStyle(body).zoom)
      const clipped=overflow>3 ? [...body.querySelectorAll('*')].filter(element=>element.getBoundingClientRect().right>edge+4)
        .slice(0,4).map(element=>element.getAttribute('class') || element.localName) : []
      const finish=getComputedStyle(card,'::before')
      return {w:card.clientWidth,h:card.clientHeight,overflow,clipped,
        texture:finish.backgroundImage.includes('linear-gradient'), lighting:finish.backgroundImage.includes('radial-gradient'),
        stripe:getComputedStyle(card,'::after').borderLeftWidth,
        squircle:getComputedStyle(card).getPropertyValue('corner-shape'), children:body.childElementCount}
    })()`
    const output = process.env.DESKBASE_LAYOUT_SHOTS
    const report = []
    const custom = {
      clock: {config:{ style:'ring' }, details:{clockDigits:'heavy',dialFace:'tinted'}, selector:'.pk-ringclock-time', check:'fontWeight', expected:'800'},
      calendar: {config:{list:false}, details:{calendarToday:'outline',calendarCells:'ruled'}, selector:'.pk-month-day.today', check:'outlineStyle', expected:'solid'},
      text: {config:{text:'A desk of your own',size:19}, details:{textCase:'upper'}, selector:'.w-text > span', check:'textTransform', expected:'uppercase'},
      button: {config:{label:'Start here'}, details:{buttonShape:'pill'}, selector:'.panel-button', check:'borderRadius', expected:'999px'}
    }
    for (const {type,name,config = {}} of catalog) {
      for (const size of ['compact','wide']) {
        const compact=size==='compact'
        await evaluate(main,`__desk.act(d=>{
          const panel=d.desktop.widgets.find(w=>w.id===${JSON.stringify(desktop.id)})
          d.pages['qa-layout'].widgets=[{id:'qa-'+${JSON.stringify(type)},type:${JSON.stringify(type)},title:${JSON.stringify(name)},x:0,y:0,w:${compact?3:8},h:${compact?2:4},config:${JSON.stringify(config)}}]
          Object.assign(panel,{type:${JSON.stringify(type)},config:${JSON.stringify(custom[type]?.config ?? config)},style:{desktopDetails:${JSON.stringify(custom[type]?.details)}},title:${JSON.stringify(name)},w:${compact?180:420},h:${compact?132:252}})
        },{history:false})`)
        const selector='.wt-'+type
        const appPanel = await waitFor(name+' app '+size,()=>evaluate(main,measurement('.dash-grid > '+selector)))
        const deskPanel = await waitFor(name+' desktop '+size,async()=>{
          const value=await evaluate(desktop.win,measurement('.dw'+selector))
          return value && Math.abs(value.w-(compact?180:420))<5 && value
        })
        for (const [surface,result] of [['app',appPanel],['desktop',deskPanel]]) {
          assert.ok(result.children>0,`${name} has no content in ${surface} ${size}`)
          if (result.overflow>3) report.push({type,surface,size,pixels:result.overflow,clipped:result.clipped})
        }
        if (custom[type]) {
          const {selector, check, expected} = custom[type]
          const measured = await evaluate(desktop.win, `getComputedStyle(document.querySelector(${JSON.stringify(selector)}))[${JSON.stringify(check)}]`)
          assert.equal(measured,expected,name+' custom '+size+' style')
          if (type==='clock') assert.ok(await evaluate(desktop.win,`(() => {
            const face = document.querySelector('.desktop-dial-face')
            const rect = face.getBoundingClientRect()
            const body = face.closest('.fit-panel').getBoundingClientRect()
            return rect.width > Math.min(body.width,body.height)*0.6 && Math.abs(rect.width - rect.height) < 1
          })()`),'Clock dial remains circular')
          if (output) await capture(desktop.win, type+'-desktop-detail-'+size)
        }
        assert.ok(deskPanel.texture && deskPanel.lighting && deskPanel.stripe==='3px', name+' desktop finish '+size)
        assert.ok(deskPanel.squircle.includes('squircle') || deskPanel.squircle.includes('superellipse'), 'Desktop squircle CSS is active')
        if (output && ['text','weather','agenda','app-launcher'].includes(type)) for (const [surface,win] of [['app',main],['desktop',desktop.win]]) {
          const shot=await win.webContents.capturePage()
          fs.writeFileSync(path.join(output,`${type}-${surface}-${size}.png`),shot.toPNG())
        }
      }
    }
    console.log(JSON.stringify(report))
    console.log(`Measured ${catalog.length} panel types at compact and wide sizes in the app and native desktop windows.`)
  }
  async function checkInputThroughDimming(display,enable) {
    const user32=require('koffi').load('user32.dll')
    const setCursor=user32.func('bool __stdcall SetCursorPos(int, int)')
    const mouse=user32.func('void __stdcall mouse_event(uint32, uint32, uint32, uint32, uintptr)')
    const key=user32.func('void __stdcall keybd_event(uint8, uint8, uint32, uintptr)')
    const keyState=user32.func('int16 __stdcall GetAsyncKeyState(int)')
    const getWindow=user32.func('intptr_t __stdcall GetWindow(intptr_t,uint32_t)')
    const handle=window=>{const buffer=window.getNativeWindowHandle();return buffer.length>=8?buffer.readBigInt64LE():BigInt(buffer.readInt32LE())}
    const oldCursor=screen.dipToScreenPoint(screen.getCursorScreenPoint())
    const {x,y,width,height}=display.workArea
    const probe=new BrowserWindow({x:x+Math.floor((width-360)/2),y:y+Math.floor((height-230)/2),width:360,height:230,
      show:false,frame:false,alwaysOnTop:true,webPreferences:{sandbox:true}})
    try{
      await probe.loadURL('data:text/html,'+encodeURIComponent('<!doctype html><style>body{margin:0;padding:20px;height:1300px}input{font:20px sans-serif;width:210px}</style><input aria-label="Input probe">'))
      probe.show()
      probe.moveTop()
      probe.focus()
      await pause(400)
      const position=probe.getContentBounds()
      const cursor=screen.dipToScreenPoint({x:position.x+70,y:position.y+32})
      for(const level of [100,95,120,95]){
        if(level!==100){
          const layer=await enable(level)
          let above=BigInt(getWindow(handle(probe),3))
          for(let n=0;n<200&&above&&above!==handle(layer);n++)above=BigInt(getWindow(above,3))
          assert.equal(above,handle(layer),'The brightness layer must actually be above the input probe')
          assert.ok(probe.isFocused(),'Showing or updating the layer must preserve foreground focus')
        }
        await evaluate(probe,'document.activeElement.blur();document.querySelector("input").value="";window.scrollTo(0,0)')
        if([16,17,18,91,92].some(code=>keyState(code)&0x8000))throw Error('Release modifier keys before the native input check.')
        const mode=level+'% brightness'
        const focused=()=>evaluate(probe,'document.hasFocus()&&document.activeElement===document.querySelector("input")')
        for(let attempt=0;attempt<4&&!await focused();attempt++){
          assert.equal(setCursor(cursor.x,cursor.y),true)
          await pause(120)
          mouse(0x0002,0,0,0,0)
          await pause(90)
          mouse(0x0004,0,0,0,0)
          await pause(250)
        }
        assert.ok(await focused(),'Physical click should focus the probe '+mode)
        key(0x5a,0,0,0)
        key(0x5a,0,2,0)
        await waitFor('physical keyboard input '+mode,()=>evaluate(probe,'document.querySelector("input").value.toLowerCase()==="z"'))
        await evaluate(probe,'document.querySelector("input").value="Select this text"')
        const start=screen.dipToScreenPoint({x:position.x+24,y:position.y+32})
        const stop=screen.dipToScreenPoint({x:position.x+150,y:position.y+32})
        setCursor(start.x,start.y)
        await pause(100)
        mouse(0x0002,0,0,0,0)
        try{await pause(100);setCursor(stop.x,stop.y);await pause(120)}finally{mouse(0x0004,0,0,0,0)}
        await waitFor('physical drag selects text at '+mode,()=>evaluate(probe,'document.querySelector("input").selectionEnd-document.querySelector("input").selectionStart>3'))
        mouse(0x0800,0,0,0xffffff88,0)
        await waitFor('physical wheel '+mode,()=>evaluate(probe,'window.scrollY>0'))
        // Wait for Windows smooth scrolling to finish before resetting the next click target.
        await pause(500)
        console.log('Physical Windows click, drag selection, keyboard focus and wheel passed at '+mode+'.')
      }
    }finally{
      if(!probe.isDestroyed())probe.destroy()
      setCursor(oldCursor.x,oldCursor.y)
    }
  }
  async function auditBrightness(main) {
    const panel = await createPanel(main,'brightness',{mode:'group',look:'stepper'})
    await rightClick(panel.win,'.dw')
    await choose(panel.win,'Panel settings')
    const methodPicker = '.desktop-customizer-main [aria-label="Brightness control method"]'
    await waitFor('brightness method picker',()=>evaluate(main,`!!document.querySelector(${JSON.stringify(methodPicker)})`))
    assert.deepEqual(await evaluate(main,`[...document.querySelector(${JSON.stringify(methodPicker)}).options].map(option=>option.value)`),['auto','windows','ddc','software'])
    await setSelect(main,methodPicker,'software')
    const read = method=>evaluate(main,`__desk.api.brightness.read(true,${JSON.stringify(method)})`)
    const software = await read('software')
    assert.equal(software.error,undefined)
    assert.equal(software.monitors.length,screen.getAllDisplays().length)
    assert.ok(software.monitors.every(display=>display.percent===100 && display.kind==='software'))
    await waitFor('software brightness controls',()=>evaluate(panel.win,`!!document.querySelector('[aria-label="Lower Selected monitors brightness"]')`))
    const display = software.monitors.find(monitor=>monitor.id==='software:'+screen.getPrimaryDisplay().id)
    assert.ok(display)
    await evaluate(main,`__desk.act(d=>{d.desktop.widgets.find(w=>w.id===${JSON.stringify(panel.id)}).config.methodMonitorIds={software:[${JSON.stringify(display.id)}]}})`)
    await evaluate(panel.win,'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
    try {
      let first=true
      await checkInputThroughDimming(screen.getPrimaryDisplay(),async level=>{
        if(first){first=false;await evaluate(panel.win,`document.querySelector('[aria-label="Lower Selected monitors brightness"]').click()`)}
        else await evaluate(main,`__desk.api.brightness.set([${JSON.stringify(display.id)}],${level},'software')`)
        await waitFor('software level '+level,async()=>(await read('software')).monitors.find(monitor=>monitor.id===display.id)?.percent===level)
        return waitFor('software layer above the input probe',()=>BrowserWindow.getAllWindows().find(w=>w.getTitle()==='Software brightness'&&w.isVisible()))
      })
      const layer = await waitFor('software dimming layer',()=>BrowserWindow.getAllWindows().find(w=>w.getTitle()==='Software brightness' && w.isVisible()))
      assert.equal(layer.isAlwaysOnTop(),true)
      assert.equal(layer.isFocusable(),false)
      assert.ok(layer.getOpacity()>0 && layer.getOpacity()<0.1)
      assert.deepEqual(layer.getBounds(),screen.getPrimaryDisplay().bounds)
      const dimmed = await read('software')
      assert.equal(dimmed.monitors.find(item=>item.id===display.id).percent,95)
      assert.ok(dimmed.monitors.filter(item=>item.id!==display.id).every(item=>item.percent===100))
      await evaluate(panel.win,`[...document.querySelectorAll('.brightness-panel button')].find(button=>button.textContent==='Reset software brightness').click()`)
      await waitFor('software brightness restored',()=>layer.isDestroyed())
    } finally {
      await evaluate(main,'__desk.api.brightness.resetSoftware()')
    }
    for (const method of ['auto','windows','ddc']) {
      const result = await read(method)
      assert.equal(result.error,undefined,method)
      console.log(`${method}: ${result.monitors.length} monitors, ${result.monitors.filter(monitor=>monitor.percent!==null).length} adjustable (read only).`)
    }
    console.log('Software dimming, live panel control, individual display targeting and reset passed.')
  }
  async function auditSections(main) {
    const before = await evaluate(main,'Object.keys(__desk.getData().pages)')
    const blankDocs = `Object.values(__desk.getData().pages).filter(page=>!${JSON.stringify(before)}.includes(page.id)&&page.type==='doc'&&page.blocks.every(block=>block.type==='p'&&!block.text)).length`
    await evaluate(main,`document.querySelector('.sidebar .section-btn[aria-label^="Add"]').click()`)
    await waitFor('sidebar creates a blank page directly',()=>evaluate(main,`${blankDocs}===1 && !!document.querySelector('[data-tab-active=true] .page-doc') && !document.querySelector('[role=dialog]')`))
    await evaluate(main,`window.dispatchEvent(new KeyboardEvent('keydown',{key:'n',ctrlKey:true,cancelable:true}))`)
    await waitFor('New page shortcut creates a blank page directly',()=>evaluate(main,`${blankDocs}===2 && !document.querySelector('[role=dialog]')`))
    await evaluate(main,`window.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,cancelable:true}))`)
    await waitFor('search commands',()=>evaluate(main,`!!document.querySelector('#palette-q')`))
    await setInput(main,'#palette-q','New page')
    await evaluate(main,`[...document.querySelectorAll('.palette-item')].find(button=>button.querySelector('.palette-title')?.textContent==='New page').click()`)
    await waitFor('New page command creates a blank page directly',()=>evaluate(main,`${blankDocs}===3 && !document.querySelector('[role=dialog]')`))
    assert.equal(await evaluate(main,`!!document.querySelector('[aria-label="Add section"],[aria-label="Page creation options"]')`),false)
    await evaluate(main,`__desk.act(d=>{
      d.pages['section-qa']={id:'section-qa',type:'doc',title:'Page sections',parentId:null,children:[],blocks:[{id:'section-qa-first-line',type:'p',text:'Page introduction'}],createdAt:1,updatedAt:1,view:{outline:true}}
      d.rootOrder.push('section-qa')
    }); __desk.openPage('section-qa')`)
    const chooseSection = async label=>{
      await evaluate(main,`document.querySelector('[data-tab-active=true] .doc > .blocks > .blocks-tail').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))`)
      await waitFor('block catalog',()=>evaluate(main,`!!document.querySelector('[aria-label="Search blocks"]')`))
      await setInput(main,'[aria-label="Search blocks"]',label)
      await evaluate(main,`[...document.querySelectorAll('.creation-browser .type-card')].find(button=>button.textContent.includes('Section')).click()`)
    }
    await waitFor('page editor open',()=>evaluate(main,`!!document.querySelector('[data-tab-active=true] .doc > .blocks > .blocks-tail')`))
    await chooseSection('Text section')
    const section = '.page-section[aria-label="Project notes"]'
    await waitFor('new section title gets focus',()=>evaluate(main,`document.activeElement?.getAttribute('aria-label')==='Section title'`))
    await setInput(main,'.page-section-title','Project notes')
    await setInput(main,section+' .page-section-body textarea','Write a short brief')
    await evaluate(main,`document.querySelector('${section} [aria-label="Collapse section"]').click()`)
    assert.equal(await evaluate(main,`document.querySelector('${section} .page-section-body').hidden`),true)
    await evaluate(main,`document.querySelector('${section} [aria-label="Expand section"]').click()`)
    await waitFor('text kept inside its section',()=>evaluate(main,`document.querySelector('${section} .page-section-body textarea')?.value==='Write a short brief'`))
    assert.equal(await evaluate(main,`!!document.querySelector('.page-outline [aria-label="Project notes"]')`),true)
    await evaluate(main,`document.querySelector('${section} .section-insert-button').click()`)
    await waitFor('section block picker opens',()=>evaluate(main,`!!document.querySelector('[aria-label="Search blocks"]')`))
    await setInput(main,'[aria-label="Search blocks"]','Heading 2')
    await waitFor('heading can be added inside section',()=>evaluate(main,`(() => {
      const card=[...document.querySelectorAll('.creation-browser .type-card')].find(button=>button.textContent.includes('Heading'))
      if (!card) return false
      card.click()
      return true
    })()`))
    await waitFor('section contains heading',()=>evaluate(main,`!!document.querySelector('${section} .page-section-body .bt-h2')`))
    await setInput(main,section+' .page-section-body .bt-h2','Next steps')
    assert.equal(await evaluate(main,`document.querySelector('.page-outline [aria-label="Next steps"]')?.dataset.level`),'3')
    await evaluate(main,`document.querySelector('${section} [aria-label="Collapse section"]').click()`)
    await evaluate(main,`document.querySelector('.page-outline [aria-label="Next steps"]').click()`)
    await waitFor('outline opens containing section',()=>evaluate(main,`!document.querySelector('${section} .page-section-body').hidden`))
    await chooseSection('Checklist section')
    await waitFor('checklist section has a to-do',()=>evaluate(main,`!![...document.querySelectorAll('.page-section')].at(-1)?.querySelector('.block-todo')`))
    await setInput(main,'.page-section[aria-label="Untitled section"] .page-section-title','Launch checklist')
    await chooseSection('Table section')
    await waitFor('table section has a table',()=>evaluate(main,`!![...document.querySelectorAll('.page-section')].at(-1)?.querySelector('.tbl-wrap')`))
    await setInput(main,'.page-section[aria-label="Untitled section"] .page-section-title','Schedule')
    await capture(main,'page-sections')
    await evaluate(main,'__desk.api.save(__desk.getData())')
    await new Promise(resolve=>{main.webContents.once('did-finish-load',resolve);main.webContents.reload()})
    await waitFor('section data reloaded',()=>evaluate(main,`typeof __desk!=='undefined' && __desk.getData().pages['section-qa']?.blocks.filter(b=>b.type==='section').length===3`))
    await evaluate(main,"__desk.openPage('section-qa')")
    await waitFor('text section reopened after reload',()=>evaluate(main,`document.querySelector('${section} .page-section-body textarea')?.value==='Write a short brief'`))
    console.log('Direct blank-page creation, titled sections from the block picker, nested blocks, outline navigation and reload passed.')
  }
  async function auditBulkPanels(main) {
    await evaluate(main,`__desk.act(d=>{
      d.pages['range-qa']={id:'range-qa',type:'doc',title:'Range selection',parentId:null,children:[],createdAt:1,updatedAt:1,
        blocks:['First line','Second line','Third line','Fourth line'].map((text,i)=>({id:'line-'+i,type:'p',text}))}
      d.pages['bulk-qa']={id:'bulk-qa',type:'dashboard',title:'Bulk panels',parentId:null,children:[],blocks:[],createdAt:1,updatedAt:1,
        widgets:[{id:'left-panel',type:'text',title:'Left panel',x:0,y:0,w:4,h:2,config:{text:'First panel content'}},
          {id:'right-panel',type:'text',title:'Right panel',x:4,y:0,w:5,h:3,config:{text:'Second panel content'}}]}
      d.rootOrder.push('range-qa','bulk-qa')
    }); __desk.openPage('range-qa')`)
    await waitFor('range document',()=>evaluate(main,`!!document.querySelector('[data-block="line-0"] textarea')`))
    const point = id=>evaluate(main,`(() => {
      const r=document.querySelector('[data-block="'+${JSON.stringify(id)}+'"] textarea').getBoundingClientRect()
      return {x:Math.round(r.left+22),y:Math.round((r.top+r.bottom)/2)}
    })()`)
    await mouseDrag(main,await point('line-0'),await point('line-2'))
    await waitFor('drag selected the first three rows',()=>evaluate(main,`document.querySelectorAll('.doc .block.selected').length===3`))
    const edges=await evaluate(main,`[...document.querySelectorAll('.doc .block.selected')].map(row=>{
      const style=getComputedStyle(row,'::before'); return [style.borderTopWidth,style.borderBottomWidth]
    })`)
    assert.deepEqual(edges,[['1px','0px'],['0px','0px'],['0px','1px']])
    await capture(main,'selected-page-lines')

    await evaluate(main,`__desk.openPage('bulk-qa')`)
    const clickText = (root,label)=>evaluate(main,`[...document.querySelectorAll(${JSON.stringify(root)})].find(button=>button.textContent.trim()===${JSON.stringify(label)}).click()`)
    const toolbar = '[data-tab-active=true] .panel-bulk-tools button'
    await waitFor('dashboard bulk toolbar',()=>evaluate(main,`!!document.querySelector(${JSON.stringify(toolbar)})`))
    await clickText(toolbar,'Select panels')
    await clickText(toolbar,'Select all')
    await clickText(toolbar,'Bulk edit')
    await clickText('.popover .menu-item','Match first panel’s size')
    await waitFor('dashboard selected panels now have matching sizes',()=>evaluate(main,`__desk.getData().pages['bulk-qa'].widgets.every(panel=>panel.w===4 && panel.h===2)`))
    await clickText(toolbar,'Bulk edit')
    await clickText('.popover .menu-item','Edit appearance')
    await clickText('.panel-settings .material-opt','Solid')
    await clickText('.panel-settings .modal-foot button','Apply to selected panels')
    await waitFor('dashboard appearance applied to both panels',()=>evaluate(main,`__desk.getData().pages['bulk-qa'].widgets.every(panel=>panel.style?.material==='tint')`))
    await clickText(toolbar,'Copy panels')
    await clickText(toolbar,'Paste panels')
    await waitFor('dashboard copies retain their contents',()=>evaluate(main,`__desk.getData().pages['bulk-qa'].widgets[3]?.config.text==='Second panel content'`))
    const dashboard = await evaluate(main,`__desk.getData().pages['bulk-qa'].widgets`)
    assert.equal(new Set(dashboard.map(panel=>panel.id)).size,4)
    for (const a of dashboard) for (const b of dashboard) if (a!==b) assert.ok(a.x+a.w<=b.x || b.x+b.w<=a.x || a.y+a.h<=b.y || b.y+b.h<=a.y)

    await evaluate(main,`__desk.openView('@desktop')`)
    await waitFor('Desktop page opens',()=>evaluate(main,`!!document.querySelector('[aria-label="Desktop mode"]')`))
    await setSelect(main,'[aria-label="Desktop mode"]','edit')
    await clickText(toolbar,'Paste panels')
    await waitFor('both dashboard panels pasted to the desktop',()=>evaluate(main,`__desk.getData().desktop.widgets.filter(panel=>panel.config.text?.endsWith('panel content')).length===2`))
    await clickText(toolbar,'Select panels')
    await clickText(toolbar,'Select all')
    await clickText(toolbar,'Bulk edit')
    await clickText('.popover .menu-item','Align left')
    await waitFor('desktop panels align together',()=>evaluate(main,`new Set(__desk.getData().desktop.widgets.filter(panel=>panel.config.text?.endsWith('panel content')).map(panel=>panel.x)).size===1`))
    await clickText(toolbar,'Bulk edit')
    await clickText('.popover .menu-item','Edit appearance')
    await clickText('.panel-settings .material-opt','Glass')
    await clickText('.panel-settings .modal-foot button','Apply to selected panels')
    await waitFor('desktop panels get the shared appearance',()=>evaluate(main,`__desk.getData().desktop.widgets.filter(panel=>panel.config.text?.endsWith('panel content')).every(panel=>panel.style.material==='acrylic')`))
    await capture(main,'desktop-bulk-panels')
    console.log('Joined block range, dashboard copying and styling, desktop paste, alignment and styling passed.')
  }

  async function auditLocalChanges(main) {
    const {createServer}=require('node:http')
    const calls=[]
    const server=createServer((req,res)=>{
      if(req.method!=='POST'){res.writeHead(405).end();return}
      let body=''
      req.on('data',chunk=>body+=chunk)
      req.on('end',()=>{
        const rpc=JSON.parse(body);calls.push(rpc.method)
        if(rpc.id==null){res.writeHead(202).end();return}
        const result=rpc.method==='initialize'?{protocolVersion:'2025-11-25',capabilities:{tools:{}},serverInfo:{name:'QA',version:'1'}}
          :rpc.method==='tools/list'?{tools:[{name:'echo',inputSchema:{type:'object'}}]}
          :{content:[{type:'text',text:String(rpc.params.arguments.message)}]}
        res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({jsonrpc:'2.0',id:rpc.id,result}))
      })
    })
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    try{
      const url='http://127.0.0.1:'+server.address().port+'/mcp'
      const tools=await evaluate(main,`__desk.api.conn.mcpTools('qa-mcp',${JSON.stringify(url)})`)
      assert.equal(tools[0].name,'echo')
      const output=await evaluate(main,`__desk.api.conn.mcpTools('qa-mcp',${JSON.stringify(url)},{name:'echo',args:{message:'local test'}})`)
      assert.match(output,/local test/)
      assert.ok(calls.includes('tools/list')&&calls.includes('tools/call'))
    }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
    await evaluate(main,`__desk.act(d=>{const common={parentId:null,children:[],blocks:[],createdAt:1,updatedAt:1};d.pages['db-import-qa']={...common,id:'db-import-qa',type:'database',title:'Database import',db:{props:[],views:[{id:'main',name:'Table',type:'table',filters:[]} ]}};d.rootOrder.push('db-import-qa')});__desk.openPage('db-import-qa')`)
    await waitFor('database import button',()=>evaluate(main,`!![...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Import rows')`))
    await evaluate(main,`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Import rows').click()`)
    await waitFor('import form',()=>evaluate(main,`!!document.querySelector('[aria-label="Import database rows"] textarea')`))
    await setInput(main,'[aria-label="Import database rows"] textarea','Name,Score\nFirst,10\nSecond,20')
    await evaluate(main,`[...document.querySelectorAll('[aria-label="Import database rows"] button')].find(b=>b.textContent.trim()==='Import rows').click()`)
    await waitFor('two rows imported',()=>evaluate(main,`Object.values(__desk.getData().pages).filter(p=>p.rowOf==='db-import-qa').length===2`))
    await evaluate(main,`document.querySelector('.db-table .db-tr:not(.db-head)').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:16,clientY:16}))`)
    await waitFor('row properties action',()=>evaluate(main,`!![...document.querySelectorAll('.popover button')].find(b=>b.textContent.trim()==='Properties')`))
    await evaluate(main,`[...document.querySelectorAll('.popover button')].find(b=>b.textContent.trim()==='Properties').click()`)
    await waitFor('entry metadata',()=>evaluate(main,`document.querySelector('[aria-label="Entry properties"]')?.textContent.includes('Last edited')`))
    await evaluate(main,`document.querySelector('[aria-label="Entry properties"] button[aria-label="Close"]').click()`).catch(()=>evaluate(main,`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`))
    await waitFor('properties closed',()=>evaluate(main,`!document.querySelector('[aria-label="Entry properties"]')`))
    const workbook=new (require('exceljs').Workbook)()
    const sheet=workbook.addWorksheet('Test')
    sheet.addRows([['Name','Score'],['From Excel',30]])
    const bytes=[...new Uint8Array(await workbook.xlsx.writeBuffer())]
    await evaluate(main,`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Import rows').click()`)
    await evaluate(main,`(()=>{
      const input=document.querySelector('[aria-label="Import database rows"] input[type=file]')
      const files=new DataTransfer()
      files.items.add(new File([new Uint8Array(${JSON.stringify(bytes)})],'qa.xlsx'))
      input.files=files.files
      input.dispatchEvent(new Event('change',{bubbles:true}))
    })()`)
    await waitFor('Excel workbook parsed',()=>evaluate(main,`document.querySelector('[aria-label="Import database rows"] textarea')?.value.includes('From Excel')`))
    await evaluate(main,`[...document.querySelectorAll('[aria-label="Import database rows"] button')].find(b=>b.textContent.trim()==='Import rows').click()`)
    await waitFor('Excel row imported',()=>evaluate(main,`Object.values(__desk.getData().pages).some(p=>p.rowOf==='db-import-qa'&&p.title==='From Excel')`))
    await evaluate(main,`(()=>{
      const rows=document.querySelectorAll('.db-tr:not(.db-head)')
      const transfer=new DataTransfer()
      rows[2].querySelector('.drag-grip').dispatchEvent(new DragEvent('dragstart',{dataTransfer:transfer,bubbles:true}))
      rows[0].dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,bubbles:true,cancelable:true}))
    })()`)
    await waitFor('database row reordered',()=>evaluate(main,`document.querySelector('.db-tr:not(.db-head) .db-input').value==='From Excel'`))
    const linkedFile=path.join(profile,'Live QA.xlsx')
    const liveBook=new (require('exceljs').Workbook)()
    const cells=liveBook.addWorksheet('Live')
    cells.addRows([['Key','Score'],['Stable',1]])
    await liveBook.xlsx.writeFile(linkedFile)
    const dialog=require('electron').dialog
    const open=dialog.showOpenDialog
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[linkedFile]})
    try{
      await evaluate(main,`document.querySelector('.excel-link summary').click();[...document.querySelectorAll('.excel-link button')].find(button=>button.textContent.trim()==='Choose workbook').click()`)
      await waitFor('workbook linked by file picker',()=>evaluate(main,`__desk.getData().pages['db-import-qa'].view?.excelLink?.file===${JSON.stringify(linkedFile)}`))
    }finally{dialog.showOpenDialog=open}
    const id=await waitFor('linked Excel row',()=>evaluate(main,`Object.values(__desk.getData().pages).find(p=>p.rowOf==='db-import-qa'&&p.title==='Stable')?.id`))
    cells.getCell('B2').value=100
    cells.addRow(['New from workbook',2])
    await liveBook.xlsx.writeFile(linkedFile)
    await evaluate(main,`[...document.querySelectorAll('.excel-link button')].find(button=>button.textContent.trim()==='Refresh now').click()`)
    await waitFor('Excel refresh retains the edited row ID and inserts new rows',()=>evaluate(main,`(()=>{const data=__desk.getData();return Object.values(data.pages[${JSON.stringify(id)}].props).includes('100')&&Object.values(data.pages).some(p=>p.rowOf==='db-import-qa'&&p.title==='New from workbook')})()`))
    assert.equal(await evaluate(main,`Object.values(__desk.getData().pages).filter(p=>p.title==='Stable'&&p.rowOf==='db-import-qa').length`),1)
    cells.getCell('B2').value=200
    await liveBook.xlsx.writeFile(linkedFile)
    await waitFor('automatic Excel refresh while the database is open',()=>evaluate(main,`Object.values(__desk.getData().pages[${JSON.stringify(id)}].props).includes('200')`),250)
    const versions=await evaluate(main,`(async()=>{const id='db-import-qa';await __desk.api.history.save(id,{at:1,title:'Old',icon:'',blocks:[]});await __desk.api.history.save(id,{at:2,title:'New',icon:'',blocks:[]});return __desk.api.history.cleanup(id,[1,2])})()`)
    assert.deepEqual(versions.map(version=>version.title),['New'])
    await evaluate(main,`__desk.act(d=>{const p={id:'local-list-qa',parentId:null,children:[],blocks:[{id:'history-test-line',type:'p',text:'start'}],createdAt:1,updatedAt:1,type:'list',title:'List QA',entries:[{id:'a',name:'Alpha',done:0,target:1,unit:'',createdAt:1},{id:'b',name:'Beta',done:0,target:1,unit:'',createdAt:2}]};d.pages[p.id]=p;d.rootOrder.push(p.id)});__desk.openPage('local-list-qa')`)
    await waitFor('list entry controls',()=>evaluate(main,`document.querySelectorAll('.list-entry-title').length===2`))
    await evaluate(main,`document.querySelector('.list-entry-title').click()`)
    await waitFor('unchanged entry shows Exit',()=>evaluate(main,`document.querySelector('.list-edit-name button').textContent.trim()==='Exit'`))
    await setInput(main,'.list-edit-name input','Alpha updated')
    await waitFor('dirty entry offers Save changes',()=>evaluate(main,`document.querySelector('.list-edit-name button').textContent.trim()==='Save changes'`))
    await evaluate(main,`document.querySelector('.list-edit-name button').click()`)
    await waitFor('entry edit saved',()=>evaluate(main,`__desk.getData().pages['local-list-qa'].entries[0].name==='Alpha updated'`))
    await evaluate(main,`(()=>{
      const rows=document.querySelectorAll('.list-entry')
      const payload=new DataTransfer()
      rows[1].querySelector('.drag-grip').dispatchEvent(new DragEvent('dragstart',{dataTransfer:payload,bubbles:true}))
      rows[0].dispatchEvent(new DragEvent('drop',{dataTransfer:payload,bubbles:true,cancelable:true}))
    })()`)
    await waitFor('list order saved',()=>evaluate(main,`__desk.getData().pages['local-list-qa'].entries[0].name==='Beta'`))
    await evaluate(main,`(async()=>{for(let n=1;n<=9;n++)__desk.act(d=>{d.pages['local-list-qa'].blocks[0].text='change '+n});await __desk.api.save(__desk.getData())})()`)
    assert.equal(await evaluate(main,`__desk.api.history.list('local-list-qa').then(items=>items.length)`),0)
    const reloaded=new Promise(resolve=>main.webContents.once('did-finish-load',resolve))
    main.reload()
    await reloaded
    await waitFor('workspace restored after renderer restart',()=>evaluate(main,`window.__desk?.getData().pages['local-list-qa']?.blocks[0].text==='change 9'`))
    assert.equal(await evaluate(main,`__desk.getData().pages['db-import-qa'].view.excelLink.file`),linkedFile)
    await evaluate(main,`(()=>{for(let n=10;n<=20;n++)__desk.act(d=>{d.pages['local-list-qa'].blocks[0].text='change '+n})})()`)
    await waitFor('version saved after twenty separate edits',()=>evaluate(main,`__desk.api.history.list('local-list-qa').then(items=>items.some(version=>version.blocks[0].text==='change 20'))`))
    await evaluate(main,`__desk.api.history.save('local-list-qa',{at:3,title:'Older',icon:'',blocks:[]})`)
    const workspacePreview=await evaluate(main,`__desk.api.history.workspacePreview(1,0)`)
    assert.ok(workspacePreview.some(page=>page.id==='local-list-qa'&&page.stamps.length===1))
    await evaluate(main,`__desk.api.history.workspaceCleanup(${JSON.stringify(workspacePreview.filter(page=>page.stamps.length))})`)
    assert.equal(await evaluate(main,`__desk.api.history.list('local-list-qa').then(list=>list.length)`),1)
    await evaluate(main,`__desk.act(d=>{const page={id:'local-preview-qa',type:'dashboard',title:'Preview QA',parentId:null,children:[],blocks:[],createdAt:1,updatedAt:1,widgets:[{id:'preview-qa',type:'note',title:'Preview note',config:{text:'Note'},x:0,y:0,w:4,h:3}]};d.pages[page.id]=page;d.rootOrder.push(page.id)});__desk.openPage('local-preview-qa')`)
    await waitFor('dashboard widget before settings',()=>evaluate(main,`!!document.querySelector('.dash .wt-note')`))
    await evaluate(main,`window.dispatchEvent(new CustomEvent('desk:panel-settings',{detail:'preview-qa'}))`)
    await waitFor('dashboard panel settings',()=>evaluate(main,`!!document.querySelector('.panel-settings .panel-settings-tabs')`))
    await evaluate(main,`[...document.querySelectorAll('.panel-settings [role=tab]')].find(tab=>tab.textContent==='Layout').click()`)
    await waitFor('on-demand preview action',()=>evaluate(main,`!![...document.querySelectorAll('.panel-settings button')].find(b=>b.textContent.trim()==='Show resizable preview')`))
    assert.equal(await evaluate(main,`!!document.querySelector('.panel-settings .resize-preview-box')`),false)
    await evaluate(main,`[...document.querySelectorAll('.panel-settings button')].find(b=>b.textContent.trim()==='Show resizable preview').click()`)
    await waitFor('resizable dashboard preview',()=>evaluate(main,`!!document.querySelector('.panel-settings .resize-preview-box .wt-note')`))
    console.log('MCP tools, CSV and Excel imports, database and list reorder, entry properties and history cleanup passed.')
  }
  async function test() {
    await app.whenReady()
    const main = await waitFor('main window', () => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('/renderer/index.html')))
    await waitFor('app startup', () => evaluate(main, '!!window.__desk'))
    await waitFor('tab bar is available on startup', () => evaluate(main, '!!document.querySelector(".tabstrip .tab-new")'))
    assert.equal(path.dirname(app.getPath('userData')), path.join(profile, 'appData'))
    if(process.env.DESKBASE_QA_PHASE==='local-changes') return auditLocalChanges(main)
    if(process.env.DESKBASE_QA_PHASE==='layout') return auditPanelLayouts(main)
    if(process.env.DESKBASE_QA_PHASE==='brightness') return auditBrightness(main)
    if(process.env.DESKBASE_QA_PHASE==='sections') return auditSections(main)
    if(process.env.DESKBASE_QA_PHASE==='bulk-panels') return auditBulkPanels(main)

    const expected={x:52,y:70,width:72,height:44}
    if(process.env.DESKBASE_QA_PHASE==='restore'){
      const restored=await waitFor('saved size probe',()=>evaluate(main,'__desk.getData().desktop.widgets.find(w=>w.title==="Size probe")'))
      assert.deepEqual({x:restored.x,y:restored.y,width:restored.w,height:restored.h},expected)
      await waitFor('actual bounds after restart',async()=>{
        const b=await evaluate(main,'__desk.api.desk.bounds('+JSON.stringify(restored.id)+')')
        return b&&Object.keys(expected).every(k=>b[k]===expected[k])
      })
      assert.equal(await evaluate(main, '__desk.getData().desktop.workspaces.some(w => w.name === "QA app workspace")'), true)
      assert.equal(await evaluate(main, '__desk.getData().desktop.spaces.some(s => s.name === "QA copied layout")'), true)
      assert.deepEqual(await evaluate(main, '__desk.getData().desktop.gridOrigin'), { x: 1, y: 0 })
      assert.equal(await evaluate(main, '__desk.getData().desktop.screenGrid'), 'off')
      assert.equal(await evaluate(main, `(() => {
        const list=__desk.getData().pages['list-source-qa'].view.collection
        return list.views.find(view=>view.id===list.defaultViewId)?.name
      })()`),'Morning routine')
      console.log('Saved and native bounds match after a second Electron launch.');return
    }
    await evaluate(main, `document.querySelector('button[aria-label="Keybinds"]').click()`)
    const editSearch = 'button[aria-label="Change Search and commands shortcut"]'
    await waitFor('editable keybinds', () => evaluate(main, '!!document.querySelector('+JSON.stringify(editSearch)+')'))
    await evaluate(main, `document.querySelector('${editSearch}').click()`)
    await evaluate(main, `document.querySelector('${editSearch}').dispatchEvent(new KeyboardEvent('keydown', {key:'F8', bubbles:true, cancelable:true})); document.querySelector('${editSearch}').dispatchEvent(new KeyboardEvent('keyup',{key:'F8',bubbles:true,cancelable:true}))`)
    await waitFor('search binding saved', () => evaluate(main, "__desk.getData().settings.shortcuts?.search === 'F8'"))
    await evaluate(main, `window.dispatchEvent(new KeyboardEvent('keydown', {key:'F8', bubbles:true, cancelable:true}))`)
    await waitFor('rebound shortcut opens search', () => evaluate(main, `!!document.querySelector('input[placeholder="Search pages, tasks, or commands"]')`))
    await evaluate(main, `window.dispatchEvent(new KeyboardEvent('keydown', {key:'F8', bubbles:true, cancelable:true}))`)
    await evaluate(main, `window.dispatchEvent(new KeyboardEvent('keyup', {key:'F8', bubbles:true, cancelable:true}))`)
    await evaluate(main, `document.querySelector('${editSearch}').click()`)
    await evaluate(main, `(() => {
      const button=document.querySelector('${editSearch}')
      for(const [type,key] of [['keydown','g'],['keydown','h'],['keyup','h']])
        button.dispatchEvent(new KeyboardEvent(type,{key,ctrlKey:true,bubbles:true,cancelable:true}))
    })()`)
    await waitFor('three-key search binding saved', () => evaluate(main, "__desk.getData().settings.shortcuts?.search === 'Ctrl G H'"))
    const runSearchChord=`(() => {
      for(const [type,key] of [['keydown','g'],['keydown','h'],['keyup','h'],['keyup','g']])
        window.dispatchEvent(new KeyboardEvent(type,{key,ctrlKey:true,bubbles:true,cancelable:true}))
    })()`
    await evaluate(main,runSearchChord)
    await waitFor('three-key shortcut opens search', () => evaluate(main, `!!document.querySelector('input[placeholder="Search pages, tasks, or commands"]')`))
    await evaluate(main,runSearchChord)
    await evaluate(main, `[...document.querySelectorAll('.keybinds-page button')].find(b => b.textContent === 'Restore default app shortcuts').click()`)
    const created = await evaluate(main, `(async () => {
      const previous = __desk.getData().assistant.settings.access
      const now = Date.now()
      __desk.act(d => {
        d.assistant.settings.access = 'ask'
        d.assistant.chats.push({ id: 'ai-page-qa', title: 'QA', createdAt: now, updatedAt: now,
          messages: [{ id: 'qa-reply', role: 'assistant', content: '', at: now }] })
      })
      const action = { type: 'create_page', pageType: 'doc', title: 'AI editable draft', markdown: '## Editable heading\\n\\nEdit this text.' }
      const count = await __desk.applyActions('ai-page-qa', 'qa-reply', [action, action])
      __desk.act(d => { d.assistant.settings.access = previous })
      const pages = Object.values(__desk.getData().pages).filter(page => page.title.startsWith('AI editable draft'))
      return { count, titles: pages.map(page => page.title), editable: pages.every(page => !page.locked) }
    })()`)
    assert.deepEqual(created, { count: 2, titles: ['AI editable draft', 'AI editable draft (2)'], editable: true })
    await waitFor('assistant page title and blocks are editable', () => evaluate(main, `(() => {
      const pane = document.querySelector('[data-tab-active=true]')
      return pane?.querySelector('[aria-label="Page title"]')?.readOnly === false &&
        [...pane.querySelectorAll('.doc textarea')].some(input => !input.readOnly && input.value === 'Edit this text.')
    })()`))
    const initialWindow = main.getBounds()
    const initialSidebar = await evaluate(main, '__desk.getData().settings.sidebarWidth')
    main.setSize(740, initialWindow.height)
    await evaluate(main, `document.querySelector('.sidebar-resizer').dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }))`)
    await waitFor('maximum sidebar width keeps both columns in view', () => evaluate(main, `(() => {
      const sidebar = document.querySelector('.sidebar').getBoundingClientRect()
      const pane = document.querySelector('.app > .main').getBoundingClientRect()
      return innerWidth <= 740 && __desk.getData().settings.sidebarWidth === 420 && sidebar.left >= 0 &&
        pane.left >= sidebar.right - 1 && pane.right <= innerWidth && pane.width > 240
    })()`))
    main.setBounds(initialWindow)
    await evaluate(main, `__desk.act(d => { d.settings.sidebarWidth = ${initialSidebar} })`)
    await evaluate(main, 'document.querySelector(\'button[aria-label="Keybinds"]\').click()')
    await waitFor('sidebar keybinds page', () => evaluate(main, '!!document.querySelector(".keybinds-page input[aria-label=\'Find shortcut\']")'))
    await evaluate(main, `(() => {
      for (let n = 0; n < 3; n++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 't', ctrlKey: true, cancelable: true }))
    })()`)
    await waitFor('four tabs', () => evaluate(main, 'document.querySelectorAll(".tabstrip [role=tab]").length === 4'))
    await evaluate(main, `(() => {
      window.__testTabDrop = (from, to, edge) => {
        const tabs = [...document.querySelectorAll('.tabstrip [role=tab]')]
        const source = tabs[from]
        const target = to === 'outside' ? document.querySelector('.tab-detach') : tabs[to]
        const box = target.getBoundingClientRect()
        const transfer = new DataTransfer()
        const clientX = box.left + box.width * (edge === 'left' ? .05 : edge === 'right' ? .95 : .5)
        const clientY = box.top + box.height * (edge === 'top' ? .05 : edge === 'bottom' ? .95 : .5)
        source.dispatchEvent(new DragEvent('dragstart', { dataTransfer: transfer, bubbles: true, cancelable: true }))
        target.dispatchEvent(new DragEvent('dragover', { dataTransfer: transfer, clientX, clientY, bubbles: true, cancelable: true }))
        target.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, clientX, clientY, bubbles: true, cancelable: true }))
        source.dispatchEvent(new DragEvent('dragend', { dataTransfer: transfer, bubbles: true }))
      }
      __testTabDrop(1, 0, 'right')
    })()`)
    await waitFor('two horizontal tab panes', () => evaluate(main, 'document.querySelectorAll(".tab-pane").length === 2 && !!document.querySelector(".tab-division[data-axis=horizontal]")'))
    await evaluate(main, "__testTabDrop(2, 1, 'right')")
    await waitFor('three horizontal tab panes', () => evaluate(main, 'document.querySelectorAll(".tab-pane").length === 3'))
    await evaluate(main, "__testTabDrop(3, 2, 'right')")
    assert.equal(await evaluate(main, 'document.querySelectorAll(".tab-pane").length'), 3)
    await evaluate(main, "__testTabDrop(3, 2, 'bottom')")
    await waitFor('nested vertical split', () => evaluate(main, 'document.querySelectorAll(".tab-pane").length === 4 && !!document.querySelector(".tab-division[data-axis=vertical]")'))
    await evaluate(main, `document.querySelector('.tab-divider').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true, cancelable: true }))`)
    await waitFor('resized divider', () => evaluate(main, 'document.querySelector(".tab-divider").getAttribute("aria-valuenow") === "60"'))
    await evaluate(main, "__testTabDrop(3, 'outside')")
    await waitFor('detached tab returns to a single pane', () => evaluate(main, 'document.querySelectorAll(".tab-pane").length === 1'))
    await evaluate(main, `(() => {
      for (let n = 0; n < 3; n++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', ctrlKey: true, cancelable: true }))
      __desk.openView('@desktop')
      delete window.__testTabDrop
    })()`)
    console.log('Keybinds, directional tab drops, maximum split width, resizing and separation passed.')
    // Exercise the packaged renderer's microphone policy with a generated device.
    // This also catches mismatches between Electron's check and request callbacks.
    const voiceBytes = await evaluate(main, `(async()=>{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true})
      try {
        const recorder=new MediaRecorder(stream)
        const captured=new Promise((resolve,reject)=>{
          recorder.ondataavailable=e=>resolve(e.data.size)
          recorder.onerror=reject
        })
        recorder.start()
        await new Promise(done=>setTimeout(done,350))
        recorder.stop()
        return await captured
      } finally {stream.getTracks().forEach(track=>track.stop())}
    })()`)
    assert.ok(voiceBytes>0,'App recorded a short synthetic voice idea')
    const shortcutDir = path.join(profile, 'shortcuts')
    fs.mkdirSync(shortcutDir)
    fs.writeFileSync(path.join(shortcutDir, 'Project.url'), '[InternetShortcut]\nURL=https://example.com/')
    fs.writeFileSync(path.join(shortcutDir, 'Private.url'), '[InternetShortcut]\nURL=https://example.com/')
    fs.mkdirSync(path.join(shortcutDir, 'Documents'))
    const args = JSON.stringify(shortcutDir)
    const list = (mode, exclusions = []) => evaluate(main, `__desk.api.launcherFiles.list(${args},${JSON.stringify(mode)},${JSON.stringify(exclusions)})`)
    assert.deepEqual((await list('shortcuts', ['Private'])).map(file=>file.name), ['Project.url'])
    assert.equal((await list('browse'))[0].name, 'Documents')
    assert.deepEqual((await list('recent', ['Private'])).map(file=>file.name), ['Project.url'])

    // The standalone capture panel must never replace the planner's own Add task control.
    await evaluate(main, `__desk.act(d => {
      const id = 'qa-task-planner'
      d.pages[id] = { id, type:'tasks', title:'QA planner', icon:'', parentId:null, children:[], blocks:[], createdAt:Date.now(), updatedAt:Date.now() }
      d.rootOrder.push(id)
    }); __desk.openPage('qa-task-planner')`)
    await waitFor('visible Add task under planner filters', () => evaluate(main, `(() => {
      const button = [...document.querySelectorAll('.tasks-page button')].find(el => el.innerText.trim() === 'Add task')
      if (!button?.getClientRects().length) return false
      button.click()
      return true
    })()`))
    await waitFor('planner inline task editor', () => evaluate(main, '!!document.querySelector(".tasks-page .quickadd-input")'))
    assert.equal(await evaluate(main, '!!document.querySelector(".tasks-page .quick-capture")'), false)
    await evaluate(main, "__desk.openView('@desktop')")
    const tasks = await createPanel(main, 'tasks', { filter: 'all', quickAdd: false })
    const priorAppTheme = await evaluate(main, '__desk.getData().settings.theme')
    const priorDesktopTheme = await evaluate(main, '__desk.getData().desktop.style.theme')
    await evaluate(main, `__desk.act(d => { d.settings.theme = 'light'; d.desktop.style.theme = 'dark' })`)
    await waitFor('desktop uses own theme', () => evaluate(tasks.win, `!!document.querySelector('.dw[data-theme="dark"]')`))
    await rightClick(tasks.win, '.dw')
    assert.equal(await evaluate(actionWindow(), `(() => {
      const menu = document.querySelector('.widget-action-popover[data-theme="dark"]')
      if (!menu) return false
      const style = getComputedStyle(menu)
      return style.backgroundColor === 'rgb(24, 28, 38)' && style.color === 'rgb(243, 245, 251)' &&
        ![...menu.querySelectorAll('button')].some(button => /^copy (text|title|link)$/i.test(button.innerText.trim()))
    })()`), true)
    await choose(tasks.win, 'Switch to desktop Edit')
    await evaluate(main, `__desk.act(d => { d.settings.theme = ${JSON.stringify(priorAppTheme)}; d.desktop.style.theme = ${JSON.stringify(priorDesktopTheme)} })`)
    await waitFor('desktop Edit mode', () => evaluate(tasks.win, '!!document.querySelector(".dw.editing")'))
    assert.equal(await evaluate(tasks.win, 'document.querySelectorAll(".dw.editing .panel-resize-edge").length'), 8)
    assert.equal(await evaluate(tasks.win, '!!document.querySelector(".dw.editing .dw-move-surface")'), true)
    await rightClick(tasks.win, '.dw')
    await choose(tasks.win, 'Switch to desktop View')
    await waitFor('desktop View mode', () => evaluate(tasks.win, '!!document.querySelector(".dw:not(.editing)")'))
    // Allow Windows to finish moving Edit windows behind other apps before opening the next popup.
    await waitFor('edit menu closed', () => !actionWindow())
    await pause(350)

    await rightClick(tasks.win, '.dw')
    await choose(tasks.win, 'Add a task')
    const taskMenu = actionWindow()
    await waitFor('editable task title', () => evaluate(taskMenu, 'document.activeElement?.classList.contains("quickadd-input")'))
    await setInput(taskMenu, '.quickadd-input', 'Water plants weekly')
    await waitFor('task title before Enter', () => evaluate(taskMenu, 'document.activeElement?.value === "Water plants weekly"'))
    await evaluate(taskMenu, `setTimeout(() => document.querySelector('.quickadd-input')?.dispatchEvent(
      new KeyboardEvent('keydown', {key:'Enter', bubbles:true, cancelable:true})), 0); true`)
    await waitFor('recurring task', () => evaluate(main, 'Object.values(__desk.getData().tasks).some(t => t.title === "Water plants" && t.repeat === "weekly")'))
    await rightClick(tasks.win, '.task-title')
    assert.deepEqual(await evaluate(actionWindow(), '[...document.querySelectorAll(".widget-menu-heading")].map(el => el.innerText)'), ['Water plants', 'Tasks', 'Desktop'])
    tasks.win.setSize(200, 155)
    await waitFor('independent desktop menu', () => evaluate(actionWindow(), `(() => {
      const m = document.querySelector('.widget-action-popover')
      m.scrollTop = m.scrollHeight
      const bounds = m.getBoundingClientRect()
      return bounds.width >= 275 && (m.scrollHeight <= m.clientHeight || m.scrollTop > 0) && bounds.bottom <= innerHeight + 1 && bounds.right <= innerWidth + 1
    })()`))
    await choose(tasks.win, 'Complete')
    await waitFor('completed task', () => evaluate(main, 'Object.values(__desk.getData().tasks).some(t => t.done)'))
    console.log('Task entry in desktop View, item menu and compact scrolling passed.')

    await rightClick(tasks.win, '.task-title')
    await choose(tasks.win, 'Choose snooze date…')
    await waitFor('snooze panel', () => evaluate(tasks.win, `!!document.querySelector('.panel-repeat')`))
    await evaluate(tasks.win, `[...document.querySelectorAll('.panel-repeat button')].find(button => button.innerText.includes('Choose date or interval')).click()`)
    await waitFor('date and time fields', () => evaluate(tasks.win, `!!document.querySelector('[aria-label="Snooze date"]')`))
    await setInput(tasks.win, '[aria-label="Snooze date"]', '2038-06-14')
    await setInput(tasks.win, '[aria-label="Snooze time"]', '18:30')
    await evaluate(tasks.win, `[...document.querySelectorAll('.panel-repeat button')].find(button => button.innerText.startsWith('Snooze to')).click()`)
    await waitFor('custom date without losing recurrence', () => evaluate(main, `Object.values(__desk.getData().tasks).some(task =>
      !task.done && task.title === 'Water plants' && task.due === '2038-06-14' && task.time === '18:30' && task.repeat === 'weekly' && task.scheduledFor)`))
    console.log('Custom snooze date and time preserve the weekly series.')

    const workflow = await createPanel(main, 'meeting-brief', {})
    await waitFor('meeting workflow', () => evaluate(workflow.win, '!!document.querySelector(\'[aria-label="Add to Agenda"]\')'))
    await setInput(workflow.win, '[aria-label="Add to Agenda"]', 'Confirm handover')
    await evaluate(workflow.win, `document.querySelector('[aria-label="Add item to Agenda"]').click()`)
    await waitFor('desktop workflow data saved on its source page', () => evaluate(main, `(() => {
      const data = __desk.getData()
      const link = data.desktop.widgets.find(w => w.id === ${JSON.stringify(workflow.id)})?.config.deskLink
      return link && data.pages[link.page]?.widgets.find(w => w.id === link.id)?.config.values?.['field-1']?.[0]?.text === 'Confirm handover'
    })()`))
    await evaluate(main, `__desk.act(d => { d.desktop.widgets = d.desktop.widgets.filter(w => w.id !== ${JSON.stringify(workflow.id)}) })`)
    console.log('The shared workflow block saves content from a real desktop widget.')

    await evaluate(main, `(() => {
      __desk.act(d => {
        const id = 'native-linked-planner'
        d.pages[id] = { id, type:'doc', title:'Native linked planner', icon:'', parentId:null, children:[], blocks:[], createdAt:Date.now(), updatedAt:Date.now() }
        d.rootOrder.push(id)
        const prior = Object.values(d.tasks).find(task => task.title === 'Water plants')
        if (prior) d.tasks['native-linked-task'] = { ...prior, id:'native-linked-task', title:'Linked filter probe', due:null, done:false, doneAt:undefined }
      })
    })()`)
    await rightClick(tasks.win, '.dw')
    await choose(tasks.win, 'Switch to desktop Edit')
    await waitFor('desktop Edit before embedding', () => evaluate(tasks.win, '!!document.querySelector(".dw.editing")'))
    await rightClick(tasks.win, '.dw')
    await choose(tasks.win, 'Link panel')
    await waitFor('panel link dialog', () => evaluate(main, '!!document.querySelector(".panel-link-dialog .source-select")'))
    await evaluate(main, 'document.querySelector(".panel-link-dialog .source-select").click()')
    await waitFor('linked planner in page picker', () => evaluate(main, `(() => {
      const button = [...document.querySelectorAll('.source-popover .menu-item')].find(el => el.querySelector('.menu-label')?.textContent === 'Native linked planner')
      if (!button) return false
      button.click()
      return true
    })()`))
    await evaluate(main, `[...document.querySelectorAll('.modal-foot button')].find(button=>button.textContent==='Add linked panel').click()`)
    await evaluate(main, '__desk.openPage("native-linked-planner")')
    await waitFor('desktop action embedded in page', () => evaluate(main, `!!document.querySelector('.embedded-widget .task-title')`))
    await evaluate(main, `__desk.act(d => {
      const link = d.desktop.widgets.find(w => w.id === ${JSON.stringify(tasks.id)}).config.deskLink
      const panel = d.pages[link.page].widgets.find(w => w.id === link.id)
      panel.title = 'Renamed task panel'
      panel.config.filter = 'overdue'
    })`)
    await waitFor('linked panel follows source filter', async () =>
      await evaluate(main, 'document.querySelector(".embedded-widget .widget-head strong")?.textContent === "Renamed task panel" && !document.querySelector(".embedded-widget .task-title")') &&
      await evaluate(tasks.win, 'document.querySelector(".dw .widget-title")?.textContent === "Renamed task panel" && !document.querySelector(".dw .task-title")'))
    console.log('The desktop panel and linked inline block share their filter.')

    await evaluate(main, `document.querySelector('.sidebar-fill').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }))`)
    await evaluate(main, `[...document.querySelectorAll('.sidebar-popover [role="menuitem"]')].find(button => button.innerText.trim() === 'New folder').click()`)
    await waitFor('folder name input', () => evaluate(main, `!!document.querySelector('#folder-title')`))
    await setInput(main, '#folder-title', 'Private projects')
    await evaluate(main, `[...document.querySelectorAll('button')].find(button => button.innerText === 'Create folder').click()`)
    await waitFor('folder in the sidebar', () => evaluate(main, `[...document.querySelectorAll('.tree-row')].some(row => row.innerText.trim() === 'Private projects')`))
    await evaluate(main, `[...document.querySelectorAll('.tree-row')].find(row => row.innerText.trim() === 'Private projects').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }))`)
    const location = await waitFor('sidebar menu positioned beside its row', () => evaluate(main, `(() => {
      const menu = document.querySelector('.sidebar-context-menu')
      const row = document.querySelector('.tree-row.menu-open')
      if (!menu || !row) return false
      const bounds = menu.getBoundingClientRect()
      return bounds.x >= row.getBoundingClientRect().right - 55 && { x: Math.round(bounds.x), y: Math.round(bounds.y) }
    })()`))
    main.webContents.sendInputEvent({ type: 'mouseMove', x: location.x + 18, y: location.y + 15 })
    await waitFor('menu stays anchored while hovered', () => evaluate(main, `(() => {
      const bounds = document.querySelector('.sidebar-context-menu').getBoundingClientRect()
      return Math.abs(bounds.x - ${location.x}) < 2 && Math.abs(bounds.y - ${location.y}) < 2
    })()`))
    await evaluate(main, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)

    await evaluate(main, `(async () => {
      const row = title => [...document.querySelectorAll('.tree-row')].find(el => el.innerText.trim() === title)
      const page = row('Native linked planner')
      const folder = row('Private projects')
      const dataTransfer = new DataTransfer()
      const middle = folder.getBoundingClientRect()
      const init = { bubbles: true, cancelable: true, dataTransfer, clientY: middle.y + middle.height / 2 }
      page.dispatchEvent(new DragEvent('dragstart', init))
      folder.dispatchEvent(new DragEvent('dragover', init))
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      folder.dispatchEvent(new DragEvent('drop', init))
    })()`)
    await waitFor('page moves into the folder', () => evaluate(main, `(() => {
      const data = __desk.getData()
      const folder = data.pages[data.pages['native-linked-planner'].parentId]
      return folder?.title === 'Private projects' && folder.children.includes('native-linked-planner')
    })()`))
    const clickFolder = `[...document.querySelectorAll('.tree-row')].find(el => el.innerText.trim() === 'Private projects').click()`
    const childVisible = `[...document.querySelectorAll('.tree-row')].some(el => el.innerText.trim() === 'Native linked planner')`
    await evaluate(main, clickFolder)
    await waitFor('collapsing a folder hides its child page', () => evaluate(main, '!' + childVisible))
    await evaluate(main, clickFolder)
    await waitFor('expanding a folder shows its child page', () => evaluate(main, childVisible))

    await evaluate(main, `(() => {
      __desk.act(d => { d.pages['native-linked-planner'].blocks.push({ id: 'word-count-test', type:'p', text:'Count these words' }) })
      document.querySelector('button[aria-label="Page settings"]').click()
    })()`)
    await waitFor('word count on document', () => evaluate(main, `document.querySelector('.doc-foot')?.innerText.trim().endsWith(' words')`))
    const pageSwitch = label=>evaluate(main,`(() => {
      const label=[...document.querySelectorAll('.page-settings-inspector .page-setting-row label')].find(item=>item.textContent===${JSON.stringify(label)})
      document.getElementById(label.htmlFor).click()
    })()`)
    await pageSwitch('Show word count')
    await waitFor('word count hidden in page settings', () => evaluate(main, `!document.querySelector('.doc-foot') && __desk.getData().pages['native-linked-planner'].view?.wordCount === false`))
    await evaluate(main, `(() => {
      __desk.act(d => d.pages['native-linked-planner'].blocks.push({
        id: 'outline-columns-qa', type: 'columns', text: '', cols: [
          [{ id: 'outline-nested-qa', type: 'h2', text: 'Nested heading' }],
          [{ id: 'outline-keep-qa', type: 'p', text: 'Keep this content' }]
        ]
      }))
    })()`)
    await pageSwitch('Table of contents')
    await waitFor('outline includes headings inside columns', () => evaluate(main, '!!document.querySelector(".page-outline button[aria-label=\'Nested heading\']")'))
    await evaluate(main, `[...document.querySelectorAll('.page-settings-navigation button')].find(button=>button.textContent==='Page').click()`)
    assert.equal(await evaluate(main, `[...document.querySelectorAll('.page-settings-inspector button')].some(button=>button.textContent==='Duplicate page')`),true)
    await evaluate(main, `[...document.querySelectorAll('.page-settings-navigation button')].find(button=>button.textContent==='History & export').click()`)
    assert.equal(await evaluate(main, `[...document.querySelectorAll('.page-settings-inspector button')].some(button=>button.textContent==='Export as Markdown')`),true)
    await evaluate(main, `document.querySelector('.page-settings-navigation button').click()`)
    await capture(main,'page-settings-inspector')
    await evaluate(main, `document.querySelector('[aria-label="Close page settings"]').click()`)
    assert.equal(await evaluate(main, `document.activeElement?.getAttribute('aria-label')==='Page settings'`),true)
    await evaluate(main, 'document.querySelector(\'[data-block="outline-columns-qa"] button[aria-label="Merge column 2"]\').click()')
    await waitFor('merge keeps blocks and removes the column group', () => evaluate(main, `(() => {
      const blocks = __desk.getData().pages['native-linked-planner'].blocks
      return !blocks.some(b => b.id === 'outline-columns-qa') && ['outline-nested-qa', 'outline-keep-qa'].every(id => blocks.some(b => b.id === id))
    })()`))
    await evaluate(main, `document.querySelector('[data-block="outline-keep-qa"] .block-handle').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))`)
    await waitFor('focused action search keeps its surface and the menu stays in frame', () => evaluate(main, `(() => {
      const input = document.querySelector('.block-actions-popover input[aria-label="Search block actions"]')
      if (!input || input !== document.activeElement) return false
      const bounds = input.closest('.popover').getBoundingClientRect()
      return getComputedStyle(input).backgroundColor === 'rgba(0, 0, 0, 0)' && bounds.left >= 0 && bounds.top >= 0 &&
        bounds.right <= innerWidth && bounds.bottom <= innerHeight
    })()`))
    await evaluate(main, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    await evaluate(main, `__desk.act(d => d.pages['native-linked-planner'].blocks.push(
      { id:'selection-probe', type:'p', text:'**Select this phrase**' },
      { id:'sizing-probe', type:'panel', text:'', panelType:'note', panelConfig:{}, layoutWidth:60, panelHeight:150 }
    ))`)
    const textStart = await waitFor('formatted text ready to select', () => evaluate(main, `(() => {
      const text = document.querySelector('[data-block="selection-probe"] .rich strong')
      if (!text) return
      text.scrollIntoView({block:'center',behavior:'instant'})
      const r = text.getBoundingClientRect()
      if (!text.contains(document.elementFromPoint(r.left+1,r.top+r.height/2))) return
      return {x:r.left+1,y:r.top+r.height/2}
    })()`))
    await mouseDrag(main, textStart, {x:textStart.x+68,y:textStart.y})
    assert.match(await evaluate(main, 'getSelection().toString()'), /Select/)
    const corner = await evaluate(main, `(() => {
      const handle = document.querySelector('[data-block="sizing-probe"] .inline-panel-resize')
      handle.scrollIntoView({block:'center',behavior:'instant'})
      const r = handle.getBoundingClientRect()
      return {x:r.left+r.width/2,y:r.top+r.height/2}
    })()`)
    await mouseDrag(main, corner, {x:corner.x-42,y:corner.y+48})
    await waitFor('empty panel keeps its resized frame', () => evaluate(main, `(() => {
      const b = __desk.getData().pages['native-linked-planner'].blocks.find(b=>b.id==='sizing-probe')
      const frame = document.querySelector('[data-block="sizing-probe"] .block-main')
      return b.layoutWidth < 60 && b.panelHeight >= 196 && Math.abs(frame.offsetHeight-b.panelHeight) <= 1
    })()`))
    await evaluate(main, `__desk.act(d => { const page=d.pages['native-linked-planner']; page.blocks=page.blocks.filter(b=>!['selection-probe','sizing-probe'].includes(b.id)) })`)
    console.log('Sidebar menu anchoring, page settings, nested headings and merge columns passed.')

    await evaluate(main, `__desk.act(d => { d.pages['native-linked-planner'].blocks.push({ id: 'slash-scope-test', type: 'p', text: '' }) })`)
    await waitFor('slash test line', () => evaluate(main, `!!document.querySelector('[data-block="slash-scope-test"] textarea')`))
    await evaluate(main, `(() => {
      const input = document.querySelector('[data-block="slash-scope-test"] textarea')
      input.focus()
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, '/')
      input.setSelectionRange(1, 1)
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: '/' }))
    })()`)
    await waitFor('the slash menu offers document blocks only', () => evaluate(main, `(() => {
      const choices = [...document.querySelectorAll('.slash-menu .menu-label')].map(item => item.textContent)
      return choices.includes('Heading') && choices.includes('Table') && choices.includes('Tabs') &&
        ['Database', 'Task planner', 'Workflow templates', 'Linked view', 'Connection'].every(label => !choices.includes(label))
    })()`))
    await evaluate(main, `(() => {
      document.querySelector('[data-block="slash-scope-test"] textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      __desk.act(d => { const page = d.pages['native-linked-planner']; page.blocks = page.blocks.filter(block => block.id !== 'slash-scope-test') })
    })()`)
    await evaluate(main, `document.querySelector('.blocks-tail').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`)
    const blockBrowser = '[role="dialog"][aria-label="Insert a block"]'
    const blockSearch = blockBrowser + ' input[type="search"]'
    await waitFor('block picker search', () => evaluate(main, `(() => {
      const search = document.querySelector(${JSON.stringify(blockSearch)})
      return !!search && document.activeElement === search
    })()`))
    await waitFor('block picker contains only blocks and no panel controls', () => evaluate(main, `(() => {
      const picker = document.querySelector(${JSON.stringify(blockBrowser)})
      return ['Writing','Lists','Page layout','Links and media','Data and actions'].every(group => picker?.querySelector('.creation-group[aria-label="' + group + '"]')) &&
        !picker.querySelector('.creation-group[aria-label="Essential panels"], .catalog-secondary-heading, .catalog-pin, .catalog-tag-filters')
    })()`))
    await setInput(main, blockSearch, 'database')
    await waitFor('database search in block picker shows the empty state', () => evaluate(main, `document.querySelector(${JSON.stringify(blockBrowser + ' .catalog-empty')})?.innerText.includes('No matching blocks')`))
    await evaluate(main, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))`)
    await evaluate(main, `document.querySelector('.blocks-tail').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))`)
    await evaluate(main, `[...document.querySelectorAll('[role="menuitem"]')].find(button => button.querySelector('.menu-label')?.textContent === 'Insert a panel').click()`)
    const panelBrowser = '[role="dialog"][aria-label="Insert a panel"]'
    await waitFor('panel-only picker', () => evaluate(main, `(() => {
      const picker = document.querySelector(${JSON.stringify(panelBrowser)})
      return !!picker?.querySelector('.creation-group[aria-label="Planning"]') &&
        [...picker.querySelectorAll('.type-card strong')].some(label => label.textContent === 'Calendar') &&
        !picker.querySelector('.catalog-secondary-heading, .creation-group[aria-label="Essential panels"]')
    })()`))
    const panelSearch = panelBrowser + ' input[type="search"]'
    await setInput(main, panelSearch, 'database')
    await waitFor('new and existing databases in the panel picker', () => evaluate(main, `(() => {
      const names = [...document.querySelectorAll(${JSON.stringify(panelBrowser + ' .type-card strong')})].map(label => label.textContent)
      return names.includes('Database') && names.includes('Existing database')
    })()`))
    await evaluate(main, 'document.querySelector(\'button[aria-label="Pin Database"]\').click()')
    await waitFor('database pin can be removed', () => evaluate(main, '!!document.querySelector(\'button[aria-label="Unpin Database"][aria-pressed="true"]\')'))
    await evaluate(main, 'document.querySelector(\'button[aria-label="Unpin Database"]\').click()')
    await setInput(main, panelSearch, 'Meeting brief')
    await waitFor('workflow found by template name', () => evaluate(main, `[...document.querySelectorAll(${JSON.stringify(panelBrowser + ' .type-card strong')})].some(label => label.textContent === 'Workflow templates')`))
    await evaluate(main, `[...document.querySelectorAll(${JSON.stringify(panelBrowser + ' .type-card')})].find(button => button.querySelector('strong')?.textContent === 'Workflow templates').click()`)
    await waitFor('meeting brief inserted with its settings closed', () => evaluate(main, `
      document.querySelector('.inline-panel.wt-custom-tracker .widget-head strong')?.textContent === 'Meeting brief' &&
      !document.querySelector('.inline-panel-settings')`))
    await rightClick(main, '.wt-custom-tracker .widget-head')
    await choose(main, 'Panel settings')
    await waitFor('workflow fields in Panel settings', () => evaluate(main, `!!document.querySelector('.inline-panel-settings .workflow-settings')`))
    await evaluate(main, `[...document.querySelectorAll('.inline-panel-settings [role=tab]')].find(tab => tab.textContent === 'Layout').click()`)
    await waitFor('shared layout controls for inline panels', () => evaluate(main, `!!document.querySelector('.inline-panel-settings .panel-content-layout input[aria-label="Content scale"]')`))
    await evaluate(main, `[...document.querySelectorAll('.inline-panel-settings [role=tab]')].find(tab => tab.textContent === 'Content').click()`)
    await evaluate(main, `[...document.querySelectorAll('.workflow-settings button')].find(button => button.innerText.trim() === 'Add field').click()`)
    await setInput(main, '.workflow-settings input[aria-label="Label for field 5"]', 'Facilitator')
    await evaluate(main, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    await waitFor('edited field rendered in the block', () => evaluate(main, `[...document.querySelectorAll('.wt-custom-tracker .workflow-field')].some(field => field.innerText.trim() === 'Facilitator')`))
    console.log('A workflow block can be found, inserted, and customized in the page editor.')


    const timer = await createPanel(main, 'timer', { minutes: 5, endsAt: Date.now() + 60000 })
    await rightClick(timer.win, '.dw')
    await choose(timer.win, 'Switch to desktop View')
    await waitFor('timer in desktop View', () => evaluate(timer.win, '!!document.querySelector(".dw:not(.editing)")'))
    await rightClick(timer.win, '.dw')
    await choose(timer.win, 'Reset timer')
    await waitFor('reset timer', () => evaluate(main, '__desk.getData().desktop.widgets.find(w => w.id === ' + JSON.stringify(timer.id) + ').config.endsAt === null'))
    console.log('Timer reset in desktop View passed.')
    for (const choice of ['stopwatch','timer']) {
      await rightClick(timer.win,'.dw')
      await choose(timer.win,'Panel view')
      await evaluate(actionWindow(),`setTimeout(() => {
        const view = document.querySelector('select[aria-label="Panel view"]')
        view.value = ${JSON.stringify(choice)}
        view.dispatchEvent(new Event('change', { bubbles: true }))
      },0);true`)
      await waitFor('panel view ' + choice,()=>evaluate(timer.win,'!!document.querySelector(".dw.wt-' + choice + '")'))
    }
    assert.equal(await evaluate(main,'__desk.getData().desktop.widgets.find(w => w.id === ' + JSON.stringify(timer.id) + ').config.endsAt'),null)
    console.log('Switching panel views retains the existing timer state.')
    const probe=await evaluate(main,'__desk.addDesktopWidget("note",{title:"Size probe",x:52,y:70,w:72,h:44})')
    await waitFor('actual bounds before restart',async()=>{
      const b=await evaluate(main,'__desk.api.desk.bounds('+JSON.stringify(probe)+')')
      return b&&Object.keys(expected).every(k=>b[k]===expected[k])
    })
    await evaluate(main, `(async () => {
      __desk.act(d => { d.desktop.spaces.find(s => s.id === d.desktop.active).name = 'QA backup workspace' })
      await __desk.api.save(__desk.getData())
      return __desk.api.createBackup()
    })()`)
    await evaluate(main, '__desk.openView("@settings")')
    await waitFor('manual backup listed', () => evaluate(main, `(() => {
      const group = [...document.querySelectorAll('.preferences-group')].find(el => el.querySelector('summary')?.textContent.trim().startsWith('Backups'))
      if (!group) return false
      if (!group.open) group.querySelector('summary').click()
      const row = [...group.querySelectorAll('.backup-list .trash-row')].find(el => el.innerText.includes('manual'))
      if (!row) return false
      row.querySelector('button').click()
      return true
    })()`))
    await waitFor('workspace and counts shown in backup preview', () => evaluate(main, `(() => {
      const dialog = document.querySelector('[aria-label="Preview backup"]')
      return dialog && dialog.innerText.includes('QA backup workspace') &&
        dialog.innerText.includes('3 panels') && dialog.innerText.includes('Database rows')
    })()`))
    await evaluate(main, `[...document.querySelectorAll('[aria-label="Preview backup"] button')].find(b => b.innerText === 'Cancel').click()`)
    assert.equal(await evaluate(main, '__desk.getData().desktop.widgets.length'), 3)
    console.log('Backup preview displays workspace names and item counts and cancels safely.')

    await evaluate(main, '__desk.openView("@habits")')
    await waitFor('empty habit workspace with creation action', () => evaluate(main, `(() => {
      const add = [...document.querySelectorAll('.habits-page button')].find(button => button.innerText.trim() === 'New habit')
      if (!add) return false
      add.click()
      return true
    })()`))
    await waitFor('habit name field', () => evaluate(main, '!!document.querySelector("#habit-name")'))
    await setInput(main, '#habit-name', 'Practise the piano')
    await evaluate(main, `[...document.querySelectorAll('.modal button')].find(button => button.innerText.trim() === 'Add habit').click()`)
    await waitFor('habit and tracker created together', () => evaluate(main, `(() => {
      const data = __desk.getData()
      const habit = Object.values(data.habits).find(habit => habit.name === 'Practise the piano')
      return habit && data.pages[habit.pageId]?.type === 'habits' && document.querySelector('.habits-page').innerText.includes(habit.name)
    })()`))
    await evaluate(main,'__desk.openView("@time")')
    await waitFor('time marks rendered in app',()=>evaluate(main,'!!document.querySelector(".time-page .pk-tl-mark-grid")'))
    console.log('The app can create its first habit and render time left.')

    await evaluate(main, `(() => {
      __desk.act(d => { d.pages['native-linked-planner'].blocks.push({ id: 'block-keyboard-test', type: 'todo', text: 'Check with keyboard' }) })
      __desk.openPage('native-linked-planner')
    })()`)
    const blockInput = '[data-block="block-keyboard-test"] textarea'
    await waitFor('editable checklist block', () => evaluate(main, `!!document.querySelector(${JSON.stringify(blockInput)})`))
    const beforeBlocks = await evaluate(main, '__desk.getData().pages["native-linked-planner"].blocks.length')
    const blockKey = change => evaluate(main, `document.querySelector(${JSON.stringify(blockInput)}).dispatchEvent(new KeyboardEvent("keydown", ${JSON.stringify({
      key: 'Enter', bubbles: true, cancelable: true, ...change
    })}))`)
    await blockKey({ ctrlKey: true })
    assert.equal(await evaluate(main, '__desk.getData().pages["native-linked-planner"].blocks.find(b => b.id === "block-keyboard-test").checked'), true)
    assert.equal(await evaluate(main, '__desk.getData().pages["native-linked-planner"].blocks.length'), beforeBlocks)
    await blockKey({ altKey: true })
    await waitFor('block browser from keyboard', () => evaluate(main, '!!document.querySelector(\'[aria-label="Insert a block"] input[type=search]\')'))
    await evaluate(main, 'document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))')
    assert.equal(await evaluate(main, '__desk.getData().pages["native-linked-planner"].blocks.length'), beforeBlocks)
    await blockKey({ altKey: true })
    await evaluate(main, '[...document.querySelectorAll(\'[aria-label="Insert a block"] .type-card\')].find(b => b.querySelector("strong")?.textContent === "Heading").click()')
    assert.equal(await evaluate(main, '!!document.querySelector(\'[aria-label="Insert a block"] .catalog-pin\')'), false)
    await evaluate(main, '[...document.querySelectorAll(\'[aria-label="Insert a block"] .type-card\')].find(b => b.querySelector("strong")?.textContent === "Heading 2").click()')
    assert.equal(await evaluate(main, `(() => {
      const blocks = __desk.getData().pages['native-linked-planner'].blocks
      return blocks[blocks.findIndex(b => b.id === 'block-keyboard-test') + 1].type
    })()`), 'h2')
    await evaluate(main, '__desk.undo()')
    assert.equal(await evaluate(main, '__desk.getData().pages["native-linked-planner"].blocks.length'), beforeBlocks)
    console.log('To-do keyboard controls, block variants, cancellation and single-step undo passed.')

    await evaluate(main, '__desk.openView("@desktop")')
    await waitFor('desktop workspace creation', () => evaluate(main, '!!document.querySelector(\'button[aria-label="New desktop workspace"]\')'))
    await evaluate(main, 'document.querySelector(\'button[aria-label="New desktop workspace"]\').click()')
    await setInput(main, '[aria-label="New desktop workspace"] input', 'QA copied layout')
    await evaluate(main, `(() => {
      const select = document.querySelector('[aria-label="New desktop workspace"] select')
      select.value = 'copy:' + __desk.getData().desktop.active
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
    await evaluate(main, 'document.querySelector(\'[aria-label="New desktop workspace"] button.btn-primary\').click()')
    await waitFor('copied desktop panels', () => evaluate(main, '(() => { const d = __desk.getData().desktop; return d.spaces.find(s => s.id === d.active).name === "QA copied layout" && d.widgets.some(w => w.space === d.active && w.title === "Size probe") })()'))
    await evaluate(main, 'document.querySelector(\'.space-chip[title="Switch app workspace"]\').click()')
    await evaluate(main, '[...document.querySelectorAll(".space-menu button")].find(b => b.innerText === "New app workspace").click()')
    await setInput(main, '[aria-label="New app workspace"] input', 'QA app workspace')
    await evaluate(main, 'document.querySelector(\'[aria-label="New app workspace"] button.btn-primary\').click()')
    await waitFor('separate app workspace layouts', () => evaluate(main, 'document.querySelector(".space-name").innerText === "QA app workspace" && document.querySelectorAll(".space-tab:not(.add)").length === 1'))
    await evaluate(main, 'document.querySelector(".space-chip").click()')
    await evaluate(main, '[...document.querySelectorAll(".space-item")].find(b => b.innerText.trim() === "Main").click()')
    await waitFor('last desktop layout restored', () => evaluate(main, 'document.querySelector(".space-tab.active").innerText.includes("QA copied layout")'))
    await evaluate(main, '[...document.querySelectorAll(".space-tab:not(.add)")].find(b => b.innerText.includes("QA backup workspace")).click()')
    await waitFor('desktop switching stays on Desktop', () => evaluate(main, '!!document.querySelector(".page-desktop") && document.querySelector(".space-tab.active").innerText.includes("QA backup workspace")'))
    console.log('App workspace creation and desktop layout copying passed.')

    await evaluate(main, '[...document.querySelectorAll(".space-tab:not(.add)")].find(b => b.innerText.includes("QA copied layout")).click()')
    await evaluate(main, `document.querySelector('.space-tab.active').dispatchEvent(new MouseEvent('contextmenu',{button:2,bubbles:true,cancelable:true,clientX:350,clientY:160}))`)
    await waitFor('workspace context menu',()=>evaluate(main,`[...document.querySelectorAll('.popover button')].some(b=>b.innerText.trim()==='Delete desktop workspace')`))
    await evaluate(main, '[...document.querySelectorAll(".popover button")].find(b => b.innerText.trim() === "Delete desktop workspace").click()')
    await evaluate(main, 'document.querySelector(\'[aria-label="Delete desktop workspace?"] .btn-danger\').click()')
    await waitFor('desktop layout removed and original kept', () => evaluate(main, '!__desk.getData().desktop.spaces.some(s => s.name === "QA copied layout") && !!__desk.getData().pages["native-linked-planner"]'))
    await evaluate(main, '__desk.undo(); document.querySelector(".space-chip").click()')
    await evaluate(main, '[...document.querySelectorAll(".space-item")].find(b => b.innerText.trim() === "QA app workspace").click()')
    await evaluate(main, 'document.querySelector(".space-chip").click()')
    await evaluate(main, '[...document.querySelectorAll(".space-menu button")].find(b => b.innerText.trim() === "Delete app workspace").click()')
    await evaluate(main, 'document.querySelector(\'[aria-label="Delete app workspace?"] .btn-danger\').click()')
    await waitFor('app workspace removed and pages kept', () => evaluate(main, '__desk.getData().desktop.workspaces.length === 1 && !!__desk.getData().pages["native-linked-planner"]'))
    await evaluate(main, '__desk.undo()')
    await evaluate(main, 'document.querySelector(".space-chip").click()')
    await evaluate(main, '[...document.querySelectorAll(".space-item")].find(b => b.innerText.trim() === "Main").click()')
    await evaluate(main, '[...document.querySelectorAll(".space-tab:not(.add)")].find(b => b.innerText.includes("QA backup workspace")).click()')
    console.log('Confirmed deletion and undo worked for both workspace kinds.')

    await setSelect(main, '[aria-label="Desktop mode"]', 'edit')
    await evaluate(main, `[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Add panel').click()`)
    await waitFor('desktop catalog opened', () => evaluate(main, '!!document.querySelector(".add-panel-cats")'))
    await evaluate(main, `[...document.querySelectorAll('.add-panel-cats button')].find(b=>b.textContent.includes('Utilities')).click()`)
    assert.equal(await evaluate(main, '!!document.querySelector(".add-panel .desk-preview, .add-panel .widget-pick.active")'), false)
    await evaluate(main, `document.querySelector('.add-panel-cats button').click()`)
    await setInput(main,'.add-panel-search input','countdown')
    await waitFor('desktop panel search result',()=>evaluate(main,`!!document.querySelector('.add-panel-list .widget-pick')`))
    await evaluate(main, `document.querySelector('.add-panel-list .widget-pick').click();`)
    await waitFor('desktop panel setup',()=>evaluate(main,`!!document.querySelector('.add-panel .panel-settings-tabs')`))
    await evaluate(main, `[...document.querySelectorAll('.add-panel .panel-settings-tabs button')].find(b=>b.textContent==='Layout').click()`)
    const desktopWidth = '.add-panel-dimensions label:has(>input):first-of-type input'
    await evaluate(main, `(() => {
      const field = document.querySelector(${JSON.stringify(desktopWidth)})
      field.value = '257'
      // React listens to focusout. Sending it directly works with the hidden test window.
      field.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })()`)
    await waitFor('custom desktop width in preview',()=>evaluate(main,`document.querySelector('.add-panel-preview-title').textContent.includes('257 ×')`))
    await capture(main,'desktop-panel-size-setup')
    const beforeAdd = await evaluate(main, '__desk.getData().desktop.widgets.map(w=>w.id)')
    await evaluate(main, `[...document.querySelectorAll('.add-panel-go button')].find(b=>b.textContent==='Add and keep open').click()`)
    const addedId = await waitFor('panel added at its chosen desktop size',()=>evaluate(main,`__desk.getData().desktop.widgets.find(w=>!${JSON.stringify(beforeAdd)}.includes(w.id) && w.w===257)?.id`))
    assert.equal(await evaluate(main, `!!document.querySelector('.add-panel')`),true)
    await evaluate(main,`__desk.act(d=>{d.desktop.widgets=d.desktop.widgets.filter(w=>w.id!==${JSON.stringify(addedId)})})`)
    await evaluate(main, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`)
    await evaluate(main, `document.querySelector('.desk-entry:not(.open) .desk-item')?.click()`)
    await waitFor('desktop preview', () => evaluate(main, '!!document.querySelector(".desk-entry.open .desk-preview-frame")'))
    await evaluate(main, `Object.assign(document.querySelector('.desk-entry.open .resize-preview-box').style,{width:'170px',height:'130px'})`)
    await waitFor('resized desktop preview uses the new dimensions', () => evaluate(main, `(() => {
      const preview = document.querySelector('.desk-entry.open .resize-preview-box')
      const card = preview?.querySelector('.dw.preview')?.getBoundingClientRect()
      return card && Math.abs(card.width-170)<3 && Math.abs(card.height-130)<3
    })()`))
    const gridPicker = '.desktop-grid-toolbar select'
    await waitFor('Windows grid settings', () => evaluate(main, `!!document.querySelector('${gridPicker}')`))
    await evaluate(main, `[...document.querySelectorAll('.desk-toolbar button[aria-expanded="false"]')].find(button=>button.textContent==='Desktop grid')?.click()`)
    await setSelect(main, gridPicker, 'edit')
    const overlays = await waitFor('Windows grid on every monitor', () => {
      const windows = desktopGrids()
      return windows.length === screen.getAllDisplays().length ? windows : null
    })
    for (const grid of overlays) {
      assert.deepEqual(grid.getBounds(), screen.getDisplayMatching(grid.getBounds()).workArea)
      assert.equal(grid.isAlwaysOnTop(), false)
      assert.equal(grid.isFocusable(), false)
    }
    const beforeOffset = await evaluate(overlays[0], 'document.body.style.backgroundPosition')
    await evaluate(main, '[...document.querySelectorAll(".desktop-grid-toolbar button")].find(b => b.innerText.trim() === "Move grid").click()')
    await evaluate(main, 'document.querySelector(".map-grid-drag").dispatchEvent(new KeyboardEvent("keydown", {key:"ArrowRight",bubbles:true,cancelable:true}))')
    await waitFor('real grid moved with map control', async () => (await evaluate(overlays[0], 'document.body.style.backgroundPosition')) !== beforeOffset)
    await setSelect(main, '[aria-label="Desktop mode"]', 'view')
    await waitFor('edit-only grid hidden in View', () => desktopGrids().length === 0)
    await setSelect(main, '[aria-label="Desktop mode"]', 'edit')
    await setSelect(main, gridPicker, 'always')
    await setSelect(main, '[aria-label="Desktop mode"]', 'view')
    await waitFor('always-visible grid retained in View', () => desktopGrids().length === screen.getAllDisplays().length)
    await setSelect(main, '[aria-label="Desktop mode"]', 'edit')
    await setSelect(main, gridPicker, 'off')
    await setSelect(main, '[aria-label="Desktop mode"]', 'view')
    await waitFor('Windows grid removed when off', () => desktopGrids().length === 0)
    console.log('Windows grid follows monitors, its origin and Edit / View visibility.')

    const originalSpace = await evaluate(main, '__desk.getData().desktop.active')
    await evaluate(main, '__desk.addSpace("Stack QA"); __desk.openView("@desktop")')
    await setSelect(main, '[aria-label="Desktop mode"]', 'edit')
    const [anchor, moving] = await evaluate(main, `(async () => {
      const display = (await __desk.api.displays()).find(d => d.primary).workArea
      const setup = { w: 160, h: 100, y: display.y + 90 }
      return [
        await __desk.addDesktopWidget('text', { ...setup, title: 'Stack anchor', x: display.x + 80, config: { text: 'Anchor' } }),
        await __desk.addDesktopWidget('note', { ...setup, title: 'Stack member', x: display.x + 320,
          config: { text: Array.from({ length: 40 }, (_, i) => 'Line ' + (i + 1)).join('\\n') } })
      ]
    })()`)
    await waitFor('both stack panels on map', () => evaluate(main, 'document.querySelectorAll(".map-widget").length === 2'))
    await evaluate(main, `(() => {
      const source = document.querySelector('.map-widget[aria-label="Stack member"]')
      const target = document.querySelector('.map-widget[aria-label="Stack anchor"]')
      const event = (type, element) => {
        const box = element.getBoundingClientRect()
        source.dispatchEvent(new PointerEvent(type, { button: 0, pointerId: 42, pointerType: 'mouse', isPrimary: true, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2, bubbles: true, cancelable: true }))
      }
      event('pointerdown', source); event('pointermove', target); event('pointerup', target)
    })()`)
    const isStacked = `(() => {
      const [a, b] = [${JSON.stringify(anchor)}, ${JSON.stringify(moving)}].map(id => __desk.getData().desktop.widgets.find(w => w.id === id))
      return a.config.stackId && a.config.stackId === b.config.stackId && a.x === b.x && a.y === b.y
    })()`
    await waitFor('drop stacks two panels', () => evaluate(main, isStacked))
    await evaluate(main, `__desk.act(d => {
      for (const w of d.desktop.widgets) if (w.id === ${JSON.stringify(anchor)} || w.id === ${JSON.stringify(moving)}) w.x = -30000
    })`)
    await evaluate(main, `document.querySelector('.desk-list button[aria-label="Reset position of Stack anchor"]').click()`)
    await waitFor('reset brings the stack onscreen as a unit', () => evaluate(main, `(async () => {
      const panel = __desk.getData().desktop.widgets.find(w => w.id === ${JSON.stringify(anchor)})
      const area = (await __desk.api.displays()).find(d => d.primary).workArea
      return ${isStacked} && panel.x >= area.x && panel.x + panel.w <= area.x + area.width && panel.y >= area.y
    })()`))
    console.log('Dragging panels into stacks and resetting stack position passed.')
    const visibleWindow = title => BrowserWindow.getAllWindows().find(win => win.getTitle() === title && win.isVisible())
    await setSelect(main, '[aria-label="Desktop mode"]', 'view')
    const anchorWindow = await waitFor('front stack panel in View', () => visibleWindow('Stack anchor'))
    await wheel(anchorWindow, '.w-text', 120)
    const memberWindow = await waitFor('wheel over the heading switches to the note', () => visibleWindow('Stack member'))
    assert.equal(memberWindow.id, anchorWindow.id, 'Switching a stack reuses its desktop window')
    assert.ok(await evaluate(main, '__desk.api.desk.bounds(' + JSON.stringify(moving) + ')'))
    assert.equal(await evaluate(main, '__desk.api.desk.bounds(' + JSON.stringify(anchor) + ')'), null)
    await pause(350)
    await wheel(memberWindow, '.w-note', 120)
    await waitFor('wheel inside the note scrolls content', () => evaluate(memberWindow, 'document.querySelector(".w-note").scrollTop > 0'))
    await wheel(memberWindow, '.dw-stack-rail button[aria-current]', -120)
    await waitFor('wheel over the switcher returns to the heading', () => visibleWindow('Stack anchor'))
    await setSelect(main, '[aria-label="Desktop mode"]', 'edit')
    console.log('Stack wheel navigation and note scrolling passed in desktop View.')
    const monitorNumber = await evaluate(main, '(async () => (await __desk.api.displays()).findIndex(display => display.primary) + 1)()')
    const monitorToggle = action => evaluate(main, `document.querySelector(${JSON.stringify(`.monitor-list button[aria-label="${action} panels on Display ${monitorNumber}"]`)}).click()`)
    await waitFor('stack is on the monitor', () => BrowserWindow.getAllWindows().some(win => win.getTitle() === 'Stack anchor' && win.isVisible())).catch(async error => {
      console.error('Native windows:', BrowserWindow.getAllWindows().map(win => [win.getTitle(), win.isVisible()]))
      console.error('Desktop state:', await evaluate(main, `(() => {
        const d = __desk.getData().desktop
        return { enabled: d.enabled, active: d.active, panels: d.widgets.filter(w => w.space === d.active).map(w => ({ id: w.id, title: w.title, config: w.config })) }
      })()`))
      throw error
    })
    await monitorToggle('Hide')
    await waitFor('monitor mask closes the panel window', () => !BrowserWindow.getAllWindows().some(win => win.getTitle() === 'Stack anchor'))
    await monitorToggle('Show')
    await waitFor('unmasked monitor restores the panel window', () => BrowserWindow.getAllWindows().some(win => win.getTitle() === 'Stack anchor' && win.isVisible()))
    await evaluate(main, `(() => {
      __desk.act(d => { d.desktop.style.material = 'blur' })
      document.querySelector('#desktop-wallpaper-refresh[role="switch"]').click()
    })()`)
    assert.equal(await evaluate(main, '__desk.getData().desktop.animatedWallpaper'), true)
    const wallpaper = await evaluate(main, '__desk.api.desk.backdrop()')
    for (const display of wallpaper?.displays ?? []) {
      const { width, height } = nativeImage.createFromDataURL(display.url).getSize()
      assert.ok(width > 0 && height > 0 && Math.max(width, height) <= 480)
    }
    await evaluate(main, '__desk.switchSpace(' + JSON.stringify(originalSpace) + ')')
    console.log('Display visibility closes and restores the native panel window.')

    const settingsPanel = '[role="dialog"].panel-settings'
    const dashboardSettings = await evaluate(main, `(() => {
      const pageId = 'panel-catalog-qa', widgetId = 'panel-catalog-instance', title = 'Panel settings probe'
      __desk.act(d => {
        d.pages[pageId] = { id:pageId, type:'dashboard', parentId:null, title:'Panel catalog QA',
          icon:'', children:[], blocks:[], createdAt:1, updatedAt:1,
          widgets:[{ id:widgetId, type:'note', title, config:{text:'Original note'}, x:0,y:0,w:4,h:3 }] }
        d.rootOrder.push(pageId)
      })
      __desk.openPage(pageId)
      return { pageId, widgetId, title }
    })()`)
    const { pageId, widgetId, title } = dashboardSettings
    const changeText = (selector, value) => evaluate(main, `(() => {
      const input = document.querySelector(${JSON.stringify(selector)})
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, ${JSON.stringify(value)})
      input.dispatchEvent(new InputEvent('input', { bubbles:true }))
    })()`)
    const selectTab = (container, name) => evaluate(main, `[...document.querySelectorAll(${JSON.stringify(container + ' .panel-settings-tabs [role=tab]')})].find(tab => tab.textContent === ${JSON.stringify(name)}).click()`)
    const openGroup = (container, name) => evaluate(main, `[...document.querySelectorAll(${JSON.stringify(container + ' details > summary')})].find(summary => summary.textContent.trim() === ${JSON.stringify(name)}).click()`)
    await waitFor('dashboard panel ready', () => evaluate(main, '!!document.querySelector(".dash.editing .wt-note")'))
    const openGallery = () => evaluate(main, `[...document.querySelectorAll('.dash-toolbar button')].find(b=>b.textContent==='Add panel').click()`)
    await openGallery()
    await setInput(main,'.widget-gallery-search input','countdown')
    await waitFor('direct deadline search result', () => evaluate(main, "document.querySelector('.widget-gallery .strong')?.textContent === 'Deadline'"))
    await evaluate(main, `document.querySelector('.widget-gallery .widget-pick').click()`)
    await waitFor('deadline setup before insertion', () => evaluate(main, `!!document.querySelector('.panel-settings .modal-foot .btn-primary') && __desk.getData().pages['panel-catalog-qa'].widgets.length===1`))
    await evaluate(main, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`)
    await waitFor('cancelled setup leaves dashboard untouched', () => evaluate(main, `!document.querySelector('.panel-settings') && __desk.getData().pages['panel-catalog-qa'].widgets.length===1`))
    await openGallery()
    await setInput(main,'.widget-gallery-search input','countdown')
    await waitFor('deadline result for sized panel', () => evaluate(main, "document.querySelector('.widget-gallery .strong')?.textContent === 'Deadline'"))
    await evaluate(main, `document.querySelector('.widget-gallery .widget-pick').click()`)
    await selectTab('.panel-settings','Layout')
    const widthField = '.panel-settings [aria-label="Width in columns"]'
    await evaluate(main, `document.querySelector(${JSON.stringify(widthField)}).focus()`)
    await setInput(main,widthField,'7')
    await evaluate(main, `document.querySelector(${JSON.stringify(widthField)}).blur()`)
    await evaluate(main, `document.querySelector('.panel-settings .modal-foot .btn-primary').click()`)
    await waitFor('panel added at its chosen width', () => evaluate(main, `__desk.getData().pages['panel-catalog-qa'].widgets[1]?.w === 7`))
    await evaluate(main, `__desk.undo(); __desk.act(d=>{d.pages['panel-catalog-qa'].widgets[0].y=5})`)
    await evaluate(main, `document.querySelector('.dashboard-layout-options').open=true; [...document.querySelectorAll('.dashboard-layout-options button')].find(b=>b.textContent==='Close gaps').click()`)
    await waitFor('dashboard gaps closed', () => evaluate(main, `__desk.getData().pages['panel-catalog-qa'].widgets[0].y===0`))
    await evaluate(main, `__desk.undo()`)
    assert.equal(await evaluate(main, `__desk.getData().pages['panel-catalog-qa'].widgets[0].y`),5)
    await evaluate(main, `__desk.act(d=>{d.pages['panel-catalog-qa'].widgets[0].y=0}); document.querySelector('.dashboard-layout-options').open=false`)
    console.log('Dashboard panel creation sizing and undoable gap closing passed.')
    const frameSelector = '.dash-grid > .wt-note'
    await evaluate(main, `(() => {
      const frame=document.querySelector('${frameSelector}')
      frame.focus()
      for (const shiftKey of [false,true]) frame.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',shiftKey,bubbles:true,cancelable:true}))
    })()`)
    await waitFor('keyboard move and resize', () => evaluate(main, `(() => {
      const w=__desk.getData().pages['panel-catalog-qa'].widgets[0]
      return w.x===1 && w.w===5
    })()`))
    const edge = await evaluate(main, `(() => {
      const frame=document.querySelector('${frameSelector}'), edge=frame.querySelector('[data-edge=w]')
      frame.scrollIntoView({block:'center'})
      const r=edge.getBoundingClientRect(), g=frame.parentElement
      return {x:r.left+r.width/2,y:r.top+r.height/2,step:(g.clientWidth+parseFloat(getComputedStyle(g).columnGap))/12}
    })()`)
    await mouseDrag(main,{x:edge.x,y:edge.y},{x:edge.x+edge.step,y:edge.y})
    await waitFor('left border keeps the right edge anchored', () => evaluate(main, `(() => {
      const w=__desk.getData().pages['panel-catalog-qa'].widgets[0]
      return w.x===2 && w.w===4 && w.h===3 && w.y===0
    })()`))
    await evaluate(main, `__desk.act(d=>{
      const p=d.pages['panel-catalog-qa']
      d.pages['list-source-qa']={...p,id:'list-source-qa',type:'list',title:'Replacement QA list',widgets:[],entries:[]}
      p.widgets.push({id:'recovery-qa',type:'list',config:{pageId:'missing-list-qa'},x:0,y:3,w:5,h:3})
    })`)
    await waitFor('missing list offers an existing source', () => evaluate(main, `!!document.querySelector('.wt-list [aria-label="Choose an existing source"]')`))
    await evaluate(main, `document.querySelector('.wt-list [aria-label="Choose an existing source"]').click()`)
    await evaluate(main, `[...document.querySelectorAll('.source-popover button')].find(b=>b.textContent.includes('Replacement QA list')).click()`)
    await waitFor('list reconnected in place', () => evaluate(main, `__desk.getData().pages['panel-catalog-qa'].widgets[1].config.pageId==='list-source-qa' && !!document.querySelector('.wt-list .custom-list')`))
    await evaluate(main, `__desk.act(d=>{d.pages['list-source-qa'].entries=['Morning walk','Evening reading'].map((name,i)=>({id:'qa-entry-'+i,name,target:1,done:0,unit:''}))})`)
    await evaluate(main, `document.querySelector('.wt-list .list-toolbar [aria-label="Filters"]').click()`)
    await setInput(main,'.wt-list [aria-label="Search entries"]','Morning')
    await evaluate(main, `[...document.querySelectorAll('.wt-list .list-views button')].find(b=>b.textContent==='Save as new view').click()`)
    await setInput(main,'.wt-list [aria-label="View name"]','Morning routine')
    await evaluate(main, `document.querySelector('.wt-list .list-view-name [type=submit]').click()`)
    await waitFor('list view saved and filtered',()=>evaluate(main,`__desk.getData().pages['list-source-qa'].view.collection.views[0]?.name==='Morning routine' && document.querySelectorAll('.wt-list .list-entry').length===1`))
    await evaluate(main, `document.querySelector('.wt-list [aria-label="List view options"]').click()`)
    await evaluate(main, `[...document.querySelectorAll('.popover .menu-item')].find(b=>b.textContent.trim()==='Set as default view').click()`)
    const linkedList = await createPanel(main,'list',{pageId:'list-source-qa'})
    await waitFor('desktop linked list starts on the default saved view',()=>evaluate(linkedList.win,`document.querySelector('.list-entry-title')?.textContent==='Morning walk' && document.querySelectorAll('.list-entry').length===1`))
    assert.equal(await evaluate(linkedList.win,`document.querySelector('.list-entry-title').getBoundingClientRect().bottom < innerHeight && !document.querySelector('[aria-label="List item"]')`),true)
    await capture(main,'dashboard-saved-list-view')
    await capture(linkedList.win,'desktop-saved-list-view')
    await evaluate(linkedList.win, `document.querySelector('[aria-label="List view"]').click()`)
    await evaluate(linkedList.win, `[...document.querySelectorAll('.source-popover .menu-item')].find(b=>b.textContent.trim()==='All entries').click()`)
    await waitFor('switching the desktop view leaves the app filtered',async()=>await evaluate(linkedList.win,`document.querySelectorAll('.list-entry').length===2`) && await evaluate(main,`document.querySelectorAll('.wt-list .list-entry').length===1`))
    await evaluate(linkedList.win, `document.querySelector('[aria-label="Add item"]').click()`)
    await waitFor('compact add form only shows when requested',()=>evaluate(linkedList.win,`!!document.querySelector('[aria-label="List item"]')`))
    await evaluate(main, `__desk.act(d=>{d.desktop.widgets=d.desktop.widgets.filter(w=>w.id!==${JSON.stringify(linkedList.id)})})`)
    console.log('Saved list views, default selection and independent app and desktop switching passed.')
    await evaluate(main, `__desk.act(d=>{ d.pages['panel-catalog-qa'].widgets.pop() })`)
    await evaluate(main, `window.dispatchEvent(new CustomEvent('desk:panel-settings', { detail:${JSON.stringify(widgetId)} }))`)
    const noteText = settingsPanel + ' .field-body textarea'
    await waitFor('note settings use the full row and advanced settings are closed', () => evaluate(main, `(() => {
      const input = document.querySelector(${JSON.stringify(noteText)})
      return input && input.getBoundingClientRect().width >= input.parentElement.getBoundingClientRect().width - 1 &&
        input.getBoundingClientRect().height >= 92 &&
        ![...document.querySelectorAll('.panel-settings details[open] > summary')].some(summary => summary.textContent.includes('Advanced options'))
    })()`))
    const editorBounds = main.getBounds()
    main.setSize(740, editorBounds.height)
    await waitFor('narrow panel settings keep the textarea and tabs in view', () => evaluate(main, `(() => {
      const input = document.querySelector(${JSON.stringify(noteText)})
      const tabs = document.querySelector('.panel-settings-tabs')
      if (innerWidth > 740 || !input || !tabs) return false
      const field = input.getBoundingClientRect()
      const navigation = tabs.getBoundingClientRect()
      return field.width >= input.parentElement.clientWidth - 1 && field.right <= innerWidth &&
        navigation.left >= 0 && navigation.right <= innerWidth
    })()`))
    main.setBounds(editorBounds)
    await changeText(noteText, 'Edited in app')
    await evaluate(main, `document.querySelector('.panel-settings-tabs [aria-selected=true]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))`)
    await waitFor('arrow key selects Layout', () => evaluate(main, `document.querySelector('.panel-settings-tabs [aria-selected=true]')?.textContent === 'Layout'`))
    await evaluate(main, `document.querySelector('.panel-settings .setting-finder').click()`)
    await setInput(main, '.setting-results input', 'inner padding')
    await evaluate(main, `document.querySelector('.setting-results button').click()`)
    await waitFor('finder opens nested controls', () => evaluate(main, `document.activeElement.getAttribute('aria-label') === 'Inner padding'`))
    const padding = '.panel-settings input[aria-label="Inner padding value"]'
    await evaluate(main, `document.querySelector(${JSON.stringify(padding)}).focus()`)
    await setInput(main, padding, '88')
    await waitFor('numeric padding draft', () => evaluate(main, `document.querySelector(${JSON.stringify(padding)}).parentElement.querySelector('span')?.textContent === 'px'`))
    await evaluate(main, `document.querySelector(${JSON.stringify(padding)}).dispatchEvent(new FocusEvent('focusout',{bubbles:true}))`)
    await waitFor('numeric padding clamps to slider maximum', () => evaluate(main, `document.querySelector('.panel-settings input[aria-label="Inner padding"]').value === '36'`))
    await evaluate(main, `document.querySelector('.panel-settings [aria-label="Reset inner padding"]').click()`)
    await waitFor('reset returns padding to automatic', () => evaluate(main, `document.querySelector(${JSON.stringify(padding)}).value === ''`))
    await changeText(settingsPanel + ' .panel-content-layout textarea', 'Shared caption')
    await selectTab(settingsPanel, 'Appearance')
    await evaluate(main, `document.querySelector('.panel-settings .panel-color-trigger').click()`)
    await setInput(main, '.panel-color-popover input:not([type="color"])', '#abc')
    await evaluate(main, `document.querySelector('.panel-color-popover button[type=submit]').click()`)
    await waitFor('hex expands and renders as the panel color', () => evaluate(main, `document.querySelector('.dash .wt-note').style.getPropertyValue('--w-tint') === '#aabbcc'`))
    await evaluate(main, `[...document.querySelectorAll('.panel-settings .modal-foot button')].find(button => button.textContent === 'Link to desktop').click()`)
    const linkedWindow = await waitFor('desktop mirror inherits app color and caption', async () => {
      const win = visibleWindow(title)
      return win && await evaluate(win, `document.querySelector('.dw').style.getPropertyValue('--w-tint') === '#aabbcc' &&
        document.querySelector('.panel-caption')?.innerText === 'Shared caption'`) ? win : null
    })
    await evaluate(main, `__desk.openView('@desktop')`)
    await waitFor('desktop page open', () => evaluate(main, '!!document.querySelector(".page-desktop")'))
    await evaluate(main, `[...document.querySelectorAll('.page-desktop .page-header button')].find(button => button.textContent === 'Customize').click()`)
    await evaluate(main, `[...document.querySelectorAll('.desktop-customizer-list button')].find(button => button.textContent.trim() === ${JSON.stringify(title)}).click()`)
    const inspector = '.desktop-customizer-main .desk-inspector-fields'
    await changeText(inspector + ' .field-body textarea', 'Edited on desktop')
    await waitFor('desktop content change updates both the app and native mirror', async () =>
      await evaluate(main, `__desk.getData().pages[${JSON.stringify(pageId)}].widgets[0].config.text === 'Edited on desktop'`) &&
      await evaluate(linkedWindow, `document.querySelector('.w-note').value === 'Edited on desktop'`))
    await selectTab(inspector, 'Layout')
    await openGroup(inspector, 'Fine-tune spacing and text')
    await changeText(inspector + ' .panel-content-layout textarea', 'Desktop-only caption')
    await waitFor('desktop override preserves the original panel layout', async () =>
      await evaluate(main, `__desk.getData().pages[${JSON.stringify(pageId)}].widgets[0].config.panelLayout.caption === 'Shared caption'`) &&
      await evaluate(linkedWindow, `document.querySelector('.panel-caption')?.innerText === 'Desktop-only caption'`))
    await evaluate(main, `document.querySelector('.desktop-pointer').closest('details').open=true`)
    await setSelect(main, inspector + ' .desktop-pointer select:has(option[value="cover"])', 'cover')
    await setSelect(main, inspector + ' .desktop-pointer select:has(option[value="settings"])', 'settings')
    await selectTab(inspector,'Appearance')
    await evaluate(main, `document.querySelector('.desktop-panel-details').closest('details').open=true`)
    await setSelect(main, inspector + ' .desktop-panel-details select', 'ruled')
    await waitFor('note writing surface is local to desktop', () => evaluate(linkedWindow, `getComputedStyle(document.querySelector('.w-note')).backgroundImage.includes('linear-gradient')`))
    const styleEditor = '.scoped-panel-appearance'
    const globalStyle = await evaluate(main, 'JSON.stringify(__desk.getData().desktop.style)')
    await evaluate(main, 'document.querySelector(".desktop-customizer-main .open-panel-appearance").click()')
    await waitFor('scoped appearance opens',()=>evaluate(main,'!!document.querySelector(".scoped-panel-appearance .desktop-finish")'))
    assert.equal(await evaluate(main, 'document.querySelector(".page-desktop").hidden'),true)
    await evaluate(main, `document.querySelector('.desktop-finish').closest('details').open=true
      document.querySelector('.desktop-finish .dw-texture-dots').closest('button').click()`)
    await setSelect(main, styleEditor + ' .desktop-finish select:has(option[value="spot"])','side')
    await setSelect(main, styleEditor + ' .desktop-finish select:has(option[value="bottom"])','bottom')
    await waitFor('desktop-only finish', () => evaluate(linkedWindow,`!!document.querySelector('.dw-texture-dots.dw-stripe-bottom.dw-light-side')`))
    assert.equal(await evaluate(main,`__desk.getData().pages[${JSON.stringify(pageId)}].widgets[0].config.pointerAway`),undefined)
    await evaluate(main, `document.querySelector('.desktop-finish').scrollIntoView({block:'center',behavior:'instant'})`)
    await capture(main,'desktop-finish-settings')
    assert.equal(await evaluate(main,'JSON.stringify(__desk.getData().desktop.style)'),globalStyle)
    const appearanceSnapshot = await evaluate(main, '__desk.getData().desktop.style')
    await evaluate(main, "Array.from(document.querySelectorAll('.scoped-panel-appearance button')).find(button=>button.textContent==='Reset to shared appearance').click()")
    await evaluate(main, "__desk.act(d=>{d.desktop.style.tint='#234567'})")
    await waitFor('reset follows shared tint and keeps specific appearance',()=>evaluate(linkedWindow,
      "document.querySelector('.dw').style.getPropertyValue('--w-tint')==='#234567' && getComputedStyle(document.querySelector('.w-note')).backgroundImage.includes('linear-gradient')"))
    await evaluate(main, "__desk.act(d=>{d.desktop.style.tint='#345678'})")
    await waitFor('reset continues following shared changes',()=>evaluate(linkedWindow,
      "document.querySelector('.dw').style.getPropertyValue('--w-tint')==='#345678'"))
    assert.equal(await evaluate(main, "__desk.getData().pages["+JSON.stringify(pageId)+"].widgets[0].style.tint"), '#aabbcc')
    await evaluate(main, "__desk.act(d=>{d.desktop.style="+JSON.stringify(appearanceSnapshot)+"})")
    await evaluate(main,`document.querySelector('[aria-label="Back to panel settings"]').click()`)
    await waitFor('return to selected panel appearance tab',()=>evaluate(main,'!document.querySelector(".page-desktop").hidden && !!document.querySelector(".desktop-customizer-main .open-panel-appearance")'))
    console.log('Panel settings width, hex colors, linked content and local layout overrides passed.')

    const catalogChecks = await evaluate(main, `(async () => {
      const catalog = __desk.panelCatalog()
      const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const tab = (where, name) => [...document.querySelectorAll(where + ' .panel-settings-tabs [role=tab]')].find(item => item.textContent === name)
      const requireElement = async (query, name, present=true) => {
        const deadline = performance.now() + 3000
        while (!!document.querySelector(query) !== present) {
          if (performance.now() > deadline) throw Error((present ? 'Missing ' : 'Still visible ') + query + ' for ' + name)
          await frame()
        }
      }
      const pageId = ${JSON.stringify(pageId)}
      const widgetId = ${JSON.stringify(widgetId)}
      const desktop = __desk.getData().desktop
      const linkedId = desktop.widgets.find(widget => widget.config.deskLink?.id === widgetId).id
      __desk.act(d => { d.desktop.enabled = false; d.desktop.widgets.find(w => w.id === linkedId).config = {} })
      const preview = document.querySelector('.desktop-customizer-main .panel-preview-heading button')
      if (preview.innerText === 'Hide preview') preview.click()
      for (const item of catalog) {
        __desk.act(d => { const w = d.desktop.widgets.find(w => w.id === linkedId); w.type = item.type; w.config = structuredClone(item.config ?? {}) }, { history:false })
        tab('.desk-inspector-fields', 'Content').click()
        await frame()
        await requireElement('.desk-inspector-fields .panel-form', item.name + ' desktop content')
        tab('.desk-inspector-fields', 'Layout').click()
        await frame()
        await requireElement('.desk-inspector-fields .panel-content-layout', item.name + ' desktop layout')
        await requireElement('.desk-inspector-fields .desktop-pointer option[value="dim"]', item.name + ' pointer leave')
        await requireElement('.desk-inspector-fields .desktop-pointer option[value="settings"]', item.name + ' middle click')
        tab('.desk-inspector-fields', 'Appearance').click()
        await frame()
        await requireElement('.desk-inspector-fields .open-panel-appearance', item.name + ' basic appearance link')
        await requireElement('.desk-inspector-fields .desktop-panel-details', item.name + ' individual appearance controls')
        await requireElement('.desk-inspector-fields .desktop-finish', item.name + ' shared options moved out', false)
      }
      __desk.openPage(pageId)
      await frame()
      const app = catalog.filter(item => !item.desktopOnly)
      for (const item of app) {
        __desk.act(d => { const w = d.pages[pageId].widgets[0]; w.type = item.type; w.config = structuredClone(item.config ?? {}) }, { history:false })
        await frame()
        window.dispatchEvent(new CustomEvent('desk:panel-settings', {detail:widgetId}))
        await frame()
        await requireElement('.panel-settings .panel-form', item.name + ' app content')
        tab('.panel-settings', 'Layout').click()
        await frame()
        await requireElement('.panel-settings .panel-content-layout', item.name + ' app layout')
        tab('.panel-settings', 'Appearance').click()
        await frame()
        await requireElement('.panel-settings .panel-settings-tabs [aria-selected="true"]:last-child', item.name + ' selected appearance tab')
        await requireElement('.panel-settings .panel-appearance', item.name + ' app appearance')
        document.dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', bubbles:true, cancelable:true }))
        await frame()
        await requireElement('.panel-settings', item.name + ' settings close', false)
      }
      __desk.act(d => {
        d.desktop.enabled = desktop.enabled
        d.desktop.widgets = d.desktop.widgets.filter(w => w.id !== linkedId)
        delete d.pages[pageId]; d.rootOrder = d.rootOrder.filter(id => id !== pageId)
      }, { history:false })
      return { app:app.length, desktop:catalog.length }
    })()`)
    console.log('Catalog settings rendered for ' + catalogChecks.app + ' app panels and ' + catalogChecks.desktop + ' desktop panels.')

    const textPanel = await createPanel(main, 'text', { text:'Panel group target', glass:false })
    const group = await createPanel(main, 'panel-toggle', { toggleTargets:[textPanel.id], toggleCloseLabel:'Close group' })
    await waitFor('collapsed group closes its own panel window', () => textPanel.win.isDestroyed())
    await evaluate(group.win, 'document.querySelector(".panel-group-toggle").click()')
    await waitFor('expanding a group restores its panel window', async () => {
      const win = visibleWindow('Text')
      return win && await evaluate(win, 'document.querySelector(".w-text")?.textContent.includes("Panel group target")')
    })
    await evaluate(group.win, 'document.querySelector(".panel-group-toggle").click()')
    await waitFor('collapsing a group hides its panel again', () => !visibleWindow('Text'))

    const orphan = await createPanel(main, 'note', { deskLink:{ page:'absent-panel-page',id:'absent-panel' } })
    await rightClick(orphan.win, '.dw')
    await choose(orphan.win, 'Remove panel')
    await waitFor('confirmation for removing a panel with a missing source', () => evaluate(main, '!!document.querySelector(".confirm-action .btn-danger")'))
    await evaluate(main, 'document.querySelector(".confirm-action .btn-danger").click()')
    await waitFor('orphan window closes', () => orphan.win.isDestroyed())
    assert.equal(await evaluate(main, `__desk.getData().desktop.widgets.some(panel=>panel.id===${JSON.stringify(orphan.id)})`), false)
    console.log('A desktop group shows and hides its panel, and a panel with a missing source can be removed.')

    await evaluate(main,'__desk.api.save(__desk.getData())')
  }
  test().then(() => app.quit()).catch(error => {
    console.error(error)
    app.exit(1)
  })
}
