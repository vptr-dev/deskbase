import type { PageType } from '../types'
import { PAGE_TYPES } from './defaults'
import { creativeNames, isCreativeDatabase } from './creativeProjects'

const groups = {
  'Writing': ['doc','journal'],
  'Planning': ['tasks','project','board','calendar','goals'],
  'Databases': ['database'],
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
  const group: PageGroup = isCreativeDatabase(name) ? 'Databases'
    : ['Draft comparison','Sketch practice'].includes(name) ? 'Writing'
    : ['Reference sheet','Experiments','Voice ideas'].includes(name) ? 'Utilities' : 'Miscellaneous'
  return {name,group,icon:isCreativeDatabase(name)?'database':name==='Voice ideas'?'mic':'palette',
    desc:isCreativeDatabase(name)?'Editable table and board':'Creative panel'}
})

export const pageCatalog = [
  ...PAGE_TYPES.filter(item => item.type !== 'list').map(item => ({...item,group:pageGroup(item.type),creative:false as const})),
  ...creativeOptions.map(item => ({...item,creative:true as const}))
]
