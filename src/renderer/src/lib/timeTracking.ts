import type { Countdown, FastingLog, FastingSchedule, FastingSession, StreakSpan, StreakUnit } from '../types'
import { validDay } from './recurrence'
import { addDays, addMonths, dayKey, diffDays, parseDay, today } from './util'

export const HOUR_MS = 3_600_000
export const DAY_MS = 24 * HOUR_MS
export const validTime = (time: unknown): time is string => typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time)
export const localTime = (date: Date): string => date.toTimeString().slice(0, 5)

export function weekdaysBetween(first: string, second: string): number {
  const [start, end] = [first, second].sort()
  const span = diffDays(end, start)
  let weekdays = Math.floor(span / 7) * 5
  const startWeekday = parseDay(start).getDay()
  for (let i = 1; i <= span % 7; i++) {
    const weekday = (startWeekday + i) % 7
    if (weekday > 0 && weekday < 6) weekdays++
  }
  return weekdays
}

export function timeAt(day: string, time?: string): number {
  return validDay(day) ? new Date(`${day}T${validTime(time) ? time : '00:00'}`).getTime() : NaN
}

export function nextDate(counter: Pick<Countdown, 'date' | 'repeat' | 'yearly'>, from = today()): string {
  const date = counter.date
  const repeat = counter.repeat ?? (counter.yearly ? 'yearly' : undefined)
  if (!repeat || !validDay(date) || date >= from) return date
  if (repeat === 'weekly' || repeat === 'fortnightly') {
    const step = repeat === 'weekly' ? 7 : 14
    return addDays(date, Math.ceil(diffDays(from, date) / step) * step)
  }
  if (repeat === 'monthly') {
    const months = (Number(from.slice(0, 4)) - Number(date.slice(0, 4))) * 12 + Number(from.slice(5, 7)) - Number(date.slice(5, 7))
    const inMonth = addMonths(date, months)
    return inMonth < from ? addMonths(date, months + 1) : inMonth
  }
  for (let year = Number(from.slice(0, 4)), limit = year + 9; year < limit; year++) {
    const candidate = `${year}-${date.slice(5)}`
    if (candidate >= from && validDay(candidate)) return candidate
  }
  return date
}

export function countdownDatesBetween(counter: Countdown, from: string, through: string): string[] {
  if (counter.mode === 'since' || !validDay(counter.date)) return []
  const dates: string[] = []
  let occurrence = nextDate(counter, from)
  while (occurrence >= from && occurrence <= through) {
    dates.push(occurrence)
    const next = nextDate(counter, addDays(occurrence, 1))
    if (next <= occurrence) break
    occurrence = next
  }
  return dates
}

export const streakUnits = ['hours', 'days', 'weeks', 'months', 'years'] as const

export function normalizeFasting(raw: FastingLog | undefined): FastingLog | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const sessions: FastingSession[] = Array.isArray(raw.sessions) ? raw.sessions.filter(item => item && typeof item.id === 'string' && Number.isFinite(item.start)).map(item => ({
    id: item.id, start: item.start, end: Number.isFinite(item.end) && item.end! > item.start ? item.end : undefined,
    target: Number.isFinite(item.target) && item.target! > item.start ? item.target : undefined, note: typeof item.note === 'string' ? item.note : undefined
  })) : []
  const schedule = raw.schedule
  const days = Array.isArray(schedule?.days) ? [...new Set(schedule.days.filter(day => Number.isInteger(day) && day >= 0 && day <= 6))] : []
  return { sessions, schedule: schedule && days.length && validTime(schedule.start) && validTime(schedule.end) && schedule.start !== schedule.end ? { ...schedule, days } : undefined }
}

