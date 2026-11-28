import { useState } from 'react'
import { parseCsv } from '../../../shared/markdown'
import { addDays, addMonths, diffDays, today, uid } from '../lib/util'
import { validDay } from '../lib/recurrence'
import { updatePage } from '../store'
import type { MoneyData, MoneyExpense, Page } from '../types'
import { Button, Segmented } from '../components/ui'

export const emptyMoney=():MoneyData=>({currency:'GBP',expenses:[],subscriptions:[],funds:[],bills:[],budgets:[]})
const amount=(v:string)=>Number.isFinite(Number(v))?Math.max(0,Math.min(1_000_000_000,Number(v))):0
const currencyPattern=/^[A-Z]{3}$/
const base=(item:MoneyExpense)=>Math.round(item.amount*item.rate*100)/100
function Field({label,value,set,type='text'}:{label:string;value:string|number;set:(v:string)=>void;type?:string}) {
  return <label>{label}<input type={type} className="input input-sm" value={value} onChange={e=>set(e.target.value)} min={type==='number'?0:undefined} step={type==='number'?'any':undefined}/></label>
}
type Change=(fn:(data:MoneyData)=>void)=>void
type Format=(n:number)=>string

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

function Expenses({data,change,format}:{data:MoneyData;change:Change;format:Format}) {
  const [draft,set]=useState({name:'',date:today(),category:'',amount:'',currency:'',rate:'1'})
  const [person,setPerson]=useState('')
  const [share,setShare]=useState('')
  function add():void {
    if(!draft.name.trim() || !validDay(draft.date) || !draft.amount)return
    const currency=draft.currency.trim().toUpperCase() || data.currency
    const rate=currency===data.currency?1:Number(draft.rate)
    if(!currencyPattern.test(currency)||!Number.isFinite(rate)||rate<=0||rate>1e9)return
    change(d=>d.expenses.push({id:uid(),name:draft.name.trim(),date:draft.date,category:draft.category.trim()||'Other',amount:amount(draft.amount),currency,rate}))
    set({...draft,name:'',amount:''})
  }
  return <div className="doc-tool-dialog">
    <form className="purchase-budget" onSubmit={e=>{e.preventDefault();add()}}>
      {([['name','Expense','text'],['date','Date','date'],['category','Category','text'],['amount','Original amount','number'],['currency','Original currency','text'],['rate','Exchange rate to '+data.currency,'number']] as const)
        .map(([id,label,type])=><Field key={id} type={type} label={label} value={draft[id]} set={value=>set({...draft,[id]:value})}/>)}
      <Button small type="submit" disabled={!draft.name.trim() || !draft.amount}>Add expense</Button>
    </form>
    <Statement data={data} change={change}/>
    {data.expenses.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(item=>{
      const unassigned=Math.max(0,base(item)-(item.shares??[]).reduce((sum,s)=>sum+s.amount,0))
      const edit=(fn:(row:MoneyExpense)=>void)=>change(d=>{const row=d.expenses.find(x=>x.id===item.id);if(row)fn(row)})
      return <details key={item.id} className="lab-section"><summary>{item.name} · {format(base(item))} · {item.date}</summary>
        <div className="doc-tool-dialog"><p>{item.category}{item.currency!==data.currency && ' · Original '+item.amount+' '+item.currency+' at '+item.rate}</p>
          <div className="row gap-xs wrap"><Field label="Share with" value={person} set={setPerson}/><Field label={'Share amount ('+data.currency+')'} type="number" value={share} set={setShare}/>
            <Button small disabled={!person.trim()||amount(share)<=0||amount(share)>unassigned} onClick={()=>{edit(row=>{(row.shares??=[]).push({id:uid(),name:person.trim(),amount:amount(share),repaid:0})});setPerson('');setShare('')}}>Add share</Button>
          </div>
          {(item.shares || []).map(s=><div key={s.id} className="row gap-xs wrap"><strong>{s.name} · {format(s.amount)}</strong>
            <Field label="Repaid" type="number" value={s.repaid} set={v=>edit(row=>{const entry=row.shares?.find(r=>r.id===s.id);if(entry)entry.repaid=Math.min(entry.amount,amount(v))})}/>
            <span>{format(s.amount-s.repaid)} outstanding</span>
            <Button small onClick={()=>edit(row=>{row.shares=row.shares?.filter(r=>r.id!==s.id)})}>Remove share</Button>
          </div>)}
          <Button small onClick={()=>change(d=>{d.expenses=d.expenses.filter(row=>row.id!==item.id)})}>Remove expense</Button>
        </div>
      </details>
    })}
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
    <div className="row gap-sm wrap"><Field label="Budget category" value={category} set={setCategory}/><Field label="Planned amount" type="number" value={limit} set={setLimit}/>
      <Button small disabled={!category.trim() || !limit || !month} onClick={()=>change(d=>{
        const name=category.trim()
        const existing=d.budgets.find(b=>b.month===month && b.name===name)
        if(existing)existing.amount=amount(limit)
        else d.budgets.push({id:uid(),name,month,amount:amount(limit)})
      })}>Save budget</Button></div>
    <table className="money-table"><thead><tr><th>Category</th><th>Planned</th><th>Actual</th></tr></thead><tbody>
      {categories.map(name=><tr key={name}><td>{name}</td><td>{format(budgets.find(b=>b.name===name)?.amount || 0)}</td><td>{format(sum(actual.filter(e=>e.category===name).map(base)))}</td></tr>)}
    </tbody></table>
  </div>
}

export function MoneyPage({page}:{page:Page}) {
  const [tab,setTab]=useState<'expenses'|'commitments'|'month'>('expenses')
  const data=page.money || emptyMoney()
  const format=(value:number)=>new Intl.NumberFormat(undefined,{style:'currency',currency:data.currency}).format(value)
  const change:Change=fn=>updatePage(page.id,p=>fn(p.money??=emptyMoney()))
  const lockedCurrency=!!(data.expenses.length+data.budgets.length+data.subscriptions.length+data.bills.length+data.funds.length)
  return <div className="money-page doc-tool-dialog">
    <div className="row between gap-sm wrap"><Segmented value={tab} onChange={setTab} options={[{value:'expenses',label:'Expenses'},{value:'commitments',label:'Bills & subscriptions'},{value:'month',label:'Month end'}]}/>
      <label>Ledger currency <select className="input input-sm" disabled={lockedCurrency} value={data.currency} onChange={e=>change(d=>{d.currency=e.target.value})}>
        {['GBP','USD','EUR','CAD','AUD','JPY','INR'].map(currency=><option key={currency}>{currency}</option>)}
      </select></label>
    </div>
    {tab==='expenses'?<Expenses data={data} change={change} format={format}/>:tab==='commitments'?<Commitments data={data} change={change} format={format}/>:<MonthEnd data={data} change={change} format={format}/>}
  </div>
}
