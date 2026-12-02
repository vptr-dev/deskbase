import { useId, useMemo, useState } from 'react'
import { parseCsv } from '../../../shared/markdown'
import { addDays, addMonths, diffDays, today, uid } from '../lib/util'
import { validDay } from '../lib/recurrence'
import { updatePage, useData } from '../store'
import type { MoneyData, MoneyExpense, Page } from '../types'
import { Button, Modal, Segmented } from '../components/ui'
import { CurrencySelect } from '../components/CurrencySelect'
import { Icon } from '../components/Icon'
import { RecordTags } from '../components/Tags'
import { baseExpense as base, emptyMoney, expenseCategories } from '../lib/money'

const amount=(v:string)=>Number.isFinite(Number(v))?Math.max(0,Math.min(1_000_000_000,Number(v))):0
function Field({label,value,set,type='text'}:{label:string;value:string|number;set:(v:string)=>void;type?:string}) {
  return <label>{label}<input type={type} className="input input-sm" value={value} onChange={e=>set(e.target.value)} min={type==='number'?0:undefined} step={type==='number'?'any':undefined}/></label>
}
type Change=(fn:(data:MoneyData)=>void)=>void
type Format=(n:number)=>string
const total = (values: number[]): number => values.reduce((sum, n) => sum + n, 0)

function CategoryField({ value, set, options, label = 'Category' }: {
  value: string; set: (value: string) => void; options: string[]; label?: string
}): JSX.Element {
  const id = useId()
  return <label>{label}<input className="input input-sm" value={value} list={id} onChange={e => set(e.target.value)} />
    <datalist id={id}>{options.map(name => <option key={name} value={name} />)}</datalist>
  </label>
}

function Statement({data,change}:{data:MoneyData;change:Change}) {
  const [raw,setRaw]=useState('')
  const [skip,setSkip]=useState<string[]>([])
  const [negative,setNegative]=useState(false)
  const [message,setMessage]=useState('')
  const normalize=(name:string)=>name.trim().toLowerCase()
  const key=(row:MoneyExpense)=>row.date+'|'+normalize(row.name)+'|'+base(row).toFixed(2)
  const known=new Set(data.expenses.map(key))
  const candidates=parseCsv(raw).slice(0,5001).flatMap(([date,name,value],index)=>{
    const n=Number(value?.trim())
    if(!validDay(date?.trim())||!name?.trim()||!value?.trim()||!Number.isFinite(n)||(negative?n>=0:n<=0))return []
    const expense={id:'',date:date.trim(),name:name.trim(),category:'Imported',amount:Math.abs(n),currency:data.currency,rate:1}
    const match=known.has(key(expense))
    known.add(key(expense))
    return [{id:String(index),expense,match}]
  })
  const wanted=candidates.filter(row=>!row.match && !skip.includes(row.id))
  return <details className="lab-section"><summary>Reconcile statement CSV</summary><div className="doc-tool-dialog">
    <label>Paste date, description, amount<textarea className="input" placeholder="2026-11-25,Market,5.20" value={raw} onChange={e=>{setRaw(e.target.value);setSkip([]);setMessage('')}} maxLength={1_000_000}/></label>
    <label><input type="checkbox" checked={negative} onChange={e=>setNegative(e.target.checked)}/> Expenses use negative amounts</label>
    {candidates.length>0 && <div className="money-candidates">{candidates.map(row=><label key={row.id}><input type="checkbox" disabled={row.match} checked={!row.match && !skip.includes(row.id)} onChange={e=>setSkip(old=>e.target.checked?old.filter(x=>x!==row.id):[...old,row.id])}/> {row.expense.date} · {row.expense.name} · {row.expense.amount} {data.currency}{row.match && ' · Possible duplicate'}</label>)}</div>}
    <Button small disabled={!wanted.length} onClick={()=>{change(d=>{
      const existing=new Set(d.expenses.map(key))
      for(const {expense} of wanted){const id=key(expense);if(!existing.has(id)){d.expenses.push({...expense,id:uid()});existing.add(id)}}
    });setRaw('');setSkip([]);setMessage(wanted.length+' expenses added')}}>Import {wanted.length} selected</Button>
    {message && <p role="status">{message}</p>}
  </div></details>
}

