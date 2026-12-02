import { TimeLeftWidget } from '../components/PanelKit2'
import { Empty, Progress } from '../components/ui'
import { goalQuantitySummary } from '../lib/goalQuantity'
import { habitDoneOn, habitDueToday } from '../lib/habits'
import { nextDate } from '../lib/timeTracking'
import { addDays, friendlyDay, today } from '../lib/util'
import { openPage, useData } from '../store'
import { goalProgress } from './GoalsPage'

export function TimeOverview(): JSX.Element {
  const pages = useData(d => d.pages)
  const habits = useData(d => d.habits)
  const goals = useData(d => d.goals)
  const tasks = useData(d => d.tasks)
  const countdowns = useData(d => d.countdowns)
  const focus = useData(d => d.focus)
  const lifeStart = useData(d => d.settings.timeAwareness?.lifeStart)
  const day = today()
  const visible = (id: string): boolean => Boolean(pages[id] && !pages[id].deletedAt && !pages[id].template)
  const due = Object.values(habits).filter(habit => visible(habit.pageId) && !habit.archived && habit.kind==='good' && habitDueToday(habit,day))
  const focusMinutes = focus.filter(session => session.kind==='focus' && session.start>=new Date(addDays(day,-6)+'T00:00').getTime())
    .reduce((total, session) => total + session.minutes, 0)
  const aims = Object.values(goals).filter(goal => visible(goal.pageId) && !goal.done && goal.progressMode==='quantity' && goal.quantity)
  const upcoming = countdowns.filter(counter => counter.mode!=='since' && counter.date).map(counter => ({ counter, date:nextDate(counter,day) }))
    .filter(item=>item.date>=day).sort((a,b)=>a.date.localeCompare(b.date)).slice(0,5)
  return <div className="time-overview">
    <section className="panel glass time-tool-card"><h3>Activity</h3>
      <div className="goal-quantity-grid goal-quantity-stats">
        <div><span className="muted small">Habits today</span><strong>{due.filter(habit=>habitDoneOn(habit,day)).length} / {due.length}</strong></div>
        <div><span className="muted small">Active aims</span><strong>{aims.length}</strong></div>
        <div><span className="muted small">Focus · last 7 days</span><strong>{focusMinutes} min</strong></div>
      </div>
    </section>
    {lifeStart && <section className="panel glass time-tool-card"><h3>Life progress</h3><TimeLeftWidget cfg={{look:'bars',day:false,week:false,month:false,year:false,life:true,left:false}} /></section>}
    <section className="panel glass time-tool-card"><h3>Ahead</h3>
      {upcoming.length ? upcoming.map(({counter,date})=><div className="row gap-sm fasting-row" key={counter.id}><span className="grow min0">{counter.title}</span><span className="muted small">{friendlyDay(date)}</span></div>) : <Empty icon="calendar" title="No upcoming countdowns" />}
    </section>
    {!!aims.length && <section className="panel glass time-tool-card"><h3>Aims</h3>
      {aims.slice(0,5).map(goal=><button type="button" className="today-goal" key={goal.id} onClick={()=>openPage(goal.pageId)}>
        <span className="grow ellipsis">{goal.title}</span><span className="muted small goal-quantity-summary">{goalQuantitySummary(goal.quantity!)}</span><Progress value={goalProgress(goal,tasks)} color={goal.color} className="w-80" />
      </button>)}
    </section>}
  </div>
}
