import type { PageType } from '../types'
import { PAGE_TYPES, typeInfo } from './defaults'
import { creativeNames, isCreativeDatabase } from './creativeProjects'

const groups = {
  'Writing': ['doc','journal'],
  'Planning': ['tasks','project','board','calendar','goals'],
  'Tracking': ['habits','list','reading','workout','wishlist','tracker','money'],
  'Utilities': ['dashboard','study','focus','mediaqueue'],
  'Creative': [],
  'Miscellaneous': ['homehub','today','review','household','outings']
} satisfies Record<string, PageType[]>

export type PageGroup = keyof typeof groups
export const pageGroups = Object.keys(groups) as PageGroup[]

export function pageGroup(type: PageType): PageGroup {
  return pageGroups.find(group => (groups[group] as PageType[]).includes(type)) ?? 'Miscellaneous'
}

export const creativeOptions = creativeNames.map(name => ({
  name,
  group: name === 'Activity log' ? 'Tracking' as const : 'Creative' as const,
  icon: name === 'Mood board' ? 'layout-grid' : name === 'Voice ideas' ? 'mic' : 'palette',
  desc: name === 'Mood board' ? 'A canvas with pegboard and reference sheet presets'
    : isCreativeDatabase(name) ? 'A database with dates, outcomes and editable fields' : 'Creative panel',
  keywords: name === 'Mood board' ? 'moodboard pegboard peg board reference sheet collage inspiration canvas'
    : name === 'Comparison' ? 'draft comparison sketch practice before after image text' : 'creative project',
  tagKey: `page-preset:${name}`
}))

const pageTypeEntry = (item: (typeof PAGE_TYPES)[number]) => ({
  ...item, group: pageGroup(item.type), tagKey: `page-type:${item.type}`, keywords: item.type, creative: false as const
})

export const databaseStarter = pageTypeEntry(typeInfo('database'))

export const pageCatalog = [
  ...PAGE_TYPES.filter(item => item.type !== 'database' && item.type !== 'reading').map(pageTypeEntry),
  ...creativeOptions.map(item => ({ ...item, creative: true as const }))
]

export type PageCatalogItem = (typeof pageCatalog)[number]
