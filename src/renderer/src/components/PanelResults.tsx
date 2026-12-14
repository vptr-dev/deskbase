import { useState, type ReactNode } from 'react'
import type { FeedItem } from '../../../shared/feeds'
import { Icon } from './Icon'

export function PanelSearch({ name, value, change, count }: {
  name: string; value: string; change: (text: string) => void; count: number
}): JSX.Element {
  return <div className="panel-search">
    <Icon name="search" size={14}/>
    <input value={value} placeholder={name} aria-label={name} onChange={e => change(e.target.value)}
      onKeyDown={e => {
        if (e.key === 'Escape' && value) { e.stopPropagation(); e.preventDefault(); change('') }
      }}/>
    {value && <button type="button" aria-label="Clear search" className="icon-btn" onClick={() => change('')}><Icon name="x" size={13}/></button>}
    <span className="small muted" aria-live="polite">{count}</span>
  </div>
}

function matches(item: FeedItem, query: string): boolean {
  return !query || [item.title, item.author, item.summary, item.repo, item.project, item.due,
    ...(item.members ?? []), ...(item.labels?.map(l => l.name) ?? [])].some(value => value?.toLowerCase().includes(query))
}

export function FeedResults<T>({ items, extract, render, cfg, fallback, loading }: {
  items: T[]; extract: (row: T) => FeedItem; render: (row: T) => ReactNode
  cfg: Record<string, any>; fallback: number; loading?: boolean
}): JSX.Element {
  const [query, search] = useState('')
  const [expanded, expand] = useState(false)
  const temporary = cfg.feedSearch ? query.toLowerCase().trim() : ''
  const saved = String(cfg.textFilter ?? '').trim().toLowerCase()
  const limit = Math.max(1, Number(cfg.count) || fallback)
  // Filter creates a local copy. Sorting must never reorder another panel's cache.
  const blocked=String(cfg.excludeWords ?? '').toLowerCase().split(',').map(word=>word.trim()).filter(Boolean)
  const since=cfg.feedAge ? Date.now() - Number(cfg.feedAge)*3600000 : 0
  let rows = items.filter(row => {
    const item=extract(row)
    return (!since || !item.date || item.date>=since) && matches(item,saved) && matches(item,temporary) &&
      !blocked.some(term=>matches(item,term))
  })
  if (cfg.mediaSort === 'title') rows.sort((a,b) => extract(a).title.localeCompare(extract(b).title))
  if (cfg.mediaSort === 'newest' || cfg.mediaSort === 'oldest') {
    rows.sort((a,b) => {
      const left = extract(a).date, right = extract(b).date
      if (!left || !right) return Number(!!right) - Number(!!left)
      return cfg.mediaSort === 'oldest' ? left - right : right - left
    })
  }
  if (cfg.uniqueTitles) {
    const seen=new Set<string>()
    rows=rows.filter(row=>{
      const key=extract(row).title?.trim().toLowerCase()
      if (!key) return true
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }
  return <>
    {cfg.feedSearch && <PanelSearch name="Search items" value={query} change={q => { search(q); expand(false) }} count={rows.length}/>}
    <div className="feed-results" data-titles={cfg.feedTitles ?? 'auto'} data-lines={cfg.summaryLines ?? 2}
      data-dividers={!!cfg.feedDividers}>
      {!rows.length && <div className="small muted pad" role="status">{loading ? 'Loading…' :
        temporary ? 'No matches. Try another search.' : saved || items.length ? 'No items match your filters.' : 'No items to show.'}</div>}
      {(expanded ? rows : rows.slice(0, limit)).map(render)}
    </div>
    {rows.length > limit && <button type="button" className="panel-more" aria-expanded={expanded}
      onClick={() => expand(!expanded)}>{expanded ? 'Show fewer' : 'Show ' + (rows.length - limit) + ' more'}</button>}
  </>
}
