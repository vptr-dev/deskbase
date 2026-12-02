import { useContext, type ReactNode } from 'react'
import { LayoutViewContext } from '../components/ModeSwitch'
import { HomePage } from './HomePage'
import { MediaQueuePage } from './MediaQueuePage'
import { OutingsPage } from './OutingsPage'
import { MoneyPage } from './MoneyPage'
import { HouseholdPage } from './HouseholdPage'
import type { Page } from '../types'
import { BoardPage, TasksPage } from './TasksPage'
import { HabitsPage } from './HabitsPage'
import { JournalPage } from './JournalPage'
import { GoalsPage } from './GoalsPage'
import { CalendarPage } from './CalendarPage'
import { FocusPage } from './FocusPage'
import { ListTracker, StudyDeck, WorkoutLog } from './ListsAndStudy'
import { WishlistPage } from './WishlistPage'
import { TrackerPage } from './TrackerPage'
import { TodayPage } from './TodayPage'
import { ReviewPage } from './ReviewPage'
import { DatabasePage, DatabaseView } from './DatabasePage'
import { DashboardPage } from './DashboardPage'
import { ProjectPage } from './ProjectPage'

export function ToolBody({ page, embedded = false, layoutReadOnly, projectNotes }: { page: Page; embedded?: boolean; layoutReadOnly?: boolean; projectNotes?: ReactNode }): JSX.Element | null {
  const parentViewing = useContext(LayoutViewContext)
  const viewing = parentViewing || layoutReadOnly || !!page.locked
  return <LayoutViewContext.Provider value={viewing}>
    <ToolContent page={page} embedded={embedded} viewing={viewing} projectNotes={projectNotes} />
  </LayoutViewContext.Provider>
}

function ToolContent({ page, embedded, viewing, projectNotes }: { page: Page; embedded: boolean; viewing: boolean; projectNotes?: ReactNode }): JSX.Element | null {
  switch (page.type) {
    case 'today': return <TodayPage pageId={page.id} />
    case 'tasks': return <TasksPage pageId={page.id} layoutReadOnly={viewing} />
    case 'project': return <ProjectPage page={page} notes={projectNotes} />
    case 'board': return <BoardPage pageId={page.id} />
    case 'calendar': return <CalendarPage pageId={page.id} layoutReadOnly={viewing} />
    case 'habits': return <HabitsPage pageId={page.id} />
    case 'journal': return <JournalPage pageId={page.id} />
    case 'goals': return <GoalsPage pageId={page.id} />
    case 'focus': return <FocusPage />
    case 'workout': return <WorkoutLog key={page.id} page={page}/>
    case 'reading': case 'list': return <ListTracker key={page.id} page={page} />
    case 'homehub': return <HomePage key={page.id} page={page}/>
    case 'mediaqueue': return <MediaQueuePage key={page.id} page={page}/>
    case 'outings': return <OutingsPage key={page.id} page={page}/>
    case 'money': return <MoneyPage key={page.id} page={page}/>
    case 'household': return <HouseholdPage key={page.id} page={page} />
    case 'study': return <StudyDeck key={page.id} page={page} />
    case 'wishlist': return <WishlistPage key={page.id} page={page} />
    case 'tracker': return <TrackerPage pageId={page.id} />
    case 'review': return <ReviewPage pageId={page.id} />
    case 'database': return embedded ? <DatabaseView dbId={page.id} embedded layoutReadOnly={viewing} /> : <DatabasePage pageId={page.id} />
    case 'dashboard': return <DashboardPage pageId={page.id} layoutReadOnly={viewing} />
    default: return null
  }
}
