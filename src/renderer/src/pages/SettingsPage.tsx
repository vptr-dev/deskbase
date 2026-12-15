import { confirmAction } from '../lib/confirmation'
import { RoutineHistory } from '../components/ButtonActions'
import { clearSavedFeeds, useFeeds } from '../lib/connections'
import { useEffect, useLayoutEffect, useState } from 'react'
import { openView, clearUndoHistory, flushSave, replaceData, setOverlay, setSettings, toast, useApp, useData, act } from '../store'
import { WorkspacePassword } from '../components/WorkspacePassword'
import { markdownToBlocks } from '../../../shared/markdown'
import { newPage, normalize, DEFAULT_PRESETS } from '../lib/defaults'
import type { AppData, AssistantPreset, AssistantSettings as AssistantSettingsT } from '../types'
import { api, isDesktop, type AppInfo, type UpdateStatus } from '../lib/api'
import { exportAll, tasksToCsv } from '../lib/exporters'
import { today } from '../lib/util'
import { CurrencySelect } from '../components/CurrencySelect'
import { cleanTag, renameTag, tagChoices, TAG_COLOR } from '../lib/tags'
import { desktopSpaceName } from '../lib/workspaces'
import { Button, Modal, IconPickerButton, PreferenceGroup, Segmented, SideIndex, Toggle, useSectionIndex } from '../components/ui'
import { Icon } from '../components/Icon'
import type { AiConfig } from '../../../shared/ai-core'
import { ModelSetup } from '../components/ModelSetup'
import { PlaceSearch } from '../components/PanelKit'
import { purgeUnpinnedChats, useAssistant } from '../lib/assistant'

function Row({ label, sub, children }: { label: string; sub?: string; children: React.ReactNode }): JSX.Element {
  return <div className="set-row"><div className="set-label"><div>{label}</div>{sub && <div className="muted small" data-help>{sub}</div>}</div><div className="set-control">{children}</div></div>
}

function StartWithWindows({ sub }: { sub?: string }): JSX.Element {
  const [on, setOn] = useState(false)
  useEffect(() => { api.loginItem().then(setOn).catch(() => {}) }, [])
  return <Row label="Start with Windows" sub={sub}><Toggle checked={on} onChange={(v) => { setOn(v); api.loginItem(v).then(setOn).catch(() => {}) }} /></Row>
}

function StorageBreakdown() {
  const [stats,setStats]=useState<Awaited<ReturnType<typeof api.storageBreakdown>>|null>(null)
  const [error,setError]=useState(false)
  const results=useFeeds(s=>s.results)
  const format=(size:number)=>new Intl.NumberFormat(undefined,{style:'unit',unit:'megabyte',maximumFractionDigits:2}).format(size/1_048_576)
  const feeds=Object.keys(results).length?new TextEncoder().encode(JSON.stringify(results)).length:0
  return <details onToggle={e=>{
    if (e.currentTarget.open)void api.storageBreakdown().then(value=>{setStats(value);setError(false)}).catch(()=>setError(true))
  }}>
    <summary>Storage breakdown</summary>
    {error ? <p>Could not read local storage sizes.</p> : !stats ? <p className="muted">Reading local sizes…</p> :
      <dl className="storage-breakdown">{Object.entries({'Local records':stats.records,Attachments:stats.attachments,'Page history':stats.history,Backups:stats.backups,'Feed cache (current session)':feeds}).map(([label,size])=>
        <div key={label}><dt>{label}</dt><dd>{format(size)}</dd></div>)}</dl>}
  </details>
}

const CLEANUP_OPTIONS = [
  { kind: 'backups', name: 'Older backups', detail: 'Keep your five most recent backups.' },
  { kind: 'history', name: 'Page history', detail: 'Remove saved revisions. Your current pages stay.' },
  { kind: 'attachments', name: 'Unused attachments', detail: 'Keep files referenced by pages, backups, or history.' }
] as const

