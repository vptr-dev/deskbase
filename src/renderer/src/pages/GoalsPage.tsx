import { habitDoneOn, habitDayTarget } from '../lib/habits'
import { logHabit } from './HabitsPage'
import { PanelRange } from '../components/PanelControls'
import { parseQuickAdd } from '../lib/quickAdd'
import { useState } from 'react'
import { act, emit, pageItems, removeItem, unemit, useData, patch, fireConfetti } from '../store'
import type { Goal, Task } from '../types'
import { COLORS, newPage } from '../lib/defaults'
import { availablePageTitle } from '../lib/pageNames'
import { goalQuantityError, goalQuantityStats, newGoalQuantity } from '../lib/goalQuantity'
import { diffDays, friendlyDay, today, uid } from '../lib/util'
import { addTask, setTaskDone } from '../store'
import { Button, ColorDots, Empty, IconPickerButton, Modal, Ring, Segmented, PreferenceGroup } from '../components/ui'
import { Glyph, Icon } from '../components/Icon'
import { GoalQuantityFields, GoalQuantityPanel } from '../components/GoalQuantityPanel'

export const goalTasks = (g: Goal, tasks: Record<string, Task>): Task[] => Object.values(tasks).filter((t) => t.goalId === g.id)

export const goalProgress = (g: Goal, tasks: Record<string, Task> = {}): number => {
  if (g.done) return 1
  if (g.progressMode === 'quantity') return g.quantity ? goalQuantityStats(g.quantity).fraction : 0
  if (g.progressMode === 'manual') return g.manual / 100
  if (g.progressMode === 'tasks') {
    const list = goalTasks(g, tasks)
    return list.length ? list.filter((t) => t.done).length / list.length : 0
  }
  return g.milestones.length ? g.milestones.filter((m) => m.done).length / g.milestones.length : 0
}

export function setGoalDone(id: string, done: boolean): void {
  act((d) => {
    const g = d.goals[id]
    if (!g || g.done === done) return
    g.done = done
    g.doneAt = done ? Date.now() : null
    if (done) emit(d, { on: 'goal', src: 'goal:' + g.id, label: g.title, scope: g.pageId })
    else unemit(d, 'goal:' + g.id)
  })
  if (done) fireConfetti()
}

