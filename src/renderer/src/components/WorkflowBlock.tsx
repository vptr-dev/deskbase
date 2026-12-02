import { useEffect, useId, useState } from 'react'
import {
  type ChecklistEntry, type FieldKind, type WorkflowConfig, type WorkflowField,
  type WorkflowType, type WorkflowValues, WORKFLOW_BLOCKS, nextWorkflowDate, startWorkflowRun, workflowFields, workflowValues
} from '../lib/workflowBlocks'
import { friendlyDay, today, uid } from '../lib/util'
import { confirmAction } from '../lib/confirmation'
import { useData } from '../store'
import { firstScheduledDate, ScheduleFields } from './ScheduleFields'
import { Button, PreferenceGroup, Segmented, SourceSelect } from './ui'

type Props = { type: WorkflowType; config: WorkflowConfig; set: (key: keyof WorkflowConfig, value: any) => void; locked?: boolean }

const fieldKinds: Record<FieldKind, string> = {
  text: 'Short text', note: 'Notes', date: 'Date', time: 'Time', number: 'Number', checklist: 'Checklist',
  checkbox: 'Checkbox', select: 'Choice', url: 'Link', heading: 'Section heading'
}

export function WorkflowBlock({ type, config, set, locked }: Props): JSX.Element {
  const values = workflowValues(config)
  const fields = workflowFields(type, config.fields)
  const setValue = (id: string, value: WorkflowValues[string]): void => {
    const next={...values,[id]:value}
    if (config.run) set('run',{...config.run,values:next})
    else set('values',next)
  }
  return <div className={`workflow-block${config.compact ? ' compact' : ''}${config.layout==='stacked'?' stacked':''}`}>
    {config.introduction && <p className="workflow-intro">{config.introduction}</p>}
    {(config.repeat || config.run) && <WorkflowRuns type={type} config={config} set={set} locked={locked} />}
    {fields.map(field => {
      const value = values[field.id]
      if (field.kind === 'heading') return <h4 className="workflow-section-heading" key={field.id}>{field.label}</h4>
      if (field.kind === 'checklist') return <WorkflowChecklist key={field.id} label={field.label}
        entries={Array.isArray(value) ? value : []} hideCompleted={config.hideCompleted} locked={locked} help={field.help}
        onChange={entries => setValue(field.id, entries)} />
      const text=typeof value==='string'?value:''
      if (field.kind==='checkbox') return <label className={`workflow-field workflow-check${field.wide?' workflow-wide':''}`} key={field.id}>
        <span><input type="checkbox" checked={text==='yes'} disabled={locked} onChange={event=>setValue(field.id,event.target.checked?'yes':'')}/>{field.label}</span>
        {field.help && <small className="muted">{field.help}</small>}
      </label>
      return <label className={`workflow-field workflow-${field.kind}${field.wide?' workflow-wide':''}`} key={field.id}>
        <span>{field.label}</span>
        {field.help && <small className="muted">{field.help}</small>}
        {field.kind === 'note'
          ? <textarea className="input" rows={2} value={text} readOnly={locked}
            onChange={event => setValue(field.id, event.target.value)} />
          : field.kind==='select' ? <select className="input input-sm" disabled={locked} value={text} onChange={event=>setValue(field.id,event.target.value)}>
            <option value="">None</option>{[...new Set([...(field.options ?? []),...(text?[text]:[])])].map(option=><option key={option}>{option}</option>)}
          </select> : <input className="input input-sm" type={field.kind} value={text} readOnly={locked}
            onChange={event => setValue(field.id, event.target.value)} />}
      </label>
    })}
  </div>
}

