import { useState } from 'react'
import { TimeLeftWidget } from '../components/PanelKit2'
import { CountdownsPanel } from '../components/Countdowns'
import { Button, PreferenceGroup, Segmented } from '../components/ui'
import { openView, setSettings, useData } from '../store'
import { addDays, today } from '../lib/util'
import { validDay } from '../lib/recurrence'
import { TodayPage } from './TodayPage'
import { FocusPage } from './FocusPage'
import { CalendarPage } from './CalendarPage'
import { FastingPage } from './FastingPage'
import { TimeTools } from './TimeTools'
import { TimeOverview } from './TimeOverview'

type TimeSettings = NonNullable<import('../types').Settings['timeAwareness']>

function Planner(): JSX.Element {
  const [date, setDate] = useState(today)
  const [mode, setMode] = useState<'day' | 'calendar'>('day')
  return <div className="time-overview">
    <div className="row between gap-sm wrap">
      <Segmented small value={mode} onChange={setMode} options={[{value:'day',label:'Day'},{value:'calendar',label:'Calendar'}]} />
      {mode==='day' && <div className="row gap-sm wrap">
        <Button small icon="left" title="Previous day" onClick={()=>setDate(addDays(date,-1))} />
        <input type="date" className="input input-sm" aria-label="Planner date" value={date} onChange={event=>{if(validDay(event.target.value))setDate(event.target.value)}} />
        <Button small icon="right" title="Next day" onClick={()=>setDate(addDays(date,1))} />
        <Button small onClick={()=>setDate(today())}>Today</Button>
      </div>}
    </div>
    {mode==='day' ? <TodayPage pageId="" date={date} /> : <CalendarPage pageId="" />}
  </div>
}

export function TimePage(): JSX.Element {
  const [view,setView]=useState<'periods'|'dates'|'planner'|'focus'|'fasting'|'tools'|'overview'>('periods')
  const settings=useData(d=>d.settings.timeAwareness)
  const [range,setRange]=useState<'calendar'|'short'|'life'>('calendar')
  const update=(changes:Partial<TimeSettings>):void=>setSettings(settings=>{
    settings.timeAwareness={...settings.timeAwareness,...changes}
  })
  const calendar=range==='calendar'
  return <div className="page time-page">
    <div className="page-header row between wrap gap-sm"><h1 className="page-title static">Time</h1>
      <Button small kind="ghost" icon="repeat" onClick={()=>openView('@since')}>Since</Button></div>
    <Segmented small value={view} onChange={setView} options={[
      {value:'periods',label:'Time left'},{value:'dates',label:'Ahead'},{value:'planner',label:'Planner'},{value:'focus',label:'Focus'},{value:'fasting',label:'Fasting'},{value:'overview',label:'Overview'},{value:'tools',label:'Tools'}
    ]}/>
    {view==='dates' && <CountdownsPanel full only="until"/>}
    {view==='planner' && <Planner/>}
    {view==='focus' && <FocusPage/>}
    {view==='fasting' && <FastingPage/>}
    {view==='tools' && <TimeTools/>}
    {view==='overview' && <TimeOverview/>}
    {view==='periods' && <section className="panel glass time-overview">
      <div className="row between wrap gap-sm"><Segmented small value={range} onChange={setRange} options={[
        {value:'calendar',label:'Calendar'},{value:'short',label:'Hour and minute'},{value:'life',label:'Life in weeks'}
      ]}/>
      <Segmented small value={settings?.layout ?? 'marks'} onChange={layout=>update({layout})} options={[
        {value:'marks',label:'Marks'},{value:'bars',label:'Bars'},{value:'rings',label:'Rings'}
      ]}/></div>
      {range==='life' && <div className="time-life-inputs">
        <label>Start date<input type="date" className="input input-sm" max={today()} value={settings?.lifeStart ?? ''} onChange={event=>update({lifeStart:event.target.value || undefined})}/></label>
        <label>Years to display<input type="number" className="input input-sm" min="1" max="150" value={settings?.horizonYears ?? 85}
          onChange={event=>{const years=event.target.valueAsNumber;if(Number.isFinite(years))update({horizonYears:Math.min(150,Math.max(1,Math.trunc(years)))})}}/></label>
      </div>}
      {(range!=='life'||settings?.lifeStart) && <TimeLeftWidget cfg={{look:settings?.layout ?? 'marks',shape:settings?.shape,
        day:calendar,week:calendar,month:calendar,quarter:calendar,year:calendar,hour:range==='short',minute:range==='short',life:range==='life',fullLife:true}}/>}
      {(settings?.layout ?? 'marks')==='marks' && <PreferenceGroup label="Mark appearance">
        <Segmented small value={settings?.shape ?? 'lines'} onChange={shape=>update({shape})} options={[
          {value:'lines',label:'Lines'},{value:'squares',label:'Squares'},{value:'dots',label:'Dots'}
        ]}/>
      </PreferenceGroup>}
    </section>}
  </div>
}
