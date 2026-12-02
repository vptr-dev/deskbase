import { ProjectLabPage } from '../components/ProjectLab'
import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Page } from '../types'
import { toast, updatePage, useData } from '../store'
import { api, isDesktop } from '../lib/api'
import { boardKey, type TrelloAccess, type TrelloBoard, type TrelloCard, type TrelloEdit } from '../../../shared/trello'
import { Button, ConfirmButton, MenuButton, Modal, Segmented } from '../components/ui'
import { TasksPage } from './TasksPage'
import { LayoutViewContext } from '../components/ModeSwitch'
import { PROJECT_TOOLS, projectTools, type ProjectTool } from '../lib/projectTools'
import { today } from '../lib/util'

type ProjectTab = ProjectTool | 'overview'

export function ProjectPage({ page, notes }: { page: Page; notes?: ReactNode }): JSX.Element {
  const allTasks = useData(d => d.tasks)
  const tasks = useMemo(() => Object.values(allTasks).filter(task => task.pageId === page.id && !task.archived), [allTasks, page.id])
  const hasSavedTasks = useMemo(() => Object.values(allTasks).some(task => task.pageId === page.id), [allTasks, page.id])
  const viewing = useContext(LayoutViewContext) || !!page.locked
  const tools = projectTools(page, hasSavedTasks)
  const [picked, setPicked] = useState<ProjectTab | undefined>()
  const wanted = (viewing ? picked : undefined) ?? page.view?.projectTab
  const tab: ProjectTab = tools.includes(wanted) ? wanted : 'overview'
  const tabs = [{ value: 'overview' as const, label: 'Overview' }, ...tools.map(tool => PROJECT_TOOLS.find(item => item.value === tool)!)]
  const status = typeof page.view?.projectStatus === 'string' ? page.view.projectStatus : ''
  const due = typeof page.view?.projectDue === 'string' ? page.view.projectDue : ''
  const completed = tasks.filter(task => task.done).length
  const overdue = tasks.filter(task => !task.done && task.due && task.due < today()).length
  const choose = (next: ProjectTab): void => {
    if (viewing) setPicked(next)
    else updatePage(page.id, p => { (p.view ??= {}).projectTab = next })
  }
  const toggleTool = (tool: ProjectTool): void => {
    const selected = tools.includes(tool)
    const next = selected ? tools.filter(item => item !== tool) : [...tools, tool]
    const nextTab = selected ? (tab === tool ? 'overview' : tab) : tool
    updatePage(page.id, p => { p.view = { ...p.view, projectTools: next, projectTab: nextTab } })
  }
  return <div className="project-page">
    <div className="project-toolbar row gap-sm wrap">
      {tabs.length > 1 && <Segmented<ProjectTab> value={tab} options={tabs} onChange={choose} />}
      {!viewing && <MenuButton icon="plus" label="Project tools" title="Manage project tools" items={PROJECT_TOOLS.map(tool => ({
        label: tool.label, icon: tool.icon, checked: tools.includes(tool.value), onClick: () => toggleTool(tool.value)
      }))} />}
    </div>
    {tab === 'overview' ? <>
      {(status || due || (tools.includes('tasks') && tasks.length > 0)) && <div className="project-overview glass">
        {status && <span><small>Status</small><strong>{status}</strong></span>}
        {due && <span><small>Target date</small><strong>{due}</strong></span>}
        {tools.includes('tasks') && tasks.length > 0 && <span><small>Completed</small><strong>{completed} of {tasks.length}</strong>
          <progress value={completed} max={tasks.length} aria-label="Project tasks completed" /></span>}
        {tools.includes('tasks') && overdue > 0 && <span><small>Overdue</small><strong>{overdue}</strong></span>}
      </div>}
      {!viewing && <details className="lab-section project-details">
        <summary>Project details</summary>
        <div className="project-meta">
          <label>Status<input className="input input-sm" value={status} placeholder="Add a status" onChange={e => {
            const value = e.target.value
            updatePage(page.id, p => { (p.view ??= {}).projectStatus = value }, 'project-status:' + page.id)
          }} /></label>
          <label>Target date<input type="date" className="input input-sm" value={due} onChange={e => {
            const value = e.target.value
            updatePage(page.id, p => { (p.view ??= {}).projectDue = value })
          }} /></label>
        </div>
      </details>}
      {notes}
    </> : tab === 'tasks' ? <TasksPage pageId={page.id} layoutReadOnly={viewing} /> : tab === 'lab' ? <ProjectLabPage page={page}/> : <TrelloWorkspace page={page} />}
  </div>
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') : 'Could not reach Trello.'
}

