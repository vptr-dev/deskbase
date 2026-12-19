import type { ListEntry, Page } from '../types'

export const listFieldKinds = {
  text: 'Text', note: 'Long text', number: 'Number', date: 'Date', time: 'Time',
  checkbox: 'Checkbox', select: 'Select', multi: 'Multi-select', url: 'Link'
} as const
export type ListFieldKind = keyof typeof listFieldKinds
export type ListValue = string | number | boolean | string[]
export type ListField = { id: string; name: string; kind: ListFieldKind; options?: string[]; category?: string; legacyName?: string; visible?: boolean; onCreate?:boolean }
export type ListCategory = { id: string; name: string; description?: string }
export type ListFilters = { query: string; category: string; status: string; minutes: string; fieldId: string; fieldQuery: string; sort: 'added' | 'oldest' | 'newest' | 'asc' | 'desc'; series: boolean }
export type ListView = { id: string; name: string; filters: ListFilters }
export type ListOptions = { statuses: string[]; fields: ListField[]; categories: ListCategory[]; description: string; progress: boolean; groupBy: string; layout: 'list' | 'checklist' | 'compact'; showCategory: boolean; createCategory:boolean; showDescription: boolean; showStatus: boolean; views: ListView[]; defaultViewId?: string }

export const emptyListFilters: ListFilters = { query:'', category:'', status:'', minutes:'', fieldId:'', fieldQuery:'', sort:'added', series:false }

export const listLines = (text: string): string[] => [...new Set(text.split('\n').map(line => line.trim()).filter(Boolean))]
const strings = (value: unknown): string[] => Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string' && !!entry.trim()) : []

export function listOptions(page: Page): ListOptions {
  const settings = page.view?.collection
  const rawFields: unknown[] = Array.isArray(settings?.fields) ? settings.fields : []
  const fields = rawFields.flatMap<ListField>(value => {
    if (typeof value === 'string' && value.trim()) return [{ id: 'legacy:' + value, name: value, kind: 'text', legacyName: value }]
    if (!value || typeof value !== 'object') return []
    const field = value as ListField
    if (typeof field.id !== 'string' || typeof field.name !== 'string' || !Object.hasOwn(listFieldKinds, field.kind)) return []
    return [{ ...field, options: strings(field.options) }]
  })
  const categories: ListCategory[] = (Array.isArray(settings?.categories) ? settings.categories : []).filter((value: unknown) => {
    const category = value as ListCategory | null
    return category && typeof category.id === 'string' && typeof category.name === 'string' && category.name.trim()
  })
  const views: ListView[] = []
  if (Array.isArray(settings?.views)) for (const value of settings.views) {
    if (typeof value?.id !== 'string' || typeof value?.name !== 'string' || !value.name.trim() || views.some(view=>view.id===value.id)) continue
    const raw = value.filters
    const fieldId = fields.find(field=>field.id===raw?.fieldId)?.id ?? ''
    const minutes = Number(raw?.minutes)
    views.push({ id:value.id, name:value.name.trim(), filters:{
      query:typeof raw?.query==='string' ? raw.query : '',
      category:typeof raw?.category==='string' ? raw.category : '',
      status:typeof raw?.status==='string' ? raw.status : '',
      minutes:Number.isFinite(minutes) && minutes>0 ? String(minutes) : '',
      fieldId, fieldQuery:fieldId && typeof raw?.fieldQuery==='string' ? raw.fieldQuery : '',
      sort:raw?.sort==='asc' || raw?.sort==='desc' || raw?.sort==='oldest' || raw?.sort==='newest' ? raw.sort : 'added', series:raw?.series===true
    } })
  }
  return {
    fields, categories, views, defaultViewId:views.find(view=>view.id===settings?.defaultViewId)?.id, statuses: strings(settings?.statuses),
    groupBy: typeof settings?.groupBy === 'string' ? settings.groupBy : categories.length ? 'category' : 'none',
    description: typeof settings?.description === 'string' ? settings.description : '',
    layout: settings?.layout === 'checklist' || settings?.layout === 'compact' ? settings.layout : 'list',
    showCategory: settings?.showCategory === true,
    createCategory: settings?.createCategory !== false,
    showDescription: settings?.showDescription !== false,
    showStatus: settings?.showStatus !== false,
    progress: typeof settings?.progress === 'boolean' ? settings.progress : page.type === 'reading' || (page.entries ?? []).some(row => row.target > 1 || row.done > 0 || row.unit)
  }
}

export function fieldValue(row: ListEntry, field: ListField): ListValue | undefined {
  return row.properties?.[field.id] ?? (field.legacyName ? row.fields?.[field.legacyName] : undefined)
}

export function valueLabel(value: ListValue | undefined): string {
  if (value === undefined || value === '') return ''
  if (Array.isArray(value)) return value.join(', ')
  if (typeof value === 'boolean') return value ? 'Checked' : 'Unchecked'
  return String(value)
}

export function parseListValue(input: string, field: ListField): ListValue | undefined {
  const value = input.trim()
  if (!value) return undefined
  if (field.kind === 'number') return Number.isFinite(Number(value)) ? Number(value) : undefined
  if (field.kind === 'checkbox') return /^(true|yes|1|checked)$/i.test(value) ? true : /^(false|no|0|unchecked)$/i.test(value) ? false : undefined
  if (field.kind === 'multi') return [...new Set(value.split(/[,\n]/).map(x => x.trim()).filter(Boolean))]
  return value
}
