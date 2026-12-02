import type { GoalQuantity, GoalQuantityEntry } from '../types'
import { validDay } from './recurrence'
import { diffDays, today } from './util'

export function newGoalQuantity(startDate = today()): GoalQuantity {
  return { direction: 'up', start: 0, target: 10, step: 1, unit: '', startDate, entries: [] }
}

export function goalQuantityError(goal: GoalQuantity, deadline?: string | null): string | null {
  if (!Number.isFinite(goal.start) || !Number.isFinite(goal.target)) return 'Enter a starting value and a target.'
  const distance = goal.direction === 'down' ? goal.start - goal.target : goal.target - goal.start
  if (!Number.isFinite(distance) || distance <= 0) {
    return goal.direction === 'down' ? 'Enter a target below the starting value.' : 'Enter a target above the starting value.'
  }
  if (!Number.isFinite(goal.step) || goal.step <= 0) return 'Enter a quick log amount greater than zero.'
  if (!validDay(goal.startDate)) return 'Choose a start date.'
  if (deadline && (!validDay(deadline) || deadline < goal.startDate)) return 'Choose a deadline on or after the start date.'
  return null
}

export function normalizeGoalQuantity(goal: GoalQuantity | undefined): GoalQuantity {
  const defaults = newGoalQuantity()
  if (!goal || typeof goal !== 'object') return defaults
  const direction = goal.direction === 'down' ? 'down' : 'up'
  const entries = Array.isArray(goal.entries) ? goal.entries.filter((entry): entry is GoalQuantityEntry =>
    Boolean(entry && typeof entry.id === 'string' && validDay(entry.date) && Number.isFinite(entry.delta) && entry.delta !== 0)) : []
  const quantity: GoalQuantity = {
    direction,
    start: goal.start,
    target: goal.target,
    step: Number.isFinite(goal.step) && goal.step > 0 ? goal.step : defaults.step,
    unit: typeof goal.unit === 'string' ? goal.unit : defaults.unit,
    startDate: validDay(goal.startDate) ? goal.startDate : defaults.startDate,
    entries
  }
  if (!goalQuantityError(quantity)) return quantity
  return { ...quantity, start: direction === 'down' ? 10 : 0, target: direction === 'down' ? 0 : 10 }
}

export function goalQuantityStats(goal: GoalQuantity, deadline?: string | null, day = today()) {
  const current = goal.entries.reduce((value, entry) => value + entry.delta, goal.start)
  const sign = goal.direction === 'down' ? -1 : 1
  const distance = sign * (goal.target - goal.start)
  const gap = sign * (goal.target - current)
  const tolerance = Math.min(distance * 1e-8, Number.EPSILON * Math.max(Math.abs(goal.target), Math.abs(current)) * 4)
  const reached = gap <= tolerance
  const remaining = reached ? 0 : gap
  const fraction = reached ? 1 : Math.max(0, Math.min(1, 1 - gap / distance))
  let pace: string | null = null
  if (reached) pace = 'Target reached'
  else if (day < goal.startDate) pace = 'Scheduled'
  else if (validDay(deadline) && deadline >= goal.startDate) {
    if (day > deadline) pace = 'Past due'
    else {
      const duration = diffDays(deadline, goal.startDate)
      const expected = duration > 0 ? diffDays(day, goal.startDate) / duration : 1
      const difference = fraction - expected
      pace = difference > 0.02 ? 'Ahead of pace' : difference < -0.02 ? 'Behind pace' : 'On pace'
    }
  }
  return { current, remaining, fraction, pace }
}

const quantityFormat = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 10 })

export function formatGoalQuantity(amount: number, unit: string): string {
  return [quantityFormat.format(amount), unit].filter(Boolean).join(' ')
}

export function goalQuantitySummary(quantity: GoalQuantity): string {
  const { current } = goalQuantityStats(quantity)
  return `${formatGoalQuantity(current, '')} / ${formatGoalQuantity(quantity.target, quantity.unit)}`
}

export function canLogGoalQuantity(goal: GoalQuantity, amount: number, date: string, day = today()): boolean {
  if (!validDay(date) || date < goal.startDate || date > day || !Number.isFinite(amount) || amount === 0) return false
  const { current } = goalQuantityStats(goal, null, day)
  const updated = goal.direction === 'down' ? current - amount : current + amount
  return Number.isFinite(updated) && updated !== current
}