export function streakStats(counter: Countdown, now = Date.now()) {
  const start = timeAt(counter.date, counter.time)
  const end = counter.endDate ? timeAt(counter.endDate, counter.endTime ?? '23:59') : Infinity
  const asOf = Math.max(start, Math.min(Number.isFinite(end) ? end : Infinity, now))
  const elapsed = Math.max(0, asOf - start)
  const asOfDay = dayKey(new Date(asOf))
  const days = counter.time ? Math.floor(elapsed / DAY_MS) : diffDays(asOfDay, counter.date)
  let months = (Number(asOfDay.slice(0, 4)) - Number(counter.date.slice(0, 4))) * 12 + Number(asOfDay.slice(5, 7)) - Number(counter.date.slice(5, 7))
  if (months > 0 && timeAt(addMonths(counter.date, months), counter.time) > asOf) months--
  const units: Record<StreakUnit, number> = { hours: Math.floor(elapsed / HOUR_MS), days, weeks: Math.floor(days / 7), months, years: Math.floor(months / 12) }
  const completed = (counter.previousStarts ?? []).map(spanDuration).filter(Number.isFinite)
  const average = completed.length ? completed.reduce((sum, duration) => sum + duration, 0) / completed.length : 0
  const longest = completed.reduce((best, duration) => Math.max(best, duration), elapsed)
  const unit = counter.unit ?? 'days'
  const milestone = counter.goalDays ? Math.min(1, counter.time ? elapsed / (counter.goalDays * DAY_MS) : days / counter.goalDays) : null
  return { amount: units[unit], unit, elapsed, average, longest, milestone, ended: Number.isFinite(end) && now >= end }
}

export function spanDuration(span: StreakSpan): number {
  return timeAt(span.until, span.untilTime) - timeAt(span.from, span.fromTime)
}

export function restartStreak(counter: Countdown, date: string, time: string, now = Date.now()): boolean {
  const start = timeAt(counter.date, counter.time)
  const restart = timeAt(date, time)
  if (counter.mode !== 'since' || !validTime(time) || !(restart > start && restart <= now) || streakStats(counter, now).ended) return false
  const previous = { from: counter.date, fromTime: counter.time, until: date, untilTime: time }
  counter.previousStarts = [...counter.previousStarts ?? [], previous]
  counter.date = date
  counter.time = time
  return true
}

export function durationLabel(elapsed: number): string {
  const minutes = Math.max(0, Math.floor(elapsed / 60_000))
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)
  if (days) return `${days}d ${hours % 24}h`
  if (hours) return `${hours}h ${minutes % 60}m`
  return `${minutes}m`
}

export function fastingWindows(schedule: FastingSchedule, now = Date.now()): { start: number; end: number }[] {
  const day = dayKey(new Date(now))
  return Array.from({ length: 9 }, (_, i) => addDays(day, i - 1)).flatMap(date => {
    if (!schedule.days.includes(parseDay(date).getDay())) return []
    const endDate = schedule.end > schedule.start ? date : addDays(date, 1)
    const start = timeAt(date, schedule.start)
    const end = timeAt(endDate, schedule.end)
    return end > start ? [{ start, end }] : []
  })
}

export function canSaveFast(sessions: FastingSession[], session: FastingSession, now = Date.now()): boolean {
  if (!Number.isFinite(session.start) || session.start > now) return false
  if (session.end !== undefined && (!Number.isFinite(session.end) || session.end <= session.start || session.end > now)) return false
  if (session.target !== undefined && (!Number.isFinite(session.target) || session.target <= session.start)) return false
  return !sessions.some(item => item.id !== session.id && item.start < (session.end ?? Infinity) && (item.end ?? Infinity) > session.start)
}

export function dueFastingWindow(log: FastingLog, now = Date.now()) {
  const schedule = log.schedule
  if (!schedule?.automatic || log.sessions.some(item => item.end === undefined)) return undefined
  return fastingWindows(schedule, now).find(window => window.start <= now && window.end > now &&
    window.start > (schedule.lastStart ?? 0) && canSaveFast(log.sessions, { id: '', start: window.start, target: window.end }, now))
}