function ConnectBoard({ page, onClose, onConnected }: { page: Page; onClose: () => void; onConnected: (key: string, board: TrelloBoard) => void }): JSX.Element {
  const [address, setAddress] = useState(page.trelloBoard ? 'https://trello.com/b/' + page.trelloBoard : '')
  const [key, setKey] = useState('')
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const board = boardKey(address)
  const apiKey = key.trim()
  const validKey = /^[a-z\d]{32}$/i.test(apiKey)
  const submitting = useRef(false)
  const connect = async (): Promise<void> => {
    if (!board || !validKey || !token.trim() || submitting.current) return
    submitting.current = true; setBusy(true); setError('')
    try {
      const access: TrelloAccess = { key: apiKey, token: token.trim() }
      const result = await api.trello.connect(page.id, board, access)
      onConnected(board, result)
    } catch (e) { setError(errorText(e)) } finally { submitting.current = false; setBusy(false) }
  }
  return <Modal title="Connect Trello board" width={490} onClose={() => { if (!submitting.current) onClose() }}>
    <form className="project-form" onSubmit={e => { e.preventDefault(); void connect() }}>
      <div className="modal-body form">
        <label htmlFor="project-board-url">Board link</label>
        <input id="project-board-url" className="input" autoFocus placeholder="https://trello.com/b/…" value={address} onChange={e => setAddress(e.target.value)} />
        {address && !board && <small className="danger">Paste a board link containing /b/, or its eight-character short link.</small>}
        <div className="row between"><label htmlFor="project-api-key">Trello API key</label>
          <Button small kind="ghost" icon="external" onClick={() => api.openExternal('https://trello.com/apps/admin')}>Get API key</Button></div>
        <small className="muted">Open or create a Power-Up, then copy its key from Trello Auth.</small>
        <input id="project-api-key" className="input" autoComplete="off" value={key} onChange={e => setKey(e.target.value)} />
        <div className="row between"><label htmlFor="project-token">Trello token</label>
          <Button small kind="ghost" icon="external" disabled={!validKey} onClick={() => {
            const params = new URLSearchParams({ key: apiKey, name: 'Deskbase', scope: 'read,write', expiration: '30days', response_type: 'token' })
            void api.openExternal('https://trello.com/1/authorize?' + params)
          }}>Authorize token</Button></div>
        <input id="project-token" className="input" type="password" autoComplete="off" value={token} onChange={e => setToken(e.target.value)} />
        <small className="muted">Paste the token Trello gives you. Creating and moving cards requires write access. Credentials stay encrypted on this computer.</small>
        {error && <p role="alert" className="danger">{error}</p>}
      </div>
      <div className="modal-foot"><div className="spacer" /><Button disabled={busy} onClick={onClose}>Cancel</Button><Button kind="primary" type="submit" disabled={busy || !board || !validKey || !token.trim()}>{busy ? 'Connecting…' : 'Connect board'}</Button></div>
    </form>
  </Modal>
}

type CardEditor = { kind: 'create'; list: string } | { kind: 'move'; card: TrelloCard }

