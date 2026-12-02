import { useEffect, useState } from 'react'
import { act, toast, useData } from '../store'
import type { Countdown, CountdownRepeat } from '../types'
import { COLORS } from '../lib/defaults'
import { dayKey, diffDays, friendlyDay, today, uid } from '../lib/util'
import { validDay } from '../lib/recurrence'
import { confirmAction } from '../lib/confirmation'
import { useCalendarEvents } from '../lib/connections'
import { Button, IconPickerButton, Modal, ColorDots, Checkbox, Empty, Progress, Segmented, SourceSelect } from './ui'
import { Glyph, Icon } from './Icon'
import { durationLabel, localTime, nextDate, restartStreak, spanDuration, streakStats, streakUnits, timeAt, validTime } from '../lib/timeTracking'

export { nextDate } from '../lib/timeTracking'
type Mode = 'until' | 'since'
interface Row { src: Countdown; date: string; days: number }

export function CountdownsPanel({ full=false, only }: { full?: boolean; only?: Mode }): JSX.Element {
  const list = useData((d) => d.countdowns)
  const [editing, setEditing] = useState<Countdown | null>(null)
  const [showPast, setShowPast] = useState(false)
  const [selectedMode,setMode] = useState<Mode>('until')
  const [sort, setSort] = useState('date')
  const [now, setNow] = useState(Date.now)
  const mode = only ?? selectedMode
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])
  const t = today()
  const rows: Row[] = list.filter(c => validDay(c.date) && (c.mode ?? 'until') === mode).map(src => {
    const date = mode === 'since' ? src.date : nextDate(src, t)
    return { src, date, days: diffDays(date, t) }
  })
  if (sort === 'date') rows.sort((a, b) => a.date.localeCompare(b.date) || (a.src.time ?? '').localeCompare(b.src.time ?? ''))
  if (sort === 'name') rows.sort((a, b) => a.src.title.localeCompare(b.src.title))
  const upcoming = rows.filter((r) => r.days >= 0)
  const past = rows.filter((r) => r.days < 0)
  const blank = (): Countdown => ({ id: uid(), title: '', date: mode==='since'?t:'', icon: mode==='since'?'clock':'calendar', color: COLORS[list.length % COLORS.length], mode })
  const move = (id: string, other: string): void => act(d => {
    const from = d.countdowns.findIndex(item => item.id === id)
    const to = d.countdowns.findIndex(item => item.id === other)
    if (from >= 0 && to >= 0) d.countdowns.splice(to, 0, d.countdowns.splice(from, 1)[0])
  })
  const renderRow=(r:Row, index: number, items: Row[])=><div key={r.src.id} className="countdown-item">
    <div className="row gap-sm"><CountdownRow r={r} now={now} onEdit={()=>setEditing(r.src)} />
      {full && sort === 'manual' && <div className="row">
        <Button small kind="ghost" icon="up" title={`Move ${r.src.title} up`} disabled={index === 0} onClick={() => move(r.src.id, items[index - 1].src.id)} />
        <Button small kind="ghost" icon="down" title={`Move ${r.src.title} down`} disabled={index === items.length - 1} onClick={() => move(r.src.id, items[index + 1].src.id)} />
      </div>}
    </div>
    {full && (mode==='since'?<StreakHistory countdown={r.src} now={now}/>:<CountdownChecklist countdown={r.src}/>)}
  </div>

  return (
    <section className="panel glass countdowns">
      <div className="panel-head">
        <h3>{mode==='since'?'Streaks':'Countdowns'}</h3>
        {full?<div className="row gap-sm"><select className="input input-sm" aria-label="Sort trackers" value={sort} onChange={event => setSort(event.target.value)}><option value="date">Date order</option><option value="name">Name order</option><option value="manual">Manual order</option></select><Button small kind="primary" icon="plus" onClick={()=>setEditing(blank())}>{mode==='since'?'New streak':'Add countdown'}</Button></div>:
          <button className="icon-btn" title="Add countdown" onClick={() => setEditing(blank())}><Icon name="plus" size={14} /></button>}
      </div>
      {full && !only && <Segmented small value={mode} onChange={setMode} options={[{value:'until',label:'Upcoming dates'},{value:'since',label:'Streaks'}]}/>}
      {mode==='since' ? (rows.length?rows.map(renderRow):<Empty icon="clock" title="No streaks yet" />) : <>
      {upcoming.length === 0 && <div className="muted small">No upcoming dates.</div>}
      {(full?upcoming:upcoming.slice(0,6)).map(renderRow)}
      {past.length > 0 && (
        <>
          <button className="link small" onClick={() => setShowPast(!showPast)}>{showPast ? 'Hide past' : `${past.length} past`}</button>
          {showPast && past.map(renderRow)}
        </>
      )}</>}
      {editing && <CountdownEditor key={editing.id} c={editing} isNew={!list.some((x) => x.id === editing.id)} onClose={() => setEditing(null)} onSaved={value=>{if(full)setMode(value)}} />}
    </section>
  )
}