function ExpenseForm({ data, item, save, cancel }: {
  data: MoneyData; item?: MoneyExpense; save: (expense: MoneyExpense) => void; cancel?: () => void
}): JSX.Element {
  const [draft, setDraft] = useState(() => ({
    name: item?.name ?? '', date: item?.date ?? today(), category: item?.category ?? '',
    amount: String(item?.amount ?? ''), currency: item?.currency ?? data.currency, rate: String(item?.rate ?? 1),
    notes: item?.notes ?? '', tags: item?.tags ?? []
  }))
  const set = (key: keyof typeof draft, value: string | string[]): void => setDraft(d => ({ ...d, [key]: value }))
  const foreign = draft.currency !== data.currency
  const rate = foreign ? Number(draft.rate) : 1
  const next: MoneyExpense = { ...draft, id: item?.id ?? '', name: draft.name.trim(), category: draft.category.trim() || 'Other', amount: amount(draft.amount), rate }
  const overallocated = base(next) < total((item?.shares ?? []).map(share => share.amount))
  const originalAmount = Number(draft.amount)
  const valid = next.name && validDay(next.date) && draft.amount.trim() && Number.isFinite(originalAmount) && originalAmount >= 0
    && Number.isFinite(rate) && rate > 0 && rate <= 1e9 && !overallocated
  return <form className="money-form" onSubmit={e => {
    e.preventDefault()
    if (!valid) return
    save({ ...next, id: item?.id ?? uid() })
    if (!item) setDraft(d => ({ ...d, name: '', amount: '', notes: '', tags: [] }))
  }}>
    <div className="money-fields">
      <Field label="Expense" value={draft.name} set={v => set('name', v)} />
      <Field label={`Amount (${draft.currency})`} type="number" value={draft.amount} set={v => set('amount', v)} />
      <Field label="Date" type="date" value={draft.date} set={v => set('date', v)} />
      <CategoryField value={draft.category} set={v => set('category', v)} options={expenseCategories(data)} />
    </div>
    <details className="lab-section" open={foreign || undefined}>
      <summary>Currency, notes and tags</summary>
      <div className="money-fields money-extra">
        <label>Original currency<CurrencySelect label="Original currency" value={draft.currency} onChange={code => setDraft(d => ({ ...d, currency: code, rate: code === data.currency ? '1' : '' }))} /></label>
        {foreign && <Field label={`Exchange rate to ${data.currency}`} type="number" value={draft.rate} set={v => set('rate', v)} />}
        <label className="money-notes">Notes<textarea className="input input-sm" value={draft.notes} onChange={e => set('notes', e.target.value)} rows={2} /></label>
        <RecordTags tags={draft.tags} set={tags => set('tags', tags)} label="Edit expense tags" />
      </div>
    </details>
    {overallocated && <small role="status" className="danger">The total must cover the existing shares.</small>}
    <div className="row gap-xs wrap">
      <Button small kind="primary" type="submit" icon={item ? 'check' : 'plus'} disabled={!valid}>{item ? 'Save expense' : 'Add expense'}</Button>
      {cancel && <Button small onClick={cancel}>Cancel</Button>}
    </div>
  </form>
}