function WorkflowRuns({type,config,set,locked}:Props): JSX.Element {
  const due=nextWorkflowDate(config)
  const date=today()
  const history=Array.isArray(config.run?.history)?config.run.history:[]
  const start=():void=>set('run',startWorkflowRun(type,config,today()))
  return <div className="workflow-runs">
    <div className="row between wrap gap-sm">
      <div className="workflow-run-date">
        <strong>{config.run?.date ? 'Run ' + friendlyDay(config.run.date).toLowerCase() : 'Current run'}</strong>
        {due && <small>{due<=date?'Next run is due':`Next run ${friendlyDay(due).toLowerCase()}`}</small>}
      </div>
      {!locked && <Button small icon="refresh" onClick={start}>Start new run</Button>}
    </div>
    {!!history.length && <details className="workflow-history"><summary>Past runs ({history.length})</summary>
      {[...history].reverse().map(run=><details key={run.id}><summary>{run.date || 'Previous contents'}</summary>
        <dl>{run.fields.map(field=>{
          const value=run.values[field.id]
          return !value?.length?null:<div key={field.id}><dt>{field.label}</dt><dd>{Array.isArray(value)?<ul>
            {value.map(item=><li key={item.id}>{item.checked?'✓ ':''}{item.text}</li>)}
          </ul>:value}</dd></div>
        })}</dl>
      </details>)}
    </details>}
  </div>
}