function StreakHistory({countdown, now}:{countdown:Countdown; now:number}): JSX.Element {
  const [restarting, setRestarting] = useState(false)
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const past=countdown.previousStarts ?? []
  const stats = streakStats(countdown, now)
  const restartAt = timeAt(date, time)
  const valid = validTime(time) && restartAt > timeAt(countdown.date, countdown.time) && restartAt <= Date.now()
  return <div className="streak-details">
    {stats.milestone !== null && <div className="streak-goal">
      <span className="muted small">{stats.milestone === 1 ? 'Milestone reached' : `${countdown.goalDays}-day milestone`}</span>
      <Progress value={stats.milestone} color={countdown.color} />
    </div>}
    <div className="row gap-sm wrap">
      <span className="muted small">Longest <strong>{durationLabel(stats.longest)}</strong></span>
      {past.length > 0 && <span className="muted small">Average completed <strong>{durationLabel(stats.average)}</strong></span>}
      <div className="spacer" />
      {!stats.ended && <Button small kind="ghost" icon="refresh" onClick={() => {
        const current = new Date()
        setDate(dayKey(current)); setTime(localTime(current)); setRestarting(true)
      }}>Restart</Button>}
    </div>
    {(countdown.notes || past.length > 0) && <details className="countdown-checklist"><summary>History and notes{past.length ? ` (${past.length})` : ''}</summary>
      {countdown.notes && <p>{countdown.notes}</p>}
      {[...past].reverse().map((record,index)=><div className="daily-event" key={record.from+':'+index}>
        <strong>{durationLabel(spanDuration(record))}</strong><span>{record.from}{record.fromTime ? ` ${record.fromTime}` : ''} → {record.until}{record.untilTime ? ` ${record.untilTime}` : ''}</span>
      </div>)}
    </details>}
    {restarting && <Modal title="Restart streak" width={390} onClose={() => setRestarting(false)}>
      <div className="modal-body form"><label>Restart date<input className="input" type="date" min={countdown.date} max={today()} value={date} onChange={event => setDate(event.target.value)} /></label>
        <label>Restart time<input className="input" type="time" value={time} onChange={event => setTime(event.target.value)} /></label></div>
      <div className="modal-foot"><Button onClick={() => setRestarting(false)}>Cancel</Button><Button kind="primary" disabled={!valid} onClick={() => {
        let restarted = false
        act(d => { const item = d.countdowns.find(item => item.id === countdown.id); if (item) restarted = restartStreak(item, date, time) })
        if (restarted) { setRestarting(false); toast('Streak restarted', { undo: true }) }
      }}>Restart</Button></div>
    </Modal>}
  </div>
}

