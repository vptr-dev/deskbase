import { useState } from 'react'
import { CountdownsPanel } from '../components/Countdowns'
import { Segmented } from '../components/ui'
import { GoalsPage } from './GoalsPage'
import { HabitsPage } from './HabitsPage'

export function SincePage(): JSX.Element {
  const [tab, setTab] = useState<'habits' | 'goals' | 'streaks' | 'aims'>('habits')
  return <div className="page time-page">
    <h1 className="page-title static">Progress</h1>
    <Segmented value={tab} onChange={setTab} options={[
      { value:'habits', label:'Habits' }, { value:'goals', label:'Goals' }, { value:'streaks', label:'Streaks' }, { value:'aims', label:'Aims' }
    ]} />
    {tab === 'habits' && <HabitsPage />}
    {tab === 'goals' && <GoalsPage />}
    {tab === 'streaks' && <CountdownsPanel full only="since" />}
    {tab === 'aims' && <GoalsPage measuredOnly />}
  </div>
}