function GoalEditor({ goal, onClose, measuredOnly }: { goal: Goal; onClose: () => void; measuredOnly?: boolean }): JSX.Element {
  const [g, setG] = useState(goal)
  const habits = useData(d=>Object.values(d.habits).filter(h=>!h.archived && d.pages[h.pageId] && !d.pages[h.pageId].deletedAt && !d.pages[h.pageId].template))
  const set = (p: Partial<Goal>): void => setG(current => ({ ...current, ...p }))
  const quantity = g.progressMode === 'quantity' ? g.quantity ?? newGoalQuantity() : undefined
  const canSave = Boolean(g.title.trim()) && (!quantity || !goalQuantityError(quantity, g.deadline))
  const save = (): void => {
    if (!canSave) return
    const { title, why, category, deadline, progressMode, icon, color } = g
    const fields = { habitIds:g.habitIds, title: title.trim(), why, category, deadline, progressMode, icon, color }
    if (goal.title) {
      patch('goals', goal.id, current => {
        Object.assign(current, fields)
        if (quantity) current.quantity = { ...quantity, unit: quantity.unit.trim(), entries: current.quantity?.entries ?? [] }
      })
    } else {
      act(d => {
        let owner = d.pages[g.pageId]
        if (!owner || owner.deletedAt) {
          owner = Object.values(d.pages).find(page => page.type === 'goals' && !page.deletedAt && !page.template) ?? newPage('goals', 'Goals')
          if (!d.pages[owner.id]) {
            owner.title = availablePageTitle(d.pages, owner)
            d.pages[owner.id] = owner
            d.rootOrder.push(owner.id)
          }
        }
        d.goals[g.id] = { ...g, ...fields, pageId:owner.id, order:pageItems(d.goals, owner.id).length, quantity: quantity && { ...quantity, unit: quantity.unit.trim() } }
      })
    }
    onClose()
  }
  return (
    <Modal onClose={onClose} width={600}>
      <div className="modal-head"><h3>{goal.title ? 'Edit' : 'New'} {measuredOnly ? 'aim' : 'goal'}</h3></div>
      <div className="modal-body form">
        <div className="row gap-sm">
          <IconPickerButton value={g.icon} placeholder="target" color={g.color} onChange={(icon) => set({ icon: icon || 'target' })} />
          <input id="goal-title" autoFocus className="input grow" placeholder="What do you want to achieve?" value={g.title} onChange={(e) => set({ title: e.target.value })} />
        </div>
        <PreferenceGroup label="Purpose and category" description={g.category}>
        <label htmlFor="goal-why">Why it matters</label>
        <textarea id="goal-why" className="input" rows={2} value={g.why} onChange={(e) => set({ why: e.target.value })} />
        <label>Category</label>
        <input id="goal-cat" aria-label="Category" className="input" placeholder="Health, Career, Skills…" value={g.category} onChange={(e) => set({ category: e.target.value })} />
        </PreferenceGroup>
        <label htmlFor="goal-deadline">Deadline</label>
        <input id="goal-deadline" type="date" className="input" value={g.deadline ?? ''} onChange={(e) => set({ deadline: e.target.value || null })} />
        {!measuredOnly && <><label>Progress</label>
        <Segmented small value={g.progressMode} onChange={progressMode => {
          set({ progressMode, quantity: g.quantity ?? (progressMode === 'quantity' ? newGoalQuantity() : undefined) })
        }} options={[{ value: 'milestones', label: 'Milestones' }, { value: 'tasks', label: 'Linked tasks' }, { value: 'manual', label: 'Manual %' }, { value: 'quantity', label: 'Measured amount' }]} /></>}
        {quantity && <GoalQuantityFields quantity={quantity} deadline={g.deadline} onChange={next => set({ quantity: next })} />}
        {!!habits.length && <PreferenceGroup label="Supporting habits" description={g.habitIds?.length ? String(g.habitIds.length) : 'Optional'}>
          {habits.map(h=><label key={h.id} className="support-habit">
            <input type="checkbox" checked={g.habitIds?.includes(h.id) ?? false} onChange={e=>set({habitIds:e.target.checked ? [...g.habitIds??[],h.id] : g.habitIds?.filter(id=>id!==h.id)})}/>
            {h.name}
          </label>)}
        </PreferenceGroup>}
        <label>Color</label>
        <ColorDots value={g.color} colors={COLORS} onChange={(color) => set({ color })} />
      </div>
      <div className="modal-foot">
        <div className="spacer" />
        <Button onClick={onClose}>Cancel</Button>
        <Button kind="primary" disabled={!canSave} onClick={save}>Save</Button>
      </div>
    </Modal>
  )
}