function CountdownChecklist({countdown}:{countdown:Countdown}): JSX.Element {
  const [draft,setDraft]=useState('')
  const items=countdown.checklist ?? []
  const edit=(fn:(items:NonNullable<Countdown['checklist']>)=>void):void=>act(d=>{
    const item=d.countdowns.find(item=>item.id===countdown.id)
    if(item)fn(item.checklist??=[])
  })
  return <details className="countdown-checklist"><summary>Checklist{items.length?` · ${items.filter(item=>item.checked).length}/${items.length}`:''}</summary>
    {countdown.notes && <p>{countdown.notes}</p>}
    {items.map(item=><div className="row gap-sm" key={item.id}>
      <Checkbox checked={item.checked} onChange={checked=>edit(list=>{const current=list.find(entry=>entry.id===item.id);if(current)current.checked=checked})}/>
      <span className="grow">{item.text}</span>
      <Button small kind="ghost" icon="x" title={'Remove '+item.text} onClick={()=>edit(list=>{const at=list.findIndex(entry=>entry.id===item.id);if(at>=0)list.splice(at,1)})}/>
    </div>)}
    <form className="row gap-sm" onSubmit={event=>{
      event.preventDefault();const text=draft.trim();if(!text)return
      edit(list=>list.push({id:uid(),text,checked:false}));setDraft('')
    }}><input className="input input-sm grow" aria-label="New countdown to-do" placeholder="Add a to-do" value={draft} onChange={event=>setDraft(event.target.value)}/>
      <Button type="submit" small disabled={!draft.trim()}>Add</Button></form>
  </details>
}

function CountdownRow({ r, now, onEdit }: { r: Row; now:number; onEdit: () => void }): JSX.Element {
  const counter = r.src
  const streak = counter.mode === 'since' ? streakStats(counter, now) : null
  const remaining = counter.time ? timeAt(r.date,counter.time) - now : 0
  return (
    <button className={`countdown-row ${!streak && r.days < 0 ? 'past' : ''}`} onClick={onEdit} title={'Edit ' + counter.title}>
      <span className="countdown-icon" style={{ ['--c' as any]: counter.color }}><Glyph value={counter.icon} fallback="calendar" size={16} /></span>
      <span className="grow min0">
        <span className="ellipsis d-block">{counter.title || 'Untitled'}</span>
        <span className="muted small">{friendlyDay(r.date)}{counter.time && ` · ${counter.time}`}{streak?.ended && ' · Ended'}</span>
      </span>
      <span className="countdown-days">
        {streak ? <><span className="strong tabular">{streak.amount}</span><span className="muted small"> {streak.amount === 1 ? streak.unit.slice(0, -1) : streak.unit}</span></>:
          r.days === 0 ? <span className="accent strong">{remaining > 0 ? `${durationLabel(remaining)} left` : 'Today'}</span> : <><span className="strong tabular">{Math.abs(r.days)}</span><span className="muted small">{r.days < 0 ? r.days === -1 ? ' day ago' : ' days ago' : r.days === 1 ? ' day' : ' days'}</span></>}
      </span>
    </button>
  )
}