function ExpenseRow({ item, data, change, format }: { item: MoneyExpense; data: MoneyData; change: Change; format: Format }): JSX.Element {
  const [person, setPerson] = useState('')
  const [share, setShare] = useState('')
  const [editing, setEditing] = useState(false)
  const unassigned = Math.max(0, base(item) - total((item.shares ?? []).map(s => s.amount)))
  const edit = (fn: (row: MoneyExpense) => void): void => change(d => {
    const row = d.expenses.find(x => x.id === item.id)
    if (row) fn(row)
  })
  return <details className="lab-section money-record">
    <summary><Icon className="money-record-chevron" name="chevron" size={13} /><strong className="money-record-name">{item.name}</strong>
      <small>{item.category} · {item.date}</small><strong className="money-amount">{format(base(item))}</strong></summary>
    <div className="doc-tool-dialog">
      {editing ? <ExpenseForm data={data} item={item} save={next => { edit(row => Object.assign(row, next)); setEditing(false) }} cancel={() => setEditing(false)} /> : <>
        {item.currency !== data.currency && <span className="muted small">{item.amount} {item.currency} · Rate {item.rate}</span>}
        {item.notes && <p className="money-note">{item.notes}</p>}
        <RecordTags tags={item.tags} />
        <div className="row gap-xs"><Button small icon="edit" onClick={() => setEditing(true)}>Edit expense</Button>
          <Button small kind="ghost" onClick={() => change(d => { d.expenses = d.expenses.filter(row => row.id !== item.id) })}>Remove expense</Button></div>
      </>}
      <details className="lab-section"><summary>Split expense{item.shares?.length ? ` (${item.shares.length})` : ''}</summary>
        <div className="doc-tool-dialog">
          <div className="money-fields"><Field label="Share with" value={person} set={setPerson} />
            <Field label={`Share amount (${data.currency})`} type="number" value={share} set={setShare} />
            <Button small disabled={!person.trim() || amount(share) <= 0 || amount(share) > unassigned} onClick={() => {
              edit(row => { (row.shares ??= []).push({ id: uid(), name: person.trim(), amount: amount(share), repaid: 0 }) })
              setPerson(''); setShare('')
            }}>Add share</Button>
          </div>
          {(item.shares ?? []).map(s => <div key={s.id} className="row gap-xs wrap">
            <strong>{s.name} · {format(s.amount)}</strong>
            <Field label="Repaid" type="number" value={s.repaid} set={v => edit(row => {
              const entry = row.shares?.find(r => r.id === s.id)
              if (entry) entry.repaid = Math.min(entry.amount, amount(v))
            })} />
            <span>{format(s.amount - s.repaid)} outstanding</span>
            <Button small onClick={() => edit(row => { row.shares = row.shares?.filter(r => r.id !== s.id) })}>Remove share</Button>
          </div>)}
        </div>
      </details>
    </div>
  </details>
}

function Expenses({ data, change, format }: { data: MoneyData; change: Change; format: Format }): JSX.Element {
  const [query, setQuery] = useState('')
  const [month, setMonth] = useState('')
  const [category, setCategory] = useState('')
  const categories = expenseCategories(data)
  const activeCategory = categories.includes(category) ? category : ''
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const shown = data.expenses.filter(item => {
    const text = [item.name, item.category, item.notes, ...item.tags ?? []].join(' ').toLowerCase()
    return (!month || item.date.startsWith(month)) && (!activeCategory || item.category === activeCategory) && terms.every(term => text.includes(term))
  }).sort((a, b) => b.date.localeCompare(a.date))
  return <div className="doc-tool-dialog">
    <ExpenseForm key={data.currency} data={data} save={item => change(d => { d.expenses.push(item) })} />
    <Statement data={data} change={change} />
    {!!data.expenses.length && <div className="money-filters">
      <input className="input input-sm" type="search" aria-label="Search expenses" placeholder="Search expenses" value={query} onChange={e => setQuery(e.target.value)} />
      <input className="input input-sm" type="month" aria-label="Filter by month" value={month} onChange={e => setMonth(e.target.value)} />
      <select className="input input-sm" aria-label="Filter by category" value={activeCategory} onChange={e => setCategory(e.target.value)}>
        <option value="">All categories</option>{categories.map(name => <option key={name}>{name}</option>)}
      </select>
      {shown.length > 0 && <strong>{format(total(shown.map(base)))}</strong>}
    </div>}
    {!!data.expenses.length && !shown.length && <p className="muted small">No matching expenses.</p>}
    {shown.map(item => <ExpenseRow key={item.id} item={item} data={data} change={change} format={format} />)}
  </div>
}