function WorkflowChecklist({ label, entries, onChange, locked, hideCompleted, help }: {
  label: string; entries: ChecklistEntry[]; onChange: (items: ChecklistEntry[]) => void; locked?: boolean; hideCompleted?: boolean; help?: string
}): JSX.Element {
  const [text, setText] = useState('')
  const [showAll, setShowAll] = useState(false)
  const complete = entries.filter(entry => entry.checked).length
  const visible = hideCompleted && !showAll ? entries.filter(entry => !entry.checked) : entries
  return <section className="workflow-list" aria-label={label}>
    <header><strong>{label}</strong>{entries.length > 0 && <span className="muted">{complete}/{entries.length}</span>}</header>
    {help && <small className="muted">{help}</small>}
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
  const values = workflowValues(config)
  const weekStart=useData(d=>d.settings.weekStart)
  const [section,setSection]=useState<'fields'|'layout'|'repeat'>('fields')
  const [starter,setStarter]=useState('')
  const [repeatDraft,setRepeatDraft]=useState(config.repeat)
  useEffect(() => { setRepeatDraft(config.repeat) }, [config.repeat])
  const scheduleId=useId()
  const hasCompleted = Object.values(values).some(value => Array.isArray(value) && value.some(entry => entry.checked))
  const resetChecks = (): void => {
    const reset = Object.fromEntries(Object.entries(values).map(([id, value]) =>
      [id, Array.isArray(value) ? value.map(entry => ({ ...entry, checked: false })) : value]))
    if (config.run) set('run',{...config.run,values:reset})
    else set('values',reset)
  }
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
      if (draft.run) delete draft.run.values[field.id]
      draft.fields = workflowFields(type, draft.fields).filter(item => item.id !== field.id)
    })
    if (values[field.id]?.length) confirmAction({
      title: 'Remove this field?', message: 'This also removes the saved content in “' + field.label + '”.',
      action: 'Remove field', confirm: apply
    })
    else apply()
  }
  return <section className="workflow-settings" aria-label="Block fields">
    <Segmented small value={section} onChange={setSection} options={[{value:'fields',label:'Fields'},{value:'layout',label:'Layout'},{value:'repeat',label:'Repeat'}]} />
    {section==='fields' && <>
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
      {field.kind!=='heading' && <details className="workflow-field-options"><summary>Field options</summary>
        <label>Help text<input className="input input-sm" value={field.help ?? ''} onChange={event=>saveField(field.id,{help:event.target.value})}/></label>
        {field.kind==='select' && <WorkflowChoices field={field} change={options=>saveField(field.id,{options})}/>}
        {!['heading','checklist','note'].includes(field.kind) && <label className="row gap-xs"><input type="checkbox" checked={!!field.wide} onChange={event=>saveField(field.id,{wide:event.target.checked})}/> Full width</label>}
        <Button small kind="ghost" icon="copy" onClick={() => set('fields', [
          ...fields.slice(0, index + 1), { ...field, id: uid() }, ...fields.slice(index + 1)
        ])}>Duplicate field settings</Button>
      </details>}
    </div>)}
    <div className="row wrap gap-sm">
      <Button small icon="plus" onClick={() => set('fields', [...fields, { id: uid(), label: 'New field', kind: 'text' }])}>Add field</Button>
    </div>
    <PreferenceGroup label="Fields from a template">
      <div className="row wrap gap-sm"><SourceSelect label="Workflow template" value={starter} onChange={setStarter}
        options={Object.entries(WORKFLOW_BLOCKS).map(([value,definition])=>({value,label:definition.name,detail:definition.group}))}/>
        <Button small disabled={!starter} onClick={()=>{
          const names=new Set(fields.map(field=>field.label.trim().toLowerCase()))
          const next=workflowFields(starter as WorkflowType).filter(field=>!names.has(field.label.toLowerCase())).map(field=>({...field,id:uid()}))
          set('fields',[...fields,...next]);setStarter('')
        }}>Add template fields</Button></div>
    </PreferenceGroup></>}
    {section==='layout' && <div className="workflow-style-settings">
      <label>Introduction<textarea className="input" rows={2} value={config.introduction ?? ''} onChange={event=>set('introduction',event.target.value)}/></label>
      <div className="row between wrap gap-xs"><span>Columns</span><Segmented small value={config.layout ?? 'auto'} onChange={value=>set('layout',value)}
        options={[{value:'auto',label:'Fit available space'},{value:'stacked',label:'One column'}]}/></div>
      <label><input type="checkbox" checked={!!config.compact} onChange={event => set('compact', event.target.checked)} /> Compact spacing</label>
      <label><input type="checkbox" checked={!!config.hideCompleted} onChange={event => set('hideCompleted', event.target.checked)} /> Hide completed items</label>
    </div>}
    {section==='repeat' && <div className="workflow-style-settings">
      <label><input type="checkbox" checked={!!repeatDraft} onChange={event=>{
        if (!event.target.checked) {setRepeatDraft(undefined);set('repeat',undefined);return}
        setRepeatDraft({unit:'week',interval:1,start:today(),weekStart,days:[new Date(today()+'T12:00:00').getDay()]})
      }}/> Set a schedule</label>
      {repeatDraft && <><ScheduleFields id={scheduleId} draft={repeatDraft} onChange={setRepeatDraft} />
        <div className="row"><Button small kind="primary" disabled={!firstScheduledDate(repeatDraft)} onClick={()=>set('repeat',repeatDraft)}>Save schedule</Button></div>
      </>}
      {fields.filter(field=>field.kind!=='heading').map(field=><label key={field.id} className="workflow-repeat-field">
        <span>{field.label}</span><select className="input input-sm" value={field.nextRun ?? (field.kind==='checklist'||field.kind==='checkbox'?'reset':'keep')}
          onChange={event=>saveField(field.id,{nextRun:event.target.value as WorkflowField['nextRun']})}>
          <option value="keep">Keep value</option>
          {(field.kind==='checklist'||field.kind==='checkbox') && <option value="reset">Reset checkmarks</option>}
          <option value="clear">Start empty</option>
        </select>
      </label>)}
      <div className="row wrap gap-sm">
        <Button small icon="refresh" onClick={()=>set('run',startWorkflowRun(type,config,today()))}>Start new run</Button>
        {hasCompleted && <Button small onClick={resetChecks}>Reset current checkmarks</Button>}
      </div>
    </div>}
  </section>
}

function WorkflowChoices({field,change}:{field:WorkflowField;change:(options:string[])=>void}): JSX.Element {
  const saved = (field.options ?? []).join('\n')
  const parse = (text: string): string[] => [...new Set(text.split('\n').map(line => line.trim()).filter(Boolean))]
  const [draft,setDraft]=useState(saved)
  useEffect(() => { setDraft(current => parse(current).join('\n') === saved ? current : saved) }, [saved])
  return <label>Options, one per line<textarea className="input input-sm" rows={2} value={draft} onChange={event=>{
    const text=event.target.value;setDraft(text);change(parse(text))
  }}/></label>
}
