import type { MediaQueueData, MediaQueueItem, Page } from '../types'
import { act } from '../store'
import { newPage } from './defaults'
import { uid } from './util'

export const emptyQueue=():MediaQueueData=>({entries:[]})
export function webAddress(text:string):string|null {
  try {
    const url=new URL(text.trim())
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password)return null
    return url.href
  } catch {return null}
}
export function canonicalMedia(value:string):string {
  const raw=webAddress(value)
  if(!raw)return value
  const url=new URL(raw)
  const host=url.hostname.toLowerCase().replace(/^www\./,'')
  if(host==='youtube.com' || host==='m.youtube.com' || host==='youtu.be') {
    const id=host==='youtu.be'?url.pathname.split('/')[1]:url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/)?.[1]
    if(id && /^[\w-]{11}$/.test(id))return 'https://www.youtube.com/watch?v='+id
  }
  url.hash=''
  for(const key of [...url.searchParams.keys()])if(/^utm_|^(fbclid|gclid)$/i.test(key))url.searchParams.delete(key)
  url.searchParams.sort()
  return url.href
}
export function timestampUrl(value:string,seconds:number):string {
  const raw=webAddress(value)
  if(!raw || !seconds)return value
  const url=new URL(raw)
  if(['youtube.com','www.youtube.com','m.youtube.com','youtu.be'].includes(url.hostname))url.searchParams.set('t',Math.floor(seconds)+'s')
  else url.hash='t='+Math.floor(seconds)
  return url.href
}

export function saveMedia(entry:Pick<MediaQueueItem,'url'|'title'|'source'|'topic'>,pageId?:string):string {
  const url=webAddress(entry.url)
  if(!url)return ''
  let target=''
  act(d=>{
    let page:Page|undefined=pageId?d.pages[pageId]:Object.values(d.pages).find(p=>p.type==='mediaqueue'&&!p.deletedAt&&!p.locked)
    if(!page || page.deletedAt || page.locked || page.type!=='mediaqueue'){
      page=newPage('mediaqueue','Reading and watching')
      d.pages[page.id]=page;d.rootOrder.push(page.id)
    }
    target=page.id
    const items=(page.mediaQueue??=emptyQueue()).entries
    const key=canonicalMedia(url)
    if(!items.some(item=>canonicalMedia(item.url)===key))items.push({...entry,id:uid(),url,savedAt:Date.now()})
    page.updatedAt=Date.now()
  })
  return target
}