function Commitments({data,change,format}:{data:MoneyData;change:Change;format:Format}) {
  const [name,setName]=useState('')
  const [kind,setKind]=useState<'subscriptions'|'bills'|'funds'>('subscriptions')
  const aMonthFromNow=addDays(today(),30)
  function add():void {
    const common={id:uid(),name:name.trim()}
    if(!common.name)return
    change(d=>{
      if(kind==='subscriptions')d.subscriptions.push({...common,amount:0,renewal:aMonthFromNow,cancelBy:aMonthFromNow,months:1})
      else if(kind==='bills')d.bills.push({...common,date:aMonthFromNow,minimum:0,maximum:0})
      else d.funds.push({...common,target:0,saved:0,due:addDays(today(),365)})
    })
    setName('')
  }
  return <div className="doc-tool-dialog">
    <div className="row wrap gap-xs"><Field label="Name" value={name} set={setName}/>
      <select className="input" aria-label="Commitment type" value={kind} onChange={e=>setKind(e.target.value as typeof kind)}><option value="subscriptions">Subscription</option><option value="bills">Variable bill</option><option value="funds">Savings fund</option></select>
      <Button small disabled={!name.trim()} onClick={add}>Add commitment</Button></div>
    {data.subscriptions.map(s=>{
      const changeRow=(fn:(row:typeof s)=>void)=>change(d=>{const row=d.subscriptions.find(x=>x.id===s.id);if(row)fn(row)})
      const paused=s.pausedUntil && s.pausedUntil>today()
      return <details key={s.id} className="lab-section"><summary>{s.name} · {paused?'Resumes '+s.pausedUntil:'Renews '+s.renewal}</summary>
        <div className="purchase-budget">
          <Field label="Next renewal" type="date" value={s.renewal} set={v=>changeRow(r=>{r.renewal=v})}/>
          <Field label="Cancellation deadline" type="date" value={s.cancelBy} set={v=>changeRow(r=>{r.cancelBy=v})}/>
          <Field label="Paused until" type="date" value={s.pausedUntil || ''} set={v=>changeRow(r=>{r.pausedUntil=v||undefined})}/>
          <Field label="Billing interval (months)" type="number" value={s.months} set={v=>changeRow(r=>{r.months=Math.max(1,Math.min(24,Math.round(amount(v))))})}/>
          <Field label="Current price" type="number" value={s.amount} set={v=>changeRow(r=>{r.amount=amount(v)})}/>
          <Field label="Previous price" type="number" value={s.previous ?? ''} set={v=>changeRow(r=>{r.previous=v?amount(v):undefined})}/>
        </div>
        <p>Cancel by {s.cancelBy || '—'} · {format(s.amount*12/s.months)} per year{s.previous!=null?' · Annual difference '+format((s.amount-s.previous)*12/s.months):''}</p>
        <Button small disabled={!validDay(s.renewal)} onClick={()=>changeRow(r=>{
          r.renewal=addMonths(r.renewal,r.months)
          if(validDay(r.cancelBy))r.cancelBy=addMonths(r.cancelBy,r.months)
        })}>Advance renewal</Button>
        <Button small onClick={()=>change(d=>{d.subscriptions=d.subscriptions.filter(row=>row.id!==s.id)})}>Remove subscription</Button>
      </details>
    })}
    {data.bills.map(b=>{
      const edit=(fn:(row:typeof b)=>void)=>change(d=>{const row=d.bills.find(x=>x.id===b.id);if(row)fn(row)})
      return <details className="lab-section" key={b.id}><summary>{b.name} · {b.paid?'Paid':b.date} · {b.actual!=null?format(b.actual):format(b.minimum)+'–'+format(b.maximum)}</summary>
        <div className="purchase-budget">
          <Field label="Due date" type="date" value={b.date} set={v=>edit(r=>{r.date=v})}/>
          <Field label="Minimum estimate" type="number" value={b.minimum} set={v=>edit(r=>{r.minimum=amount(v);r.maximum=Math.max(r.minimum,r.maximum)})}/>
          <Field label="Maximum estimate" type="number" value={b.maximum} set={v=>edit(r=>{r.maximum=Math.max(r.minimum,amount(v))})}/>
          <Field label="Actual bill" type="number" value={b.actual ?? ''} set={v=>edit(r=>{r.actual=v?amount(v):undefined;if(!v)r.paid=false})}/>
          <label><input type="checkbox" checked={!!b.paid} disabled={b.actual==null} onChange={e=>edit(r=>{r.paid=e.target.checked})}/> Paid</label>
        </div>
        <Button small onClick={()=>change(d=>{d.bills=d.bills.filter(row=>row.id!==b.id)})}>Remove bill</Button>
      </details>
    })}
    {data.funds.map(f=>{
      const months=validDay(f.due)?Math.max(1,Math.ceil(diffDays(f.due,today())/30.4375)):0
      const edit=(fn:(row:typeof f)=>void)=>change(d=>{const row=d.funds.find(x=>x.id===f.id);if(row)fn(row)})
      return <details className="lab-section" key={f.id}><summary>{f.name} · {format(f.saved)} set aside</summary>
        <div className="purchase-budget"><Field label="Target" type="number" value={f.target} set={v=>edit(r=>{r.target=amount(v)})}/>
          <Field label="Saved so far" type="number" value={f.saved} set={v=>edit(r=>{r.saved=amount(v)})}/>
          <Field label="Needed by" type="date" value={f.due} set={v=>edit(r=>{r.due=v})}/></div>
        {months>0 && <p>Monthly contribution estimate · {format(Math.max(0,f.target-f.saved)/months)}</p>}
        <Button small onClick={()=>change(d=>{d.funds=d.funds.filter(row=>row.id!==f.id)})}>Remove fund</Button>
      </details>
    })}
  </div>
}

