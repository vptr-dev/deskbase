import type { MoneyData, MoneyExpense } from '../types'

export const DEFAULT_CURRENCY = 'GBP'
export const currencyCode = (value: unknown, fallback = DEFAULT_CURRENCY): string =>
  typeof value === 'string' && /^[A-Z]{3}$/.test(value.trim().toUpperCase()) ? value.trim().toUpperCase() : fallback

export const emptyMoney = (currency = DEFAULT_CURRENCY): MoneyData => ({
  currency: currencyCode(currency), expenses: [], subscriptions: [], funds: [], bills: [], budgets: []
})

export const baseExpense = (expense: MoneyExpense): number => Math.round(expense.amount * expense.rate * 100) / 100

export function expenseCategories(data: MoneyData): string[] {
  return [...new Set([...(data.categories ?? []), ...data.expenses.map(e => e.category), ...data.budgets.map(b => b.name)])]
    .filter(Boolean).sort((a, b) => a.localeCompare(b))
}