function StorageCleanup(): JSX.Element {
  const recentCount=useData(d=>d.recent.length)
  const chatCount=useData(d=>d.assistant.chats.filter(chat=>!chat.pinned).length)
  const hasUndo=useApp(s=>s.canUndo||s.canRedo)
  const completed = useData(d => Object.values(d.tasks).filter(task => task.done).length)
  const clearCompleted = (): void => {
    const ids = Object.values(useApp.getState().data.tasks).filter(task => task.done).map(task => task.id)
    if (!ids.length) return
    confirmAction({
      title: 'Delete completed tasks?',
      message: 'Remove ' + ids.length + ' completed tasks across the workspace. Unfinished tasks and their recurrence stay.',
      action: 'Delete completed tasks',
      confirm: () => {
        setBusy(true)
        void (async () => {
          await flushSave()
          if (useApp.getState().saving === 'error' || (isDesktop && !await api.createBackup())) throw Error('Could not save a backup before deleting tasks.')
          act(data => { for (const id of ids) if (data.tasks[id]?.done) delete data.tasks[id] })
          toast('Completed tasks removed', { undo: true })
        })().catch(e => toast(e instanceof Error ? e.message : 'Could not remove tasks', { kind: 'error' })).finally(() => setBusy(false))
      }
    })
  }
  const [busy, setBusy] = useState(false)
  const preview = async (option: (typeof CLEANUP_OPTIONS)[number]): Promise<void> => {
    setBusy(true)
    try {
      await flushSave()
      if (useApp.getState().saving === 'error') throw Error('Save your current changes before cleaning storage.')
      const selection = await api.previewCleanup(option.kind)
      if (!selection.count) { toast('There is nothing to remove'); return }
      const size = new Intl.NumberFormat(undefined, { style: 'unit', unit: 'megabyte', maximumFractionDigits: 2 }).format(selection.bytes / 1048576)
      confirmAction({
        title: 'Remove ' + option.name.toLowerCase() + '?',
        message: 'Permanently remove ' + selection.count + ' files (' + size + '). ' + option.detail,
        action: 'Remove files',
        confirm: () => {
          setBusy(true)
          void api.cleanStorage(option.kind, selection.token).then(count => toast('Removed ' + count + ' files'))
            .catch(e => toast(e instanceof Error ? e.message : 'Cleanup did not finish', { kind: 'error' }))
            .finally(() => setBusy(false))
        }
      })
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not check the files', { kind: 'error' })
    } finally { setBusy(false) }
  }
  return <>
  <PreferenceGroup label="Cached files and revisions">
    {isDesktop && <>
      <StorageBreakdown />
      {CLEANUP_OPTIONS.map(option => <Row key={option.kind} label={option.name} sub={option.detail}>
        <Button small disabled={busy} onClick={() => void preview(option)}>Review</Button>
      </Row>)}
    </>}
    <Row label="Saved feed cache" sub="Clear downloaded feed snapshots. The connections can refresh again.">
      <Button small onClick={() => confirmAction({
        title: 'Clear saved feed data?', message: 'This removes downloaded copies from this workspace.', action: 'Clear feed cache',
        confirm: () => { clearSavedFeeds(); toast('Saved feed cache cleared') }
      })}>Clear cache</Button>
    </Row>
  </PreferenceGroup>
  <PreferenceGroup label="Workspace records">
    <Row label="Completed tasks" sub={completed + ' completed across all planners'}>
      <Button small disabled={busy || !completed} onClick={clearCompleted}>Review</Button>
    </Row>
    <Row label="Deleted pages" sub="Review, restore, or permanently remove pages in Trash.">
      <Button small onClick={() => openView('@trash')}>Open Trash</Button>
    </Row>
  </PreferenceGroup>
    <PreferenceGroup label="Activity">
      <Row label="Recently opened pages" sub={recentCount+' entries in navigation history'}>
        <Button small disabled={!recentCount} onClick={()=>confirmAction({title:'Clear recently opened pages?',message:'Clear this list from workspace navigation.',action:'Clear recent pages',
          confirm:()=>{act(d=>{d.recent=[]},{history:false});toast('Recent page list cleared')}})}>Review</Button>
      </Row>
      <Row label="Unpinned Assistant chats" sub={chatCount+' chats that are not pinned'}>
        <Button small disabled={!chatCount} onClick={()=>confirmAction({title:'Clear unpinned chats?',message:'Pinned chats stay in the Assistant.',action:'Clear chats',
          confirm:()=>{purgeUnpinnedChats();toast('Unpinned chats cleared')}})}>Review</Button>
      </Row>
      {isDesktop && <Row label="Screen-time history" sub="Clear the recorded app totals from this device.">
        <Button small onClick={()=>confirmAction({title:'Clear screen-time history?',message:'The panel starts counting again from zero if tracking is enabled.',action:'Clear screen time',
          confirm:()=>{void api.screenTime.clear().then(ok=>toast(ok?'Screen-time history cleared':'Screen-time data is unavailable',{kind:ok?'info':'error'})).catch(()=>toast('Could not clear screen time',{kind:'error'}))}})}>Review</Button>
      </Row>}
      <Row label="Undo and redo history" sub="Free the memory used for recent changes in this session.">
        <Button small disabled={!hasUndo} onClick={()=>confirmAction({title:'Clear undo history?',message:'You will lose the ability to undo or redo recent edits in this session.',action:'Clear history',
          confirm:()=>{clearUndoHistory();toast('Undo history cleared')}})}>Review</Button>
      </Row>
    </PreferenceGroup>
  </>
}

