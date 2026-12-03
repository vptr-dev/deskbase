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

export function screenTimeSummary(history: ScreenTimeDays, count: number, now = new Date()): Pick<ScreenTimeReading, 'days' | 'apps' | 'total'> {
  const apps = new Map<string, number>()
  const days = Array.from({ length: count }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (count - 1 - index), 12)
    const day = localDay(date)
    let seconds = 0
    for (const [name, value] of Object.entries(history[day] ?? {})) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) continue
      apps.set(name, (apps.get(name) ?? 0) + value)
      seconds += value
    }
    return { day, seconds }
  })
  return { days, total: days.reduce((sum, day) => sum + day.seconds, 0),
    apps: [...apps].map(([name, seconds]) => ({ name, seconds })).sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name)) }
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