function GoalCard({ g, onEdit }: { g: Goal; onEdit: () => void }): JSX.Element {
  const weekStart = useData(d => d.settings.weekStart)
  const listPage = useData((d) => Object.values(d.pages).find((p) => p.type === 'tasks' && !p.deletedAt)?.id)
  const [showAll, expand] = useState(false)
  const supporting = useData(d=>(g.habitIds??[]).map(id=>d.habits[id]).filter(h=>h && !h.archived && d.pages[h.pageId] && !d.pages[h.pageId].deletedAt))
  const [ms, setMs] = useState('')
  const tasks = useData((d) => d.tasks)
  const linked = goalTasks(g, tasks).sort((a, b) => Number(a.done) - Number(b.done) || (a.due ?? '9').localeCompare(b.due ?? '9'))
  const p = goalProgress(g, tasks)
  const left = g.deadline ? diffDays(g.deadline, today()) : null
  return (
    <div className={`goal-card glass ${g.done ? 'done' : ''}`}>
      <div className="goal-head">
        <Ring value={p} color={g.color} size={52} stroke={5}><span className="goal-icon"><Glyph value={g.icon} fallback="target" size={20} color={g.color} /></span></Ring>
        <div className="grow min0">
          <div className="goal-title">{g.title}</div>
          <div className="muted small">
            {g.category && <span>{g.category} · </span>}
            {Math.round(p * 100)}%
            {left !== null && !g.done && <span className={left < 0 ? 'danger' : ''}> · {left < 0 ? `${-left}d overdue` : left === 0 ? 'due today' : `${left}d left`}</span>}
            {g.done && g.doneAt && <span> · done {new Date(g.doneAt).toLocaleDateString()}</span>}
          </div>
        </div>
        <Button small kind="ghost" icon="edit" title="Edit" onClick={onEdit} />
      </div>
      {supporting.length>0 && <div className="support-list"><span className="section-label">Today’s habits</span>
        {supporting.map(h=>{
          const day=today(), count=h.log[day]??0, done=h.kind==='good' && habitDoneOn(h,day)
          return <div key={h.id} className="support-habit">
            <span className="grow">{h.name}</span>
            <span className="muted small">{h.kind==='good'?count+'/'+habitDayTarget(h):count+' slips'}</span>
            <Button small disabled={!count} icon="minus" title={'Undo one for '+h.name} onClick={()=>logHabit(h.id,day,-1)}/>
            <Button small disabled={done} icon={done?'check':'plus'} title={'Log '+h.name} onClick={()=>logHabit(h.id,day,1)}/>
          </div>
        })}
      </div>}
      {g.why && <p className="goal-why">{g.why}</p>}
      {g.progressMode === 'quantity' ? (
        g.quantity && <GoalQuantityPanel goal={g} quantity={g.quantity} />
      ) : g.progressMode === 'tasks' ? (
        <div className="milestones">
          {linked.length === 0 && <div className="muted small">No linked tasks</div>}
          {(showAll ? linked : linked.slice(0, 5)).map((t) => (
            <label key={t.id} className={`milestone ${t.done ? 'done' : ''}`}>
              <input type="checkbox" checked={t.done} style={{ accentColor: g.color }} onChange={(e) => setTaskDone(t.id, e.target.checked)} />
              <span className="grow ellipsis">{t.title}</span>
              {t.due && <span className="muted small">{friendlyDay(t.due)}</span>}
            </label>
          ))}
          {linked.length > 5 && <button className="panel-more" onClick={()=>expand(!showAll)}>{showAll?'Show fewer':'Show '+(linked.length-5)+' more'}</button>}
          {listPage && <input id={`gt-${g.id}`} className="input input-sm" placeholder="Add a task for this goal" value={ms} onChange={(e) => setMs(e.target.value)} onKeyDown={(e) => {
            if (e.key === 'Enter' && ms.trim()) {
              const q = parseQuickAdd(ms.trim(), weekStart)
              addTask(listPage, { title: q.title || ms.trim(), due: q.due ?? null, time: q.time ?? null, priority: q.priority ?? 0, tags: q.tags, repeat: q.repeat ?? 'none', goalId: g.id })
              setMs('')
            }
          }} />}
        </div>
      ) : g.progressMode === 'manual' ? (
        <PanelRange label="Progress" min={0} max={100} value={g.manual} unit="%" change={n=>patch('goals',g.id,x=>{x.manual=n},'gm:'+g.id)}/>
      ) : (
        <div className="milestones">
          {g.milestones.map((m, i) => (
            <label key={m.id} className={`milestone ${m.done ? 'done' : ''}`}>
              <input type="checkbox" checked={m.done} style={{ accentColor: g.color }} onChange={(e) => {
                const v = e.target.checked
                act((d) => {
                  d.goals[g.id].milestones[i].done = v
                })
              }} />
              <span className="grow">{m.title}</span>
              <button className="icon-btn" onClick={(e) => { e.preventDefault(); patch('goals', g.id, (x) => { x.milestones.splice(i, 1) }) }}><Icon name="x" size={12} /></button>
            </label>
          ))}
          <input id={`ms-${g.id}`} className="input input-sm" placeholder="Add milestone" value={ms} onChange={(e) => setMs(e.target.value)} onKeyDown={(e) => {
            if (e.key === 'Enter' && ms.trim()) { patch('goals', g.id, (x) => { x.milestones.push({ id: uid(), title: ms.trim(), done: false }) }); setMs('') }
          }} />
        </div>
      )}
      <div className="goal-foot">
        <Button small kind={g.done ? 'default' : 'primary'} icon={g.done ? 'undo' : 'trophy'} onClick={() => setGoalDone(g.id, !g.done)}>{g.done ? 'Reopen' : 'Complete goal'}</Button>
        <div className="spacer" />
        <button className="icon-btn" title="Delete goal" aria-label="Delete goal" onClick={() => removeItem('goals', g.id, 'goal')}><Icon name="trash" size={14} /></button>
      </div>
    </div>
  )
}

