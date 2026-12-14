export interface PhotoFolder { id: string; name: string }
export interface PhotoFile { folder: string; name: string }

export interface ScreenTimeReading {
  available: boolean
  enabled: boolean
  total: number
  apps: { name: string; seconds: number }[]
  days: { day: string; seconds: number }[]
}

export type ScreenTimeDays = Record<string, Record<string, number>>

export function localDay(date: Date): string {
  const part = (n: number): string => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${part(date.getMonth() + 1)}-${part(date.getDate())}`
}

export const screenTimePeriods = [
  {value:'day',label:'Today',days:1},
  {value:'week',label:'Last 7 days',days:7},
  {value:'month',label:'Last 30 days',days:30},
  {value:'year',label:'Last 365 days',days:365},
  {value:'all',label:'All time',days:0}
] as const
export type ScreenTimePeriod = (typeof screenTimePeriods)[number]['value']

export function screenTimePeriod(value: unknown): (typeof screenTimePeriods)[number] {
  return screenTimePeriods.find(period=>period.value===value || period.days>0 && period.days===value) ?? screenTimePeriods[0]
}

export function screenTimeSummary(history: ScreenTimeDays, count: number | ScreenTimePeriod, now = new Date(), includeDays = true):
  Pick<ScreenTimeReading, 'days' | 'apps' | 'total'> {
  const period = screenTimePeriod(count)
  const length = typeof count==='number' && Number.isInteger(count) && count>0 && count<=365 ? count : period.days
  const last = localDay(now)
  const keys = period.value==='all'
    ? Object.keys(history).filter(day=>/^\d{4}-\d{2}-\d{2}$/.test(day) && day<=last).sort()
    : Array.from({length},(_,i)=>localDay(new Date(now.getFullYear(),now.getMonth(),now.getDate()-length+1+i,12)))
  const apps = new Map<string,number>()
  const days: ScreenTimeReading['days'] = []
  let total = 0
  for (const day of keys) {
    let seconds=0
    for (const [name,value] of Object.entries(history[day] ?? {})) {
      if (typeof value!=='number' || !Number.isFinite(value) || value<=0) continue
      apps.set(name,(apps.get(name)??0)+value)
      seconds+=value
    }
    total+=seconds
    if (includeDays) days.push({day,seconds})
  }
  return { days, total, apps:[...apps].map(([name,seconds])=>({name,seconds}))
    .sort((a,b)=>b.seconds-a.seconds||a.name.localeCompare(b.name)) }
}

export function photoOrder<T>(items: readonly T[], shuffle: boolean, previous?: T): T[] {
  const order = [...items]
  if (shuffle) {
    for (let i = order.length - 1; i > 0; i--) {
      const at = Math.floor(Math.random() * (i + 1))
      ;[order[i], order[at]] = [order[at], order[i]]
    }
    if (order.length > 1 && order[0] === previous) [order[0], order[1]] = [order[1], order[0]]
  }
  return order
}
