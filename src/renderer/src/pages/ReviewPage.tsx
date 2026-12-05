import { useContext, useMemo, useState } from 'react'
import { moveOverdueToToday, openPage, updatePage, useData } from '../store'
import { habitDoneOn, habitScheduled } from '../lib/habits'
import { DAYS_SHORT, addDays, dayKey, formatMinutes, friendlyDay, parseDay, today, weekStartOf } from '../lib/util'
import { AutoText, BarChart, Button, Stat } from '../components/ui'
import { Glyph, Icon } from '../components/Icon'
import { api } from '../lib/api'
import { formatValue } from '../lib/values'
import { OverviewOptions, type OverviewView } from '../components/OverviewOptions'
import { LayoutViewContext } from '../components/ModeSwitch'

const sections = { tasks:'Task totals', habits:'Habit totals', focus:'Focus totals', journal:'Journal totals', annual:'Year in review',
  chart:'Completed per day', tags:'Popular tags', values:'Value changes', highlights:'Completed tasks', next:'Next week', notes:'Reflection' }
type ReviewView = OverviewView & { chart?: 'bars' | 'numbers'; entryLimit?: number }

const shortDate = (k: string): string => parseDay(k).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

const inRange = (ts: number | null | undefined, from: string, to: string): boolean => {
  if (!ts) return false
  const k = dayKey(new Date(ts))
  return k >= from && k < to
}

