import { useEffect, useState } from 'react'
import { Button, Empty, Modal, Progress } from '../components/ui'
import { confirmAction } from '../lib/confirmation'
import { DAY_MS, canSaveFast, durationLabel, fastingWindows, localTime, validTime } from '../lib/timeTracking'
import { DAYS_SHORT, dayKey, uid } from '../lib/util'
import { act, toast, useData } from '../store'
import type { FastingSchedule, FastingSession } from '../types'

const emptySchedule: FastingSchedule = { days: [], start: '', end: '', automatic: false, reminders: false }
const stamp = (at: number): string => { const date = new Date(at); return `${dayKey(date)}T${localTime(date)}` }
const display = (at: number): string => new Date(at).toLocaleString(undefined, { dateStyle:'medium', timeStyle:'short' })

function SessionEditor({ session, recording, sessions, close }: { session: FastingSession; recording: boolean; sessions: FastingSession[]; close: () => void }): JSX.Element {
  const [start, setStart] = useState(stamp(session.start))
  const [end, setEnd] = useState(session.end ? stamp(session.end) : '')
  const [target, setTarget] = useState(session.target ? stamp(session.target) : '')
  const [note, setNote] = useState(session.note ?? '')
  const originalStart = stamp(session.start)
  const draft = { id: session.id, start: start === originalStart ? session.start : new Date(start).getTime(),
    end: recording ? end === stamp(session.end!) ? session.end : new Date(end).getTime() : undefined,
    target: recording ? session.target : target ? new Date(target).getTime() : undefined, note: note.trim() || undefined }
  const save = (): void => {
    let saved = false
    act(d => {
      const log = (d.fasting ??= { sessions: [] })
      if (!canSaveFast(log.sessions, draft)) return
      const index = log.sessions.findIndex(item => item.id === draft.id)
      if (index < 0) log.sessions.push(draft)
      else log.sessions[index] = draft
      if (!recording && log.schedule) {
        const window = fastingWindows(log.schedule).find(window => window.start <= Date.now() && window.end > Date.now())
        if (window) log.schedule.lastStart = window.start
      }
      saved = true
    })
    if (saved) close()
  }
  return <Modal title={recording ? 'Completed fast' : 'Fast timer'} width={480} onClose={close}>
    <div className="modal-body form">
      <label>Started<input className="input" type="datetime-local" max={stamp(Date.now())} value={start} onChange={event => setStart(event.target.value)} /></label>
      {recording ? <label>Finished<input className="input" type="datetime-local" max={stamp(Date.now())} value={end} onChange={event => setEnd(event.target.value)} /></label> :
        <label>Planned finish (optional)<input className="input" type="datetime-local" value={target} onChange={event => setTarget(event.target.value)} /></label>}
      <label>Notes<textarea className="input" rows={3} value={note} onChange={event => setNote(event.target.value)} /></label>
      {!canSaveFast(sessions, draft) && <div className="muted small">Check the dates and any overlapping fasts.</div>}
    </div>
    <div className="modal-foot"><Button onClick={close}>Cancel</Button><Button kind="primary" disabled={!canSaveFast(sessions, draft)} onClick={save}>Save</Button></div>
  </Modal>
}

function ScheduleEditor({ initial, close }: { initial?: FastingSchedule; close: () => void }): JSX.Element {
  const [schedule, setSchedule] = useState(initial ?? emptySchedule)
  const valid = !!schedule.days.length && validTime(schedule.start) && validTime(schedule.end) && schedule.start !== schedule.end
  const save = (next?: FastingSchedule): void => {
    act(d => { (d.fasting ??= { sessions: [] }).schedule = next })
    close()
  }
  return <Modal title="Fasting schedule" width={470} onClose={close}>
    <div className="modal-body form">
      <div className="fasting-weekdays">{DAYS_SHORT.map((label, day) => <label key={label}><input type="checkbox" checked={schedule.days.includes(day)} onChange={event => setSchedule({ ...schedule, days: event.target.checked ? [...schedule.days, day] : schedule.days.filter(value => value !== day) })} />{label}</label>)}</div>
      <div className="goal-quantity-grid">
        <label>Start time<input className="input" type="time" value={schedule.start} onChange={event => setSchedule({ ...schedule, start: event.target.value })} /></label>
        <label>Finish time<input className="input" type="time" value={schedule.end} onChange={event => setSchedule({ ...schedule, end: event.target.value })} /></label>
      </div>
      <label className="row gap-sm"><input type="checkbox" checked={schedule.automatic} onChange={event => setSchedule({ ...schedule, automatic: event.target.checked })} />Start timer automatically</label>
      <label className="row gap-sm"><input type="checkbox" checked={schedule.reminders} onChange={event => setSchedule({ ...schedule, reminders: event.target.checked })} />Notify at the start and planned finish</label>
    </div>
    <div className="modal-foot">{initial && <Button kind="ghost" onClick={() => save()}>Remove schedule</Button>}<div className="spacer" /><Button onClick={close}>Cancel</Button><Button kind="primary" disabled={!valid} onClick={() => save(schedule)}>Save schedule</Button></div>
  </Modal>
}