function TrelloWorkspace({ page }: { page: Page }): JSX.Element {
  const tasks=useData(d=>d.tasks)
  const checklistSources=Object.values(tasks).filter(t=>t.pageId===page.id && t.subtasks.length)
  const [checklist,setChecklist]=useState('')
  const [preview,setPreview]=useState(false)
  const description=checklist.trim().split('\n').map(line=>line.trim()).filter(Boolean).map(line=>'- [ ] '+line).join('\n')
  const key = page.trelloBoard
  const [data, setData] = useState<TrelloBoard | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [connecting, setConnecting] = useState(false)
  const [editor, setEditor] = useState<CardEditor | null>(null)
  const [title, setTitle] = useState('')
  const [destination, setDestination] = useState('')
  const [editError, setEditError] = useState('')
  const pending = useRef(false)
  const generation = useRef(0)
  const justConnected = useRef<string | undefined>(undefined)
  const refresh = async (board: string): Promise<void> => {
    const seq = ++generation.current
    setBusy(true); setError('')
    try {
      const boardData = await api.trello.read(page.id, board)
      if (seq === generation.current) setData(boardData)
    } catch (e) { if (seq === generation.current) setError(errorText(e)) }
    finally { if (seq === generation.current) setBusy(false) }
  }
  useEffect(() => {
    if (key && justConnected.current === key) justConnected.current = undefined
    else {
      setData(null); setError('')
      if (key && isDesktop) void refresh(key)
    }
    return () => { ++generation.current }
  }, [key, page.id])

  const disconnect = async (): Promise<void> => {
    if (pending.current) return
    pending.current = true; setBusy(true)
    try {
      await api.trello.disconnect(page.id)
      ++generation.current; setData(null); setError('')
      updatePage(page.id, p => { delete p.trelloBoard })
    } catch (e) { setError(errorText(e)) } finally { pending.current = false; setBusy(false) }
  }
  const saveCard = async (): Promise<void> => {
    if (!key || !editor || !destination || pending.current || (editor.kind === 'create' && (!title.trim() || (!!description && !preview)))) return
    pending.current = true; setBusy(true); setEditError('')
    const change: TrelloEdit = editor.kind === 'create' ? { kind: 'create', list: destination, name: title.trim(), description } : { kind: 'move', list: destination, card: editor.card.id }
    try {
      await api.trello.edit(page.id, key, change)
      setEditor(null); toast(change.kind === 'create' ? 'Card created in Trello' : 'Card moved in Trello')
      await refresh(key)
    } catch (e) { setEditError(errorText(e)) } finally { pending.current = false; setBusy(false) }
  }
  const openEditor = (value: CardEditor): void => {
    setTitle(''); setChecklist(''); setPreview(false); setEditError(''); setDestination(value.kind === 'create' ? value.list : value.card.list); setEditor(value)
  }
  return <section className="project-trello">
    <div className="project-board-head">
      <div><h2>{data?.name || 'Trello board'}</h2>
        {!key && <p className="muted">{isDesktop ? 'Connect a board to see its lists and work on cards here.' : 'Open this project in the Windows app to connect a Trello board.'}</p>}
      </div>
      <div className="row wrap gap-sm">
        {key && <Button small icon="external" onClick={() => api.openExternal('https://trello.com/b/' + key)}>Open in Trello</Button>}
        {isDesktop && key && <Button small icon="refresh" disabled={busy} onClick={() => void refresh(key)}>{busy ? 'Working…' : 'Refresh'}</Button>}
        {isDesktop && <Button small kind={key ? 'ghost' : 'primary'} icon="plug" disabled={busy} onClick={() => setConnecting(true)}>{key ? 'Connection' : 'Connect board'}</Button>}
        {key && isDesktop && !busy && <ConfirmButton label="Unlink" confirmLabel="Unlink board" icon="unlink" onConfirm={() => void disconnect()} />}
      </div>
    </div>
    {error && <p role="alert" className="danger">{error}</p>}
    {data && (!data.lists.length ? <p className="muted">This board has no open lists. Add a list in Trello to start creating cards here.</p> :
      <div className="project-columns" role="region" aria-label="Trello lists" tabIndex={0}>
        {data.lists.map(list => {
          const cards = data.cards.filter(c => c.list === list.id)
          return <section className="project-column glass" key={list.id}>
            <div className="project-column-head"><h3>{list.name}</h3><span className="muted small">{cards.length}</span></div>
            {cards.map(card => <div key={card.id} className="project-card">
              <button className="project-card-title" disabled={!card.shortLink} title="Open card in Trello" onClick={() => api.openExternal('https://trello.com/c/' + card.shortLink)}>{card.name}</button>
              <div className="row between">
                <span className="small muted">{card.due && (card.done ? 'Completed · ' : 'Due ') + new Date(card.due).toLocaleDateString()}</span>
                {data.lists.length > 1 && <button className="project-move" disabled={busy} aria-label={'Move ' + card.name} onClick={() => openEditor({ kind: 'move', card })}>Move</button>}
              </div>
            </div>)}
            <Button small kind="ghost" icon="plus" disabled={busy} onClick={() => openEditor({ kind: 'create', list: list.id })}>Add card</Button>
          </section>
        })}
      </div>)}
    {connecting && <ConnectBoard page={page} onClose={() => setConnecting(false)} onConnected={(board, value) => {
      ++generation.current; justConnected.current = board !== key ? board : undefined; setData(value); setError(''); setBusy(false); setConnecting(false)
      updatePage(page.id, p => { p.trelloBoard = board })
    }} />}
    {editor && data && <Modal title={editor.kind === 'create' ? 'Create Trello card' : 'Move Trello card'} width={440} onClose={() => { if (!pending.current) setEditor(null) }}>
      <form className="project-form" onSubmit={e => { e.preventDefault(); void saveCard() }}>
        <div className="modal-body form">
          {editor.kind === 'create' ? <><label htmlFor="project-card-name">Card title</label>
            <input id="project-card-name" autoFocus className="input" maxLength={16384} value={title} onChange={e => {setTitle(e.target.value);setPreview(false)}} />
            <label>Reuse a task checklist</label><select className="input" aria-label="Reuse task checklist" defaultValue="" onChange={e=>{
              const task=tasks[e.target.value];setChecklist(task?.subtasks.map(step=>step.title).join('\n') || '');setPreview(false)
            }}><option value="">None</option>{checklistSources.map(task=><option key={task.id} value={task.id}>{task.title}</option>)}</select>
            <label>Checklist text</label><textarea className="input" aria-label="Checklist text" maxLength={6000} value={checklist} onChange={e=>{setChecklist(e.target.value);setPreview(false)}}/>
            {description && <Button small onClick={()=>setPreview(true)}>Preview card</Button>}
            {preview && <pre className="project-card-preview">{title.trim()+'\n\n'+description}</pre>}
          </> : <strong>{editor.card.name}</strong>}
          <label htmlFor="project-list">List</label><select id="project-list" className="input" value={destination} onChange={e => {setDestination(e.target.value);setPreview(false)}}>{data.lists.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
          {editError && <p role="alert" className="danger">{editError}</p>}
        </div>
        <div className="modal-foot"><div className="spacer" /><Button disabled={busy} onClick={() => setEditor(null)}>Cancel</Button>
          <Button type="submit" kind="primary" disabled={busy || (editor.kind === 'create' ? !title.trim() || (!!description&&!preview) : destination === editor.card.list)}>{busy ? 'Saving…' : editor.kind === 'create' ? 'Create card' : 'Move card'}</Button></div>
      </form>
    </Modal>}
  </section>
}
