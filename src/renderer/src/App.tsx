import { binding, chord, commandIds, type AppCommand } from './lib/keybinds'
import { LayoutViewContext, ModeSwitch } from './components/ModeSwitch'
import { TrashPage } from './pages/TrashPage'
import { applyActions } from './lib/assistant'
import { RoutinePromptDialog, useTimerRoutines } from './components/ButtonActions'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ConfirmationDialog } from './components/ConfirmationDialog'
import { APP_VIEWS, act, boot, createPage, duplicatePage, flushSave, toast, getData, isView, onConfetti, openPage, openView, openSettings, redo, renamePageTitle, reopenOverlay, setOverlay, setSettings, setAppearance, trashPage, undo, updatePage, useApp, useData } from './store'
import { api } from './lib/api'
import { COVERS, coverStyle, typeInfo } from './lib/defaults'
import { pickImageData } from './lib/image'
import { WorkspacePassword } from './components/WorkspacePassword'
import { exportPageMarkdown } from './lib/exporters'
import { MovePageDialog } from './components/MovePage'
import { habitWeek } from './lib/habits'
import { playLevelUp } from './lib/sound'
import { uid } from './lib/util'
import { Sidebar } from './components/Sidebar'
import { Glyph, Icon } from './components/Icon'
import { IconPicker, IconPickerButton, MenuButton, Modal, Popover, Button } from './components/ui'
import { CommandPalette, NewPageDialog, QuickAddDialog, KeybindsPage } from './components/Overlays'
import { AppMenu } from './components/AppMenu'
import { ToolBody } from './pages/ToolBody'
import { DocPage, BlockEditor, QuickPageNote } from './pages/DocPage'
import { FocusMini, focusActions } from './pages/FocusPage'
import { DatabasePreviewDialog, RowProps } from './pages/DatabasePage'
import { DesktopPage } from './pages/DesktopPage'
import { SincePage } from './pages/SincePage'
import { TimePage } from './pages/TimePage'
import { taskReminderAt } from './lib/recurrence'
import { SettingsPage } from './pages/SettingsPage'
import { AppearancePage } from './pages/AppearancePage'
import type { Page } from './types'
import { AssistantPage, AssistantPanel, toggleAssistant, useAssistant } from './components/Assistant'
import { NotionImportDialog } from './components/NotionImport'
import { ValuesDialog } from './components/Values'
import { HistoryDialog } from './components/History'
import { applyImport, refreshFromNotion } from './lib/importer'
import { loadFeed, startConnections, useFeeds, useMedia } from './lib/connections'
import { fireReminders, workspaceQuiet } from './lib/reminders'
import { dueFastingWindow } from './lib/timeTracking'
import { ConnectionsPage } from './pages/ConnectionsPage'
import { isDesktop } from './lib/api'
import { accentInk, applyCustomCss, applyLook, readableOn } from './lib/look'
import { activePanels, addDesktopWidget, addSpace, runCommand, showPageOnDesktop, startDesktop, switchSpace, useDesk } from './lib/desktop'
import { pagePanel } from '../../shared/page-panel-sources'
import { PanelLinksDialog } from './components/PanelLinks'
import { WIDGETS } from './components/Widgets'
import { watchHistory } from './lib/history'
import { WindowControls } from './components/WindowControls'
import { PagePicker, Backlinks, PageOutline } from './components/Blocks'
import { TabLayoutView, TabStrip, StartView, endTabDrag, startTabDrag, tabLook } from './components/Tabs'
import { closeTab, cycleTab, detachTab, goBack, goForward, newTab, openFromClick, reopenTab, restoreTabs, splitTab, switchTab, useTabs } from './lib/tabs'
import { layoutTabs, type TabEdge } from './lib/tabLayout'
import { setPageHeaderPart, showPageHeaderPart, type PageHeaderPart } from './lib/pageHeader'

// Browser preview only: lets an import result be applied from the dev console for testing.
if (!isDesktop) (window as any).__deskApplyImport = applyImport

function Breadcrumbs({ page }: { page: Page }): JSX.Element {
  const pages = useData((d) => d.pages)
  const trail: Page[] = []
  const visited = new Set<string>()
  let p: Page | undefined = page
  while (p && !visited.has(p.id) && !p.deletedAt) {
    visited.add(p.id)
    trail.unshift(p)
    p = p.parentId ? pages[p.parentId] : p.rowOf ? pages[p.rowOf] : undefined
  }
  return (
    <nav className="crumbs" aria-label="Page path">
      {trail.length > 3 && <span className="crumb-more" title={trail.map(item => item.title || 'Untitled').join(' / ')}>… /</span>}
      {trail.slice(-3).map((c, i) => (
        <span key={c.id} className="crumb-wrap">
          {i > 0 && <span className="crumb-sep">/</span>}
          <button className="crumb" aria-current={c.id === page.id ? 'page' : undefined} title={c.title || 'Untitled'}
            onClick={(e) => openFromClick(c.id, e)} onAuxClick={(e) => { if (e.button === 1) openFromClick(c.id, e) }}>
            <Glyph value={c.icon || typeInfo(c.type).icon} size={14} color={c.iconColor || undefined} /><span>{c.title || 'Untitled'}</span>
          </button>
        </span>
      ))}
    </nav>
  )
}

