const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const Module = require('node:module')
const esbuild = require('esbuild')

async function test() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'deskbase-storage-'))
  try {
    const built = await esbuild.build({
      stdin: { contents: "export * from './src/main/storage'; export * from './src/main/vault'; export * from './src/main/history'; export { CURRENT_SCHEMA } from './src/main/migrations'; export * from './src/renderer/src/lib/workflowBlocks'", resolveDir: process.cwd() },
      write: false, bundle: true, platform: 'node', format: 'cjs', external: ['electron']
    })
    function restart() {
      const entry = new Module('workspace-qa', module)
      entry.require = id => id === 'electron' ? { app: { getPath: () => profile } } : require(id)
      entry._compile(built.outputFiles[0].text, 'workspace-qa.cjs')
      return entry.exports
    }
    let store = restart()
    const dir = store.dataDir(), password = 'qa-only-password'
    const photo = 'data:image/png;base64,' + 'A'.repeat(90000)
    const sample = { schema: 21, pages: { bio: { title: 'Biology QA', cover: photo } } }
    fs.writeFileSync(store.dataFile(), JSON.stringify(sample))
    assert.equal(store.loadData().migratedFrom,21)
    store.saveData(sample)
    assert.ok(!fs.readFileSync(store.dataFile(),'utf8').includes(photo))
    const backup = store.createBackup('qa')
    await store.saveVersion('bio', { at: Date.now(), title: 'Biology QA', icon: '', blocks: [] })
    assert.equal(store.readBackup(backup).pages.bio.cover, photo)
    const sizes=await store.storageBreakdown()
    assert.ok(sizes.records>0 && sizes.attachments>=photo.length && sizes.history>0 && sizes.backups>0)
    const images = path.join(dir, 'images')
    const orphan = path.join(images, 'a'.repeat(64))
    fs.writeFileSync(orphan, 'unused')
    const draft = store.previewCleanup('attachments')
    assert.equal(draft.count, 1)
    fs.appendFileSync(orphan, ' changed since preview')
    assert.throws(() => store.cleanStorage('attachments', draft.token), /Storage changed/)
    assert.ok(fs.existsSync(orphan))
    const cleanup = store.previewCleanup('attachments')
    assert.equal(store.cleanStorage('attachments', cleanup.token), 1)
    assert.equal(store.loadData().data.pages.bio.cover, photo)
    assert.equal(store.readBackup(backup).pages.bio.cover, photo)
    assert.equal(store.previewCleanup('history').count, 1)
    console.log('Storage cleanup preserves referenced files and rejects stale previews.')
    store.setProtection(dir,password,'enable')
    assert.ok(!fs.readFileSync(store.dataFile(),'utf8').includes('Biology QA'))
    assert.ok(!fs.readFileSync(path.join(dir,'history','bio.json'),'utf8').includes('Biology QA'))
    store = restart()
    assert.throws(()=>store.loadData(), /locked/)
    assert.throws(()=>store.saveData({pages:{}}), /locked/)
    assert.throws(()=>store.setProtection(dir,'wrong-password','unlock'))
    store.setProtection(dir,password,'unlock')
    assert.equal(store.loadData().data.pages.bio.cover, photo)
    assert.equal((await store.listVersions('bio'))[0].title,'Biology QA')
    assert.equal(store.readBackup(backup).pages.bio.cover,photo)
    store.setProtection(dir,password,'disable')
    store=restart()
    assert.equal(store.loadData().data.pages.bio.cover,photo)
    const migration = store.parseImport(JSON.stringify({
      schema: 35,
      pages: {
        owner: { id: 'owner', type: 'doc', children: ['panel', 'nested', 'ordinary'], blocks: [
          { type: 'tool', ref: 'panel' },
          { type: 'columns', cols: [[{ type: 'database', ref: 'nested' }]] }
        ] },
        panel: { id: 'panel', type: 'tasks', parentId: 'owner' },
        nested: { id: 'nested', type: 'database', parentId: 'owner' },
        ordinary: { id: 'ordinary', type: 'doc', parentId: 'owner' }
      },
      tasks: { existing: { id: 'existing', pageId: 'panel', title: 'Keep me' } }
    }))
    assert.equal(migration.pages.panel.inlineTool, true)
    assert.equal(migration.pages.nested.inlineTool, true)
    assert.equal(migration.pages.ordinary.inlineTool, undefined)
    assert.equal(migration.tasks.existing.title, 'Keep me')
    const linked = store.parseImport(JSON.stringify({
      schema: 39,
      pages: { list: { id: 'list', title: 'Watch list', type: 'list', entries: [{ id: 'film', name: 'Original' }], blocks: [
        { id: 'session', type: 'panel', panelType: 'game-session', panelConfig: { values: { 'field-0': 'Keep game notes' } } }
      ] } },
      rootOrder: ['list'],
      desktop: { widgets: [
        { id: 'note', type: 'note', title: 'Desktop notes', config: { text: 'Keep this', pinnedEverywhere: true }, x: 28, y: 48 },
        { id: 'clock', type: 'clock', config: {} }
      ] }
    }))
    const [note, clock] = linked.desktop.widgets
    const source = linked.pages[note.config.deskLink.page].widgets.find(panel => panel.id === note.config.deskLink.id)
    assert.equal(linked.schema, store.CURRENT_SCHEMA)
    assert.equal(source.title, 'Desktop notes')
    assert.equal(source.config.text, 'Keep this')
    assert.equal(note.config.pinnedEverywhere, true)
    assert.equal(note.x, 28)
    assert.equal(clock.config.deskLink, undefined)
    assert.equal(linked.pages.list.entries[0].id, 'film')
    assert.equal(linked.pages.list.blocks[0].panelType, 'custom-tracker')
    assert.equal(linked.pages.list.blocks[0].panelConfig.values['field-0'], 'Keep game notes')
    assert.equal(linked.pages.list.blocks[0].panelConfig.fields[0].label, 'Game or group')
    const countdowns=[{id:'legacy',title:'Old streak',mode:'since',date:'2026-11-21',previousStarts:[{from:'2026-11-19',until:'2026-11-21'}]},
      {id:'date',title:'Repeating date',date:'2026-12-04',repeat:'weekly',time:'18:00',notes:'Keep this too'}]
    const fasting={sessions:[{id:'recorded',start:1000,end:3000,note:'Keep the log'},{id:'active',start:4000,target:8000}]}
    store.saveData({...linked,countdowns,fasting})
    const reopened=restart().loadData().data
    assert.deepEqual(reopened.countdowns,countdowns)
    assert.deepEqual(reopened.fasting,fasting)
    const repeat = { unit:'day', interval:2, start:'2030-02-01', weekStart:1, days:[], excludedDates:['2030-02-03'] }
    const original = {
      repeat,
      fields:[{id:'one',label:'Checklist',kind:'checklist'},{id:'two',label:'Notes',kind:'note',nextRun:'clear'},{id:'three',label:'Topic',kind:'text'}],
      values:{one:[{id:'food',text:'Bring lunch',checked:true}],two:'Original notes',three:'Study'}
    }
    const run = store.startWorkflowRun('custom-tracker',original,'2030-02-01')
    assert.equal(run.values.one[0].checked,false)
    assert.equal(run.values.two,undefined)
    assert.equal(run.values.three,'Study')
    assert.equal(run.history[0].values.one[0].checked,true)
    assert.equal(run.history[0].values.two,'Original notes')
    assert.equal(store.nextWorkflowDate({...original,run}),'2030-02-05')
    const primary=store.dataFile()
    fs.writeFileSync(primary,JSON.stringify({...sample,schema:999}))
    assert.throws(()=>store.loadData(),/newer/)
    assert.equal(JSON.parse(fs.readFileSync(primary)).schema,999)
    fs.writeFileSync(primary,'damaged')
    const newest=path.join(dir,'backups','broken.json')
    fs.writeFileSync(newest,'damaged');fs.utimesSync(newest,new Date(),new Date(Date.now()+10000))
    assert.equal(store.loadData().data.pages.bio.cover,photo)
    fs.renameSync(path.join(dir,'backups'),path.join(dir,'saved-snapshots'))
    fs.writeFileSync(primary,'preserve this unreadable data')
    assert.throws(()=>store.loadData(),/files have been kept/)
    assert.equal(fs.readFileSync(primary,'utf8'),'preserve this unreadable data')
    console.log('Skipped damaged backup, preserved unreadable and newer workspaces.')
    console.log('Schema migration, separate images, portable backups, history, password restart and recovery passed')
  } finally { fs.rmSync(profile,{recursive:true,force:true}) }
}
test().catch(e=>{console.error(e);process.exitCode=1})
