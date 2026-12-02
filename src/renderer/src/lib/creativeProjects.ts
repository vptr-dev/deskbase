import type { Block, DbProp, Page } from '../types'
import { newPage } from './defaults'
import { uid } from './util'

const registers = {
  'Activity log': ['Date', 'Outcome', 'Next step'],
  'Shot list': ['Location', 'Framing', 'Props'],
  'Game asset register': ['Asset type', 'Source file', 'Concept art'],
  'Scene board': ['Character', 'Location', 'Point of view']
} as const
export const creativeNames = [...Object.keys(registers).filter(name => name === 'Activity log'), 'Mood board', 'Pegboard', 'Reference sheet', 'Sketch practice', 'Draft comparison', 'Voice ideas'] as const

export function creativeBlock(kind: string, parentId: string, title = kind): { block: Block; source?: Page } {
  if (Object.hasOwn(registers, kind)) {
    const source = newPage('database', title, parentId)
    source.inlineTool = true
    const db = source.db!
    const status = db.props[0]
    const fields: DbProp[] = registers[kind as keyof typeof registers].map(name=>({id:uid(),name,type:name==='Source file' || name==='Concept art' ? 'url' : name === 'Date' ? 'date' : 'text'}))
    db.props = [status, ...fields]
    db.views.push({id:uid(),name:'By status',type:'board',groupBy:status.id,cardProps:fields.map(f=>f.id)})
    return { block: {id:uid(),type:'database',text:'',ref:source.id}, source }
  }
  const mood=kind==='Mood board'||kind==='Pegboard'
  return { block: {id:uid(),type:'studio',text:mood?title:'',style:kind,entries:[],
    ...(kind==='Pegboard'?{moodBoard:{shape:'pinned',surface:'dots',snap:true}}:{})} }
}

export function creativeProject(kind: string, title: string, parentId: string | null): { page: Page; source?: Page } {
  const page = newPage('doc', title.trim() || kind, parentId)
  page.icon = 'palette'
  const {block, source} = creativeBlock(kind, page.id, page.title)
  if (source) page.children.push(source.id)
  page.blocks.unshift(block)
  return { page, source }
}

export function isCreativeDatabase(kind: string): boolean {
  return Object.hasOwn(registers, kind)
}
