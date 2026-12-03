import type { Settings } from '../types'
import { cleanTag, cleanTags } from './tags'

export interface CatalogTags {
  names: string[]
  cards: Record<string, string[]>
  /** Suppresses labels inherited from older page and block records. */
  removed: string[]
}

const defaults = ['Work', 'Home', 'Productivity', 'Already have', 'Doesn’t have']
const identity = (name: string): string => name.toLowerCase()
const sameTag = (a: string, b: string): boolean => identity(a) === identity(b)

function uniqueTags(names: string[]): string[] {
  const seen = new Set<string>()
  return names.filter(name => {
    const key = identity(name)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function normalizeCatalogTags(value: unknown): CatalogTags | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const raw = value as Partial<CatalogTags>
  const cards = raw.cards && typeof raw.cards === 'object' && !Array.isArray(raw.cards)
    ? Object.fromEntries(Object.entries(raw.cards).filter(([, tags]) => Array.isArray(tags)).map(([key, tags]) =>
      [key, uniqueTags(cleanTags(tags))])) : {}
  return {
    names: uniqueTags(Array.isArray(raw.names) ? cleanTags(raw.names) : defaults),
    cards,
    removed: uniqueTags(cleanTags(raw.removed)).map(identity)
  }
}

export function cardTags(settings: CatalogTags | undefined, key: string, inherited: string[] = [], fallbackKey?: string): string[] {
  if (settings && Object.hasOwn(settings.cards, key)) return settings.cards[key]
  const saved = inherited.filter(name => !settings?.removed.includes(identity(name)))
  return uniqueTags([...(fallbackKey ? settings?.cards[fallbackKey] ?? [] : []), ...saved])
}

export function catalogTagNames(settings: CatalogTags | undefined, used: string[]): string[] {
  return uniqueTags([...(settings?.names ?? defaults), ...used]).sort((a, b) => a.localeCompare(b))
}

function tagState(settings: Settings): CatalogTags {
  return settings.catalogTags ??= { names: [...defaults], cards: {}, removed: [] }
}

export function addCatalogTag(settings: Settings, name: string): string {
  const clean = cleanTag(name)
  if (!clean) return ''
  const state = tagState(settings)
  const existing = state.names.find(tag => sameTag(tag, clean))
  if (existing) return existing
  state.names.push(clean)
  return clean
}

export function assignCatalogTag(settings: Settings, key: string, name: string, enabled: boolean, inherited?: string[], fallbackKey?: string): void {
  const state = tagState(settings)
  const previous = cardTags(state, key, inherited, fallbackKey).filter(tag => !sameTag(tag, name))
  if (enabled) {
    const added = addCatalogTag(settings, name)
    if (added) previous.push(added)
  }
  state.cards[key] = previous
}

export function deleteCatalogTag(settings: Settings, name: string): void {
  const state = tagState(settings)
  state.names = state.names.filter(tag => !sameTag(tag, name))
  for (const [key, tags] of Object.entries(state.cards)) {
    if (tags.some(tag => sameTag(tag, name))) state.cards[key] = tags.filter(tag => !sameTag(tag, name))
  }
  const key = identity(name)
  if (!state.removed.includes(key)) state.removed.push(key)
}