function CountdownEditor({ c, isNew, onClose, onSaved }: { c: Countdown; isNew: boolean; onClose: () => void; onSaved: (value:Mode)=>void }): JSX.Element {
  const [v, setV] = useState(() => ({ ...c, repeat: c.repeat ?? (c.yearly ? 'yearly' : undefined) }))
  const events=useCalendarEvents().filter(event=>event.start>=today()).sort((a,b)=>a.start.localeCompare(b.start)).slice(0,100)
  const [eventKey,setEventKey]=useState('')
  const keyOf=(event:(typeof events)[number]):string=>JSON.stringify([event.conn,event.id,event.start])
  const set = (p: Partial<Countdown>): void => setV((x) => ({ ...x, ...p }))
  const since = v.mode === 'since'
  const start = timeAt(v.date, v.time)
  const end = v.endDate ? timeAt(v.endDate, v.endTime ?? '23:59') : Infinity
  const previous = v.previousStarts?.at(-1)
  const valid = !!v.title.trim() && validDay(v.date) && (!since || (start <= Date.now() && end > start &&
    (!previous || start >= timeAt(previous.until, previous.untilTime))))
  const save = (): void => {
    if (!valid) return
    act((d) => {
      const i = d.countdowns.findIndex((x) => x.id === v.id)
      const entry={...v,title:v.title.trim(),repeat:since?undefined:v.repeat,yearly:!since && v.repeat==='yearly'}
      if (i >= 0) d.countdowns[i] = { ...entry, checklist: d.countdowns[i].checklist, previousStarts:d.countdowns[i].previousStarts }
      else if (isNew) d.countdowns.push(entry)
    })
    onSaved(v.mode ?? 'until')
    onClose()
  }
  return (
    <Modal onClose={onClose} width={420}>
      <div className="modal-head"><h3>{isNew ? 'New' : 'Edit'} {since ? 'streak' : 'countdown'}</h3></div>
      <div className="modal-body form">
        <div className="row gap-sm">
          <IconPickerButton value={v.icon} placeholder={since ? 'clock' : 'calendar'} onChange={(icon) => set({ icon: icon || (since ? 'clock' : 'calendar') })} />
          <input id="cd-title" aria-label="Title" autoFocus className="input grow" placeholder="Title" value={v.title} onChange={(e) => set({ title: e.target.value })} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();save()}}}/>
        </div>
        {isNew && since && <SourceSelect label="Start from an idea" value="" onChange={value => {
          if (value) set({title:value})
        }} options={[{value:'',label:'Start from an idea'},...['Started a new project','Moved home','Last took a break','Uninterrupted study days'].map(value=>({value,label:value}))]}/>}
        {isNew && !since && !!events.length && <SourceSelect label="Copy a calendar event" value={eventKey} onChange={key=>{
          const event=events.find(item=>keyOf(item)===key)
          if(event){setEventKey(key);set({title:event.title,date:event.start,time:event.time})}
        }} options={[{value:'',label:'Copy a calendar event'},...events.map(event=>({value:keyOf(event),label:event.title,detail:event.start}))]}/>}
        <div className="goal-quantity-grid">
          <label>{since?'Start date':'Target date'}<input type="date" min={since?previous?.until:undefined} max={since?today():undefined} className="input" value={v.date} onChange={(e) => set({ date: e.target.value })} /></label>
          <label>Time (optional)<input className="input" type="time" value={v.time ?? ''} onChange={event => set({time:event.target.value || undefined})} /></label>
        </div>
        {since ? <>
          <label>Display unit<select className="input" value={v.unit ?? 'days'} onChange={event => set({unit: streakUnits.find(unit => unit === event.target.value)})}>
            {streakUnits.map(unit => <option key={unit} value={unit}>{unit[0].toUpperCase()+unit.slice(1)}</option>)}
          </select></label>
          <div className="goal-quantity-grid">
            <label>Milestone (days)<input className="input" type="number" min="1" step="1" value={v.goalDays ?? ''} onChange={event => set({goalDays: Math.floor(event.target.valueAsNumber) > 0 ? Math.floor(event.target.valueAsNumber) : undefined})} /></label>
            <label>Remind after (days)<input className="input" type="number" min="1" step="1" value={v.remindAfterDays ?? ''} onChange={event => set({remindAfterDays: Math.floor(event.target.valueAsNumber) > 0 ? Math.floor(event.target.valueAsNumber) : undefined})} /></label>
            <label>End date (optional)<input className="input" type="date" min={v.date} value={v.endDate ?? ''} onChange={event => set({endDate:event.target.value || undefined})} /></label>
            {v.endDate && <label>End time<input className="input" type="time" value={v.endTime ?? '23:59'} onChange={event => set({endTime:event.target.value || undefined})} /></label>}
          </div>
        </> : <label>Repeat<select className="input" value={v.repeat ?? ''} onChange={event => set({repeat: (event.target.value || undefined) as CountdownRepeat | undefined})}>
          <option value="">Once</option><option value="weekly">Weekly</option><option value="fortnightly">Fortnightly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option>
        </select></label>}
        <label>Notes<textarea className="input" rows={3} value={v.notes ?? ''} onChange={event=>set({notes:event.target.value})}/></label>
        <ColorDots value={v.color} colors={COLORS} onChange={(color) => set({ color })} />
      </div>
      <div className="modal-foot">
        {!isNew && <Button kind="ghost" icon="trash" onClick={() => confirmAction({title:since?'Delete this streak?':'Delete this countdown?',message:'Saved history and notes will also be removed.',action:'Delete',confirm:()=>{
          act(d=>{d.countdowns=d.countdowns.filter(entry=>entry.id!==c.id)});toast(since?'Streak deleted':'Countdown deleted',{undo:true});onClose()
        }})}>Delete</Button>}
        <div className="spacer" />
        <Button onClick={onClose}>Cancel</Button>
        <Button kind="primary" disabled={!valid} onClick={save}>Save</Button>
      </div>
    </Modal>
  )
}
