import { create } from 'zustand'
import { useEffect, useState } from 'react'
import { Button, Modal } from './ui'
import { addDesktopWidget } from '../lib/desktop'
import { desktopSpaceName } from '../lib/workspaces'
import { previewRoutine, routineCondition, useRoutineSelection } from '../lib/routines'
import { workspaceQuiet } from '../lib/reminders'
import { act, batchButtonEdits, addTask, getData, toast, updatePage, useApp, useData } from '../store'
import type { Block, ButtonAction } from '../types'
import { setRowProp } from '../lib/db'
import { playChime } from '../lib/sound'
import { api } from '../lib/api'
import { openFromClick } from '../lib/tabs'
import { today, uid } from '../lib/util'
import { adjustValue, setValueTo } from './Values'

export const defaultAction: ButtonAction = { kind: 'todos', target: '' }
const labels: Record<ButtonAction['kind'], string> = {
  selectedItem:'Complete selected item', purchase: 'Mark item purchased', expense: 'Record purchase in a page', todos: 'Insert to-dos', link: 'Open link', page: 'Open page', toggle: 'Show or hide a section',
  addValue: 'Change a value', setValue: 'Set a value', task: 'Create a task'
}

export function* buttonTargets(blocks: Block[]): Generator<Block> {
  for (const block of blocks) {
    yield block
    for (const column of block.cols ?? []) yield* buttonTargets(column)
  }
}

