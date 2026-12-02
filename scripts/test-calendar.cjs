const assert = require('node:assert/strict')
const Module = require('node:module')
const esbuild = require('esbuild')

async function test() {
  const built = await esbuild.build({
    stdin: {
      contents: "export * from './src/renderer/src/lib/recurrence'; export * from './src/renderer/src/lib/calendarPlanning'; export * from './src/renderer/src/lib/workspaceSchedule'; export * from './src/renderer/src/lib/timeTracking'; export * from './src/renderer/src/lib/goalQuantity'; export { parseIcs } from './src/shared/feeds'",
      resolveDir: process.cwd()
    },
    bundle: true, write: false, platform: 'node', format: 'cjs'
  })
  const entry = new Module('calendar-qa', module)
  entry._compile(built.outputFiles[0].text, 'calendar-qa.cjs')
  const { normalizeRepeat, occurrence, nextTaskDate, freeRanges, parseIcs, timetableWeek, scheduledSwitch, switchRules } = entry.exports
  const { nextDate, countdownDatesBetween, timeAt, restartStreak, streakStats, HOUR_MS, fastingWindows, dueFastingWindow, canSaveFast, newGoalQuantity, goalQuantityStats, weekdaysBetween } = entry.exports

  assert.equal(nextDate({date:'2026-01-31',repeat:'monthly'},'2026-02-01'),'2026-02-28')
  assert.equal(nextDate({date:'2024-02-29',yearly:true},'2026-02-01'),'2028-02-29')
  assert.equal(nextDate({date:'2026-11-23',repeat:'fortnightly'},'2026-12-01'),'2026-12-07')
  assert.deepEqual(countdownDatesBetween({date:'2026-11-30',repeat:'weekly'},'2026-12-01','2026-12-14'),['2026-12-07','2026-12-14'])
  assert.deepEqual(countdownDatesBetween({date:'2026-11-30',mode:'since'},'2026-11-01','2026-12-14'),[])
  assert.equal(weekdaysBetween('2026-12-11','2026-12-04'),5)
  assert.equal(weekdaysBetween('2026-12-04','2026-12-06'),0)

  const streak = { mode:'since', date:'2026-12-01', time:'08:00', unit:'hours', endDate:'2026-12-03', endTime:'08:00' }
  const now = timeAt('2026-12-02','12:00')
  assert.equal(restartStreak(streak,'2026-12-01','18:00',now),true)
  assert.equal(restartStreak(streak,'2026-12-01','12:00',now),false)
  assert.equal(restartStreak(streak,'2026-12-02','13:00',now),false)
  assert.equal(streakStats(streak,now).amount,18)
  assert.equal(streakStats(streak,now).average,10*HOUR_MS)
  assert.equal(streakStats(streak,timeAt('2026-12-04','12:00')).amount,38)
  assert.equal(restartStreak(streak,'2026-12-02','19:00',timeAt('2026-12-04','12:00')),false)

  const schedule = { days:[2],start:'22:00',end:'06:00',automatic:true,reminders:true }
  const during = timeAt('2026-12-02','01:00')
  const window = { start:timeAt('2026-12-01','22:00'),end:timeAt('2026-12-02','06:00') }
  assert.deepEqual(fastingWindows(schedule,during)[0],window)
  assert.deepEqual(dueFastingWindow({schedule,sessions:[]},during),window)
  assert.equal(dueFastingWindow({schedule:{...schedule,lastStart:window.start},sessions:[]},during),undefined)
  assert.equal(canSaveFast([{id:'a',start:window.start}],{id:'b',start:window.start+1000},during),false)
  assert.equal(canSaveFast([{id:'a',start:window.start-1000,end:window.start}],{id:'b',start:window.start},during),true)

  const aim = { ...newGoalQuantity('2026-12-01'),direction:'down',start:20,target:10,entries:[{id:'a',date:'2026-12-01',delta:-7},{id:'b',date:'2026-12-02',delta:2}] }
  assert.deepEqual(goalQuantityStats(aim,'2026-12-03','2026-12-02'),{current:15,remaining:5,fraction:0.5,pace:'On pace'})

  const rule = normalizeRepeat({
    start:'2026-11-23', interval:2, unit:'day', weekStart:1, days:[1],
    excludedDates:['2026-11-25','2026-11-25','2026-02-30'], rotation:['Rae','Rae','Tom']
  })
  assert.deepEqual(rule.excludedDates,['2026-11-25'])
  assert.deepEqual(rule.rotation,['Rae','Tom'])
  assert.equal(occurrence(rule,'2026-11-24'),'2026-11-27')
  assert.equal(nextTaskDate({...rule, afterCompletion:true},'2026-11-23','2026-11-26'),'2026-11-28')
  assert.equal(nextTaskDate('weekly','2026-11-23','2026-11-25'),'2026-11-30')
  assert.equal(nextTaskDate({...rule,remaining:1},'2026-11-23','2026-11-23'),null)

  const {events,cancelledEvents} = parseIcs([
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT','UID:one','SUMMARY:Lecture','DTSTART;TZID=Europe/London:20261025T100000',
    'DTEND;TZID=Europe/London:20261025T113000','LOCATION:Campus','END:VEVENT',
    'BEGIN:VEVENT','UID:two','SUMMARY:Review','DTSTART:20261025T120000Z',
    'STATUS:CANCELLED','DESCRIPTION:Bring the first draft','END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n'),Date.UTC(2026,9,24),Date.UTC(2026,9,27))
  assert.equal(events.length,1)
  assert.equal(events[0].zone,'Europe/London')
  assert.equal(events[0].at,Date.UTC(2026,9,25,10))
  assert.equal(cancelledEvents[0].notes,'Bring the first draft')
  assert.equal(timetableWeek('2026-11-30','2026-11-23','Week A\nWeek B'),'Week B')
  assert.deepEqual(freeRanges(
    [{time:'13:00',estimate:45,done:false}],
    [{start:'2026-11-28',time:'10:00',endTime:'11:30',location:'Campus',allDay:false}],
    '2026-11-28',{start:540,end:1020},{campus:20}
  ),[{start:540,end:580},{start:690,end:780},{start:825,end:1020}])
  const monday = Date.UTC(2026, 10, 30, 14)
  const switches = [{ id: 'one', name: 'Work', switchRules: [{ id: 'monday', time: '09:00', days: [1], zone: 'America/New_York' }] }]
  assert.equal(scheduledSwitch(switches, monday - 1, monday + 5000).at, monday)
  assert.equal(scheduledSwitch([...switches, { ...switches[0], id: 'two' }], monday - 1, monday).space.id, 'one')
  assert.equal(scheduledSwitch([{ ...switches[0], switchPaused: true }], monday, monday + 60000), undefined)
  assert.equal(scheduledSwitch(switches, monday + 1, monday + 60000), undefined)
  assert.equal(switchRules({ switchAt: '08:30' })[0].days.length, 7)
  console.log('Calendar date, time-zone and recurrence checks passed.')
}
test().catch(error=>{console.error(error);process.exitCode=1})
