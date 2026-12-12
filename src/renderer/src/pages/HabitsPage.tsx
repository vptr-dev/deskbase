import { firstScheduledDate, ScheduleFields } from '../components/ScheduleFields'
import { repeatLabel, validDay } from '../lib/recurrence'
import { useEffect, useRef, useState } from 'react'
import { act, emit, pageItems, removeItem, unemit, useData, patch, updatePage } from '../store'
import type { Habit } from '../types'
import { freezableDay, habitNeedsCatchUp, habitBestStreak, habitDayTarget, habitDoneOn, habitDueToday, habitRate, habitScheduled, habitStreak, habitWeekCount, isWeekly } from '../lib/habits'
import { COLORS, newPage } from '../lib/defaults'
import { availablePageTitle } from '../lib/pageNames'
import { DAYS_SHORT, MONTHS_LONG, addDays, friendlyDay, parseDay, today, uid } from '../lib/util'
import { Button, ColorDots, IconPickerButton, MenuButton, Modal, PreferenceGroup, Ring, Segmented, SourceSelect } from '../components/ui'
import { Glyph, Icon } from '../components/Icon'

export function logHabit(id: string, day: string, delta: number): void {
  act((d) => {
    const h = d.habits[id]
    if (!h) return
    const before = h.log[day] ?? 0
    const after = Math.max(0, before + delta)
    if (after === 0) delete h.log[day]
    else h.log[day] = after
    const src = `habit:${id}:${day}`
    if (h.kind === 'good') {
      const need = habitDayTarget(h)
      if (before < need && after >= need) emit(d, { on: 'habit', src, label: h.name, scope: h.id })
      else if (before >= need && after < need) unemit(d, src)
    }
  }, { key: 'habit:' + id + day })
}

function newHabit(pageId: string, order: number): Habit {
  return { id: uid(), pageId, name: '', icon: 'circle-check', color: COLORS[order % COLORS.length], kind: 'good', target: 1, days: [0, 1, 2, 3, 4, 5, 6], log: {}, difficulty: 'easy', stat: null, createdAt: Date.now(), order, period: 'day', dayNotes: {}, frozen: [] }
}

const habitStarters: Record<string, Pick<Habit,'name'|'icon'|'target'|'period'|'kind'>> = {
  read:{name:'Read',icon:'book-open',target:1,period:'day',kind:'good'},
  practice:{name:'Practice a skill',icon:'target',target:3,period:'week',kind:'good'},
  plan:{name:'Plan tomorrow',icon:'calendar',target:1,period:'day',kind:'good'},
  reflect:{name:'Write a reflection',icon:'notebook-pen',target:1,period:'day',kind:'good'},
  avoid:{name:'Avoid a distraction',icon:'focus',target:1,period:'day',kind:'bad'}
}

