import type { PageType } from '../types'
import { PAGE_TYPES } from './defaults'
import { creativeNames, isCreativeDatabase } from './creativeProjects'

const groups = {
  'Writing': ['doc','journal'],
  'Planning': ['tasks','project','board','calendar','goals'],
  'Tracking': ['habits','list','reading','workout','wishlist','tracker','money'],
  'Utilities': ['dashboard','study','focus','mediaqueue'],
  'Miscellaneous': ['homehub','today','review','household','outings']
} satisfies Record<string, PageType[]>

export type PageGroup = keyof typeof groups
export const pageGroups = Object.keys(groups) as PageGroup[]

export function pageGroup(type: PageType): PageGroup {
  return pageGroups.find(group => (groups[group] as PageType[]).includes(type)) ?? 'Miscellaneous'
}

export const creativeOptions = creativeNames.map(name => {
  if (name==='Mood board') return {name,group:'Utilities' as const,icon:'layout-grid',desc:'A canvas with pegboard and reference sheet presets'}
  const group: PageGroup = name === 'Activity log' ? 'Tracking' : ['Draft comparison','Sketch practice'].includes(name) ? 'Writing'
    : ['Reference sheet','Voice ideas'].includes(name) ? 'Utilities' : 'Miscellaneous'
  return {name,group,icon:name==='Voice ideas'?'mic':'palette', desc:isCreativeDatabase(name) ? 'A database with dates, outcomes and editable fields' : 'Creative panel'}
})

export const pageCatalog = [
  ...PAGE_TYPES.filter(item => item.type !== 'database' && item.type !== 'reading').map(item => ({...item,group:pageGroup(item.type),creative:false as const})),
  ...creativeOptions.filter(item=>item.name!=='Mood board').map(item => ({...item,creative:true as const}))
]