function MonthEnd({data,change,format}:{data:MoneyData;change:Change;format:Format}) {
  const [month,setMonth]=useState(()=>today().slice(0,7))
  const [category,setCategory]=useState('')
  const [limit,setLimit]=useState('')
  const actual=month?data.expenses.filter(e=>e.date.startsWith(month)):[]
  const budgets=data.budgets.filter(b=>b.month===month)
  const bills=month?data.bills.filter(b=>b.date.startsWith(month)):[]
  const categories=[...new Set([...actual.map(e=>e.category),...budgets.map(b=>b.name)])]
  const sum=(list:number[])=>list.reduce((a,b)=>a+b,0)
  return <div className="doc-tool-dialog"><Field label="Month" type="month" value={month} set={setMonth}/>
    <div className="row wrap gap-sm">
      <span>Paid bills · {format(sum(bills.filter(b=>b.paid).map(b=>b.actual || 0)))}</span>
      <span>Outstanding · {format(sum(bills.filter(b=>!b.paid).map(b=>b.actual ?? b.minimum)))}–{format(sum(bills.filter(b=>!b.paid).map(b=>b.actual ?? b.maximum)))}</span>
      <span>Set aside · {format(sum(data.funds.map(f=>f.saved)))}</span>
    </div>
    <div className="row gap-sm wrap"><CategoryField label="Budget category" value={category} set={setCategory} options={expenseCategories(data)}/><Field label="Planned amount" type="number" value={limit} set={setLimit}/>
      <Button small disabled={!category.trim() || !limit || !month} onClick={()=>change(d=>{
        const name=category.trim()
        const existing=d.budgets.find(b=>b.month===month && b.name===name)
        if(existing)existing.amount=amount(limit)
        else d.budgets.push({id:uid(),name,month,amount:amount(limit)})
      })}>Save budget</Button></div>
    <div className="money-table-scroll"><table className="money-table"><thead><tr><th>Category</th><th>Planned</th><th>Actual</th></tr></thead><tbody>
      {categories.map(name=><tr key={name}><td>{name}</td><td>{format(budgets.find(b=>b.name===name)?.amount || 0)}</td><td>{format(sum(actual.filter(e=>e.category===name).map(base)))}</td></tr>)}
    </tbody></table></div>
  </div>
}

