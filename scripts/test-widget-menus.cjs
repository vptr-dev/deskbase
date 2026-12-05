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
    for (const phase of ['create','restore']) {
      const result = spawnSync(require('electron'), [__filename,'--hidden','--disable-gpu','--user-data-dir='+profile], {
        env:{...env,DESKBASE_QA_PHASE:phase}, stdio:'inherit',windowsHide:true,timeout:105000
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
  async function waitFor(label, read) {
    for (let attempt = 0; attempt < 150; attempt++) {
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
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)})
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
  }
  function setSelect(win, selector, value) {
    return evaluate(win, `(() => {
      const select = document.querySelector(${JSON.stringify(selector)})
      select.value = ${JSON.stringify(value)}
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
  }
  const desktopGrids = () => BrowserWindow.getAllWindows().filter(w => w.getTitle() === 'Desktop grid' && w.isVisible())
  async function rightClick(win, selector) {
    const code = 'document.querySelector(' + JSON.stringify(selector) + ').dispatchEvent(new MouseEvent("contextmenu", {bubbles:true,cancelable:true,clientX:24,clientY:22}))'
    await evaluate(win, code)
    await waitFor('styled menu for ' + selector, () => evaluate(win, '!!document.querySelector(".widget-action-popover")'))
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
    const code = '[...document.querySelectorAll(".widget-action-popover button")].find(b => b.innerText.trim() === ' + JSON.stringify(label) + ').click()'
    try {await evaluate(win,code)} catch(error) {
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
  async function test() {
    await app.whenReady()
    const main = await waitFor('main window', () => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('/renderer/index.html')))
    await waitFor('app startup', () => evaluate(main, '!!window.__desk'))
    await waitFor('tab bar is available on startup', () => evaluate(main, '!!document.querySelector(".tabstrip .tab-new")'))
    assert.equal(path.dirname(app.getPath('userData')), path.join(profile, 'appData'))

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
      console.log('Saved and native bounds match after a second Electron launch.');return
    }
    await evaluate(main, `document.querySelector('button[aria-label="Keybinds"]').click()`)
    const editSearch = 'button[aria-label="Change Search and commands shortcut"]'
    await waitFor('editable keybinds', () => evaluate(main, '!!document.querySelector('+JSON.stringify(editSearch)+')'))
    await evaluate(main, `document.querySelector('${editSearch}').click()`)
    await evaluate(main, `document.querySelector('${editSearch}').dispatchEvent(new KeyboardEvent('keydown', {key:'F8', bubbles:true, cancelable:true}))`)
    await waitFor('search binding saved', () => evaluate(main, "__desk.getData().settings.shortcuts?.search === 'F8'"))
    await evaluate(main, `window.dispatchEvent(new KeyboardEvent('keydown', {key:'F8', bubbles:true, cancelable:true}))`)
    await waitFor('rebound shortcut opens search', () => evaluate(main, `!!document.querySelector('input[placeholder="Search pages, tasks, or commands"]')`))
    await evaluate(main, `window.dispatchEvent(new KeyboardEvent('keydown', {key:'F8', bubbles:true, cancelable:true}))`)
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

    const tasks = await createPanel(main, 'tasks', { filter: 'all', quickAdd: false })
    const priorAppTheme = await evaluate(main, '__desk.getData().settings.theme')
    const priorDesktopTheme = await evaluate(main, '__desk.getData().desktop.style.theme')
    await evaluate(main, `__desk.act(d => { d.settings.theme = 'light'; d.desktop.style.theme = 'dark' })`)
    await waitFor('desktop uses own theme', () => evaluate(tasks.win, `!!document.querySelector('.dw[data-theme="dark"]')`))
    await rightClick(tasks.win, '.dw')
    assert.equal(await evaluate(tasks.win, `(() => {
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

    await rightClick(tasks.win, '.dw')
    await choose(tasks.win, 'Add a task')
    await waitFor('editable task title', () => evaluate(tasks.win, 'document.activeElement?.classList.contains("quickadd-input")'))
    await tasks.win.webContents.insertText('Water plants weekly')
    tasks.win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' })
    tasks.win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' })
    await waitFor('recurring task', () => evaluate(main, 'Object.values(__desk.getData().tasks).some(t => t.title === "Water plants" && t.repeat === "weekly")'))
    await rightClick(tasks.win, '.task-title')
    assert.deepEqual(await evaluate(tasks.win, '[...document.querySelectorAll(".widget-menu-heading")].map(el => el.innerText)'), ['Water plants', 'Tasks', 'Desktop'])
    tasks.win.setSize(200, 155)
    await waitFor('scrollable compact menu', () => evaluate(tasks.win, `(() => {
      const m = document.querySelector('.widget-action-popover')
      m.scrollTop = m.scrollHeight
      const bounds = m.getBoundingClientRect()
      return m.scrollTop > 0 && bounds.bottom <= innerHeight + 1 && bounds.right <= innerWidth + 1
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
    await evaluate(main, `[...document.querySelectorAll('.page-options-popover button')].find(button => button.innerText === 'Show word count').click()`)
    await waitFor('word count hidden in page settings', () => evaluate(main, `!document.querySelector('.doc-foot') && __desk.getData().pages['native-linked-planner'].view?.wordCount === false`))
    await evaluate(main, `(() => {
      __desk.act(d => d.pages['native-linked-planner'].blocks.push({
        id: 'outline-columns-qa', type: 'columns', text: '', cols: [
          [{ id: 'outline-nested-qa', type: 'h2', text: 'Nested heading' }],
          [{ id: 'outline-keep-qa', type: 'p', text: 'Keep this content' }]
        ]
      }))
      document.querySelector('.page-options button[aria-label="Page settings"]').click()
    })()`)
    await evaluate(main, `[...document.querySelectorAll('.page-options-popover button')].find(button => button.innerText === 'Table of contents').click()`)
    await waitFor('outline includes headings inside columns', () => evaluate(main, '!!document.querySelector(".page-outline button[aria-label=\'Nested heading\']")'))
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
      text.scrollIntoView({block:'center'})
      const r = text.getBoundingClientRect()
      return {x:r.left+1,y:r.top+r.height/2}
    })()`))
    await mouseDrag(main, textStart, {x:textStart.x+68,y:textStart.y})
    assert.match(await evaluate(main, 'getSelection().toString()'), /Select/)
    const corner = await evaluate(main, `(() => {
      const handle = document.querySelector('[data-block="sizing-probe"] .inline-panel-resize')
      handle.scrollIntoView({block:'center'})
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
        ['Database', 'Task planner', 'Workflow templates', 'Linked panel', 'Connection'].every(label => !choices.includes(label))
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
      await evaluate(timer.win,`(() => {
        const view = document.querySelector('select[aria-label="Panel view"]')
        view.value = ${JSON.stringify(choice)}
        view.dispatchEvent(new Event('change', { bubbles: true }))
      })()`)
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
    await evaluate(main, 'document.querySelector(\'button[aria-label="Desktop workspace options"]\').click()')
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
    await evaluate(main, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`)
    await evaluate(main, `document.querySelector('.desk-entry:not(.open) .desk-item')?.click()`)
    await waitFor('desktop preview', () => evaluate(main, '!!document.querySelector(".desk-entry.open .desk-preview-frame")'))
    await evaluate(main, `[...document.querySelectorAll('.desk-entry.open .segmented button')].find(b=>b.textContent==='Compact').click()`)
    await waitFor('compact preview centered on a neutral surface', () => evaluate(main, `(() => {
      const preview = document.querySelector('.desk-entry.open .desk-preview')
      const card = preview?.querySelector('.dw.preview')?.getBoundingClientRect()
      const frame = preview?.getBoundingClientRect()
      return card && Math.abs((card.left+card.right)-(frame.left+frame.right))<3 &&
        Math.abs((card.top+card.bottom)-(frame.top+frame.bottom))<3 && getComputedStyle(preview).backgroundImage==='none'
    })()`))
    const gridPicker = '.desktop-grid-toolbar select'
    await waitFor('Windows grid settings', () => evaluate(main, `!!document.querySelector('${gridPicker}')`))
    await evaluate(main, 'document.querySelector(".desktop-grid-toolbar:not([open]) > summary")?.click()')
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
        source.dispatchEvent(new PointerEvent(type, { button: 0, pointerId: 42, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2, bubbles: true, cancelable: true }))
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
    await evaluate(main, `[...document.querySelectorAll('.page-desktop .page-header button')].find(b => b.textContent === 'Reset position').click()`)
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
      const toggle = [...document.querySelectorAll('.desk-toolbar label')].find(label => label.textContent.includes('Refresh animated wallpaper'))
      toggle.querySelector('input').click()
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
    await evaluate(main, `__desk.act(d=>{ d.pages['panel-catalog-qa'].widgets.pop(); delete d.pages['list-source-qa'] })`)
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
    await selectTab(settingsPanel, 'Layout')
    await openGroup(settingsPanel, 'Fine-tune spacing and text')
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
    console.log('Panel settings width, hex colors, linked content and local layout overrides passed.')

    const catalogChecks = await evaluate(main, `(async () => {
      const catalog = __desk.panelCatalog()
      const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const tab = (where, name) => [...document.querySelectorAll(where + ' .panel-settings-tabs [role=tab]')].find(item => item.textContent === name)
      const requireElement = (query, name) => {
        if (!document.querySelector(query)) throw Error('Missing ' + query + ' for ' + name)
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
        requireElement('.desk-inspector-fields .panel-form', item.name + ' desktop content')
        tab('.desk-inspector-fields', 'Layout').click()
        await frame()
        requireElement('.desk-inspector-fields .panel-content-layout', item.name + ' desktop layout')
        tab('.desk-inspector-fields', 'Appearance').click()
        await frame()
        requireElement('.desk-inspector-fields .panel-appearance', item.name + ' desktop appearance')
      }
      __desk.openPage(pageId)
      await frame()
      const app = catalog.filter(item => !item.desktopOnly)
      for (const item of app) {
        __desk.act(d => { const w = d.pages[pageId].widgets[0]; w.type = item.type; w.config = structuredClone(item.config ?? {}) }, { history:false })
        window.dispatchEvent(new CustomEvent('desk:panel-settings', {detail:widgetId}))
        await frame()
        requireElement('.panel-settings .panel-form', item.name + ' app content')
        tab('.panel-settings', 'Layout').click()
        await frame()
        requireElement('.panel-settings .panel-content-layout', item.name + ' app layout')
        tab('.panel-settings', 'Appearance').click()
        await frame()
        requireElement('.panel-settings .panel-appearance', item.name + ' app appearance')
        document.dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', bubbles:true, cancelable:true }))
        await frame()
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
  test().then(() => app.exit(0)).catch(error => {
    console.error(error)
    app.exit(1)
  })
}
