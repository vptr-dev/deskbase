import { useState } from 'react'
import type { ListEntry, Page, StudyCard } from '../types'
import { updatePage } from '../store'
import { friendlyDay, today, uid } from '../lib/util'
import { fieldValue, listOptions, valueLabel } from '../lib/listFields'
import { openPanelSource } from '../lib/widgetSources'
import { Button, Progress } from './ui'
import { StudyDiagram } from './StudyTools'
import { dueStudyCards, gradeStudyCard } from '../lib/studyReview'

function SourceLink({ page, iconOnly = false }: { page: Page; iconOnly?:boolean }): JSX.Element {
  return <Button small icon="external" kind="ghost" title={iconOnly?'Open '+(page.title || 'page'):undefined} onClick={() => openPanelSource({ page: page.id, id: page.id, pageView:true }, true)}>
    {iconOnly ? undefined : 'Open '+(page.title || 'page')}
  </Button>
}

export function ReadingShelf({page, amount}: {page:Page; amount:number}): JSX.Element {
  const [selection, setSelection] = useState('')
  const books = (page.entries ?? []).filter(entry=>entry.target>0 && entry.done<entry.target)
  const book = books.find(entry => entry.id===selection) ?? books.find(entry=>entry.done>0) ?? books[0]
  if (!book) return <div className="panel-tool-empty"><span>No unfinished books with a reading target.</span><SourceLink page={page}/></div>
  const units = book.unit || 'pages'
  function advance(): void {
    updatePage(page.id, p=>{
      const entry = p.entries?.find(item=>item.id===book.id)
      if (entry && !p.locked) entry.done = Math.min(entry.target, entry.done+amount)
    })
  }
  return <div className="reading-shelf">
    {books.length>1 && <select className="input input-sm" aria-label="Current book" value={book.id} onChange={event=>setSelection(event.target.value)}>
      {books.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
    </select>}
    {(book.series || books.length===1) && <div className="reading-shelf-title">
      {book.series && <small className="muted">{book.series}</small>}
      {books.length===1 && <strong>{book.name}</strong>}
    </div>}
    <Progress value={book.done/book.target} height={5}/>
    <div className="reading-shelf-stats"><span><b>{book.done}</b> / {book.target} {units}</span><span>{Math.max(0,book.target-book.done)} left</span></div>
    <div className="row wrap gap-xs between">
      {!page.locked && <Button small kind="primary" onClick={advance}>Log {Math.min(amount,book.target-book.done)} {units}</Button>}
      <SourceLink page={page}/>
    </div>
  </div>
}

function listCategory(entry:ListEntry):string { return entry.category || 'Unsorted' }

export function ListOverview({page, showFields}: {page:Page;showFields:boolean}): JSX.Element {
  const [category, selectCategory] = useState('')
  const [query, search] = useState('')
  const entries=page.entries ?? []
  const options=listOptions(page)
  const categories=new Map<string,number>()
  for (const entry of entries) categories.set(listCategory(entry), (categories.get(listCategory(entry)) ?? 0) + 1)
  const shown=entries.filter(entry => (!category || listCategory(entry)===category) &&
    (!query.trim() || entry.name.toLowerCase().includes(query.trim().toLowerCase())))
  return <div className="list-overview">
    <div className="row gap-xs wrap">
      <select className="input input-sm" aria-label="List category" value={category} onChange={event=>selectCategory(event.target.value)}>
        <option value="">All categories ({entries.length})</option>
        {[...categories].sort(([a],[b])=>a.localeCompare(b)).map(([name,count])=><option value={name} key={name}>{name} ({count})</option>)}
      </select>
      <input className="input input-sm grow" aria-label="Find an entry" placeholder="Find an entry…" value={query} onChange={event=>search(event.target.value)}/>
    </div>
    <div className="list-overview-grid">
      {shown.slice(0,80).map(entry=>{
        const fields = showFields ? options.fields.filter(field=>field.visible!==false && (!field.category ||
          options.categories.some(category=>category.id===field.category && category.name===entry.category))).flatMap(field=>{
            const label=valueLabel(fieldValue(entry,field))
            return label ? [[field.name,label]] : []
          }) : []
        return <article key={entry.id}>
          <strong>{entry.name}</strong>
          {(entry.status || (!category && entry.category)) && <small className="muted">{[entry.status,category?'':entry.category].filter(Boolean).join(' · ')}</small>}
          {!!fields.length && <dl>{fields.map(([name,val])=><div key={name}><dt>{name}</dt><dd>{val}</dd></div>)}</dl>}
        </article>
      })}
    </div>
    {!shown.length && <span className="small muted">{entries.length ? 'No matching entries.' : 'The list is empty.'}</span>}
    {shown.length>80 && <span className="small muted">Showing 80 of {shown.length} entries.</span>}
    <SourceLink page={page}/>
  </div>
}

export function WorkoutSessions({page, comparison}: {page:Page;comparison:boolean}): JSX.Element {
  const [selected, select] = useState('')
  const log = page.workouts ?? []
  const dates = [...new Set(log.map(entry=>entry.date))].sort((a,b)=>b.localeCompare(a))
  const date = dates.includes(selected) ? selected : dates[0]
  const sets = log.filter(entry=>entry.date===date)
  if (!sets.length) return <div className="panel-tool-empty"><span>No workouts logged.</span><SourceLink page={page}/></div>
  return <div className="workout-sessions">
    <div className="row gap-sm between wrap">
      <select className="input input-sm" value={date} aria-label="Workout day" onChange={event=>select(event.target.value)}>
        {dates.map(day=><option key={day} value={day}>{friendlyDay(day)}</option>)}
      </select>
      <div className="row gap-xs"><span className="small muted">{sets.reduce((sum,entry)=>sum+entry.sets,0)} sets</span><SourceLink page={page} iconOnly/></div>
    </div>
    {sets.map(entry=>{
      const previous = comparison ? log.filter(item=>item.date<date && item.unit===entry.unit &&
        item.exercise.toLowerCase()===entry.exercise.toLowerCase()).sort((a,b)=>b.date.localeCompare(a.date))[0] : undefined
      return <div key={entry.id} className="workout-session-row">
        <div><strong>{entry.exercise}</strong><small className="muted">{entry.sets} × {entry.reps}{entry.routine && ' · '+entry.routine}</small></div>
        <div><b>{entry.weight ? entry.weight+' '+entry.unit : 'Bodyweight'}</b>{previous && <small className="muted">Previous {previous.weight} {previous.unit}</small>}</div>
      </div>
    })}
  </div>
}

export function StudyReviewPanel({page, showNext}: {page:Page;showNext:boolean}): JSX.Element {
  const [revealed, reveal] = useState('')
  const [session] = useState(uid)
  const date=today()
  const total=page.cards?.length ?? 0
  const { due, card }=dueStudyCards(page,date)
  const next=page.cards?.filter(c=>c.due>date).map(c=>c.due).sort()[0]
  function grade(current:StudyCard, remembered:boolean):void {
    updatePage(page.id,p=>{
      if (!p.locked) gradeStudyCard(p,current.id,{session,date,remembered,practice:false})
    })
    reveal('')
  }
  return <div className="study-review-panel">
    <div className="study-panel-top"><strong>{due.length} due</strong><div className="row gap-xs"><small className="muted">{total} {total===1?'card':'cards'}</small><SourceLink page={page} iconOnly/></div></div>
    {card ? <>
      <strong className="study-panel-question">{card.question}</strong>
      <StudyDiagram card={card} revealed={revealed===card.id}/>
      {revealed===card.id ? <>
        <div className="study-panel-answer">{card.answer}</div>
        {!page.locked && <div className="row wrap gap-xs">
          <Button small onClick={()=>grade(card,false)}>Again tomorrow</Button>
          <Button small kind="primary" onClick={()=>grade(card,true)}>Remembered</Button>
        </div>}
      </> : <Button small kind="primary" onClick={()=>reveal(card.id)}>Reveal answer</Button>}
    </> : <span className="muted small">{next && showNext ? 'Next review '+friendlyDay(next).toLowerCase() : next ? 'All caught up.' : 'Add cards on the source page.'}</span>}
  </div>
}