function HabitEditor({ habit, trackerId, onClose, onSaved }: { habit: Habit; trackerId?: string; onClose: () => void; onSaved: (pageId: string) => void }): JSX.Element {
  const weekStart = useData(d => d.settings.weekStart)
  const pages = useData(d => d.pages)
  const trackers = Object.values(pages).filter(page => page.type==='habits' && !page.deletedAt && !page.template)
  const existing = useData(d => !!d.habits[habit.id])
  const openedExisting = useRef(existing)
  const [h, setH] = useState<Habit>(habit)
  const [starter,setStarter]=useState('')
  const [pauseFrom,setPauseFrom]=useState(today)
  const [pauseUntil,setPauseUntil]=useState(today)
  const set = (p: Partial<Habit>): void => setH(current => ({ ...current, ...p }))
  const valid = !!h.name.trim() && (!h.schedule || !!firstScheduledDate(h.schedule)) &&
    (h.kind==='bad' || h.period==='week' || !!h.schedule || h.days.length>0)
  useEffect(()=>{if (openedExisting.current && !existing) onClose()},[existing,onClose])
  function save(): void {
    if (!valid) return
    let destination = ''
    act(d => {
      const current = d.habits[habit.id]
      if (openedExisting.current && !current) return
      let pageId = h.pageId
      const page = d.pages[pageId]
      if (page && (page.deletedAt || page.type!=='habits')) pageId = ''
      if (!d.pages[pageId]) {
        if (trackerId) return
        const next = newPage('habits','Habit tracker')
        next.title = availablePageTitle(d.pages,next)
        d.pages[next.id] = next
        d.rootOrder.push(next.id)
        pageId = next.id
      }
      const { log, dayNotes, frozen, restartOn, order, archived, ...fields } = h
      if (current) Object.assign(current, fields, { name: h.name.trim(), pageId })
      else {
        const lastOrder = pageItems(d.habits,pageId).at(-1)?.order ?? -1
        d.habits[h.id] = { ...h, name: h.name.trim(), pageId, order: lastOrder+1 }
      }
      destination = pageId
    })
    if (destination) onSaved(destination)
    onClose()
  }
  return (
    <Modal onClose={onClose} width={540} title={existing ? 'Edit habit' : 'New habit'}>
      <div className="modal-body form habit-editor">
        {!existing && <SourceSelect label="Habit template" value={starter} onChange={value=>{
          setStarter(value)
          const template=habitStarters[value]
          if(template)set({...template,schedule:undefined})
        }} options={[{value:'',label:'Start blank'},...Object.entries(habitStarters).map(([value,template])=>({value,label:template.name}))]}/>}
        <div className="row gap-sm">
          <IconPickerButton value={h.icon} placeholder="circle-check" color={h.color} onChange={(icon) => set({ icon: icon || 'circle-check' })} />
          <input id="habit-name" aria-label="Habit name" className="input grow" autoFocus placeholder="Habit name" value={h.name}
            onChange={(e) => set({ name: e.target.value })} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();save()}}} />
        </div>
        {!trackerId && <div className="habit-destination"><span>Tracker</span><SourceSelect label="Habit tracker" value={h.pageId} onChange={pageId=>set({pageId})}
          options={[...trackers.map(page=>({value:page.id,label:page.title || 'Untitled tracker'})),{value:'',label:'Create a tracker'}]} /></div>}
        <label>Type</label>
        <Segmented value={h.kind} onChange={(kind) => set({ kind, schedule: kind === 'bad' ? undefined : h.schedule })} options={[{ value: 'good', label: 'Build a habit' }, { value: 'bad', label: 'Quit a habit' }]} />
        {h.kind === 'good' && <>
          <label>Frequency</label>
          <Segmented small value={h.schedule ? 'custom' : h.period ?? 'day'} onChange={mode => {
            if (mode === 'custom') set({ period: 'day', schedule: { unit: 'week', start: today(), interval: 1, weekStart, days: [...h.days] } })
            else set({ period: mode, schedule: undefined, target: mode === 'week' ? Math.min(7, Math.max(1, h.target > 1 ? h.target : 3)) : 1 })
          }} options={[{ value: 'day', label: 'Daily' }, { value: 'week', label: 'Times per week' }, { value: 'custom', label: 'Custom schedule' }]} />
          {h.period === 'week' ? <>
            <label>Times per week</label>
            <Segmented small value={Math.min(7, h.target)} onChange={(target) => set({ target })} options={[1, 2, 3, 4, 5, 6, 7].map((n) => ({ value: n, label: String(n) }))} />
          </> : <>
            <div className="habit-target-fields">
              <label>Daily target<input id="habit-target" aria-label="Daily target" type="number" min={1} max={1_000_000} className="input" value={h.target}
                onChange={event=>set({target:Math.max(1,Math.min(1_000_000,Math.trunc(event.target.valueAsNumber)||1))})}/></label>
              <label>Unit<input className="input" placeholder="e.g. minutes or pages" value={h.unit ?? ''} maxLength={30}
                onChange={event=>set({unit:event.target.value})}/></label>
            </div>
            {h.schedule ? <div className="repeat-form">
              <ScheduleFields id={h.id} draft={h.schedule} onChange={schedule => set({ schedule })} />
            </div> : <><label>Days</label>
            <div className="day-picker">
              {DAYS_SHORT.map((d, i) => (
                <button key={d} type="button" aria-label={d} aria-pressed={h.days.includes(i)} className={h.days.includes(i) ? 'active' : ''} onClick={() => set({ days: h.days.includes(i) ? h.days.filter((x) => x !== i) : [...h.days, i].sort() })}>{d}</button>
              ))}
            </div></>}
          </>}
        </>}
        <label className="habit-reminder">Reminder time<input type="time" className="input input-sm" value={h.reminderTime ?? ''}
          onChange={event=>set({reminderTime:event.target.value || undefined})}/></label>
        <PreferenceGroup label="Pauses, color and notes">
        <label>Pause dates</label>
        <div className="row gap-xs wrap"><input type="date" className="input input-sm" aria-label="Pause starts" value={pauseFrom} onChange={e=>setPauseFrom(e.target.value)}/>
          <input type="date" className="input input-sm" aria-label="Pause ends" value={pauseUntil} onChange={e=>setPauseUntil(e.target.value)}/>
          <Button small disabled={!validDay(pauseFrom)||!validDay(pauseUntil)||pauseFrom>pauseUntil} onClick={()=>set({pauses:[...h.pauses ?? [],{from:pauseFrom,until:pauseUntil}]})}>Add pause</Button>
        </div>
        {!!h.pauses?.length && <div>{h.pauses.map((p,i)=><div key={i} className="row gap-xs">
          <span>{p.from} – {p.until}</span><Button small onClick={()=>set({pauses:h.pauses?.filter((_,j)=>i!==j)})}>Remove pause</Button>
        </div>)}</div>}
        <label>Color</label>
        <ColorDots value={h.color} colors={COLORS} onChange={(color) => set({ color })} />
        <label>Notes</label>
        <textarea id="habit-notes" className="input" rows={2} value={h.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} />
        </PreferenceGroup>
      </div>
      <div className="modal-foot">
        {existing && <Button kind="ghost" small icon="trash" onClick={() => removeItem('habits', h.id, 'habit')}>Delete</Button>}
        <div className="spacer" />
        <Button onClick={onClose}>Cancel</Button>
        <Button kind="primary" disabled={!valid} onClick={save}>{existing ? 'Save changes' : 'Add habit'}</Button>
      </div>
    </Modal>
  )
}