const emptySessions: FastingSession[] = []

export function FastingPage(): JSX.Element {
  const log = useData(d => d.fasting)
  const sessions = log?.sessions ?? emptySessions
  const active = sessions.find(item => item.end === undefined)
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [editing, setEditing] = useState<{ session:FastingSession; recording:boolean } | null>(null)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const handle = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(handle)
  }, [])
  const next = log?.schedule && fastingWindows(log.schedule, now).find(window => window.start > now)
  const history = sessions.filter(item => item.end !== undefined).sort((a,b) => b.start - a.start)
  const week = history.filter(item => item.end! >= now - 7 * DAY_MS)
  const stats = week.reduce((sum,item) => sum + item.end! - item.start, 0)
  const finish = (): void => {
    if (!active) return
    let finished = false
    act(d => {
      const current = d.fasting?.sessions.find(item => item.id === active.id && item.end === undefined)
      const end = Date.now()
      if (current && end > current.start) { current.end = end; finished = true }
    })
    if (finished) toast('Fast saved', { undo: true })
  }
  return <div className="time-overview">
    <section className="panel glass time-tool-card">
      <div className="row between wrap gap-sm"><h3>Fasting timer</h3><Button small icon="settings" onClick={() => setScheduleOpen(true)}>Schedule</Button></div>
      {active ? <>
        <div className="time-counter glass-text">{durationLabel(now - active.start)}</div>
        <div className="muted small">Started {display(active.start)}</div>
        {active.target && <><Progress value={Math.min(1, Math.max(0,(now - active.start) / (active.target - active.start)))} /><span className="small">{active.target <= now ? 'Planned finish reached' : `${durationLabel(active.target - now)} remaining`}</span></>}
        <div className="row gap-sm"><Button kind="primary" onClick={finish}>Finish fast</Button><Button onClick={() => setEditing({ session:active, recording:false })}>Edit timer</Button></div>
      </> : <div className="row gap-sm wrap"><Button kind="primary" icon="play" onClick={() => setEditing({ session:{ id:uid(), start:Date.now() }, recording:false })}>Start fast</Button>
        {next && <span className="muted small">Next window {display(next.start)} to {display(next.end)}</span>}</div>}
    </section>
    <section className="panel glass time-tool-card">
      <div className="row between wrap gap-sm"><h3>History</h3><Button small icon="plus" onClick={() => {
        const end = Date.now()
        setEditing({ session:{ id:uid(), start:end - 60*60*1000, end }, recording:true })
      }}>Log past fast</Button></div>
      {week.length > 0 && <div className="muted small">Last 7 days · {week.length} completed · {durationLabel(stats / week.length)} average</div>}
      {history.length ? history.map(item=><div className="row gap-sm fasting-row" key={item.id}>
        <div className="grow min0"><strong>{durationLabel(item.end! - item.start)}</strong><div className="muted small">{display(item.start)} → {display(item.end!)}</div>{item.note && <div className="small">{item.note}</div>}</div>
        <Button small kind="ghost" icon="edit" title="Edit fast" onClick={() => setEditing({ session:item, recording:true })} />
        <Button small kind="ghost" icon="trash" title="Delete fast" onClick={() => confirmAction({ title:'Delete this fast?', message:'This removes the saved times and notes.', action:'Delete', confirm:() => {
          act(d => { if(d.fasting) d.fasting.sessions = d.fasting.sessions.filter(entry => entry.id !== item.id) }); toast('Fast deleted',{undo:true})
        } })} />
      </div>) : <Empty icon="clock" title="No completed fasts" />}
    </section>
    {scheduleOpen && <ScheduleEditor initial={log?.schedule} close={() => setScheduleOpen(false)} />}
    {editing && <SessionEditor session={editing.session} recording={editing.recording} sessions={sessions} close={() => setEditing(null)} />}
  </div>
}