export function GoalsPage({ pageId, measuredOnly }: { pageId?: string; measuredOnly?: boolean }): JSX.Element {
  const all = useData((d) => d.goals)
  const pages = useData(d => d.pages)
  const [editing, setEditing] = useState<Goal | null>(null)
  const [tab, setTab] = useState<'active' | 'done'>('active')
  const goals = (pageId ? pageItems(all, pageId) : Object.values(all).filter(goal => !pages[goal.pageId]?.deletedAt && pages[goal.pageId] && !pages[goal.pageId].template))
    .filter(goal => !measuredOnly || goal.progressMode === 'quantity')
  const tasks = useData(d=>d.tasks)
  const [query, search] = useState('')
  const [group, filter] = useState('')
  const [order, sort] = useState('deadline')
  const [layout, arrange] = useState<'cards'|'list'>('cards')
  const categories = [...new Set(goals.map(g=>g.category).filter(Boolean))]
  const list = goals.filter(g=>g.done===(tab==='done') && (!categories.includes(group) || g.category===group) &&
    [g.title,g.why,g.category,...g.milestones.map(m=>m.title)].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  if (order==='deadline') list.sort((a,b)=>(a.deadline||'9999').localeCompare(b.deadline||'9999'))
  if (order==='progress') list.sort((a,b)=>goalProgress(a,tasks)-goalProgress(b,tasks))
  if (order==='name') list.sort((a,b)=>a.title.localeCompare(b.title))
  const late=goals.filter(g=>!g.done && g.deadline && g.deadline<today()).length
  const blank = (): Goal => ({ id: uid(), pageId:pageId ?? '', title: '', why: '', icon: 'target', deadline: null, milestones: [], progressMode: measuredOnly ? 'quantity' : 'milestones', quantity:measuredOnly ? newGoalQuantity() : undefined, manual: 0, color: COLORS[goals.length % COLORS.length], done: false, createdAt: Date.now(), category: '', difficulty: 'hard', order: goals.length })
  return (
    <div className="goals-page">
      <div className="toolbar">
        <Segmented small value={tab} onChange={setTab} options={[{ value: 'active', label: `Active ${goals.filter((g) => !g.done).length}` }, { value: 'done', label: `Completed ${goals.filter((g) => g.done).length}` }]} />
        <div className="spacer" />
        <Button kind="primary" small icon="plus" onClick={() => setEditing(blank())}>{measuredOnly ? 'New aim' : 'New goal'}</Button>
      </div>
      {!!goals.length && <div className="tracking-filters">
        <input type="search" aria-label="Search goals" placeholder="Search goals and milestones" className="input" value={query} onChange={e=>search(e.target.value)}/>
        {!!categories.length && <select aria-label="Filter category" className="input" value={group} onChange={e=>filter(e.target.value)}>
          <option value="">All categories</option>{categories.map(c=><option key={c}>{c}</option>)}
        </select>}
        <select aria-label="Goal order" className="input" value={order} onChange={e=>sort(e.target.value)}>
          <option value="deadline">Due first</option><option value="progress">Least progress</option><option value="name">Name</option><option value="manual">Original order</option>
        </select>
        <Segmented value={layout} onChange={arrange} options={[{value:'cards',label:'Cards'},{value:'list',label:'List'}]}/>
        {!!late && tab==='active' && <span className="danger small">{late} overdue</span>}
      </div>}
      {list.length === 0 ? <Empty icon="target" title={`No ${tab === 'done' ? 'completed' : 'active'} ${measuredOnly ? 'aims' : 'goals'}`} /> : (
        <div className={layout==='cards'?'card-grid':'goal-list'}>{list.map(g=>layout==='cards'
          ? <GoalCard key={g.id} g={g} onEdit={()=>setEditing(g)}/>
          : <details key={g.id}><summary>
            <Glyph value={g.icon} color={g.color} size={17}/>
            <strong>{g.title}</strong><small>{g.deadline && friendlyDay(g.deadline)}</small>
            <span>{Math.round(goalProgress(g,tasks)*100)}%</span><Icon name="down" size={14}/>
          </summary><GoalCard g={g} onEdit={()=>setEditing(g)}/></details>)}</div>
      )}
      {editing && <GoalEditor goal={editing} measuredOnly={measuredOnly} onClose={() => setEditing(null)} />}
    </div>
  )
}