function SaveIndicator(): JSX.Element {
  const saving = useApp((s) => s.saving)
  const label = saving === 'error' ? 'Save failed' : saving === 'saving' ? 'Saving…' : 'Saved'
  return <div className="save-status no-drag" data-save={saving}>
    <span role="status" title={label}><Icon name={saving === 'error' ? 'alert' : saving === 'saving' ? 'refresh' : 'check'} size={13} /><span>{label}</span></span>
    {saving === 'error' && <button className="link" type="button" onClick={() => void flushSave()}>Retry</button>}
  </div>
}

function SubpageList({ page }: { page: Page }): JSX.Element | null {
  const pages = useData((d) => d.pages)
  const embedded = new Set<string>()
  const collect = (blocks: Page['blocks']): void => {
    for (const b of blocks) {
      if ((b.type === 'tool' || b.type === 'database') && b.ref) embedded.add(b.ref)
      b.cols?.forEach(collect)
    }
  }
  collect(page.blocks)
  const kids = page.children.filter(id => !embedded.has(id)).map((c) => pages[c]).filter((c) => c && !c.deletedAt && !c.inlineTool)
  if (!kids.length) return null
  return (
    <div className="subpages">
      {kids.map((k) => (
        <button key={k.id} className="subpage" onClick={(e) => openFromClick(k.id, e)} onAuxClick={(e) => { if (e.button === 1) openFromClick(k.id, e) }} onMouseDown={(e) => { if (e.button === 1) e.preventDefault() }}>
          <Glyph value={k.icon || typeInfo(k.type).icon} size={15} color={k.iconColor || undefined} /><span className="subpage-title">{k.title || 'Untitled'}</span>
        </button>
      ))}
    </div>
  )
}

function CoverPicker({ value, onPick }: { value?: string | null; onPick: (c: string) => void }): JSX.Element {
  return (
    <div className="cover-grid">
      {COVERS.map((c) => <button key={c} title={c} aria-label={c + ' cover'} aria-pressed={c === value} className={`cover-swatch ${value === c ? 'active' : ''}`} style={{ background: `var(--cover-${c})` }} onClick={() => onPick(c)} />)}
      <CoverLink onPick={onPick} />
    </div>
  )
}

/** A cover from a web address or a picture on this computer. */
function CoverLink({ onPick }: { onPick: (c: string) => void }): JSX.Element {
  const [v, setV] = useState('')
  const use = (): void => { const t = v.trim(); if (/^https?:\/\/\S+$/i.test(t)) onPick(t) }
  const upload = async (): Promise<void> => {
    const image = await pickImageData()
    if (image) onPick(image)
  }
  return (
    <div className="cover-link">
      <input className="input input-sm" placeholder="Paste a picture's link" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') use() }} />
      <Button small onClick={use}>Use</Button>
      <Button small icon="imageUp" onClick={() => { void upload() }}>Upload</Button>
    </div>
  )
}

function PageCover({ page }: { page: Page }): JSX.Element | null {
  const [el, setEl] = useState<HTMLElement | null>(null)
  const style = coverStyle(page.cover)
  if (!style) return null
  return (
    <div className="page-cover" data-picker-open={!!el} style={style}>
      {!page.locked && (
        <div className="page-cover-actions">
          <Button small onClick={(e) => setEl(e.currentTarget as HTMLElement)}>Change cover</Button>
          <Button small onClick={() => updatePage(page.id, (p) => { p.cover = null })}>Remove</Button>
        </div>
      )}
      {el && <Popover anchor={el} onClose={() => setEl(null)} width={300} align="end"><CoverPicker value={page.cover} onPick={(c) => { updatePage(page.id, (p) => { p.cover = c }); setEl(null) }} /></Popover>}
    </div>
  )
}