function MoneySettings({ data, change, close }: { data: MoneyData; change: Change; close: () => void }): JSX.Element {
  const [category, setCategory] = useState('')
  const [name, setName] = useState('')
  const categories = expenseCategories(data)
  const used = data.expenses.some(e => e.category === category) || data.budgets.some(b => b.name === category)
  const lockedCurrency = !!(data.expenses.length + data.budgets.length + data.subscriptions.length + data.bills.length + data.funds.length)
  const next = name.trim()
  const taken = categories.some(c => c !== category && c.toLowerCase() === next.toLowerCase())
  return <Modal title="Money tracker settings" width={460} onClose={close}>
    <div className="modal-body form">
      <label>Ledger currency{lockedCurrency ? <span className="muted small">{data.currency} · Set when the first record was added</span>
        : <CurrencySelect label="Ledger currency" value={data.currency} onChange={code => change(d => { d.currency = code })} />}</label>
      <label className="row gap-xs"><input type="checkbox" checked={data.showSummary !== false} onChange={e => change(d => { d.showSummary = e.target.checked })} />Show summary</label>
      <label>Categories<select className="input" value={category} onChange={e => { setCategory(e.target.value); setName(e.target.value) }}>
        <option value="">New category</option>{categories.map(c => <option key={c}>{c}</option>)}
      </select></label>
      <form className="row gap-xs" onSubmit={e => {
        e.preventDefault()
        if (!next || taken) return
        change(d => {
          d.categories = [...new Set([...(d.categories ?? []).filter(c => c !== category), next])]
          if (category) {
            for (const expense of d.expenses) if (expense.category === category) expense.category = next
            for (const budget of d.budgets) if (budget.name === category) budget.name = next
          }
        })
        setCategory(next); setName(next)
      }}>
        <input className="input grow" aria-label="Category name" placeholder="Category name" value={name} onChange={e => setName(e.target.value)} />
        <Button small type="submit" disabled={!next || taken}>{category ? 'Rename' : 'Add'}</Button>
      </form>
      {taken && <small className="danger" role="status">That category already exists.</small>}
      {category && !used && <Button small kind="ghost" onClick={() => {
        change(d => { d.categories = d.categories?.filter(c => c !== category) })
        setCategory(''); setName('')
      }}>Remove unused category</Button>}
    </div>
  </Modal>
}

export function MoneyPage({ page }: { page: Page }): JSX.Element {
  const [tab, setTab] = useState<'expenses' | 'commitments' | 'month'>('expenses')
  const [settings, setSettings] = useState(false)
  const defaultCurrency = useData(d => d.settings.defaultCurrency)
  const data = page.money ?? emptyMoney(defaultCurrency)
  const format = useMemo(() => new Intl.NumberFormat(undefined, { style: 'currency', currency: data.currency }).format, [data.currency])
  const change: Change = fn => updatePage(page.id, p => fn(p.money ??= emptyMoney(defaultCurrency)))
  const spending = total(data.expenses.filter(expense => expense.date.startsWith(today().slice(0, 7))).map(base))
  return <div className="money-page doc-tool-dialog">
    {data.showSummary !== false && <div className="money-overview">
      <div className="glass"><small>Spent this month</small><strong>{format(spending)}</strong></div>
      <div className="glass"><small>Monthly subscriptions</small><strong>{format(total(data.subscriptions.filter(s => !s.pausedUntil || s.pausedUntil <= today()).map(s => s.amount / s.months)))}</strong></div>
      <div className="glass"><small>Set aside</small><strong>{format(total(data.funds.map(fund => fund.saved)))}</strong></div>
    </div>}
    <div className="money-toolbar row between gap-sm wrap">
      <Segmented value={tab} onChange={setTab} options={[{value:'expenses',label:'Expenses'},{value:'commitments',label:'Commitments'},{value:'month',label:'Budgets'}]}/>
      <Button small icon="settings" title="Money tracker settings" onClick={() => setSettings(true)}>{data.currency}</Button>
    </div>
    {tab==='expenses'?<Expenses data={data} change={change} format={format}/>:tab==='commitments'?<Commitments data={data} change={change} format={format}/>:<MonthEnd data={data} change={change} format={format}/>}
    {settings && <MoneySettings data={data} change={change} close={() => setSettings(false)} />}
  </div>
}