function Heatmap({ habit, weeks = 26 }: { habit: Habit; weeks?: number }): JSX.Element {
  const t = today()
  const start = addDays(t, -(weeks * 7 - 1) - parseDay(t).getDay())
  const cells: { k: string; v: number }[] = []
  for (let i = 0; i < weeks * 7 + parseDay(t).getDay() + 1; i++) {
    const k = addDays(start, i)
    cells.push({ k, v: habit.log[k] ?? 0 })
  }
  return (
    <div className="heatmap" style={{ gridTemplateRows: 'repeat(7, 1fr)' }}>
      {cells.map((c) => {
        const lvl = habit.kind === 'bad' ? (c.v ? 1 : 0) : Math.min(1, c.v / habitDayTarget(habit))
        return <div key={c.k} className="heat-cell" title={`${c.k}: ${c.v}`} style={{ background: lvl ? habit.color : undefined, opacity: lvl ? 0.35 + lvl * 0.65 : undefined }} />
      })}
    </div>
  )
}

export function HabitsPage({ pageId }: { pageId?: string }): JSX.Element {
  const all = useData((d) => d.habits)
  const pages = useData(d=>d.pages)
  const [editing, setEditing] = useState<Habit | null>(null)
  const [detail, setDetail] = useState<string | null>(null)
  const [amount,setAmount]=useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [dragId, setDragId] = useState<string | null>(null)
  const [overId, setOverId] = useState<string | null>(null)
  const [noteDraft, setNoteDraft] = useState<{ id: string; text: string } | null>(null)
  const [tracker,setTracker] = useState('')
  const [query,search]=useState('')
  const [scope,filter]=useState('all')
  const [overviewMode,setOverviewMode] = useState<'today'|'week'|'month'>('today')
  const trackers=Object.values(pages).filter(page=>page.type==='habits' && !page.deletedAt && !page.template)
  const selectedTracker=pageId || (trackers.some(page=>page.id===tracker)?tracker:'')
  const mode: 'today' | 'week' | 'month' = pageId ? pages[pageId]?.view?.habitMode ?? 'today' : overviewMode
  const owned = (selectedTracker ? pageItems(all,selectedTracker) : Object.values(all).sort((a,b)=>a.order-b.order))
    .filter(h=>pages[h.pageId] && !pages[h.pageId].deletedAt && !!h.archived===showArchived)
  const t = today()
  const days = Array.from({ length: 7 }, (_, i) => addDays(t, i - 6))
  const habits = owned.filter(h=>h.name.toLowerCase().includes(query.trim().toLowerCase()) &&
    (showArchived || scope==='all' || (scope==='due' ? habitDueToday(h,t) : habitDueToday(h,t) && h.kind==='good' && !habitDoneOn(h,t))))
  const scheduledToday = owned.filter((h) => h.kind === 'good' && habitDueToday(h, t))
  const doneToday = scheduledToday.filter((h) => habitDoneOn(h, t)).length
  const openNew = (): void => setEditing(newHabit(selectedTracker || trackers[0]?.id || '', owned.length))
  const reorder = (from: string, to: string): void => {
    if (from === to) return
    act((d) => {
      const owner=d.habits[from]?.pageId
      if (!owner || owner!==d.habits[to]?.pageId) return
      const list = pageItems(d.habits, owner).filter((h) => !!h.archived === showArchived)
      const ids = list.map((h) => h.id)
      const fi = ids.indexOf(from)
      const ti = ids.indexOf(to)
      if (fi < 0 || ti < 0) return
      ids.splice(ti, 0, ids.splice(fi, 1)[0])
      ids.forEach((id, i) => { d.habits[id].order = i })
    })
  }

  return (
    <div className="habits-page">
      {habits.some(h=>habitNeedsCatchUp(h,t)) && <details className="lab-section"><summary>Catch up at your pace</summary>
        {habits.filter(h=>habitNeedsCatchUp(h,t)).map(h=><div key={h.id} className="row gap-sm wrap">
          <span>{h.name}</span><Button small onClick={()=>patch('habits',h.id,x=>{x.restartOn=t})}>Restart today</Button>
        </div>)}
      </details>}

      <div className="toolbar habit-toolbar">
        <Ring value={scheduledToday.length ? doneToday / scheduledToday.length : 0} size={40} stroke={4}><span className="small">{doneToday}/{scheduledToday.length}</span></Ring>
        <div className="toolbar-text"><div className="strong">Today</div><div className="muted small">{scheduledToday.length - doneToday} left</div></div>
        <div className="spacer" />
        {!pageId && trackers.length>1 && <SourceSelect label="Filter by habit tracker" value={selectedTracker} onChange={setTracker}
          options={[{value:'',label:'All trackers'},...trackers.map(page=>({value:page.id,label:page.title || 'Untitled tracker'}))]}/>}
        <Segmented small value={mode} onChange={(v) => {
          if (pageId) updatePage(pageId,p=>{p.view={...p.view,habitMode:v}})
          else setOverviewMode(v)
        }} options={[{value:'today',label:'Today'},{ value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]} />
        <Button kind="ghost" small icon={showArchived ? 'eye' : 'eyeOff'} onClick={() => setShowArchived(!showArchived)}>{showArchived ? 'Active' : 'Archived'}</Button>
        <Button kind="primary" small icon="plus" onClick={openNew}>New habit</Button>
      </div>

      {!!owned.length && <div className="tracking-filters">
        <input className="input" type="search" aria-label="Search habits" placeholder="Search habits" value={query} onChange={e=>search(e.target.value)}/>
        {!showArchived && <Segmented value={scope} onChange={filter} options={[{value:'all',label:'All habits'},{value:'due',label:'Due today'},{value:'open',label:'Still to do'}]}/>}
      </div>}
      {owned.length && !habits.length ? <p className="muted pad">No habits match these filters.</p> : habits.length === 0 ? <div className="habit-empty muted"><Icon name="repeat" size={20}/><span>{showArchived?'No archived habits.':'No habits yet.'}</span></div> : mode === 'today' ? <div className="habit-today-list">
        {habits.map(h=>{
          const count=h.log[t] ?? 0, target=habitDayTarget(h), quitting=h.kind==='bad'
          const done=!quitting && habitDoneOn(h,t)
          return <article key={h.id} className="habit-today-item glass">
            <button className="habit-info" onClick={()=>setEditing(h)} title="Edit habit">
              <Glyph value={h.icon} fallback="circle-check" color={h.color} size={19}/>
              <span><strong>{h.name}</strong><small>{[habitDueToday(h,t)?'Today':'Not due today',h.reminderTime,
                isWeekly(h)?habitWeekCount(h,t)+'/'+h.target+' this week':null,habitStreak(h)+' day streak'].filter(Boolean).join(' · ')}</small></span>
            </button>
            <div className="row gap-sm">
              <span className="tabular small">{quitting?count+' slips':count+' / '+target}</span>
              {!showArchived && <>
                <Button small icon="minus" title={'Undo one for '+h.name} disabled={!count} onClick={()=>logHabit(h.id,t,-1)}/>
                <Button small kind={done?'ghost':'primary'} icon={done?'check':'plus'} disabled={done} onClick={()=>logHabit(h.id,t,1)}>{quitting?'Log slip':done?'Done':'Log'}</Button>
              </>}
              <Button small kind="ghost" icon="edit" title={'Edit '+h.name} onClick={()=>setEditing(h)}/>
            </div>
            {!quitting && <progress value={count} max={target} style={{accentColor:h.color}} aria-label={h.name}/>}
          </article>
        })}
      </div> : mode === 'month' ? <MonthChains habits={habits} onEdit={setEditing} /> : (
        <div className="habit-table glass">
          <div className="habit-head">
            <div />
            {days.map((k) => <div key={k} className={`habit-day ${k === t ? 'today' : ''}`}><span>{DAYS_SHORT[parseDay(k).getDay()][0]}</span><span>{parseDay(k).getDate()}</span></div>)}
            <div className="habit-day">Streak</div>
          </div>
          {habits.map((h) => {
            const streak = habitStreak(h)
            const weekly = isWeekly(h)
            const need = habitDayTarget(h)
            const frozen = new Set(h.frozen ?? [])
            const missed = detail===h.id && !h.archived ? freezableDay(h) : null
            const note = h.dayNotes?.[t] ?? ''
            const recentNotes = Object.entries(h.dayNotes ?? {}).filter(([, v]) => v.trim()).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 5)
            return (
              <div key={h.id} className={`habit-row ${overId === h.id && dragId !== h.id ? 'drag-over' : ''}`}
                onDragOver={(e) => { if (dragId) { e.preventDefault(); setOverId(h.id) } }}
                onDrop={(e) => { e.preventDefault(); if (dragId) reorder(dragId, h.id); setDragId(null); setOverId(null) }}>
                <button className="habit-name" draggable onDragStart={(e) => { setDragId(h.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', h.id) }} onDragEnd={() => { setDragId(null); setOverId(null) }} onClick={() => {setDetail(detail === h.id ? null : h.id);setAmount('')}}>
                  <span className="habit-icon" style={{ background: h.color + '26', color: h.color }}><Glyph value={h.icon} fallback="circle-check" size={16} /></span>
                  <span className="habit-title">{h.name}{h.schedule && <span className="muted small"> · {repeatLabel(h.schedule)}</span>}{h.kind === 'bad' && <span className="muted small"> · quitting</span>}{weekly && <span className="muted small"> · {habitWeekCount(h, t)}/{h.target} this week</span>}
                    {!selectedTracker && trackers.length>1 && <small className="habit-tracker-name muted">{pages[h.pageId]?.title}</small>}
                  </span>
                </button>
                {days.map((k) => {
                  const v = h.log[k] ?? 0
                  const sched = habitScheduled(h, k)
                  const done = h.kind === 'good' ? v >= need : v > 0
                  const partial = h.kind === 'good' && v > 0 && v < need
                  const isFrozen = frozen.has(k) && !done
                  const dn = h.dayNotes?.[k]
                  return (
                    <button
                      key={k}
                      className={`habit-cell ${done ? (h.kind === 'bad' ? 'slip' : 'done') : ''} ${partial ? 'partial' : ''} ${sched ? '' : 'off'} ${isFrozen ? 'frozen' : ''}`}
                      style={{ ['--c' as any]: h.color }}
                      title={(h.kind === 'bad' ? (v ? `${v} slip(s). Right-click to undo.` : 'Click to log a slip') : isFrozen ? 'Covered by a streak freeze' : `${v}/${need}. Right-click to undo.`) + (dn ? `\n${dn}` : '')}
                      onClick={() => logHabit(h.id, k, h.kind === 'good' && v >= need ? -v : 1)}
                      onContextMenu={(e) => { e.preventDefault(); logHabit(h.id, k, -1) }}
                    >
                      {done ? (h.kind === 'bad' ? <Icon name="x" size={14} stroke={3} /> : <Icon name="check" size={14} stroke={3} />) : partial ? <span className="small">{v}</span> : isFrozen ? <Icon name="snowflake" size={13} /> : null}
                      {dn && <span className="cell-note-dot" />}
                    </button>
                  )
                })}
                <div className="habit-streak">{streak > 0 ? <><Icon name="flame" size={13} className="flame" /> {streak}{weekly ? 'w' : ''}</> : '–'}</div>
                {detail === h.id && (
                  <div className="habit-detail">
                    <div className="row gap-lg wrap">
                      <div><div className="muted small">Current</div><div className="big">{streak}{weekly ? 'w' : 'd'}</div></div>
                      <div><div className="muted small">Best</div><div className="big">{habitBestStreak(h)}{weekly ? 'w' : 'd'}</div></div>
                      <div><div className="muted small">{weekly ? '8-week rate' : '30-day rate'}</div><div className="big">{Math.round(habitRate(h, weekly ? 56 : 30) * 100)}%</div></div>
                      <div><div className="muted small">Total</div><div className="big">{Object.values(h.log).reduce((a, b) => a + b, 0)}</div></div>
                      <div className="spacer" />
                      <Button small kind="ghost" icon="edit" onClick={() => setEditing(h)}>Edit</Button>
                      <MenuButton items={[
                        { label: h.archived ? 'Unarchive' : 'Archive', icon: 'folder', onClick: () => patch('habits', h.id, (x) => { x.archived = !x.archived }) },
                        { label: 'Delete', icon: 'trash', danger: true, onClick: () => removeItem('habits', h.id, 'habit') }
                      ]} />
                    </div>
                    <Heatmap habit={h} />
                    <div className="row gap-sm">
                      <input id={`hnote-${h.id}`} className="input input-sm grow" placeholder="Note for today" value={noteDraft?.id === h.id ? noteDraft.text : note}
                        onChange={(e) => setNoteDraft({ id: h.id, text: e.target.value })}
                        onBlur={() => { if (noteDraft?.id === h.id) { const text = noteDraft.text.trim(); patch('habits', h.id, (x) => { x.dayNotes = { ...(x.dayNotes ?? {}) }; if (text) x.dayNotes[t] = text; else delete x.dayNotes[t] }); setNoteDraft(null) } }}
                        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
                    </div>
                    {recentNotes.length > 0 && (
                      <div className="history">
                        {recentNotes.map(([k, v]) => <div key={k} className="history-row"><span className="ellipsis">{v}</span><span /><span className="muted small">{friendlyDay(k)}</span></div>)}
                      </div>
                    )}
                    {missed && <Button small kind="ghost" icon="snowflake" onClick={()=>patch('habits',h.id,habit=>{
                      if (!habitDoneOn(habit,missed) && habitScheduled(habit,missed)) habit.frozen=[...new Set([...(habit.frozen ?? []),missed])]
                    })}>Protect {friendlyDay(missed).toLowerCase()}</Button>}
                    {h.kind==='good' && !weekly && !!h.unit?.trim() && <form className="row gap-sm wrap" onSubmit={event=>{
                      event.preventDefault();const value=Number(amount)
                      if(Number.isFinite(value)&&value>0&&value<=1_000_000){logHabit(h.id,t,value);setAmount('')}
                    }}>
                      <span className="small">{h.log[t] ?? 0}/{h.target} {h.unit}</span>
                      <input className="input input-sm w-80" aria-label={'Log '+h.unit} type="number" min="0.01" max="1000000" step="any" value={amount} onChange={event=>setAmount(event.target.value)}/>
                      <Button small type="submit" disabled={!(Number(amount)>0)}>Log amount</Button>
                    </form>}
                    {h.notes && <p className="muted">{h.notes}</p>}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
      {editing && <HabitEditor key={editing.id} habit={editing} trackerId={pageId} onClose={() => setEditing(null)} onSaved={destination=>{
        if (!editing.name) setShowArchived(false)
        if (!pageId && tracker) setTracker(destination)
      }} />}
    </div>
  )
}

/** Whole-month "don't break the chain" view: one strip per habit, done days link up. */
function MonthChains({ habits, onEdit }: { habits: Habit[]; onEdit: (habit: Habit) => void }): JSX.Element {
  const t = today()
  const [ym, setYm] = useState(t.slice(0, 7))
  const [y, m] = ym.split('-').map(Number)
  const count = new Date(y, m, 0).getDate()
  const days = Array.from({ length: count }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`)
  const shift = (n: number): void => { const d = new Date(y, m - 1 + n, 1); setYm(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`) }
  return (
    <div className="chains glass">
      <div className="chains-nav">
        <button className="icon-btn" title="Previous month" onClick={() => shift(-1)}><Icon name="left" size={14} /></button>
        <span className="strong">{MONTHS_LONG[m - 1]} {y}</span>
        <button className="icon-btn" title="Next month" disabled={ym >= t.slice(0, 7)} onClick={() => shift(1)}><Icon name="right" size={14} /></button>
        {ym !== t.slice(0, 7) && <button className="link small" onClick={() => setYm(t.slice(0, 7))}>This month</button>}
      </div>
      <div className="chains-scroll">
        <div className="chain-head" style={{ ['--n' as any]: count }}>
          <span />
          {days.map((k) => <span key={k} className={`chain-day ${k === t ? 'today' : ''}`}>{parseDay(k).getDate()}</span>)}
          <span />
        </div>
        {habits.map((h) => {
          const done = (k: string): boolean => (h.kind === 'good' ? habitDoneOn(h, k) : !(h.log[k] > 0) && k <= t && k >= dayOf(h.createdAt))
          const counted = days.filter(k => k <= t && k >= dayOf(h.createdAt) && (!h.schedule || habitScheduled(h, k)))
          const hits = counted.filter(done).length
          const elapsed = counted.length
          return (
            <div key={h.id} className="chain-row" style={{ ['--n' as any]: count, ['--c' as any]: h.color }}>
              <button type="button" className="chain-name ellipsis" title={'Edit '+h.name} onClick={()=>onEdit(h)}><Glyph value={h.icon} size={13} color={h.color} /> {h.name}</button>
              {days.map((k, i) => {
                const on = k <= t && done(k)
                const prev = i > 0 && days[i - 1] <= t && done(days[i - 1])
                const next = i < days.length - 1 && days[i + 1] <= t && done(days[i + 1])
                const slip = h.kind === 'bad' && (h.log[k] ?? 0) > 0
                const frozen = (h.frozen ?? []).includes(k) && !on
                return (
                  <button
                    key={k}
                    disabled={k > t}
                    className={`chain-cell ${on ? 'on' : ''} ${on && prev ? 'l' : ''} ${on && next ? 'r' : ''} ${slip ? 'slip' : ''} ${frozen ? 'frozen' : ''} ${k === t ? 'today' : ''} ${habitScheduled(h, k) ? '' : 'off'}`}
                    title={`${friendlyDay(k)}${h.kind === 'bad' ? (slip ? ' · slipped' : '') : ` · ${h.log[k] ?? 0}/${habitDayTarget(h)}`}`}
                    onClick={() => logHabit(h.id, k, h.kind === 'good' && habitDoneOn(h, k) ? -(h.log[k] ?? 0) : 1)}
                    onContextMenu={(e) => { e.preventDefault(); logHabit(h.id, k, -1) }}
                  />
                )
              })}
              <span className="chain-count muted small tabular" title={h.kind === 'bad' ? 'Clean days' : 'Days done'}>{hits}/{elapsed || 0}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

const dayOf = (ts: number): string => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