function PerformanceSettings(): JSX.Element {
  const settings=useData(d=>d.settings)
  const animatedWallpaper=useData(d=>d.desktop.animatedWallpaper===true)
  const [memory,setMemory]=useState<Awaited<ReturnType<typeof api.memoryUsage>>>()
  const [reading,read]=useState(false)
  const [failed,fail]=useState(false)
  const mb=(bytes:number)=>new Intl.NumberFormat(undefined,{style:'unit',unit:'megabyte',maximumFractionDigits:1}).format(bytes/1048576)
  return <>
    <PreferenceGroup label="Memory">
      {isDesktop && <Row label="App processes" sub={memory ? mb(memory.workingSet)+' resident across '+memory.processes+' processes'+(memory.privateBytes?' · '+mb(memory.privateBytes)+' private memory':'') :
        failed ? 'Memory could not be read.' : undefined}>
        <Button small icon="refresh" disabled={reading} onClick={async()=>{
          read(true);fail(false)
          try {setMemory(await api.memoryUsage())} catch {fail(true)} finally {read(false)}
        }}>{reading?'Reading…':'Measure RAM'}</Button>
      </Row>}
      <Row label="Undo entries in memory" sub="Smaller limits reduce the number of recent edits kept in RAM.">
        <select className="input" value={settings.memoryUndoLimit ?? 200} onChange={event=>setSettings(s=>{
          const count=Number(event.target.value);s.memoryUndoLimit=count===30?30:count===80?80:200
        })}><option value={30}>30 entries</option><option value={80}>80 entries</option><option value={200}>200 entries</option></select>
      </Row>
      <Row label="Keep offline feed copies" sub="Store recent connection results for use offline.">
        <Toggle checked={settings.saveFeedSnapshots!==false} onChange={enabled=>setSettings(s=>{s.saveFeedSnapshots=enabled})}/>
      </Row>
      <Row label="Refresh feeds in the background" sub="Allow regular connection updates while you work in another view.">
        <Toggle checked={settings.refreshBackgroundFeeds!==false} onChange={enabled=>setSettings(s=>{s.refreshBackgroundFeeds=enabled})}/>
      </Row>
    </PreferenceGroup>
    <PreferenceGroup label="Rendering">
      <Row label="Efficient desktop panels" sub="Use solid tint and reduce panel transitions and text sizing work.">
        <Toggle checked={!!settings.efficientPanels} onChange={value=>setSettings(s=>{s.efficientPanels=value})}/>
      </Row>
      <Row label="Reduce motion"><Toggle checked={settings.reduceMotion} onChange={value=>setSettings(s=>{s.reduceMotion=value})}/></Row>
      <Row label="Live wallpaper sampling" sub="Update blurred panels more often for animated wallpapers.">
        <Toggle checked={animatedWallpaper} onChange={value=>act(d=>{d.desktop.animatedWallpaper=value})}/>
      </Row>
    </PreferenceGroup>
  </>
}