function ActionFields({ action, onChange, localTodos = false }: {
  action: ButtonAction; onChange: (action: ButtonAction) => void; localTodos?: boolean
}): JSX.Element {
  const data = useData(d => d)
  const a = action
  const pages = Object.values(data.pages).filter(p => !p.deletedAt)
  const page = pages.find(p => p.id === a.pageId)
  const set = (patch: Partial<ButtonAction>): void => onChange({ ...a, ...patch })
  const valueAction = a.kind === 'addValue' || a.kind === 'setValue'
  const needsPage = a.kind === 'page' || a.kind === 'toggle' || a.kind === 'task' || a.kind === 'purchase' || a.kind === 'expense' || (a.kind === 'todos' && !localTodos)
  const options = pages.filter(p => a.kind === 'purchase' ? p.type === 'wishlist' : a.kind === 'expense' ? p.type === 'doc' : a.kind === 'task' ? ['tasks','board','project'].includes(p.type) : a.kind === 'todos' ? p.type === 'doc' : true)
  return <div className="action-fields">
    <label>Action<select className="input input-sm" value={a.kind} onChange={e => onChange({ kind: e.target.value as ButtonAction['kind'], target: '' })}>
      {Object.entries(labels).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}</select></label>
    <label>Run when<select className="input input-sm" value={a.when || ''} onChange={e=>set({when:e.target.value as ButtonAction['when'] || undefined})}>
      <option value="">Always</option><option value="weekday">Weekday</option><option value="weekend">Weekend</option><option value="travel">Travel day</option>
    </select></label>
    {valueAction && !a.usePurchasePrice && <><label>Ask for input<select className="input input-sm" value={a.prompt || ''} onChange={e=>set({prompt:e.target.value as ButtonAction['prompt'] || undefined})}>
      <option value="">Use configured amount</option><option value="number">Number</option><option value="choice">Choice</option>
    </select></label>
    {a.prompt==='choice' && <label>Choices, one amount per line<textarea className="input" value={a.choices || ''} onChange={e=>set({choices:e.target.value})}/></label>}</>}
    {needsPage && <label>Page<select className="input input-sm" value={a.kind === 'page' ? a.target : a.pageId ?? ''} onChange={e => a.kind === 'page' ? set({ target: e.target.value }) : set({ pageId: e.target.value, ...(a.kind === 'toggle' ? { target: '' } : {}) })}>
      <option value="">Choose a page</option>{options.map(p => <option key={p.id} value={p.id}>{p.title || 'Untitled'}</option>)}</select></label>}
    {a.kind === 'purchase' && page && <label>Wishlist item<select className="input input-sm" value={a.target} onChange={e => set({ target: e.target.value })}><option value="">Choose an item</option>{page.wishlist?.items.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}</select></label>}
    {a.kind === 'expense' && <span className="small muted">Records the date, item and price from an earlier purchase step.</span>}
    {a.kind === 'addValue' && <label><input type="checkbox" checked={!!a.usePurchasePrice} onChange={e => set({usePurchasePrice: e.target.checked})} /> Deduct the price from an earlier purchase step</label>}
    {a.kind === 'toggle' && page && <label>Section<select className="input input-sm" value={a.target} onChange={e => set({ target: e.target.value })}><option value="">Choose a toggle</option>
      {Array.from(buttonTargets(page.blocks)).filter(b => b.type.startsWith('toggle')).map(b => <option key={b.id} value={b.id}>{b.text || 'Untitled toggle'}</option>)}</select></label>}
    {valueAction && <>
      <label>Value<select className="input input-sm" value={a.target} onChange={e => set({ target: e.target.value })}><option value="">Choose a value</option>
        {Object.values(data.values).map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
      {!a.usePurchasePrice && <label>{a.kind === 'addValue' ? 'Change by' : 'Set to'}<input className="input input-sm" type="number" step="any" value={a.amount ?? ''} placeholder={a.kind === 'addValue' ? '1' : '0'} onChange={e => set({ amount: Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : undefined })} /></label>}
    </>}
    {a.kind === 'link' && <label>Address<input className="input input-sm" value={a.target} placeholder="Website, app or folder" onChange={e => set({ target: e.target.value })} /></label>}
    {a.kind === 'todos' && <label>To-dos, one per line<textarea className="input input-sm" value={a.target} onChange={e => set({ target: e.target.value })} /></label>}
    {a.kind === 'task' && <label>Task name<input className="input input-sm" value={a.title ?? ''} onChange={e => set({ title: e.target.value })} /></label>}
  </div>
}

export function ButtonActionFields({ action, onChange, localTodos, saveWithParent=false }: {
  action: ButtonAction; onChange: (a: ButtonAction) => void; localTodos?: boolean; saveWithParent?:boolean
}): JSX.Element {
  const data=useData(d=>d)
  const [showPreview,setPreview]=useState(false)
  const [sample,setSample]=useState(false)
  const [draft,setDraft]=useState<{original:ButtonAction;value:ButtonAction}|null>(null)
  const editing=draft?.original===action?draft.value:action
  const pending=editing!==action
  const {then=[],...first}=editing
  const steps=[first,...then]
  const save=(next:ButtonAction[]):void=>{
    const value={...next[0],then:next.slice(1)}
    if(saveWithParent)onChange(value)
    else setDraft({original:action,value})
  }
  return <div className="action-fields">{steps.map((step, i) => <div className="action-step" key={i}>
    {steps.length > 1 && <div className="row gap-xs"><strong className="small grow">Step {i + 1}</strong>
      <button className="chip-btn" disabled={!i} onClick={() => { const next = [...steps]; [next[i-1], next[i]] = [step, next[i-1]]; save(next) }}>Move up</button>
      <button className="chip-btn" onClick={() => save(steps.filter((_, n) => n !== i))}>Remove</button></div>}
    <ActionFields localTodos={localTodos} action={step} onChange={a => save(steps.map((old,n) => n === i ? a : old))} />
  </div>)}<button type="button" className="btn btn-sm" onClick={() => save([...steps, { kind: 'task', target: '' }])}>Add step</button>
    <button type="button" className="btn btn-sm" onClick={()=>setPreview(!showPreview)}>{showPreview?'Hide preview':'Preview changes'}</button>
    {showPreview && <div><label><input type="checkbox" checked={sample} onChange={e=>setSample(e.target.checked)}/> Dry run with sample values</label>
      <ol>{previewRoutine(editing,data,sample).map((step,i)=><li key={i}>{step}</li>)}</ol></div>}
    {pending && <div className="row gap-xs wrap"><Button small onClick={()=>setDraft(null)}>Discard changes</Button>
      <Button small kind="primary" onClick={()=>{onChange(editing);setDraft(null)}}>Save routine</Button></div>}
  </div>
}

function setupIssue(step:ButtonAction,data:ReturnType<typeof getData>,earlier:ButtonAction[]):string {
  const page=data.pages[step.kind==='page'?step.target:step.pageId || '']
  const editable=page && !page.deletedAt && !page.locked
  switch(step.kind){
    case 'page':return page && !page.deletedAt?'':'Choose a page'
    case 'task':return editable && ['tasks','board','project'].includes(page.type) && step.title?.trim()?'':'Choose a planner and enter a task name'
    case 'toggle':return editable && Array.from(buttonTargets(page.blocks)).some(b=>b.id===step.target && b.type.startsWith('toggle'))?'':'Choose a section'
    case 'todos':return editable && page.type==='doc'?'':'Choose a page for the to-dos'
    case 'purchase':return editable && page.wishlist?.items.some(item=>item.id===step.target)?'':'Choose a wishlist item'
    case 'expense':return editable && page.type==='doc' && earlier.some(a=>a.kind==='purchase')?'':'Choose a page and add a purchase step before this step'
    case 'link':return step.target.trim()?'':'Enter an address'
    case 'selectedItem':return ''
    case 'addValue':case 'setValue':
      if(!data.values[step.target])return 'Choose a value'
      if(step.usePurchasePrice && !earlier.some(a=>a.kind==='purchase'))return 'Add a purchase step before this step'
      return step.prompt==='choice' && !step.choices?.split('\n').some(s=>s.trim() && Number.isFinite(Number(s)))?'Enter at least one numeric choice':''
  }
}

export function CopyRoutine({action,label}:{action:ButtonAction;label:string}) {
  const data=useData(d=>d)
  const [space,setSpace]=useState('')
  const [draft,setDraft]=useState<ButtonAction|null>(null)
  const [busy,setBusy]=useState(false)
  const destination=data.desktop.spaces.find(s=>s.id===space && !s.archived)
  const steps=draft?[draft,...draft.then ?? []]:[]
  const issues=steps.flatMap((step,i)=>{
    const issue=setupIssue(step,data,steps.slice(0,i))
    return issue?['Step '+(i+1)+' · '+issue]:[]
  })
  return <details onToggle={e=>{if(e.currentTarget.open)setDraft(structuredClone(action))}}>
    <summary>Copy routine to another workspace</summary>
    {draft && <div className="doc-tool-dialog">
      <label>Desktop workspace<select className="input" value={space} onChange={e=>setSpace(e.target.value)}>
        <option value="">Choose workspace</option>
        {data.desktop.spaces.filter(s=>s.id!==data.desktop.active && !s.archived).map(s=><option key={s.id} value={s.id}>{desktopSpaceName(data.desktop, s)}</option>)}
      </select></label>
      <ButtonActionFields action={draft} onChange={setDraft} saveWithParent/>
      {issues.map(issue=><small key={issue}>{issue}</small>)}
      <Button small disabled={busy || !destination || !!issues.length} onClick={async()=>{
        if(!destination || busy)return
        setBusy(true)
        try{await addDesktopWidget('button',{space:destination.id,config:{action:draft,label}})}
        catch{toast('Could not copy routine.')}
        finally{setBusy(false)}
      }}>Create routine panel</Button>
    </div>}
  </details>
}

export function RoutineHistory() {
  const [query,setQuery]=useState('')
  const runs=useData(d=>d.routineRuns)
  const results=(runs || []).slice().reverse().filter(run=>
    [run.name,...run.steps].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  return <details className="lab-section"><summary>Routine history</summary>
    <div className="doc-tool-dialog">
      <input className="input input-sm" type="search" aria-label="Search routine history" value={query} onChange={e=>setQuery(e.target.value)}/>
      {results.map(run=><details key={run.id}><summary>{run.name} · {run.ok?'Completed':'Failed'} · {new Date(run.at).toLocaleString()}</summary>
        <ul>{run.steps.map((step,i)=><li key={i}>{step}</li>)}</ul>
      </details>)}
    </div>
  </details>
}

interface InputRequest { steps:ButtonAction[]; finish:(steps:ButtonAction[]|null)=>void }
const useRoutinePrompt=create<{request:InputRequest|null}>(()=>({request:null}))
const pending=new WeakSet<EventTarget>()
const debounce=new WeakMap<EventTarget,number>()

/** Timer completion belongs to the saved panel even while the user has another page open. */
export function useTimerRoutines(ready:boolean):void {
  useEffect(()=>{
    if(!ready)return
    const fired=new Map<string,number>()
    let timeout:number
    let active=true
    let queued=false
    const tick=()=>{
      window.clearTimeout(timeout)
      const data=getData()
      const panels=[...data.desktop.widgets,...Object.values(data.pages).filter(p=>!p.deletedAt && !p.template).flatMap(p=>p.widgets || [])]
      const now=Date.now()
      let next=Infinity
      const due=panels.filter(w=>{
        const end=w.config.endsAt
        if(w.type!=='timer' || !Number.isFinite(end) || end<now-60_000 || end===fired.get(w.id))return false
        if(end>now){next=Math.min(next,end);return false}
        const key='deskbase:timer-routine:'+w.id
        fired.set(w.id,end)
        try{
          if(localStorage.getItem(key)===String(end))return false
          localStorage.setItem(key,String(end))
        }catch{ /* use session tracking when storage is unavailable */ }
        return true
      })
      if(Number.isFinite(next))timeout=window.setTimeout(tick,Math.min(0x7fffffff,Math.max(1,next-now)))
      for(const {config} of due){
        playChime()
        const label=config.label || (Number(config.minutes) || 5)+' min timer'
        const current = getData()
        if (current.settings.notifications && current.settings.alerts?.panels !== false && !workspaceQuiet(current)) void api.notify(label,'Time is up.').catch(()=>{})
        if(config.onFinish)runButtonAction(config.onFinish,undefined,undefined,label)
      }
    }
    const off=useApp.subscribe((next,prior)=>{
      if(queued || next.data.pages===prior.data.pages && next.data.desktop.widgets===prior.data.desktop.widgets)return
      queued=true
      queueMicrotask(()=>{queued=false;if(active)tick()})
    })
    tick()
    return ()=>{active=false;off();window.clearTimeout(timeout)}
  },[ready])
}

export function RoutinePromptDialog() {
  const request=useRoutinePrompt(s=>s.request)
  return request?<PromptFields request={request}/>:null
}
function PromptFields({request}:{request:InputRequest}) {
  const [inputs,setInputs]=useState<Record<number,string>>({})
  const close=()=>{useRoutinePrompt.setState({request:null});request.finish(null)}
  const okay=request.steps.every((s,i)=>!s.prompt || (inputs[i]?.trim() && Number.isFinite(Number(inputs[i]))))
  return <Modal title="Run routine" onClose={close}><form className="modal-body doc-tool-dialog" onSubmit={e=>{
    e.preventDefault();if(!okay)return
    useRoutinePrompt.setState({request:null})
    request.finish(request.steps.map((s,i)=>s.prompt?{...s,prompt:undefined,amount:Number(inputs[i])}:s))
  }}>
    {request.steps.map((step,i)=>step.prompt && <label key={i}>{getData().values[step.target]?.name || 'Amount'}
      {step.prompt==='choice'?<select className="input" value={inputs[i] || ''} onChange={e=>setInputs({...inputs,[i]:e.target.value})}>
        <option value="">Choose</option>{[...new Set((step.choices || '').split('\n').map(w=>w.trim()).filter(w=>w && Number.isFinite(Number(w))))].map(value=><option key={value}>{value}</option>)}
      </select>:<input type="number" step="any" className="input" value={inputs[i] || ''} onChange={e=>setInputs({...inputs,[i]:e.target.value})}/>}
    </label>)}
    <div className="row gap-xs"><Button onClick={close}>Cancel</Button><Button type="submit" disabled={!okay} kind="primary">Run</Button></div>
  </form></Modal>
}

export function runButtonAction(a: ButtonAction, event?: React.MouseEvent, addTodos?: (lines: string[]) => void, name='Button'): void {
  const element=event?.currentTarget
  if(element && (pending.has(element) || (debounce.get(element) || 0)>Date.now()))return
  if(element){pending.add(element);debounce.set(element,Date.now()+450)}
  const eligible=[a,...a.then ?? []].map((step,index)=>({step,index})).filter(({step})=>routineCondition(step,getData()))
  const steps=eligible.map(({step})=>step)
  function finish(chosen:ButtonAction[]|null):void {
    try{if(chosen?.length)executeRoutine(chosen,event,addTodos,name,eligible.map(({index})=>index))}
    finally{if(element)pending.delete(element)}
  }
  if(steps.some(step=>step.prompt)){
    if(!event){toast('This routine needs input. Run it from its button.');finish(null);return}
    if(useRoutinePrompt.getState().request){finish(null);return}
    useRoutinePrompt.setState({request:{steps,finish}})
    if(event.currentTarget.ownerDocument!==document)void api.showMain()
  } else finish(steps)
}

function executeRoutine(steps:ButtonAction[], event?:React.MouseEvent, addTodos?: (lines:string[])=>void, name='Button',indices:number[]=[]):void {
  const summary=previewRoutine({...steps[0],then:steps.slice(1)},getData()).map((text,i)=>text.replace(/^Step \d+/, 'Step '+((indices[i] ?? i)+1)))
  const afterCommit: (() => void)[] = []
  let purchase: { name: string; price: number | null; currency: string } | undefined
  let index = 0
  const apply = (a: ButtonAction): void => {
  const data = getData()
  const page = data.pages[a.kind === 'page' ? a.target : a.pageId ?? '']
  const missing = (): never => { throw new Error('Choose a valid target in the button settings.') }
  if(!event && (a.kind==='link'||a.kind==='page'))throw Error('Timers can only change local data.')
  switch (a.kind) {
    case 'selectedItem': {
      const item=useRoutineSelection.getState().item
      const scope=item && data.pages[item.pageId]
      if(!item || !scope || scope.deletedAt)throw Error('Choose an editable collection entry or database row.')
      if(item.kind==='list'){
        const entry=scope.entries?.find(row=>row.id===item.id)
        if(!entry)throw Error('That entry was removed.')
        updatePage(scope.id,p=>{const row=p.entries!.find(r=>r.id===item.id)!;row.done=row.target;row.status=p.view?.collection?.statuses?.at(-1)||'Completed'})
      } else {
        const row=data.pages[item.id]
        const prop=scope.db?.props.find(p=>p.type==='checkbox' || p.type==='status')
        if(!row || row.deletedAt || row.rowOf!==scope.id || !prop)throw Error('Add a status or checkbox property to this database.')
        const done=prop.type==='checkbox'?true:prop.options?.at(-1)?.id
        if(done==null)throw Error('Add a completion option to the status property.')
        setRowProp(row.id,prop.id,done)
      }
      break
    }
    case 'link': if (a.target) afterCommit.push(() => { void api.launch(a.target) }); else missing(); break
    case 'page': if (page && !page.deletedAt) afterCommit.push(() => event?openFromClick(a.target,event):undefined); else missing(); break
    case 'todos': {
      const lines = (a.target || 'To-do').split('\n').map(s => s.trim()).filter(Boolean)
      if (addTodos) addTodos(lines)
      else if (page && !page.deletedAt) updatePage(page.id, p => { p.blocks.push(...lines.map(text => ({ id: uid(), type: 'todo' as const, text }))) })
      else missing()
      break
    }
    case 'purchase': {
      const item = page?.wishlist?.items.find(i => i.id === a.target)
      if (!page || page.deletedAt || !item) return missing()
      if (item.purchased) throw new Error('This item was already purchased.')
      purchase = { name: item.name, price: item.cost, currency: page.wishlist!.currency }
      updatePage(page.id, p => { const row = p.wishlist!.items.find(i => i.id === a.target)!; row.purchased = true; row.boughtQuantity=row.quantity || 1;row.preorder=false; row.purchasedOn = today() })
      break
    }
    case 'expense': {
      if (!purchase) throw new Error('Add a purchase step first.')
      if (!page || page.deletedAt || page.type !== 'doc') return missing()
      const price = purchase.price === null ? '' : ' - ' + new Intl.NumberFormat(undefined, {style: 'currency', currency: purchase.currency}).format(purchase.price)
      const text = today() + ' - ' + purchase.name + price
      updatePage(page.id, p => { p.blocks.push({ id: uid(), type: 'bullet', text }) })
      break
    }
    case 'task':
      if (page && !page.deletedAt && ['tasks','board','project'].includes(page.type) && a.title?.trim()) addTask(page.id, { title: a.title.trim() }); else missing()
      break
    case 'toggle':
      if (!page || page.deletedAt || !Array.from(buttonTargets(page.blocks)).some(b => b.id === a.target && b.type.startsWith('toggle'))) { missing(); break }
      updatePage(page.id, p => { const b = Array.from(buttonTargets(p.blocks)).find(x => x.id === a.target); if (b) b.open = !b.open })
      break
    case 'addValue': case 'setValue': {
      if (a.usePurchasePrice && purchase?.price == null) throw new Error('Choose a priced wishlist item in an earlier step.')
      const n = a.usePurchasePrice ? -purchase!.price! : a.amount ?? (a.kind === 'addValue' ? 1 : 0)
      if (!data.values[a.target] || !Number.isFinite(n)) { missing(); break }
      if (a.kind === 'addValue') adjustValue(a.target, n, 'Button')
      else setValueTo(a.target, n)
      break
    }
  }
  }
  try {
    batchButtonEdits(() => {
      for (const step of steps) { index++; apply(step) }
    })
  } catch (error) {
    const message='Step '+((indices[index-1] ?? index-1)+1)+' · '+(error instanceof Error?error.message:'Could not complete the action.')
    act(d=>{d.routineRuns=[...d.routineRuns ?? [],{id:uid(),at:Date.now(),name,ok:false,steps:[...summary.slice(0,Math.max(0,index-1)),message]}].slice(-100)},{history:false})
    toast(message);return
  }
  for (const run of afterCommit) run()
  act(d=>{d.routineRuns=[...d.routineRuns ?? [],{id:uid(),at:Date.now(),name,ok:true,steps:summary}].slice(-100)},{history:false})
  if(steps.length>1)toast('Routine completed',{undo:true})
}
