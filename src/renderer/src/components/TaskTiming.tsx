import { useState } from 'react'
import type { Task } from '../types'
import { snoozeTask, updateTask } from '../store'
import { addDays, addMonths, dayKey, friendlyDay, snoozeOptions, today } from '../lib/util'
import { taskReminderAt, validDay } from '../lib/recurrence'
import { Button } from './ui'

export function TaskSnooze({ task, onSnoozed }: { task: Task; onSnoozed?:()=>void }): JSX.Element {
  const [custom, setCustom] = useState(false)
  const [mode, setMode] = useState<'date' | 'interval'>('date')
  const [date, setDate] = useState(task.due && task.due >= today() ? task.due : today())
  const [time, setTime] = useState(task.time ?? '')
  const [count, setCount] = useState('1')
  const [unit, setUnit] = useState('day')
  const amount = Number(count)
  const relative = !Number.isSafeInteger(amount) || amount < 1 || amount > 365 ? null :
    unit === 'month' ? addMonths(today(), amount) : addDays(today(), amount * (unit === 'week' ? 7 : 1))
  const target = mode === 'date' ? date : relative
  const due = target && validDay(target) && target >= today() ? target : null
  return <div className="repeat-editor task-snooze">
    <div className="snooze-presets">{snoozeOptions().map(option =>
      <button key={option.label} className="btn btn-sm snooze-preset" onClick={() => {snoozeTask(task.id,option.due);onSnoozed?.()}}>
        <strong>{option.label}</strong><small>{new Date(option.due+'T12:00').toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'})}</small>
      </button>
    )}</div><button className="chip-btn" aria-expanded={custom} onClick={() => setCustom(!custom)}>Choose date or interval…</button>
    {custom && <div className="row gap-sm wrap">
      <select aria-label="Snooze mode" className="input input-sm" value={mode} onChange={event => setMode(event.target.value === 'interval' ? 'interval' : 'date')}>
        <option value="date">Until a date</option><option value="interval">For a period</option>
      </select>
      {mode === 'date'
        ? <input aria-label="Snooze date" type="date" min={today()} className="input input-sm" value={date} onChange={event => setDate(event.target.value)} />
        : <>
          <input aria-label="Snooze interval" type="number" className="input input-sm w-60" min={1} max={365} value={count} onChange={event => setCount(event.target.value)} />
          <select aria-label="Snooze unit" className="input input-sm" value={unit} onChange={event => setUnit(event.target.value)}>
            {['day', 'week', 'month'].map(name => <option key={name} value={name}>{name}{amount === 1 ? '' : 's'}</option>)}
          </select>
        </>}
      <input aria-label="Snooze time" type="time" className="input input-sm" value={time} onChange={event => setTime(event.target.value)} />
      <Button small kind="primary" disabled={!due} onClick={() => { if (due) { snoozeTask(task.id, due, time || null); setCustom(false); onSnoozed?.() } }}>
        {due ? 'Snooze to ' + friendlyDay(due) : 'Snooze'}
      </Button>
    </div>}
  </div>
}

export function TaskReminder({ task }: { task: Task }): JSX.Element {
  const lead = task.reminderBeforeMinutes
  const relative = lead != null
  const initialUnit = relative && lead > 0 && lead % 1440 === 0 ? 1440 : relative && lead > 0 && lead % 60 === 0 ? 60 : 1
  const [unit, setUnit] = useState(initialUnit)
  const [input, setInput] = useState(String(relative ? lead / initialUnit : 15))
  const minutes = Number(input) * unit
  const valid = input.trim() !== '' && Number.isSafeInteger(minutes) && minutes >= 0 && minutes <= 525600
  const setLead = (value: number): void => updateTask(task.id, t => {
    t.reminderBeforeMinutes = value; t.remindAt = null; t.reminded = false
  })
  const timestamp = taskReminderAt(task)
  const date = timestamp == null ? null : new Date(timestamp)
  const localTime = date ? dayKey(date) + 'T' + date.toTimeString().slice(0, 5) : ''
  return <div className="repeat-editor">
    <select aria-label="Reminder type" className="input input-sm" value={relative ? 'relative' : 'date'} onChange={e => {
      if (e.target.value === 'relative') { setUnit(1); setInput('15'); setLead(15) }
      else updateTask(task.id, t => { delete t.reminderBeforeMinutes; t.remindAt = timestamp; t.reminded = false })
    }}><option value="date">Specific date and time</option><option value="relative">Before due time</option></select>
    {relative ? <>
      <div className="row gap-sm wrap">
        <input aria-label="Reminder lead time" type="number" min={0} className="input input-sm w-60" value={input} onChange={e => setInput(e.target.value)} />
        <select aria-label="Reminder unit" className="input input-sm" value={unit} onChange={e => setUnit(Number(e.target.value))}>
          <option value={1}>minutes</option><option value={60}>hours</option><option value={1440}>days</option>
        </select>
        <Button small disabled={!valid || minutes === lead} onClick={() => setLead(minutes)}>Apply</Button>
      </div>
      <span className="small muted">{!task.due ? 'Choose a due date to schedule this reminder.' : date?.toLocaleString()}{task.due && !task.time ? ' · Due at 09:00 for all-day tasks' : ''}</span>
    </> : <input id={`remind-${task.id}`} aria-label="Reminder date and time" type="datetime-local" className="input input-sm" value={localTime} onChange={e => updateTask(task.id, t => {
      t.remindAt = e.target.value ? new Date(e.target.value).getTime() : null; t.reminded = false
    })} />}
  </div>
}
