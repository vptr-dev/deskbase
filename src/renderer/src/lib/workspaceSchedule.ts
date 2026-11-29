import type { DeskSpace } from '../types'

const DAY = 86400000
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const formats = new Map<string, Intl.DateTimeFormat>()

function clock(at: number, zone?: string) {
  if (!zone) {
    const d = new Date(at)
    return [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()]
  }
  let fmt = formats.get(zone)
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    formats.set(zone, fmt)
  }
  const parts = Object.fromEntries(fmt.formatToParts(at).map(part => [part.type, part.value]))
  return [parts.year, parts.month, parts.day, parts.hour, parts.minute].map(Number)
}

const stamp = ([y, m, d, h, n]: number[]): number => Date.UTC(y, m - 1, d, h || 0, n || 0)

export function switchRules(space: DeskSpace) {
  return space.switchRules ?? (space.switchAt ? [{ id: 'daily', time: space.switchAt, days: WEEKDAYS.map((_, i) => i), zone: undefined }] : [])
}

export function scheduledSwitch(spaces: DeskSpace[], from: number, until: number, latest = false): { space: DeskSpace; at: number } | undefined {
  let best: { space: DeskSpace; at: number } | undefined
  for (const space of spaces) {
    if (space.archived || space.switchPaused) continue
    for (const rule of switchRules(space)) {
      if (!rule.days.length) continue
      const [h, minute] = rule.time.split(':').map(Number)
      const base = new Date(stamp(clock(from, rule.zone)))
      base.setUTCHours(0, 0, 0, 0)
      for (let day = base.getTime(); day <= stamp(clock(until, rule.zone)); day += DAY) {
        const date = new Date(day)
        if (!rule.days.includes(date.getUTCDay())) continue
        const wall = day + (h * 60 + minute) * 60000
        let at = wall
        if (rule.zone) {
          for (let i = 0; i < 3; i++) {
            const offset = wall - stamp(clock(at, rule.zone))
            if (!offset) break
            at += offset
          }
        } else {
          at = new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), h, minute).getTime()
        }
        if (stamp(clock(at, rule.zone)) !== wall || at < from || at > until) continue
        if (!best || (latest ? at > best.at : at < best.at)) best = { space, at }
      }
    }
  }
  return best
}
