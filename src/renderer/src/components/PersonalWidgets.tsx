import { quantityPurchased, quantityWanted, wishlistCost, wishlistCategories } from '../lib/wishlist'
import { openPanelSource } from '../lib/widgetSources'
import type { Page } from '../types'
import { useState } from 'react'
import { createPage, openPage, useData } from '../store'
import { metricValue, logMetric } from '../pages/TrackerPage'
import { WishlistPage } from '../pages/WishlistPage'
import { addDays, friendlyDay, today } from '../lib/util'
import { Button, Progress } from './ui'
import { Glyph } from './Icon'
import { defaultAction, runButtonAction } from './ButtonActions'
import type { ButtonAction } from '../types'

export interface PanelButton { label?: string; action?: ButtonAction; buttonKind?: 'primary' | 'default' | 'ghost'; buttonWidth?: 'fit' | 'full' }
export function CustomButton({ config }: { config: PanelButton }): JSX.Element {
  const kind = config.buttonKind === 'default' || config.buttonKind === 'ghost' ? config.buttonKind : 'primary'
  return <button type="button" data-widget-action={config.label?.trim() || 'Run button'} className={'btn btn-' + kind + ' panel-button'}
    data-width={config.buttonWidth} onClick={e => runButtonAction(config.action ?? defaultAction, e, undefined, config.label || 'Button')}>{config.label?.trim() || 'Button'}</button>
}

export function WishlistWidget({ pageId, setPage, layout, showPrices }: { pageId?: string; setPage: (id: string) => void; layout?:string; showPrices?:boolean }): JSX.Element {
  const pages = useData(d => d.pages)
  const page = pageId ? pages[pageId] : Object.values(pages).find(p => !p.deletedAt && p.type === 'wishlist')
  if (page && !page.deletedAt && page.type === 'wishlist') return <div className="w-scroll">{layout==='budget' ? <WishlistBudget key={page.id} page={page} showPrices={showPrices!==false}/> : <WishlistPage key={page.id} page={page} compact={layout!=='full'} />}</div>
  return <Button small onClick={() => setPage(createPage('wishlist', null, 'Wishlist'))}>Create wishlist</Button>
}

export function TrackerWidget({ metricId, step = 1, goal = true, logging = true, controls = 'bottom', layout, days = 7 }: {
  metricId?: string; step?: number; goal?: boolean; logging?: boolean; controls?: 'top' | 'bottom'; layout?:string; days?:number
}): JSX.Element {
  const [entry, setEntry] = useState('')
  const data = useData(d => d)
  const available = Object.values(data.metrics).filter(m => data.pages[m.pageId] && !data.pages[m.pageId].deletedAt)
  const metric = metricId ? available.find(m => m.id === metricId) : available[0]
  if (!metric) return <div className="w-missing">{available.length ? 'Choose a tracker in panel settings.' : <Button small onClick={() => {
    const page = Object.values(data.pages).find(p => p.type === 'tracker' && !p.deletedAt)
    if (page) openPage(page.id); else createPage('tracker', null, 'Trackers')
  }}>Set up a tracker</Button>}</div>
  const date=today()
  const value = metricValue(metric, date)
  return <div className="tracker-widget" data-controls-position={controls} data-tracker-view={layout}>
    <div className="row gap-sm"><Glyph value={metric.icon} color={metric.color} fallback="activity" size={18} /><strong>{metric.name}</strong></div>
    {layout!=='ledger' && <div><strong className="big">{value ?? 0}</strong> {metric.unit}</div>}
    {goal && metric.goal !== null && <div><Progress value={value === null || !metric.goal ? 0 : metric.direction === 'down' ? (value <= metric.goal ? 1 : metric.goal / value) : value / metric.goal} color={metric.color} /><span className="muted small">Daily goal {metric.goal} {metric.unit}</span></div>}
    {layout==='ledger' && <div className="tracker-ledger" aria-label="Recent daily readings">
      {Array.from({length:days===14?14:7},(_,index)=>addDays(date,-index)).map(day=>{
        const daily=metricValue(metric,day)
        return <div key={day} data-current={day===date}><span>{friendlyDay(day)}</span><b>{daily===null ? '—' : daily.toLocaleString()+' '+metric.unit}</b></div>
      })}
    </div>}
    {logging && <form className="row wrap gap-xs" onSubmit={e => { e.preventDefault(); if (entry.trim() && Number.isFinite(Number(entry))) { logMetric(metric.id, Number(entry)); setEntry('') } }}>
      {metric.aggregate === 'sum' && <button type="button" data-widget-action={'Log ' + step + ' ' + metric.unit} className="btn btn-sm" onClick={() => logMetric(metric.id, step)}>+{step}</button>}
      <input data-widget-action="Log an amount" aria-label={'Log ' + metric.name} type="number" step="any" className="input input-sm grow" value={entry} placeholder={metric.unit || 'Amount'} onChange={e => setEntry(e.target.value)} />
      <button className="btn btn-primary btn-sm" disabled={!entry.trim()}>Log</button></form>}
  </div>
}

function WishlistBudget({page,showPrices}:{page:Page;showPrices:boolean}): JSX.Element {
  const list=page.wishlist
  const open=()=>openPanelSource({page:page.id,id:page.id,pageView:true},true)
  if (!list?.items.length) return <div className="panel-tool-empty"><span>No wishlist items.</span><Button small onClick={open}>Open wishlist</Button></div>
  const retired=new Set(wishlistCategories(list).filter(c=>c.archived).map(c=>c.name))
  const available=list.items.filter(item=>quantityPurchased(item)<quantityWanted(item) && !retired.has(item.category || '') &&
    (!item.skipUntil || item.skipUntil<=today()))
  const spent=list.items.reduce((total,item)=>total+wishlistCost(item,true),0)
  const planned=available.reduce((total,item)=>total+wishlistCost(item,false),0)
  const remaining=list.budget===null ? null : list.budget-spent
  const money=new Intl.NumberFormat(undefined,{style:'currency',currency:list.currency})
  const focus=available.filter(item=>item.priority==='high').slice(0,4)
  return <div className="wishlist-budget">
    <div className="budget-totals">
      <div><span>Spent</span><strong>{money.format(spent)}</strong></div>
      <div><span>Planned</span><strong>{money.format(planned)}</strong></div>
      {remaining!==null && <div><span>{remaining<0?'Over budget':'Budget left'}</span><strong className={remaining<0?'danger':undefined}>{money.format(Math.abs(remaining))}</strong></div>}
    </div>
    {list.budget!==null && list.budget>0 && <Progress value={spent/list.budget} height={5} color={spent>list.budget?'var(--danger)':undefined}/>}
    {showPrices && !!focus.length && <div className="budget-priorities">
      <small className="muted">High priority</small>
      {focus.map(item=><div key={item.id}><span>{item.name}</span><b>{item.cost===null?'No price':money.format(wishlistCost(item,false))}</b></div>)}
    </div>}
    <Button small kind="ghost" icon="external" onClick={open}>Open wishlist</Button>
  </div>
}