function PageView({ id, active, pageActions }: { id: string; active: boolean; pageActions?: React.ReactNode }): JSX.Element | null {
  const page = useData((d) => d.pages[id])
  const [draftTitle, setDraftTitle] = useState<string | null>(null)
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === "dark")
  useEffect(() => {
    const root = document.documentElement
    const observer = new MutationObserver(() => setDark(root.dataset.theme === "dark"))
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] })
    return () => observer.disconnect()
  }, [])
  const titleRef = useRef<HTMLTextAreaElement>(null)
  const titleId = useId()
  const pageRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if ((window as any).__lastCreated === id && page && pageRef.current?.closest('[data-tab-active="true"]')) titleRef.current?.focus()
  }, [id])
  if (!page) return null
  const info = typeInfo(page.type)
  const showNotes = page.type !== 'doc' && page.type !== 'project' && page.view?.notes
  const listPage = page.type === 'list' || page.type === 'reading'
  const hasCover = !!page.cover && showPageHeaderPart(page, 'cover')
  return (
    <LayoutViewContext.Provider value={!!page.locked}>
    <div ref={pageRef} style={page.accent ? { "--accent":page.accent, "--accent-ink":accentInk(page.accent, dark), "--on-accent":readableOn(page.accent), "--on-accent-ink":readableOn(accentInk(page.accent, dark)) } as React.CSSProperties : undefined} className={`page page-content ${page.fullWidth || ['calendar', 'board', 'project', 'database', 'dashboard'].includes(page.type) ? 'full' : ''} page-${page.type} ${hasCover ? 'page-has-cover' : ''}`}>
      {hasCover && <PageCover page={page} />}
      <div className="page-top">
      {pageActions && <div className="page-options no-drag">{pageActions}</div>}
      <div className="page-header">
        {page.icon && showPageHeaderPart(page, 'icon') && (page.locked ? <Glyph value={page.icon} size={42} color={page.iconColor} /> : <IconPickerButton size="lg" value={page.icon} placeholder={info.icon} color={page.iconColor} onColor={(c) => updatePage(id, (p) => { p.iconColor = c || undefined })} onChange={(icon) => updatePage(id, (p) => { p.icon = icon })} />)}
        <textarea
          ref={titleRef}
          id={active ? `title-${id}` : titleId}
          aria-label="Page title"
          className="page-title"
          rows={1}
          placeholder="Untitled"
          value={draftTitle ?? page.title}
          readOnly={page.locked}
          title={page.title}
          onChange={e => setDraftTitle(e.target.value)}
          onBlur={e => {
            if (draftTitle !== null) renamePageTitle(id, e.currentTarget.value)
            setDraftTitle(null)
          }}
          onKeyDown={(e) => {
            if (!page.locked && e.key === 'Enter') {
              e.preventDefault()
              e.currentTarget.blur()
              if (page.type === 'doc') pageRef.current?.querySelector<HTMLTextAreaElement>('.blocks textarea')?.focus()
            } else if (e.key === 'Escape' && draftTitle !== null) {
              e.currentTarget.value = page.title
              e.currentTarget.blur()
            }
          }}
        />
      </div>
      </div>
      {page.rowOf && showPageHeaderPart(page, 'properties') && <RowProps rowId={page.id} />}
      <SubpageList page={page} />
      {showNotes && !listPage && <div className="page-notes glass">
        <BlockEditor pageId={id} locked={page.locked} />
        {page.locked && <QuickPageNote pageId={id} />}
      </div>}
      {page.type!=='doc' && page.type!=='project' && (listPage || !showNotes) && (!page.locked || page.blocks.some(block=>block.text || block.type!=='p')) && <details className="list-notes"
        open={page.blocks.some(block=>block.type!=='p'||!!block.text.trim()) || undefined}>
        <summary>Page blocks</summary><BlockEditor pageId={id} locked={page.locked} compatibleOnly={listPage} />
      </details>}
      {page.type === 'doc' ? <DocPage pageId={page.id} /> : <ToolBody page={page}
        projectNotes={page.type === 'project' ? <BlockEditor pageId={page.id} locked={page.locked} /> : undefined} />}
      {page.type !== 'dashboard' && <Backlinks pageId={id} />}
    </div>
    </LayoutViewContext.Provider>
  )
}