export function SettingsPage(): JSX.Element {
  const s = useData((d) => d.settings)
  const [protectedFiles,setProtectedFiles]=useState(false)
  useEffect(()=>{if(isDesktop)void api.vaultStatus().then(s=>setProtectedFiles(s.enabled))},[])
  const target = useApp((st) => st.settingsTarget)
  const SECTIONS = [
    { id: 'general', label: 'General', icon: 'settings' },
    { id: 'notifications', label: 'Notifications', icon: 'bell' },
    { id: 'performance', label: 'Performance', icon: 'gauge' },
    { id: 'assistant', label: 'Assistant', icon: 'sparkles' },
    { id: 'data', label: 'Data & backups', icon: 'database' },
    { id: 'updates', label: 'Updates', icon: 'download' },
    { id: 'about', label: 'About', icon: 'info' }
  ]
  const { body, active, go } = useSectionIndex(SECTIONS.map((x) => x.id))
  useLayoutEffect(() => {
    if (!target) return
    if (window.matchMedia('(max-width: 1060px)').matches) useAssistant.setState({ open: false })
    const scroll = body.current?.closest<HTMLElement>('.scroll')
    scroll?.focus({ preventScroll: true })
    if (target === 'top') scroll?.scrollTo(0, 0)
    else go(target)
    useApp.setState({ settingsTarget: null })
  }, [target, body, go])
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [backups, setBackups] = useState<{ name: string; date: string; size: number }[]>([])
  const [upd, setUpd] = useState<UpdateStatus>({ state: 'idle' })
  const [preview,setPreview]=useState<{name:string;data:AppData}|null>(null)
  const [readingBackup,setReadingBackup]=useState(false)
  const [restoring,setRestoring]=useState(false)
  async function previewBackup(name:string):Promise<void> {
    if(readingBackup)return
    setReadingBackup(true)
    try{
      const raw=await api.readBackup(name)
      if(!raw)throw new Error('This backup could not be read.')
      setPreview({name,data:normalize(raw)})
    }catch(e){toast(e instanceof Error?e.message:'Could not read backup.',{kind:'error'})}
    finally{setReadingBackup(false)}
  }
  async function restoreBackup():Promise<void> {
    if(!preview || restoring)return
    setRestoring(true)
    try{
      await flushSave()
      if(useApp.getState().saving==='error' || !await api.createBackup())throw new Error('Could not back up current data.')
      replaceData(preview.data,'Backup restored')
      setPreview(null)
    }catch(e){toast(e instanceof Error?e.message:'Restore failed.',{kind:'error'})}
    finally{setRestoring(false)}
  }
  const [confirmErase, setConfirmErase] = useState(false)
  const [erasing, setErasing] = useState(false)
  const erase = async (): Promise<void> => {
    if (erasing) return
    setErasing(true)
    try {
      await flushSave()
      if (useApp.getState().saving === 'error') throw new Error('Save failed')
      const backup = await api.createBackup()
      if (isDesktop && !backup) throw new Error('Could not create the backup')
      replaceData(null, 'Started fresh')
      setConfirmErase(false)
    } catch {
      toast('Could not back up your workspace. Your data was kept.', { kind: 'error' })
    } finally { setErasing(false) }
  }
  useEffect(() => { api.info().then(setInfo); api.updater.status().then(setUpd); api.listBackups().then(setBackups).catch(() => {}); return api.updater.onStatus(setUpd) }, [])
  const set = setSettings
  return (
    <div className="page page-settings preferences-page">
      <div className="page-header"><h1 className="page-title static">Settings</h1></div>
      <div className="look-layout">
        <SideIndex className="look-index" items={SECTIONS} active={active} go={go} />
        <div className="settings-content" ref={body}>
          <details open className="set-section glass settings-disclosure" data-section="general">
             <summary><h3>General</h3></summary>
            <Row label="Descriptions and tooltips" sub="Show optional explanations beside settings and when hovering controls.">
              <Toggle checked={s.showHelp!==false} onChange={value=>set(state=>{state.showHelp=value})}/>
            </Row>
            <Row label="Weather location" sub={s.place?.name || 'For weather and daylight panels'}><PlaceSearch compact /></Row>
            <Row label="Default currency" sub="Used when you create a money tracker">
              <CurrencySelect label="Default currency" value={s.defaultCurrency} onChange={code => set(x => { x.defaultCurrency = code })} />
            </Row>
            <Row label="Temperature"><Segmented small value={s.fahrenheit ? 'f' : 'c'} onChange={v => set(x => { x.fahrenheit = v === 'f' })} options={[{ value: 'c', label: '°C' }, { value: 'f', label: '°F' }]} /></Row>
            <PreferenceGroup label="Dates, tasks and writing">
            <Row label="Week starts on"><Segmented small value={s.weekStart} onChange={(v) => set((x) => { x.weekStart = v })} options={[{ value: 1, label: 'Monday' }, { value: 0, label: 'Sunday' }]} /></Row>
            <Row label="Time format"><Segmented small value={s.use24h ? 1 : 0} onChange={(v) => set((x) => { x.use24h = v === 1 })} options={[{ value: 0, label: '12-hour' }, { value: 1, label: '24-hour' }]} /></Row>
            <Row label="Show completed tasks"><Toggle checked={s.showCompleted} onChange={(v) => set((x) => { x.showCompleted = v })} /></Row>
            <Row label="Spellcheck"><Toggle checked={s.spellcheck} onChange={(v) => set((x) => { x.spellcheck = v })} /></Row>
            </PreferenceGroup>
            <PreferenceGroup label="Window and shortcuts">
            {isDesktop && <StartWithWindows />}
            {isDesktop && <Row label="Close to tray" sub="Closing the window keeps it running in the tray"><Toggle checked={s.closeToTray} onChange={(v) => set((x) => { x.closeToTray = v })} /></Row>}
            <Row label="Submenus open"><Segmented small value={s.submenuSide || 'right'} options={[{value:'left',label:'Left'},{value:'right',label:'Right'}]} onChange={value=>set(x=>{x.submenuSide=value})}/></Row>
            <Row label="Keyboard shortcuts"><Button small icon="keyboard" onClick={() => openView('@keybinds')}>Open keybinds</Button></Row>
            {isDesktop && <Row label="Quick add hotkey" sub="Add a task from anywhere"><Toggle checked={s.quickAddHotkey} onChange={(v) => set((x) => { x.quickAddHotkey = v })} /></Row>}
            </PreferenceGroup>
          </details>
          <details open className="set-section glass settings-disclosure" data-section="notifications">
            <summary><h3>Notifications</h3></summary>
            <Row label="Desktop notifications"><Toggle checked={s.notifications} onChange={v=>set(x=>{x.notifications=v})}/></Row>
            {s.notifications && <div className="dependent-fields">
              {([['tasks','Task reminders'],['habits','Habit reminders'],['focus','Focus and break timers'],['reminders','Page dates, fasting and countdowns'],['panels','Panel check-ins and button timers']] as const).map(([key,label])=>
                <Row key={key} label={label}><Toggle checked={s.alerts?.[key]!==false} onChange={v=>set(x=>{(x.alerts??={})[key]=v})}/></Row>)}
              <Row label="Weekdays only"><Toggle checked={!!s.alerts?.weekdays} onChange={v=>set(x=>{(x.alerts??={}).weekdays=v})}/></Row>
              <Row label="Quiet hours" sub="Applies across workspaces. Leave blank to disable.">
                <div className="row gap-sm wrap">
                  <input type="time" className="input" aria-label="Quiet from" value={s.alerts?.from ?? ''} onChange={e=>set(x=>{(x.alerts??={}).from=e.target.value})}/>
                  <span>to</span>
                  <input type="time" className="input" aria-label="Quiet until" value={s.alerts?.until ?? ''} onChange={e=>set(x=>{(x.alerts??={}).until=e.target.value})}/>
                </div>
              </Row>
            </div>}
            <Row label="Sounds"><Toggle checked={s.sounds} onChange={v=>set(x=>{x.sounds=v})}/></Row>
          </details>
          <details open className="set-section glass settings-disclosure" data-section="performance">
            <summary><h3>Performance</h3></summary>
            <PerformanceSettings />
          </details>
          <details open className="set-section glass settings-disclosure" data-section="assistant">
            <summary><h3>Assistant</h3></summary><AssistantSettings /></details>
          <details open className="set-section glass settings-disclosure" data-section="data">
            <summary><h3>Data &amp; backups</h3></summary>
            <Row label="Data location" sub={info?.dataPath}>{isDesktop && <Button small icon="folder" onClick={() => api.openDataFolder()}>Open folder</Button>}</Row>
            <PreferenceGroup label="Import and export">
            <Row label="Import Markdown pages"><label className="btn btn-sm">Choose files<input type="file" accept=".md,.markdown" multiple hidden onChange={async e=>{
              const files=Array.from(e.target.files??[]);e.target.value=''
              try {const pages=await Promise.all(files.map(async f=>{const p=newPage('doc',f.name.replace(/\.(md|markdown)$/i,''));p.blocks=markdownToBlocks(await f.text());return p}))
              act(d=>{for(const p of pages){d.pages[p.id]=p;d.rootOrder.push(p.id)}});if(pages.length)toast('Imported '+pages.length+' pages')}catch{toast('Could not read Markdown',{kind:'error'})}
            }}/></label></Row>
            <Row label="Import from Notion" sub="From the Notion app on this computer, or an export"><Button small icon="upload" onClick={() => setOverlay('notionImport')}>Import</Button></Row>
            {isDesktop && <Row label="Keep Notion pages updated" sub="Pages imported from the Notion app refresh on start and every 30 minutes"><Toggle checked={s.notionSync} onChange={(v) => set((x) => { x.notionSync = v })} /></Row>}
            <Row label="Export everything" sub="A single JSON file you can import later"><Button small icon="download" onClick={() => exportAll()}>Export</Button></Row>
            <Row label="Export tasks as CSV"><Button small icon="download" onClick={() => api.exportFile(tasksToCsv(), `tasks-${today()}.csv`)}>CSV</Button></Row>
            <Row label="Import" sub="Replaces current data. A backup is made first."><Button small icon="upload" onClick={async () => {
              try {
                await flushSave()
                if(useApp.getState().saving==='error')throw new Error('Could not save current data. Import was cancelled.')
                const d = await api.importFile()
                if (d) confirmAction({
                  title: 'Replace your Deskbase data?',
                  message: 'Importing this backup replaces the pages, desktop panels, and settings in this workspace.',
                  action: 'Replace data',
                  confirm: () => { void (async () => {
                    await flushSave()
                    if (useApp.getState().saving === 'error') throw new Error('Could not save current data. Import was cancelled.')
                    if (isDesktop) await api.createBackup()
                    replaceData(d, 'Import complete')
                  })().catch(e => toast(e instanceof Error ? e.message : 'Import failed', { kind: 'error' })) }
                })
              } catch (e) { toast(e instanceof Error?e.message:'Import failed', {kind:'error'}) }
            }}>Import</Button></Row>
            </PreferenceGroup>
            <PreferenceGroup label="Workspace tools">
              <TagManager />
              <RoutineHistory />
              {isDesktop && <details><summary>Workspace password</summary>
                <p className="muted small">Protects local pages, images, history and backups. Exported files are readable without it.</p>
                <WorkspacePassword mode={protectedFiles ? 'disable' : 'enable'} onDone={() => setProtectedFiles(value => !value)} />
              </details>}
            </PreferenceGroup>
            {isDesktop && <PreferenceGroup label="Backups" description="Review earlier snapshots or save one now">
              <div className="row end"><Button small kind="ghost" icon="plus" onClick={async () => { await api.createBackup(); setBackups(await api.listBackups()); toast('Backup created') }}>Back up now</Button></div>
              <div className="backup-list">
                {backups.length === 0 && <div className="muted small">No backups yet.</div>}
                {backups.map((b) => (
                  <div key={b.name} className="trash-row">
                    <span className="grow ellipsis small">{b.date}<span className="muted"> · {b.name.replace(/^(?:planner|deskbase)-[\dT-]+-?/, '').replace('.json', '')} · {(b.size / 1024).toFixed(0)} KB</span></span>
                    <Button small icon="eye" disabled={readingBackup} onClick={()=>void previewBackup(b.name)}>Preview</Button>
                  </div>
                ))}
              </div>
            </PreferenceGroup>}
            {preview && <Modal title="Preview backup" onClose={()=>{if(!restoring)setPreview(null)}}>
              <div className="modal-body doc-tool-dialog">
                <strong>{preview.name}</strong>
                <dl className="storage-breakdown">
                  <div><dt>Pages</dt><dd>{Object.values(preview.data.pages).filter(p=>!p.deletedAt && !p.rowOf).length}</dd></div>
                  <div><dt>Tasks</dt><dd>{Object.keys(preview.data.tasks).length}</dd></div>
                  <div><dt>Database rows</dt><dd>{Object.values(preview.data.pages).filter(p=>!p.deletedAt && p.rowOf).length}</dd></div>
                </dl>
                <ul>{preview.data.desktop.spaces.map(space=><li key={space.id}>{desktopSpaceName(preview.data.desktop, space)} · {preview.data.desktop.widgets.filter(w=>w.space===space.id).length} panels</li>)}</ul>
                <p>Restoring replaces your current data. A backup of your current data is saved first.</p>
                <div className="row end gap-sm"><Button disabled={restoring} onClick={()=>setPreview(null)}>Cancel</Button>
                  <Button disabled={restoring} kind="primary" onClick={()=>void restoreBackup()}>{restoring?'Restoring…':'Restore backup'}</Button></div>
              </div>
            </Modal>}
            <StorageCleanup />
            <PreferenceGroup label="Erase workspace">
            <Row label="Erase all data" sub="Starts fresh. A backup is made first.">
              <Button small kind="ghost" icon="trash" onClick={() => setConfirmErase(true)}>Erase</Button>
                {confirmErase && <Modal title="Erase all data?" width={410} onClose={() => { if (!erasing) setConfirmErase(false) }}>
                  <div className="erase-confirm"><p>Are you sure you want to erase all pages, tasks, and workspace settings on this device?</p>
                    <div className="row end gap-sm"><Button disabled={erasing} onClick={() => setConfirmErase(false)}>Cancel</Button>
                    <Button kind="danger" disabled={erasing} onClick={() => void erase()}>{erasing ? 'Erasing…' : 'Erase all data'}</Button></div>
                  </div>
                </Modal>}
            </Row>
            </PreferenceGroup>
          </details>
          <details open className="set-section glass settings-disclosure" data-section="updates">
            <summary><h3>Updates</h3></summary>
            <Row label="Check on startup" sub="Once a day checks on the first launch of each day.">
              <select className="input" aria-label="Update check schedule" value={s.updateSchedule??'daily'} onChange={event=>{
                const mode=event.target.value
                set(state=>{state.updateSchedule=mode==='manual'||mode==='startup'?mode:'daily';state.autoUpdate=mode!=='manual'})
              }}><option value="daily">Once a day</option><option value="startup">Every launch</option><option value="manual">Manually</option></select>
            </Row>
            <Row label="Installed version"><span>{info?.version ?? 'Loading…'}</span></Row>
            <Row label="Update status" sub={updText(upd)}>
              {upd.state === 'ready' ? <Button small kind="primary" icon="download" onClick={() => confirmAction({
                title: 'Restart to install the update?',
                message: 'Deskbase will save your changes and restart.',
                action: 'Restart to install',
                danger: false,
                confirm: () => { void flushSave().then(() => {
                  if (useApp.getState().saving === 'error') toast('Could not save current changes. Try again after saving.', { kind: 'error' })
                  else void api.updater.install().catch(() => toast('Could not install the update.', { kind: 'error' }))
                }) }
              })}>Restart to install</Button>
                : <Button small icon="restore" disabled={['checking', 'available', 'downloading', 'dev'].includes(upd.state)} onClick={() => { void api.updater.check().catch(() => toast('Could not check for updates.', { kind: 'error' })) }}>{upd.state === 'error' ? 'Retry update check' : 'Check for updates'}</Button>}
            </Row>
            {upd.state === 'downloading' && <progress className="update-progress" max={100} value={upd.percent} aria-label="Update download progress" />}
            <Row label="Release history" sub="See available versions and installation instructions"><Button small kind="ghost" icon="external" onClick={() => api.openExternal('https://github.com/vptr-dev/deskbase/releases')}>View releases</Button></Row>
          </details>
          <details open className="set-section glass settings-disclosure" data-section="about">
            <summary><h3>About Deskbase</h3></summary>
            <Row label="Source code"><Button small kind="ghost" icon="external" onClick={() => api.openExternal('https://github.com/vptr-dev/deskbase')}>GitHub</Button></Row>
          </details>
        </div>
      </div>
    </div>
  )
}

