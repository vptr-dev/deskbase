// Earlier versions of pages, one small file per page in the data folder. Kept apart from the main
// data file so it stays small; the newest 40 versions of each page are kept.
import fs from 'fs'
import {readStored,writeStored,lockedData} from './vault'
import path from 'path'
import { dataDir } from './storage'

export interface PageVersion { at: number; title: string; icon: string; blocks: unknown[] }

const KEEP = 40

export function workspaceHistoryPreview(keep:number, days:number):{id:string;title:string;stamps:number[];bytes:number}[] {
  if(lockedData(dataDir()))throw Error('Workspace is locked')
  if(!Number.isInteger(keep)||keep<1||keep>KEEP||![0,7,30,90].includes(days))throw Error('Invalid history limits')
  const threshold=days?Date.now()-days*86400000:-Infinity
  if(!fs.existsSync(dir()))return []
  return fs.readdirSync(dir(),{withFileTypes:true}).filter(entry=>entry.isFile()&&/^[\w-]+\.json$/.test(entry.name)).map(entry=>{
    const id=entry.name.slice(0,-5)
    const list=listVersions(id)
    const newest=list.at(-1)
    const stamps=list.filter((version,index)=>index<list.length-1&&(index<list.length-keep||version.at<threshold)).map(version=>version.at)
    return {id,title:newest?.title||'Untitled',stamps,bytes:fs.statSync(file(id)).size}
  })
}

export function removeOldVersions(id:string, stamps:number[]):PageVersion[] {
  if(lockedData(dataDir()))throw Error('Workspace is locked')
  if(!Array.isArray(stamps)||stamps.length>KEEP||stamps.some(at=>!Number.isFinite(at)))throw Error('Invalid history selection')
  const list=listVersions(id)
  if(!list.length)return list
  const discard=new Set(stamps)
  const kept=list.filter((entry,index)=>index===list.length-1||!discard.has(entry.at))
  if(kept.length!==list.length)writeStored(dataDir(),file(id),JSON.stringify(kept))
  return kept
}
const dir = (): string => path.join(dataDir(), 'history')
const file = (id: string): string => path.join(dir(), id.replace(/[^\w-]/g, '_') + '.json')

export function listVersions(id: string): PageVersion[] {
  try {
    const list = JSON.parse(readStored(dataDir(),file(id)))
    return Array.isArray(list) ? list.filter((v) => v && Number.isFinite(v.at) && Array.isArray(v.blocks)).sort((a,b)=>a.at-b.at) : []
  } catch { return [] }
}

export async function saveVersion(id: string, v: PageVersion): Promise<void> {
  if(lockedData(dataDir()))throw Error('Workspace is locked')
  if (!v || typeof v.at !== 'number' || !Array.isArray(v.blocks)) return
  const list = listVersions(id)
  const last = list[list.length - 1]
  if (last && JSON.stringify(last.blocks) === JSON.stringify(v.blocks) && last.title === v.title) return
  list.push({ at: v.at, title: String(v.title ?? ''), icon: String(v.icon ?? ''), blocks: v.blocks })
  fs.mkdirSync(dir(), { recursive: true })
  writeStored(dataDir(),file(id), JSON.stringify(list.sort((a,b)=>a.at-b.at).slice(-KEEP)))
}