function Toasts(): JSX.Element {
  const toasts = useApp((s) => s.toasts)
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast glass-strong toast-${t.kind ?? 'info'}`}>
          {t.icon && <span className="toast-icon"><Icon name={t.icon} size={15} /></span>}
          <span>{t.text}</span>
          {t.undo && <button className="link" onClick={() => { undo(); useApp.setState((s) => ({ toasts: s.toasts.filter((x) => x.id !== t.id) })) }}>Undo</button>}
        </div>
      ))}
    </div>
  )
}

function Confetti(): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    onConfetti(() => {
      const c = ref.current
      if (!c) return
      if (getData().settings.sounds) playLevelUp()
      const ctx = c.getContext('2d')!
      // shown only while it plays: an idle full-window canvas would block dragging the window
      c.classList.add('on')
      c.width = window.innerWidth
      c.height = window.innerHeight
      const colors = ['#0a84ff', '#30d158', '#ff9f0a', '#ff375f', '#bf5af2', '#ffd60a']
      const parts = Array.from({ length: 140 }, () => ({ x: c.width / 2, y: c.height / 3, vx: (Math.random() - 0.5) * 14, vy: Math.random() * -12 - 3, r: Math.random() * 5 + 3, c: colors[Math.floor(Math.random() * colors.length)], a: Math.random() * Math.PI }))
      let frame = 0
      const step = (): void => {
        ctx.clearRect(0, 0, c.width, c.height)
        for (const p of parts) {
          p.x += p.vx; p.y += p.vy; p.vy += 0.35; p.vx *= 0.99; p.a += 0.1
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 2, p.r, p.r * 0.6); ctx.restore()
        }
        if (++frame < 150) requestAnimationFrame(step)
        else { ctx.clearRect(0, 0, c.width, c.height); c.classList.remove('on') }
      }
      step()
    })
  }, [])
  return <canvas ref={ref} className="confetti" />
}

function useAppearance(): void {
  const s = useData((d) => d.settings)
  habitWeek.start = s.weekStart
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const fn = (e: MediaQueryListEvent): void => setSystemDark(e.matches)
    mq.addEventListener('change', fn)
    return () => mq.removeEventListener('change', fn)
  }, [])
  useEffect(() => { api.setTheme(s.theme) }, [s.theme])
  useEffect(() => { api.setShell({ closeToTray: s.closeToTray, quickAddHotkey: s.quickAddHotkey, quickAddKey:s.quickAddKey }).catch(() => {}) }, [s.closeToTray, s.quickAddHotkey,s.quickAddKey])
  useEffect(() => api.onQuickAdd(() => setOverlay('quickAdd')), [])
  const windowMaterial = s.look.surface === 'solid' ? 'mica' : s.look.surface === 'clear' || s.backdrop === 'mica' ? 'acrylic' : s.material
  useEffect(() => {
    let active = true
    void api.info().then(info => {
      if (active && info.micaSupported && info.material !== windowMaterial) return api.setMaterial(windowMaterial)
    }).catch(() => {})
    return () => { active = false }
  }, [windowMaterial])
  useEffect(() => api.onOpenPage((id) => openPage(id)), [])
  const dark = s.theme === 'dark' || (s.theme === 'system' && systemDark)
  const [windowsAccent, setWindowsAccent] = useState<string | null>(null)
  useEffect(() => {
    let active = true
    let received = false
    const stop = api.onWindowsAccent(color => {
      received = true
      if (active) setWindowsAccent(color)
    })
    void api.windowsAccent().then(color => {
      if (active && !received) setWindowsAccent(color)
    }).catch(() => {})
    return () => { active = false; stop() }
  }, [])
  useEffect(() => { applyLook(document.documentElement, s, dark, windowsAccent) }, [dark, s, windowsAccent])
  useEffect(() => { applyCustomCss(document, s.look.customCss) }, [s.look.customCss])
  useEffect(() => {
    let active = true
    void api.info().then(info => {
      if (!active) return
      const nativeBackdrop = info.micaSupported && windowMaterial !== 'none' &&
        (s.look.surface !== 'glass' || s.backdrop === 'mica')
      document.documentElement.classList.toggle('mica', nativeBackdrop)
    }).catch(() => {})
    return () => { active = false }
  }, [windowMaterial, s.backdrop, s.look.surface])
}

/** Keeps pages imported from the Notion app up to date. */
function useNotionSync(): void {
  const on = useData((d) => d.settings.notionSync)
  const ready = useApp((s) => s.ready)
  useEffect(() => {
    if (!on || !ready || !isDesktop) return
    const run = (): void => {
      const d = getData()
      // Pages from the Notion app; pages from a Notion connection refresh with the connection.
      const ids = Object.values(d.pages).filter((p) => p.source?.kind === 'notion' && !p.source.via && !p.deletedAt && !p.rowOf && (!p.parentId || !d.pages[p.parentId]?.source)).map((p) => p.id)
      if (ids.length) refreshFromNotion(ids, true).catch(() => {})
    }
    const first = setTimeout(run, 4000)
    const id = setInterval(run, 30 * 60 * 1000)
    return () => { clearTimeout(first); clearInterval(id) }
  }, [on, ready])
}

function useConnections(): void {
  const ready = useApp((s) => s.ready)
  useEffect(() => (ready ? startConnections() : undefined), [ready])
}

function useDesktopWidgets(): void {
  const ready = useApp((s) => s.ready)
  useEffect(() => (ready ? startDesktop() : undefined), [ready])
  useEffect(() => (ready ? watchHistory() : undefined), [ready])
  // Unpackaged runs and the browser preview only: lets automated checks drive the app.
  useEffect(() => {
    api.info().then((i) => { if (!i.packaged) (window as any).__desk = { act, getData, addDesktopWidget, runCommand, addSpace, switchSpace, applyImport, api, openView, setOverlay, openPage, useFeeds, useMedia, loadFeed, applyActions, undo, redo,
      panelCatalog: () => WIDGETS.map(({type,name,config}) => ({type,name,config,desktopOnly:false}))
    } }).catch(() => {})
  }, [])
}

const splitEdges: Record<string, TabEdge | undefined> = { arrowleft: 'left', arrowright: 'right', arrowup: 'top', arrowdown: 'bottom' }

function runAppShortcut(command: AppCommand): void {
  switch (command) {
    case 'search': setOverlay(useApp.getState().overlay === 'search' ? null : 'search'); break
    case 'newPage': setOverlay('newPage', { parentId: null }); break
    case 'save': flushSave(); break
    case 'sidebar': setSettings(s => { s.sidebarCollapsed = !s.sidebarCollapsed }); break
    case 'settings': openSettings(); break
    case 'assistant': toggleAssistant(); break
    case 'keybinds': openView('@keybinds'); break
    case 'values': setOverlay('values'); break
    case 'appearance': openView('@appearance'); break
    case 'theme': setAppearance(s => { s.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark' }); break
    case 'newTab': newTab(); break
    case 'closeTab': closeTab(); break
    case 'reopen': reopenTab(); break
    case 'next': cycleTab(1); break
    case 'previous': cycleTab(-1); break
    case 'back': goBack(); break
    case 'forward': goForward(); break
    case 'desktop': openView('@desktop'); break
    case 'panels': runCommand('', 'toggle'); break
  }
}

function useShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const mod = e.ctrlKey || e.metaKey
      const typing = (e.target as HTMLElement)?.closest?.('input, textarea, [contenteditable]')
      const k = e.key.toLowerCase()
      const edge = splitEdges[k]
      if (e.defaultPrevented || document.querySelector('.confirm-action')) return
      const combo = chord(e)
      const command = commandIds.find(id => binding(getData().settings, id) === combo)
      if (command) {
        e.preventDefault()
        runAppShortcut(command)
        return
      }
      if(e.key==='F6' && !useApp.getState().overlay && !document.querySelector('[role=dialog]')){
        const focused=document.activeElement
        const sidebar=document.querySelector<HTMLElement>('.sidebar:not([aria-hidden=true])')
        const panes=Array.from(document.querySelectorAll<HTMLElement>('.tab-pane > .scroll'))
        const hosts=Array.from(document.querySelectorAll<HTMLElement>('.main [data-widget-host]')).filter(el=>el.getClientRects().length)
        const panel=hosts.find(el=>el.contains(focused)) || hosts[0]
        const regions=[sidebar,...panes,panel].filter((el):el is HTMLElement=>!!el)
        if(!regions.length)return
        const index=panel?.contains(focused)?regions.indexOf(panel):regions.findIndex(el=>el.contains(focused))
        const next=regions[index<0?(e.shiftKey?regions.length-1:0):(index+(e.shiftKey?regions.length-1:1))%regions.length]
        next.tabIndex=-1
        next.focus()
        e.preventDefault()
      }
      else if(e.altKey && e.shiftKey && !mod && k==='r' && reopenOverlay())e.preventDefault()
      else if (mod && e.altKey && !e.shiftKey && !typing && edge) {
        const { tabs, active, split } = useTabs.getState()
        const at = tabs.findIndex(tab => tab.id === active)
        const splitIds = layoutTabs(split)
        const other = [...tabs.slice(at + 1), ...tabs.slice(0, at)].find(tab => !splitIds.includes(tab.id))
        if (other) splitTab(other.id, active, edge)
        e.preventDefault()
      }
      else if (mod && e.altKey && k === 'enter' && !typing) { e.preventDefault(); detachTab(useTabs.getState().active) }
      else if (mod && e.altKey && !e.shiftKey && !typing && (k === 'p' || k === 'r')) {
        if (k === 'r' && useApp.getState().current !== '@desktop') return
        const selected = useDesk.getState().selected
        const panels = activePanels()
        const panel = panels.find(item => item.id === selected) ?? panels[0]
        if (panel) { e.preventDefault(); runCommand(panel.id, k === 'r' ? 'reset-position' : 'edit') }
      }
      else if (mod && e.altKey && /^[1-9]$/.test(k) && !typing) {
        const id = layoutTabs(useTabs.getState().split)[Number(k) - 1]
        if (id) { e.preventDefault(); switchTab(id) }
      }
      else if (mod && e.key === 'PageDown') { e.preventDefault(); cycleTab(1) }
      else if (mod && e.key === 'PageUp') { e.preventDefault(); cycleTab(-1) }
      else if (mod && (k === '=' || k === '+')) { e.preventDefault(); setSettings((s) => { s.fontSize = Math.min(18, s.fontSize + 1) }) }
      else if (mod && k === '-') { e.preventDefault(); setSettings((s) => { s.fontSize = Math.max(12, s.fontSize - 1) }) }
      else if (mod && k === '0') { e.preventDefault(); setSettings((s) => { s.fontSize = 14 }) }
      else if (mod && !e.altKey && /^[1-9]$/.test(k)) {
        e.preventDefault()
        const d = getData()
        const id = d.rootOrder.filter((r) => !d.pages[r]?.deletedAt)[Number(k) - 1]
        if (id) openPage(id)
      }
      else if (mod && k === 'z' && !typing) { e.preventDefault(); if (e.shiftKey) redo(); else undo() }
      else if (mod && k === 'y' && !typing) { e.preventDefault(); redo() }
      else if (e.altKey && !mod && e.key === 'ArrowLeft') { e.preventDefault(); goBack() }
      else if (e.altKey && !mod && e.key === 'ArrowRight') { e.preventDefault(); goForward() }
    }
    window.addEventListener('keydown', onKey)
    const onMouse = (e: MouseEvent): void => { if (e.button === 3) goBack(); if (e.button === 4) goForward() }
    window.addEventListener('mouseup', onMouse)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('mouseup', onMouse) }
  }, [])
}

/** Fires task reminders and the focus timer once per second. */
function useTicker(): void {
  useEffect(() => {
    let n = 0
    const id = setInterval(() => {
      focusActions.tick()
      let d = getData()
      const refresh = n++ % 15 === 0
      if (refresh && d.fasting && dueFastingWindow(d.fasting)) {
        act(draft => {
          const log = draft.fasting
          const due = log && dueFastingWindow(log)
          if (!due || !log?.schedule) return
          log.schedule.lastStart = due.start
          log.sessions.push({id:`fast-${due.start}`,start:due.start,target:due.end})
        }, {history:false})
        d = getData()
      }
      if (!d.settings.notifications || workspaceQuiet(d)) return
      if (refresh) fireReminders(d)
      const now = Date.now()
      const due = Object.values(d.tasks).filter(t => {
        if (t.done) return false
        const at = taskReminderAt(t)
        return at != null && at <= now && (!t.reminded || (t.reminderBeforeMinutes != null && t.remindedFor !== at))
      })
      if (due.length) {
        for (const t of due) api.notify('Reminder', t.title)
        act((dr) => { for (const t of due) {
          const task = dr.tasks[t.id]
          if (task) { task.reminded = true; task.remindedFor = taskReminderAt(t) ?? undefined }
        } }, { history: false })
      }
    }, 1000)
    return () => clearInterval(id)
  }, [])
}

export function App(): JSX.Element {
  return <MainApp />
}

function TabPane({ tab, current, active, split, positions, pageActions }: {
  tab: string; current: string | null; active: boolean; split: boolean; positions: Map<string, number>; pageActions: (page: Page) => JSX.Element
}): JSX.Element {
  const view = isView(current) ? current : null
  const page = useData(data => current ? data.pages[current] : undefined)
  const scroll = useRef<HTMLDivElement>(null)
  const location = tab + ':' + (current ?? 'home')
  useLayoutEffect(() => {
    if (scroll.current && view !== '@settings') scroll.current.scrollTop = positions.get(location) ?? 0
  }, [location, positions, view])
  const look = tabLook(current, page ? { [page.id]: page } : {})
  const activate = (): void => { if (!active) switchTab(tab) }
  return <section className="tab-pane" data-tab-active={active} aria-label={split ? look.title : undefined} data-outline={page?.view?.outline === true || undefined}
    onPointerDownCapture={split ? activate : undefined} onFocusCapture={split ? activate : undefined}>
    {split && <button type="button" className="tab-pane-title" title={look.title} onClick={activate}
      draggable onDragStart={e => startTabDrag(e, tab)} onDragEnd={endTabDrag}>
      <Glyph value={look.icon} size={14} color={look.color} /><span>{look.title}</span>
    </button>}
    <div className="scroll" ref={scroll} tabIndex={view === '@settings' ? 0 : undefined} key={location}
      onScroll={event => {
        positions.delete(location)
        positions.set(location, event.currentTarget.scrollTop)
        if (positions.size > 80) positions.delete(positions.keys().next().value!)
      }}>
      {view === '@settings' ? <SettingsPage /> : view === '@desktop' ? <DesktopPage key="desktop" /> : view === '@keybinds' ? <KeybindsPage /> :
        view === '@habits' || view === '@since' ? <SincePage /> : view === '@time' ? <TimePage /> :
        view === '@appearance' ? <AppearancePage key="appearance" /> : view === '@assistant' ? <AssistantPage key="assistant" /> :
        view === '@connections' ? <ConnectionsPage key="connections" /> : view === '@trash' ? <TrashPage /> :
        page && !page.deletedAt ? <PageView key={page.id} id={page.id} active={active} pageActions={pageActions(page)} /> : <StartView />}
    </div>
    {page?.view?.outline === true && <PageOutline pageId={page.id} />}
  </section>
}

function MainApp(): JSX.Element {
  const [pageArt, setPageArt] = useState<{ id: string; kind: 'cover' | 'icon' } | null>(null)
  const ready = useApp((s) => s.ready)
  const current = useApp((s) => s.current)
  const activeTab = useTabs(s => s.active)
  const tabs = useTabs(s => s.tabs)
  const layout = useTabs(s => s.split)
  const split = layoutTabs(layout).includes(activeTab) ? layout : null
  const scrollPositions = useRef(new Map<string, number>())
  const overlay = useApp((s) => s.overlay)
  const [embedId, setEmbedId] = useState<string | null>(null)
  const embedIn = (id: string): void => {
    if (!embedId) return
    if (getData().pages[id]?.locked) { toast('Unlock this page to add a tool'); return }
    updatePage(id, p => {
      const at = p.blocks.at(-1)
      p.blocks.splice(at?.type === 'p' && !at.text ? p.blocks.length - 1 : p.blocks.length, 0, { id: uid(), type: 'tool', text: '', ref: embedId })
      if (p.blocks.at(-1)?.type !== 'p') p.blocks.push({ id: uid(), type: 'p', text: '' })
    })
    setEmbedId(null); openPage(id)
  }
  const collapsed = useData((d) => d.settings.sidebarCollapsed)
  const page = useData((d) => (current ? d.pages[current] : undefined))
  const canUndo = useApp((s) => s.canUndo)
  const canRedo = useApp((s) => s.canRedo)
  const assistantOpen = useAssistant((s) => s.open)
  const assistantVisible = assistantOpen && current !== '@assistant'
  const [locked,setLocked]=useState(false),[bootError,setBootError]=useState('')
  const load=():void=>{setBootError('');api.vaultStatus().then(async v=>{setLocked(v.locked);if(!v.locked)await boot()}).catch(e=>setBootError(e.message))}
  useEffect(load, [])
  useEffect(() => { if (ready) restoreTabs() }, [ready])
  useAppearance()
  useShortcuts()
  useTimerRoutines(ready)
  useTicker()
  useNotionSync()
  useConnections()
  useDesktopWidgets()
  if (!ready) return <main className="boot">{locked?<section className="panel glass"><h2>Unlock Deskbase</h2><WorkspacePassword mode="unlock" onDone={load}/></section>:bootError?<section role="alert">{bootError}{isDesktop&&<button className="btn" onClick={()=>api.openDataFolder()}>Open data folder</button>}<button className="btn" onClick={load}>Retry</button></section>:null}</main>
  const view = isView(current) ? current : null
  const pageActions = (page: Page): JSX.Element => (
    <MenuButton key={page.id} align="end" popoverClass="page-options-popover" title="Page settings" icon="ellipsis" items={[
                { label: page.locked ? 'Switch to Edit mode' : 'Switch to View mode', icon: page.locked ? 'edit' : 'eye',
                  onClick: () => updatePage(page.id, p => { p.locked = !p.locked }) },
                { label: page.favorite ? 'Unpin page' : 'Pin page', icon: 'star', onClick: () => updatePage(page.id, (p) => { p.favorite = !p.favorite }) },
                { label: 'Page appearance', heading: true },
                ...([
                { label: page.cover ? 'Change cover' : 'Add cover', icon: 'image', disabled: page.locked, onClick: () => setPageArt({ id: page.id, kind: 'cover' }) },
                ...(page.cover ? [{ label: 'Remove cover', icon: 'x', disabled: page.locked, onClick: () => updatePage(page.id, p => { p.cover = null }) }] : []),
                { label: page.icon ? 'Change icon' : 'Add icon', icon: 'smile', disabled: page.locked, onClick: () => setPageArt({ id: page.id, kind: 'icon' }) },
                ...(['icon', 'cover', ...(page.rowOf ? ['properties'] : [])] as PageHeaderPart[]).map(part => ({
                  label: `Show ${part}`, checked: showPageHeaderPart(page, part),
                  onClick: () => updatePage(page.id, p => setPageHeaderPart(p, part, !showPageHeaderPart(p, part)))
                })),
                ...(page.type === 'doc' ? [{ label: 'Show word count', checked: page.view?.wordCount !== false, onClick: () => updatePage(page.id, p => { (p.view ??= {}).wordCount = p.view?.wordCount === false }) }] : []),
                { label: 'Table of contents', icon: 'toc', checked: !!page.view?.outline, onClick: () => updatePage(page.id, p => { (p.view ??= {}).outline = !p.view?.outline }) },
                { label: 'Full width', checked: !!page.fullWidth, onClick: () => updatePage(page.id, (p) => { p.fullWidth = !p.fullWidth }) },
                { label: 'Page tools', heading: true },
                { label: page.rowOf ? 'Template for new rows' : 'Use as a template', checked: !!page.template, onClick: () => updatePage(page.id, (p) => { p.template = !p.template || undefined }) },
                ...(page.type !== 'doc' ? [{ label: 'Show notes area', checked: !!page.view?.notes, onClick: () => updatePage(page.id, (p) => { p.view = { ...(p.view ?? {}), notes: !p.view?.notes } }) }] : []),
                { divider: true, label: '' },
                ...(page.type !== 'doc' ? [{ label: 'Add to a normal page…', icon: 'pageLink', onClick: () => setEmbedId(page.id) }] : []),
                { label: 'Add subpage', icon: 'plus', onClick: () => setOverlay('newPage', { parentId: page.id }) },
                { label: 'Duplicate', icon: 'copy', onClick: () => duplicatePage(page.id) },
                { label: 'Move to…', icon: 'folder', onClick: () => setOverlay('movePage', { pageId: page.id }) },
                { label: 'Page accent', icon: 'palette', onClick: () => {const input=document.createElement('input'); input.type='color'; input.value=page.accent||'#6488cc'; input.onchange=()=>updatePage(page.id,p=>{p.accent=input.value}); input.click()} },
                ...(page.accent?[{ label:'Reset page accent',onClick:()=>updatePage(page.id,p=>{delete p.accent}) }]:[]),
                ].map(item => ({ ...item, disabled: !!page.locked }))),
                { label: 'Share and history', heading: true },
                { label: 'Print or save PDF', icon: 'download', onClick: () => window.print() },
                { label: 'Export as Markdown', icon: 'download', onClick: () => exportPageMarkdown(page.id) },
                {label:page.view?.reviewedAt?'Reviewed '+new Date(page.view.reviewedAt).toLocaleDateString()+' · Mark reviewed today':'Mark page reviewed today',icon:'check',onClick:()=>updatePage(page.id,p=>{p.view={...p.view,reviewedAt:Date.now()}})},
                ...(page.view?.reviewedAt?[{label:'Clear review date',onClick:()=>updatePage(page.id,p=>{delete p.view!.reviewedAt})}]:[]),
                { label: 'Page history' , icon: 'history', onClick: () => setOverlay('history', { pageId: page.id }) },
                ...(page.source?.kind === 'notion' ? [{ label: 'Refresh from Notion', icon: 'refresh', onClick: () => { refreshFromNotion([page.id]) } }] : []),
                ...(isDesktop && pagePanel(page) ? [{ label: 'Show on desktop', icon: 'monitor', onClick: () => showPageOnDesktop(page.id) }] : []),
                { divider: true, label: '' },
                { label: `Edited ${new Date(page.updatedAt).toLocaleString()}`, disabled: true },
                ...(!page.locked ? [{ label: 'Move to trash', icon: 'trash', danger: true, onClick: () => trashPage(page.id) }] : [])
              ]} />

  )

  return (
    <div className={`app ${collapsed ? 'sidebar-collapsed' : ''} ${assistantVisible ? 'assistant-open' : ''}`}>
      <RoutinePromptDialog/>
      <Sidebar />
      <main className="main">
        <TabStrip captionSpace={!assistantVisible} />
        <header className="topbar under-tabs">
          {collapsed && <AppMenu />}
          <button className="icon-btn no-drag" title="Back" onClick={goBack}><Icon name="left" size={15} stroke={2} /></button>
          <button className="icon-btn no-drag" title="Forward" onClick={goForward}><Icon name="right" size={15} stroke={2} /></button>
          {view ? <div className="crumbs"><span className="crumb"><Icon name={APP_VIEWS[view].icon} size={14} /> {APP_VIEWS[view].title}</span></div> : page && <Breadcrumbs page={page} />}
          <div className="spacer" />
          <FocusMini />
          <SaveIndicator />
          {page && !view && <ModeSwitch scope="Page" editing={!page.locked} onChange={editing => {
            setPageArt(null)
            act(d => {
              const target = d.pages[page.id]
              if (target && !target.deletedAt && !!target.locked === editing) target.locked = !editing
            }, { history: false })
          }} />}
          <button className="icon-btn no-drag" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo}><Icon name="undo" size={15} /></button>
          <button className="icon-btn no-drag" title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={redo}><Icon name="redo" size={15} /></button>
          <button className={`icon-btn no-drag ${assistantOpen ? 'accent' : ''}`} title="Assistant" onClick={toggleAssistant}><Icon name="sparkle" size={15} /></button>
        </header>
        <div className="tab-panes" data-split={!!split}>
          <TabLayoutView layout={split ?? activeTab} render={id => <TabPane key={id} tab={id} active={id === activeTab} split={!!split} pageActions={pageActions}
            current={id === activeTab ? current : tabs.find(tab => tab.id === id)?.page ?? null} positions={scrollPositions.current} />} />
        </div>
      </main>
      <AssistantPanel />
      {embedId && <Modal title="Add to a normal page" width={390} onClose={() => setEmbedId(null)}>
        <div className="erase-confirm"><Button small onClick={() => embedIn(createPage('doc'))}>New normal page</Button><PagePicker only="doc" onPick={embedIn} /></div>
      </Modal>}
      <WindowControls />
      <PanelLinksDialog />
      {overlay === 'search' && <CommandPalette />}
      {overlay === 'notionImport' && <NotionImportDialog />}
      {overlay === 'newPage' && <NewPageDialog />}
      {overlay === 'movePage' && <MovePageDialog />}
      {overlay === 'quickAdd' && <QuickAddDialog />}
      {overlay === 'values' && <ValuesDialog />}
      {overlay === 'history' && <HistoryDialog />}
      {overlay === 'databasePreview' && <DatabasePreviewDialog />}
      {pageArt && page && page.id === pageArt.id && <Modal title={pageArt.kind === 'icon' ? 'Page icon' : 'Page cover'} width={380} onClose={() => setPageArt(null)}>
        <div className="modal-body">{pageArt.kind === 'icon' ?
          <IconPicker color={page.iconColor} onColor={color => updatePage(page.id, p => { p.iconColor = color || undefined })} onPick={icon => { updatePage(page.id, p => { p.icon = icon; setPageHeaderPart(p, 'icon', true) }); setPageArt(null) }} /> :
          <CoverPicker value={page.cover} onPick={cover => { updatePage(page.id, p => { p.cover = cover; setPageHeaderPart(p, 'cover', true) }); setPageArt(null) }} />}
        </div>
      </Modal>}
      <ConfirmationDialog />
      <Toasts />
      <Confetti />
    </div>
  )
}