function PresetEditor(): JSX.Element {
  const presets = useData((d) => d.assistant.settings.presets)
  const set = (fn: (list: AssistantPreset[]) => void): void => act((d) => { fn(d.assistant.settings.presets) }, { key: 'aipresets' })
  return (
    <div className="preset-list">
      {presets.map((p) => (
        <div key={p.id} className="preset-edit">
          <div className="row gap-sm">
            <IconPickerButton size="sm" value={p.icon} onChange={(v) => set((l) => { const x = l.find((y) => y.id === p.id); if (x) x.icon = v })} />
            <input className="input input-sm grow" value={p.name} placeholder="Name" onChange={(e) => set((l) => { const x = l.find((y) => y.id === p.id); if (x) x.name = e.target.value })} />
            <button className="icon-btn" title="Delete" onClick={() => set((l) => { l.splice(l.findIndex((y) => y.id === p.id), 1) })}><Icon name="trash" size={13} /></button>
          </div>
          <textarea className="input input-area" rows={2} value={p.instructions} placeholder="How the assistant should act in this role" onChange={(e) => set((l) => { const x = l.find((y) => y.id === p.id); if (x) x.instructions = e.target.value })} />
        </div>
      ))}
      <div className="row gap-sm">
        <Button small kind="ghost" icon="plus" onClick={() => set((l) => { l.push({ id: Math.random().toString(36).slice(2, 10), name: 'New role', icon: 'sparkle', instructions: '' }) })}>Add a role</Button>
        <Button small kind="ghost" icon="restore" onClick={() => act((d) => { d.assistant.settings.presets = DEFAULT_PRESETS.map((p) => ({ ...p })) })}>Built-in roles</Button>
      </div>
    </div>
  )
}