/** One week at a glance: what got done, how habits went, and a place to reflect. */
export function ReviewPage({ pageId }: { pageId: string }): JSX.Element {
  const d = useData((x) => x)
  const viewing = useContext(LayoutViewContext)
  const [customizing, customize] = useState(false)
  const options: ReviewView = d.pages[pageId]?.view?.reviewDisplay ?? {}
  const show = (id: keyof typeof sections): boolean => !options.hidden?.includes(id)
  const limit = options.entryLimit ?? 5
  const saveView = (value: ReviewView): void => updatePage(pageId,p=>{p.view={...p.view,reviewDisplay:value}})
  const weekStart = d.settings.weekStart
  const [from, setFrom] = useState(() => weekStartOf(today(), weekStart))
  const to = addDays(from, 7)
  const isCurrent = from === weekStartOf(today(), weekStart)
  const notes: Record<string, string> = d.pages[pageId]?.view?.reviews ?? {}
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i))

  const s = useMemo(() => {
    const tasks = Object.values(d.tasks)
    const done = tasks.filter((t) => t.done && inRange(t.doneAt, from, to))
    const habits = Object.values(d.habits).filter((h) => !h.archived && h.kind === 'good' && d.pages[h.pageId] && !d.pages[h.pageId].deletedAt)
    let sched = 0
    let hit = 0
    for (const h of habits) for (const k of days) if (k <= today() && habitScheduled(h, k)) { sched++; if (habitDoneOn(h, k)) hit++ }
    const focus = d.focus.filter((f) => f.kind === 'focus' && inRange(f.start, from, to)).reduce((a, f) => a + f.minutes, 0)
    const entries = Object.values(d.journal).filter((j) => j.date >= from && j.date < to && j.text.trim())
    const fromMs = new Date(from + 'T00:00').getTime()
    const toMs = new Date(to + 'T00:00').getTime()
    const valueChanges = Object.values(d.values)
      .map((v) => ({ v, delta: v.log.filter((e) => e.at >= fromMs && e.at < toMs).reduce((a, e) => a + e.delta, 0) }))
      .filter((x) => x.delta !== 0)
    const tagCount = new Map<string, number>()
    for (const t of done) for (const g of t.tags) tagCount.set(g, (tagCount.get(g) ?? 0) + 1)
    return {
      done,
      perDay: days.map((k, i) => ({ label: DAYS_SHORT[(i + weekStart) % 7], value: done.filter((t) => dayKey(new Date(t.doneAt!)) === k).length })),
      habitRate: sched ? hit / sched : null,
      focus,
      entries: entries.length,
      valueChanges,
      tags: [...tagCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6),
      overdue: tasks.filter((t) => !t.done && !t.archived && t.due && t.due < today()).length,
      next: tasks.filter((t) => !t.done && !t.archived && t.due && t.due >= to && t.due < addDays(to, 7)).sort((a, b) => a.due!.localeCompare(b.due!))
    }
  }, [d, from])

  const previous=Object.values(d.tasks).filter(t=>t.done&&inRange(t.doneAt,addDays(from,-7),from)).length
  const year=from.slice(0,4)
  const annual=Object.values(d.tasks).filter(t=>t.done&&inRange(t.doneAt,year+'-01-01',(Number(year)+1)+'-01-01')).length
  const yearFocus=d.focus.filter(f=>f.kind==='focus'&&inRange(f.start,year+'-01-01',(Number(year)+1)+'-01-01')).reduce((sum,f)=>sum+f.minutes,0)
  const report=['# Weekly review '+from,'','Tasks completed: '+s.done.length+' (previous week: '+previous+')','Focus: '+formatMinutes(s.focus),'Journal entries: '+s.entries,'',...s.done.map(t=>'- [x] '+t.title),'',notes[from]??''].join('\n')
  return (
    <div className="review-page" data-compact={options.compact || undefined}>
      <div className="toolbar">
        <button className="icon-btn" title="Previous week" onClick={() => setFrom(addDays(from, -7))}><Icon name="left" size={15} /></button>
        <span className="strong">{shortDate(from)} – {shortDate(addDays(to, -1))}</span>
        <button className="icon-btn" title="Next week" disabled={isCurrent} onClick={() => setFrom(addDays(from, 7))}><Icon name="right" size={15} /></button>
        <button className="link small" onClick={()=>api.exportFile(report,"Review-"+from+".md")}>Export week</button>
        {!isCurrent && <button className="link small" onClick={() => setFrom(weekStartOf(today(), weekStart))}>This week</button>}
        {!viewing && <Button small kind="ghost" icon="settings" onClick={()=>customize(true)}>Customize view</Button>}
      </div>
      <div className="stat-row">
        {show('tasks') && <Stat label="Tasks done" value={s.done.length} sub={previous+" last week"} />}
        {show('habits') && <Stat label="Habits" value={s.habitRate === null ? '–' : `${Math.round(s.habitRate * 100)}%`} />}
        {show('focus') && <Stat label="Focus" value={s.focus ? formatMinutes(Math.round(s.focus)) : '0m'} />}
        {show('journal') && <Stat label="Journal" value={s.entries} />}
      </div>
      {show('annual') && <details className="panel glass"><summary>{year} in review</summary><p>{annual} completed tasks · {formatMinutes(yearFocus)} focused</p></details>}
      <div className="review-grid" data-layout={options.layout}>
        {show('chart') && <section className="panel glass">
          <div className="panel-head"><h3>Completed per day</h3></div>
          {options.chart === 'numbers' ? <div className="review-day-counts">{s.perDay.map(day=><div key={day.label}><span>{day.label}</span><strong>{day.value}</strong></div>)}</div>
            : <BarChart data={s.perDay} height={110} />}
        </section>}
        {(show('tags') || show('values') || show('highlights')) && <section className="panel glass">
          <div className="panel-head"><h3>Highlights</h3></div>
          <div className="review-list">
            {show('tags') && s.tags.length > 0 && <div className="row gap-xs wrap">{s.tags.map(([t, n]) => <span key={t} className="chip" style={{color:d.tags[t]}}>#{t} · {n}</span>)}</div>}
            {show('values') && s.valueChanges.map(({ v, delta }) => <div key={v.id} className="row between small"><span className="row gap-xs"><Glyph value={v.icon} fallback="gem" size={13} color={v.color} /> {v.name}</span><span className="muted">{delta > 0 ? '+' : ''}{formatValue(v, delta)}</span></div>)}
            {show('highlights') && s.done.slice().sort((a, b) => b.priority - a.priority).slice(0, limit).map((t) => <div key={t.id} className="row gap-xs small"><Icon name="check" size={12} className="accent" /><span className="ellipsis">{t.title}</span></div>)}
            {!(show('tags') && s.tags.length || show('highlights') && s.done.length || show('values') && s.valueChanges.length) && <div className="muted small">Nothing logged for these sections.</div>}
          </div>
        </section>}
        {show('next') && isCurrent && (s.overdue > 0 || s.next.length > 0) && (
          <section className="panel glass">
            <div className="panel-head"><h3>Next week</h3>{s.overdue > 0 && <button className="link small" onClick={() => moveOverdueToToday()}>Move {s.overdue} overdue to today</button>}</div>
            {s.next.slice(0, options.entryLimit ?? 6).map((t) => <button key={t.id} className="row between small review-next" onClick={() => openPage(t.pageId)}><span className="ellipsis">{t.title}</span><span className="muted">{friendlyDay(t.due)}</span></button>)}
          </section>
        )}
        {show('notes') && <section className="panel glass span2">
          <div className="panel-head"><h3>Reflection</h3></div>
          <AutoText
            className="notes"
            value={notes[from] ?? ''}
            placeholder="What went well? What will you change next week?"
            onChange={(v) => updatePage(pageId, (p) => { p.view = { ...(p.view ?? {}), reviews: { ...(p.view?.reviews ?? {}), [from]: v } } }, 'review:' + pageId + from)}
          />
        </section>}
      </div>
      {customizing && !viewing && <OverviewOptions title="Customize weekly review" options={options} sections={sections} onChange={saveView} close={()=>customize(false)}
        extra={<>
          <label>Completed per day<select className="input" value={options.chart ?? 'bars'} onChange={event=>saveView({...options,chart:event.target.value==='numbers'?'numbers':'bars'})}>
            <option value="bars">Bar chart</option><option value="numbers">Daily totals</option>
          </select></label>
          <label>Tasks to show per section<select className="input" value={limit} onChange={event=>saveView({...options,entryLimit:Number(event.target.value)})}>
            {[3,5,10,20].map(value=><option key={value}>{value}</option>)}
          </select></label>
        </>}/>}
    </div>
  )
}
