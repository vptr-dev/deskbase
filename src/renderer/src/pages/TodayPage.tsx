import { useContext, useMemo, useState } from 'react'
import { createToolDocument, moveOverdueToToday, openPage, openView, updatePage, useData } from '../store'
import { habitDayTarget, habitDoneOn, habitDueToday, habitStreak, habitWeekCount, isWeekly } from '../lib/habits'
import { CountdownsPanel } from '../components/Countdowns'
import { addDays, longDate, today } from '../lib/util'
import { Button, Progress, Ring } from '../components/ui'
import { QuickAdd, TaskRow, useTaskDrawer } from '../components/TaskItems'
import { logHabit } from './HabitsPage'
import { ensureEntry } from './JournalPage'
import { focusActions, fmtClock, remainingSecs, useFocus } from './FocusPage'
import { Glyph, Icon } from '../components/Icon'
import { goalProgress } from './GoalsPage'
import { goalQuantitySummary } from '../lib/goalQuantity'
import { ensureTaskPlanner } from '../lib/widgetSources'
import { closeTodoist, eventsByDay, useCalendarEvents, useFeed } from '../lib/connections'
import { WeatherWidget } from '../components/PanelKit'
import { durationLabel, streakStats } from '../lib/timeTracking'
import { OverviewOptions, type OverviewView } from '../components/OverviewOptions'
import { LayoutViewContext } from '../components/ModeSwitch'

const todaySections = { summary:'Task summary', tasks:'Tasks', goals:'Goals', calendar:'Calendar', weather:'Weather',
  todoist:'Todoist', countdowns:'Countdowns', habits:'Habits', streaks:'Streaks', fasting:'Fasting', focus:'Focus', journal:'Journal' }
type TodayView = OverviewView & { weatherDays?: number }