function AssistantSettings(): JSX.Element {
  const [cfg, setCfg] = useState<AiConfig | null>(null)
  const st = useData((d) => d.assistant.settings)
  useEffect(() => { api.ai.getConfig().then(setCfg).catch(() => {}) }, [])
  const set = (fn: (s: AssistantSettingsT) => void, key?: string): void => act((d) => { fn(d.assistant.settings) }, key ? { key } : undefined)
  return (
    <>
      {!cfg ? <div className="muted small">Loading model setup…</div> : <ModelSetup config={cfg} onChange={setCfg} />}
      <Row label="Access" sub={{ none: 'Only what you type in the chat', read: 'Read your workspace and enabled connections', ask: 'Read your sources and review suggested workspace changes', auto: 'Read your sources and apply workspace changes with undo' }[st.access]}>
        <Segmented small value={st.access} onChange={(v) => set((s) => { s.access = v })} options={[{ value: 'none', label: 'Nothing' }, { value: 'read', label: 'Read' }, { value: 'ask', label: 'Ask first' }, { value: 'auto', label: 'Do it' }]} />
      </Row>
      <PreferenceGroup label="Assistant appearance and context">
        <Row label="Chat layout"><Segmented small value={st.presentation ?? 'default'} options={[
          {value:'default',label:'Comfortable'},{value:'compact',label:'Compact'},{value:'reading',label:'Reading'}
        ]} onChange={presentation=>set(s=>{s.presentation=presentation})}/></Row>
        <Row label="Sidebar width"><input type="range" aria-label="Assistant sidebar width" min={300} max={600} step={10} value={st.sidebarWidth ?? 380}
          onChange={event=>set(s=>{s.sidebarWidth=Number(event.target.value)},'assistantwidth')}/><output>{st.sidebarWidth??380} px</output></Row>
        <Row label="Include the current view" sub="Let the Assistant use the page or app view you are looking at, subject to its access setting.">
          <Toggle checked={st.includeCurrentView!==false} onChange={includeCurrentView=>set(s=>{s.includeCurrentView=includeCurrentView})}/>
        </Row>
      </PreferenceGroup>
      <PreferenceGroup label="Response preferences">
      <Row label="About you" sub="Sent with every chat: who you are, what you are working on, how you like answers">
        <textarea className="input input-area w-320" rows={3} value={st.instructions} placeholder="I'm a student; keep plans light and use 24-hour times." onChange={(e) => set((s) => { s.instructions = e.target.value }, 'aiinstr')} />
      </Row>
      <Row label="Length"><Segmented small value={st.length} onChange={(v) => set((s) => { s.length = v })} options={[{ value: 'short', label: 'Short' }, { value: 'normal', label: 'Normal' }, { value: 'long', label: 'Long' }]} /></Row>
      <Row label="Creativity" sub="Local, OpenAI, Gemini and OpenRouter models; Claude models choose their own">
        <Toggle checked={st.temperature !== null} onChange={(v) => set((s) => { s.temperature = v ? 0.7 : null })} />
        {st.temperature !== null && <><input type="range" min={0} max={1.5} step={0.1} value={st.temperature} onChange={(e) => set((s) => { s.temperature = Number(e.target.value) }, 'aitemp')} /><span className="muted small w-40">{st.temperature.toFixed(1)}</span></>}
      </Row>
      <Row label="Thinking" sub="How hard Claude models think before answering"><Segmented small value={st.effort} onChange={(v) => set((s) => { s.effort = v })} options={[{ value: 'low', label: 'Quick' }, { value: 'medium', label: 'Normal' }, { value: 'high', label: 'Deep' }]} /></Row>
      </PreferenceGroup>
      <PreferenceGroup label="Roles"><PresetEditor /></PreferenceGroup>
    </>
  )
}

