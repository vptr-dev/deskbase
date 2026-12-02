import type { AppData, Block } from '../types'

export const TAG_SUGGESTIONS = ['Work', 'Home', 'Productivity', 'Already have', 'Doesn’t have']
export const TAG_COLOR = '#5279c5'

export function cleanTag(raw: string): string {
  const name = raw.trim().replace(/^#+/, '').trim()
  return name && !Object.hasOwn(Object.prototype, name) && name !== 'prototype' ? name : ''
}

export function cleanTags(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.filter((tag): tag is string => typeof tag === 'string').map(cleanTag).filter(Boolean))]
}

export function tagChoices(data: AppData): string[] {
  return [...new Set([...Object.keys(data.tags), ...Object.values(data.tasks).flatMap(t => t.tags ?? []),
    ...Object.values(data.journal).flatMap(j => j.tags ?? []), ...TAG_SUGGESTIONS])].sort((a, b) => a.localeCompare(b))
}

export function renameTag(data: AppData, before: string, after: string): void {
  const rename = (tags?: string[]): string[] | undefined => tags?.includes(before)
    ? [...new Set(tags.map(tag => tag === before ? after : tag))] : tags
  function blocks(items: Block[]): void {
    for (const block of items) {
      if (block.tags?.includes(before)) block.tags = rename(block.tags)
      block.cols?.forEach(blocks)
    }
  }
  for (const record of [...Object.values(data.tasks), ...Object.values(data.journal)]) {
    if (record.tags?.includes(before)) record.tags = rename(record.tags)!
  }
  for (const page of Object.values(data.pages)) {
    if (page.tags) page.tags = rename(page.tags)
    blocks(page.blocks)
    for (const entry of [...page.entries ?? [], ...page.removedEntries ?? []]) blocks(entry.blocks ?? [])
    for (const expense of page.money?.expenses ?? []) if (expense.tags) expense.tags = rename(expense.tags)
    if (page.view?.tag === before) page.view.tag = after
    for (const view of page.view?.taskViews ?? []) if (view.options?.tag === before) view.options.tag = after
  }
  for (const snippet of data.settings.blockSnippets ?? []) blocks(snippet.blocks)
  for (const rule of data.rules) if (rule.tag === before) rule.tag = after
  delete data.tags[before]
}
