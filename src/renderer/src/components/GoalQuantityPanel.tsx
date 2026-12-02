import { useId, useState } from 'react'
import { canLogGoalQuantity, formatGoalQuantity, goalQuantityError, goalQuantityStats } from '../lib/goalQuantity'
import { friendlyDay, today, uid } from '../lib/util'
import { patch } from '../store'
import type { Goal, GoalQuantity } from '../types'
import { Icon } from './Icon'
import { Button, Segmented } from './ui'

function AmountInput({ label, value, onChange, min }: { label: string; value: number; onChange: (value: number) => void; min?: number }): JSX.Element {
  return <label className="goal-quantity-field">
    {label}
    <input className="input" type="number" step="any" min={min} value={Number.isFinite(value) ? value : ''} onChange={e => onChange(e.target.valueAsNumber)} />
  </label>
}

export function GoalQuantityFields({ quantity, deadline, onChange }: { quantity: GoalQuantity; deadline?: string | null; onChange: (quantity: GoalQuantity) => void }): JSX.Element {
  const set = (changes: Partial<GoalQuantity>): void => onChange({ ...quantity, ...changes })
  const error = goalQuantityError(quantity, deadline)
  return <div className="goal-quantity">
    <Segmented small value={quantity.direction} options={[{ value: 'up', label: 'Count up' }, { value: 'down', label: 'Count down' }]} onChange={direction => {
      if (direction === quantity.direction) return
      if (quantity.entries.length === 0) set({ direction, start: quantity.target, target: quantity.start })
      else set({ direction })
    }} />
    <div className="goal-quantity-grid">
      <AmountInput label="Starting value" value={quantity.start} onChange={start => set({ start })} />
      <AmountInput label="Target" value={quantity.target} onChange={target => set({ target })} />
      <label className="goal-quantity-field">Unit <input className="input" value={quantity.unit} maxLength={24} placeholder="Books, hours, £…" onChange={e => set({ unit: e.target.value })} /></label>
      <AmountInput label="Quick log amount" value={quantity.step} min={0} onChange={step => set({ step })} />
      <label className="goal-quantity-field">Start date <input type="date" className="input" value={quantity.startDate} onChange={e => set({ startDate: e.target.value })} /></label>
    </div>
    {error && <div className="danger small" role="status">{error}</div>}
  </div>
}

function logProgress(goalId: string, amount: number, date: string, note = ''): void {
  patch('goals', goalId, goal => {
    const quantity = goal.quantity
    if (goal.done || goal.progressMode !== 'quantity' || !quantity || !canLogGoalQuantity(quantity, amount, date)) return
    quantity.entries.push({ id: uid(), date, delta: quantity.direction === 'down' ? -amount : amount, note: note.trim() || undefined })
  })
}

export function GoalQuantityPanel({ goal, quantity }: { goal: Goal; quantity: GoalQuantity }): JSX.Element {
  const day = today()
  const [custom, setCustom] = useState(false)
  const [amount, setAmount] = useState(NaN)
  const [date, setDate] = useState(day)
  const [note, setNote] = useState('')
  const formId = useId()
  const stats = goalQuantityStats(quantity, goal.deadline, day)
  const format = (value: number): string => formatGoalQuantity(value, quantity.unit)
  const entries = [...quantity.entries].reverse().sort((a, b) => b.date.localeCompare(a.date))
  return <div className="goal-quantity">
    <div className="goal-quantity-grid goal-quantity-stats">
      <div><span className="muted small">Current</span><strong>{format(stats.current)}</strong></div>
      <div><span className="muted small">Target</span><strong>{format(quantity.target)}</strong></div>
      <div><span className="muted small">Remaining</span><strong>{format(stats.remaining)}</strong></div>
    </div>
    {stats.pace && <div className="muted small">{stats.pace}{stats.pace === 'Scheduled' && ` · ${friendlyDay(quantity.startDate)}`}</div>}
    {!goal.done && <>
      <div className="row gap-sm">
        <Button small icon="plus" disabled={!canLogGoalQuantity(quantity, quantity.step, day)} onClick={() => logProgress(goal.id, quantity.step, day)}>Log {format(quantity.step)}</Button>
        <button type="button" className="link small" aria-controls={formId} aria-expanded={custom} onClick={() => { setDate(day); setCustom(!custom) }}>Custom log</button>
      </div>
      {custom && <form id={formId} className="goal-quantity" onSubmit={event => {
        event.preventDefault()
        if (!canLogGoalQuantity(quantity, amount, date)) return
        logProgress(goal.id, amount, date, note)
        setAmount(NaN)
        setNote('')
        setCustom(false)
      }}>
        <div className="goal-quantity-grid">
          <AmountInput label="Amount" value={amount} onChange={setAmount} />
          <label className="goal-quantity-field">Date <input type="date" className="input" min={quantity.startDate} max={day} value={date} onChange={e => setDate(e.target.value)} /></label>
        </div>
        <div className="muted small">Use a negative amount to correct progress.</div>
        <label className="goal-quantity-field">Note <input className="input" maxLength={200} value={note} onChange={e => setNote(e.target.value)} /></label>
        <div className="row"><Button type="submit" kind="primary" small disabled={!canLogGoalQuantity(quantity, amount, date)}>Save entry</Button></div>
      </form>}
    </>}
    {entries.length > 0 && <details className="goal-quantity-history">
      <summary>Progress history ({entries.length})</summary>
      <div className="goal-quantity-entries">
        {entries.map(entry => <div key={entry.id} className="row gap-sm goal-quantity-entry">
          <div className="grow min0"><strong>{entry.delta > 0 ? '+' : ''}{format(entry.delta)}</strong> <span className="muted small">· {friendlyDay(entry.date)}</span>{entry.note && <div className="small">{entry.note}</div>}</div>
          {!goal.done && <button className="icon-btn" type="button" title="Remove entry" aria-label={`Remove ${format(entry.delta)} entry from ${entry.date}`} onClick={() => patch('goals', goal.id, current => {
            if (!current.done && current.quantity) current.quantity.entries = current.quantity.entries.filter(item => item.id !== entry.id)
          })}><Icon name="x" size={12} /></button>}
        </div>)}
      </div>
    </details>}
  </div>
}