function updText(u: UpdateStatus): string {
  switch (u.state) {
    case 'checking': return 'Checking…'
    case 'none': return 'You have the latest version'
    case 'available': return `Version ${u.version} found, downloading`
    case 'downloading': return `Downloading ${u.percent}%`
    case 'ready': return 'Version ' + u.version + ' is ready. Restart when you are ready to install it.'
    case 'error': return `Could not check: ${u.message}`
    case 'dev': return 'Updates are off in development builds'
    default: return 'Ready to check for updates'
  }
}

function TagManager(): JSX.Element {
  const data = useData(d => d)
  const [selected, setSelected] = useState('')
  const [name, setName] = useState('')
  const [color, setColor] = useState(TAG_COLOR)
  return <details><summary>Task and journal tags</summary><form className="row gap-sm wrap" onSubmit={e => {
    e.preventDefault()
    const next = cleanTag(name)
    if (!next) return
    act(d => {
      if (selected && selected !== next) renameTag(d, selected, next)
      d.tags[next] = color
    })
    setSelected(next)
    setName(next)
  }}>
    <label>Tag<select className="input" value={selected} onChange={e => {
      const tag = e.target.value
      setSelected(tag); setName(tag); setColor(data.tags[tag] || TAG_COLOR)
    }}><option value="">New tag</option>{tagChoices(data).map(tag => <option key={tag}>{tag}</option>)}</select></label>
    <label>Name<input required className="input" value={name} onChange={e => setName(e.target.value)} /></label>
    <label>Color<input type="color" value={color} onChange={e => setColor(e.target.value)} /></label>
    <button className="btn btn-sm">Save tag</button>
  </form></details>
}