function greeting(): string {
  const h = new Date().getHours()
  return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

function TodoistAgenda({ connection, day }: { connection: string; day: string }): JSX.Element | null {
  const { conn, result } = useFeed(connection)
  const tasks = result?.items?.filter(item => item.kind === 'task' && item.due === day) ?? []
  if (!tasks.length) return null
  return <section className="panel glass">
    <div className="panel-head"><h3>{conn?.name || 'Todoist'}</h3></div>
    {tasks.map(item => <label className="row gap-sm fasting-row" key={item.id}>
      <input type="checkbox" checked={false} onChange={() => void closeTodoist(connection, item.id)} />
      <span className="grow min0">{item.title}</span><span className="muted small">{item.dueTime || item.project}</span>
    </label>)}
  </section>
}

export function TodayPage({ pageId, date }: { pageId: string; date?: string }): JSX.Element {
  const tasks = useData((d) => d.tasks)
  const habits = useData((d) => d.habits)
  const pages = useData((d) => d.pages)
  const journal = useData((d) => d.journal)
  const goals = useData((d) => d.goals)
  const place=useData(d=>d.settings.place)
  const connections=useData(d=>d.connections)
  const countdowns=useData(d=>d.countdowns)
  const fasting=useData(d=>d.fasting)
  const events=useCalendarEvents()
  const focus = useFocus()
  const viewing = useContext(LayoutViewContext)
  const [customizing, customize] = useState(false)
  const [localView, setLocalView] = useState<TodayView>({})
  const options: TodayView = pageId ? pages[pageId]?.view?.todayDisplay ?? {} : localView
  const show = (section: keyof typeof todaySections): boolean => !options.hidden?.includes(section)
  const saveView = (value: TodayView): void => {
    if (!pageId) setLocalView(value)
    else updatePage(pageId,p=>{p.view={...p.view,todayDisplay:value}})
  }
  const [, openTask, drawer] = useTaskDrawer()
  const t = date ?? today()
  const isToday = t === today()
  const schedule=useMemo(()=>[...(eventsByDay(events)[t] ?? [])].sort((a,b)=>(a.time || '').localeCompare(b.time || '')),[events,t])

  const { overdue, due, upcoming, doneToday } = useMemo(() => {
    const list = Object.values(tasks).filter((x) => !x.archived && pages[x.pageId] && !pages[x.pageId].deletedAt)
    return {
      overdue: isToday ? list.filter((x) => !x.done && x.due && x.due < t).sort((a, b) => a.due!.localeCompare(b.due!)) : [],
      due: list.filter((x) => !x.done && x.due === t).sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99') || b.priority - a.priority),
      upcoming: isToday ? list.filter((x) => !x.done && x.due && x.due > t && x.due <= addDays(t, 3)).sort((a, b) => a.due!.localeCompare(b.due!)) : [],
      doneToday: list.filter((x) => x.done && (isToday ? x.doneAt && new Date(x.doneAt).toDateString() === new Date().toDateString() : x.due === t))
    }
  }, [tasks, pages, t, isToday])
  const todaysHabits = Object.values(habits).filter((h) => !h.archived && pages[h.pageId] && !pages[h.pageId].deletedAt && habitDueToday(h, t))
  const journalPage = Object.values(pages).find((p) => p.type === 'journal' && !p.deletedAt)
  const entry = journalPage ? Object.values(journal).find((j) => j.pageId === journalPage.id && j.date === t) : undefined
  const listPage = Object.values(pages).find((p) => p.type === 'tasks' && !p.deletedAt)
  const focusPage = Object.values(pages).find((p) => p.type === 'focus' && !p.deletedAt)
  const activeGoals = Object.values(goals).filter((g) => !g.done && pages[g.pageId] && !pages[g.pageId].deletedAt).slice(0, 4)
  const goalsPage = Object.values(pages).find(page => page.type === 'goals' && !page.deletedAt)
  const streaks = countdowns.filter(counter => counter.mode === 'since' && counter.date <= t && (!counter.endDate || counter.endDate >= t))
  const now = Date.now()
  const fast = isToday ? fasting?.sessions.find(item=>item.end===undefined) : undefined
  const total = due.length + overdue.length + doneToday.length

  return (
    <div className="today" data-compact={options.compact || undefined}>
      <div className="today-hero">
        <div>
          <div className="today-greet">{isToday ? greeting() : 'Day plan'}</div>
          <div className="muted">{longDate(t)}</div>
        </div>
        <div className="spacer" />
        {show('summary') && <div className="today-rings">
          <div className="ring-block"><Ring value={total ? doneToday.length / total : 0} size={58} stroke={5}><span className="strong">{doneToday.length}</span></Ring><span className="muted small">Tasks</span></div>
        </div>}
        {!viewing && <Button small kind="ghost" icon="settings" onClick={()=>customize(true)}>Customize view</Button>}
      </div>

      <div className="today-grid" data-layout={options.layout}>
        <div className="today-column">
          {show('tasks') && <section className="panel glass">
            <div className="panel-head"><h3>Tasks</h3><span className="muted small">{due.length + overdue.length} to do</span></div>
            <QuickAdd pageId={listPage?.id ?? ''} resolvePage={()=>ensureTaskPlanner(listPage?.id)} defaults={{ due: t }} placeholder="Add a task" />
            {overdue.length > 0 && <><div className="group-label danger">Overdue<span className="count">{overdue.length}</span><button className="link" onClick={() => moveOverdueToToday()}>Move all to today</button></div><div className="task-list">{overdue.map((x) => <TaskRow key={x.id} task={x} showPage onOpen={openTask} />)}</div></>}
            <div className="task-list">{due.map((x) => <TaskRow key={x.id} task={x} showPage onOpen={openTask} />)}</div>
            {due.length + overdue.length === 0 && <div className="muted pad">No open tasks for this day.</div>}
            {upcoming.length > 0 && <><div className="group-label">Coming up</div><div className="task-list">{upcoming.map((x) => <TaskRow key={x.id} task={x} showPage onOpen={openTask} />)}</div></>}
            {doneToday.length > 0 && <><div className="group-label">Completed<span className="count">{doneToday.length}</span></div><div className="task-list">{doneToday.map((x) => <TaskRow key={x.id} task={x} showPage onOpen={openTask} />)}</div></>}
          </section>}

          {show('goals') && <section className="panel glass">
            <div className="panel-head"><h3>Goals</h3><button className="link small" onClick={() => {
              if (goalsPage) openPage(goalsPage.id)
              else createToolDocument('goals', null)
            }}>{goalsPage ? 'Open goals' : 'Create Goals page'}</button></div>
            {activeGoals.length === 0 && <div className="muted small">No active goals</div>}
            {activeGoals.map((g) => (
              <button key={g.id} className="today-goal" onClick={() => openPage(g.pageId)}>
                <Glyph value={g.icon} fallback="target" size={15} color={g.color} /><span className="grow ellipsis">{g.title}</span>
                {g.progressMode === 'quantity' && g.quantity && <span className="goal-quantity-summary muted small">{goalQuantitySummary(g.quantity)}</span>}
                <Progress value={goalProgress(g, tasks)} color={g.color} className="w-80" />
              </button>
            ))}
          </section>}
        </div>
        <div className="today-column">
          {show('calendar') && !!schedule.length && <section className="panel glass" aria-label="Calendar events"><div className="panel-head"><h3>Calendar</h3></div>
            {schedule.map(event=><div className="daily-event" key={event.conn+event.id}>
              <span className="muted small">{event.start!==t || event.allDay ? 'All day' : event.time || 'All day'}</span>
              <div><strong>{event.title}</strong>{event.location && <small className="muted">{event.location}</small>}</div>
            </div>)}
          </section>}
          {show('weather') && place && isToday && <section className="panel glass today-weather"><div className="panel-head"><h3>Weather</h3></div><WeatherWidget cfg={{days:options.weatherDays ?? 4}}/></section>}

          {show('todoist') && connections.filter(conn=>conn.kind==='todoist' && !conn.off).map(conn=><TodoistAgenda connection={conn.id} day={t} key={conn.id} />)}

          {show('countdowns') && isToday && <CountdownsPanel />}

          {show('habits') && <section className="panel glass">
            <div className="panel-head"><h3>Habits</h3><button className="link small" onClick={()=>openView('@since')}>Manage</button></div>
            {todaysHabits.length === 0 ? <div className="muted small">No habits scheduled.</div> : todaysHabits.map((h) => {
              const v = h.log[t] ?? 0
              const need = habitDayTarget(h)
              const done = h.kind === 'good' && habitDoneOn(h,t)
              return (
                <div key={h.id} className="today-habit">
                  <button className={`habit-cell ${done ? 'done' : ''} ${h.kind === 'bad' && v ? 'slip' : ''}`} disabled={t > today()} aria-label={`Log ${h.name}`} style={{ ['--c' as any]: h.color }} onClick={() => logHabit(h.id, t, h.kind === 'good' && v >= need ? -v : 1)}>
                    {done ? <Icon name="check" size={14} stroke={3} /> : h.kind === 'bad' && v ? <Icon name="x" size={14} stroke={3} /> : v ? <span className="small">{v}</span> : null}
                  </button>
                  <span className="grow row gap-xs"><Glyph value={h.icon} size={14} color={h.color} /> {h.name}{isWeekly(h) ? <span className="muted small"> {habitWeekCount(h, t)}/{h.target} this week</span> : h.target > 1 && h.kind === 'good' ? <span className="muted small"> {v}/{h.target}</span> : null}</span>
                  <span className="muted small row gap-xs">{habitStreak(h) ? <><Icon name="flame" size={12} className="flame" />{habitStreak(h)}{isWeekly(h) ? 'w' : ''}</> : ''}</span>
                </div>
              )
            })}
          </section>}

          {show('streaks') && !!streaks.length && isToday && <section className="panel glass"><div className="panel-head"><h3>Streaks</h3></div>
            {streaks.slice(0,6).map(counter=>{ const stats=streakStats(counter,now); return <div className="row gap-sm fasting-row" key={counter.id}>
              <Glyph value={counter.icon} fallback="clock" size={15} color={counter.color} /><span className="grow min0">{counter.title}</span><strong>{stats.amount} {stats.amount===1?stats.unit.slice(0,-1):stats.unit}</strong>
            </div> })}
          </section>}

          {show('fasting') && fast && <section className="panel glass"><div className="panel-head"><h3>Fasting</h3></div><div className="strong">{durationLabel(now-fast.start)} elapsed</div></section>}

          {show('focus') && isToday && <section className="panel glass">
            <div className="panel-head"><h3>Focus</h3>{focusPage && <button className="link small" onClick={() => openPage(focusPage.id)}>Open</button>}</div>
            <div className="row gap-md">
              <div className="clock-sm">{fmtClock(remainingSecs(focus))}</div>
              {focus.running
                ? <button className="btn btn-default btn-sm" onClick={focusActions.pause}><Icon name="pause" size={14} /> Pause</button>
                : <button className="btn btn-primary btn-sm" onClick={focusActions.start}><Icon name="play" size={14} /> Start</button>}
            </div>
          </section>}

          {show('journal') && <section className="panel glass">
            <div className="panel-head"><h3>Journal</h3></div>
            {journalPage ? (
              <button className="today-journal" onClick={() => { ensureEntry(journalPage.id, t); openPage(journalPage.id) }}>
                {entry?.text ? <><span className="big"><Icon name="notebook-pen" size={22} /></span><span className="muted ellipsis">{entry.title || entry.text.slice(0, 80)}</span></> : <span className="muted">Write an entry</span>}
              </button>
            ) : <div className="muted small">Add a Journal page to write entries.</div>}
          </section>}
        </div>
      </div>
      {customizing && !viewing && <OverviewOptions title="Customize today" options={options} sections={todaySections} onChange={saveView} close={()=>customize(false)}
        extra={<label>Weather forecast<select className="input" value={options.weatherDays ?? 4} onChange={event=>saveView({...options,weatherDays:Number(event.target.value)})}>
          <option value={0}>Current conditions only</option><option value={2}>Two days ahead</option><option value={4}>Four days ahead</option><option value={6}>Six days ahead</option>
        </select></label>}/>}
      {drawer}
      <span hidden>{pageId}</span>
    </div>
  )
}
