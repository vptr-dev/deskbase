import { useState } from 'react'
import {
  type ChecklistEntry, type FieldKind, type WorkflowConfig, type WorkflowField,
  type WorkflowType, type WorkflowValues, workflowFields
} from '../lib/workflowBlocks'
import { uid } from '../lib/util'
import { confirmAction } from '../lib/confirmation'
import { Button } from './ui'

type Props = { type: WorkflowType; config: WorkflowConfig; set: (key: keyof WorkflowConfig, value: any) => void; locked?: boolean }

const fieldKinds: Record<FieldKind, string> = {
  text: 'Short text', note: 'Notes', date: 'Date', time: 'Time', number: 'Number', checklist: 'Checklist'
}

export function WorkflowBlock({ type, config, set, locked }: Props): JSX.Element {
  const values = config.values ?? {}
  const fields = workflowFields(type, config.fields)
  const setValue = (id: string, value: WorkflowValues[string]): void => set('values', { ...values, [id]: value })
  return <div className={`workflow-block${config.compact ? ' compact' : ''}`}>
    {fields.map(field => {
      const value = values[field.id]
      if (field.kind === 'checklist') return <WorkflowChecklist key={field.id} label={field.label}
        entries={Array.isArray(value) ? value : []} hideCompleted={config.hideCompleted} locked={locked}
        onChange={entries => setValue(field.id, entries)} />
      return <label className={`workflow-field workflow-${field.kind}`} key={field.id}>
        <span>{field.label}</span>
        {field.kind === 'note'
          ? <textarea className="input" rows={2} value={typeof value === 'string' ? value : ''} readOnly={locked}
            onChange={event => setValue(field.id, event.target.value)} />
          : <input className="input input-sm" type={field.kind} value={typeof value === 'string' ? value : ''} readOnly={locked}
            onChange={event => setValue(field.id, event.target.value)} />}
      </label>
    })}
  </div>
}

function WorkflowChecklist({ label, entries, onChange, locked, hideCompleted }: {
  label: string; entries: ChecklistEntry[]; onChange: (items: ChecklistEntry[]) => void; locked?: boolean; hideCompleted?: boolean
}): JSX.Element {
  const [text, setText] = useState('')
  const [showAll, setShowAll] = useState(false)
  const complete = entries.filter(entry => entry.checked).length
  const visible = hideCompleted && !showAll ? entries.filter(entry => !entry.checked) : entries
  return <section className="workflow-list" aria-label={label}>
    <header><strong>{label}</strong>{entries.length > 0 && <span className="muted">{complete}/{entries.length}</span>}</header>
    <ul>{visible.map(entry => <li key={entry.id}>
      <input type="checkbox" aria-label={entry.text} checked={entry.checked} disabled={locked}
        onChange={event => onChange(entries.map(item => item.id === entry.id ? { ...item, checked: event.target.checked } : item))} />
      <input type="text" className="input input-sm" aria-label="Item text" value={entry.text} readOnly={locked}
        onChange={event => onChange(entries.map(item => item.id === entry.id ? { ...item, text: event.target.value } : item))} />
      {!locked && <Button small kind="ghost" icon="x" title={'Remove ' + entry.text} onClick={() => onChange(entries.filter(item => item.id !== entry.id))} />}
    </li>)}</ul>
    {!locked && <form onSubmit={event => {
      event.preventDefault()
      if (!text.trim()) return
      onChange([...entries, { id: uid(), text: text.trim(), checked: false }])
      setText('')
    }}>
      <input className="input input-sm" aria-label={'Add to ' + label} placeholder="Add an item" value={text} onChange={event => setText(event.target.value)} />
      <Button small icon="plus" title={'Add item to ' + label} type="submit" disabled={!text.trim()} />
    </form>}
    {hideCompleted && complete > 0 && <button className="link small" type="button" onClick={() => setShowAll(!showAll)}>
      {showAll ? 'Hide completed' : 'Show completed (' + complete + ')'}
    </button>}
  </section>
}

export function WorkflowBlockSettings({ type, config, set, patch }: Props & {
  patch: (recipe: (config: WorkflowConfig) => void) => void
}): JSX.Element {
  const fields = workflowFields(type, config.fields)
  const values = config.values ?? {}
  const hasCompleted = Object.values(values).some(value => Array.isArray(value) && value.some(entry => entry.checked))
  const resetChecks = (): void => set('values', Object.fromEntries(Object.entries(values).map(([id, value]) =>
    [id, Array.isArray(value) ? value.map(entry => ({ ...entry, checked: false })) : value]
  )))
  const saveField = (id: string, patch: Partial<WorkflowField>): void => set('fields', fields.map(field => field.id === id ? { ...field, ...patch } : field))
  const move = (index: number, offset: number): void => {
    const next = [...fields]
    const field = next.splice(index, 1)[0]
    next.splice(index + offset, 0, field)
    set('fields', next)
  }
  const remove = (field: WorkflowField): void => {
    const apply = (): void => patch(draft => {
      if (draft.values) delete draft.values[field.id]
      draft.fields = workflowFields(type, draft.fields).filter(item => item.id !== field.id)
    })
    if (values[field.id]?.length) confirmAction({
      title: 'Remove this field?', message: 'This also removes the saved content in “' + field.label + '”.',
      action: 'Remove field', confirm: apply
    })
    else apply()
  }
  return <section className="workflow-settings" aria-label="Block fields">
    <h3>Block fields</h3>
    {fields.map((field, index) => <div className="workflow-field-settings" key={field.id}>
      <input className="input input-sm" aria-label={'Label for field ' + (index + 1)} value={field.label}
        onChange={event => saveField(field.id, { label: event.target.value })} />
      <select className="input input-sm" aria-label={'Type for ' + field.label} value={field.kind}
        title={values[field.id]?.length ? 'Clear the field contents to change its type' : undefined}
        disabled={!!values[field.id]?.length}
        onChange={event => saveField(field.id, { kind: event.target.value as FieldKind })}>
        {Object.entries(fieldKinds).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
      </select>
      <Button small icon="up" title={'Move ' + field.label + ' up'} disabled={index === 0} onClick={() => move(index, -1)} />
      <Button small icon="down" title={'Move ' + field.label + ' down'} disabled={index + 1 === fields.length} onClick={() => move(index, 1)} />
      <Button small kind="ghost" icon="x" title={'Remove field ' + field.label} onClick={() => remove(field)} />
    </div>)}
    <div className="row wrap gap-sm">
      <Button small icon="plus" onClick={() => set('fields', [...fields, { id: uid(), label: 'New field', kind: 'text' }])}>Add field</Button>
      {hasCompleted && <Button small icon="refresh" onClick={resetChecks}>Reset checkmarks</Button>}
      <label><input type="checkbox" checked={!!config.hideCompleted} onChange={event => set('hideCompleted', event.target.checked)} /> Hide completed items</label>
      <label><input type="checkbox" checked={!!config.compact} onChange={event => set('compact', event.target.checked)} /> Compact layout</label>
    </div>
  </section>
}
