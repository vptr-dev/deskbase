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

export const creativeOptions = creativeNames.filter(name => !isCreativeDatabase(name)).map(name => {
  const group: PageGroup = ['Draft comparison','Sketch practice'].includes(name) ? 'Writing'
    : ['Reference sheet','Experiments','Voice ideas'].includes(name) ? 'Utilities' : 'Miscellaneous'
  return {name,group,icon:name==='Voice ideas'?'mic':'palette', desc:'Creative panel'}
})

export const pageCatalog = [
  ...PAGE_TYPES.filter(item => item.type !== 'list' && item.type !== 'database').map(item => ({...item,group:pageGroup(item.type),creative:false as const})),
  ...creativeOptions.map(item => ({...item,creative:true as const}))
]
