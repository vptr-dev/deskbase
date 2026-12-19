// Record page versions every 20 document changes, coalescing edits in one undo group.
import { act, getData, toast, useApp } from '../store'
import { api, type PageVersion } from './api'

const CHANGES_PER_VERSION = 20
const progressKey='deskbase:page-version-progress'
const changes = new Map<string, number>()
function restoreProgress():void {
  try {
    const saved:unknown=JSON.parse(localStorage.getItem(progressKey)??'[]')
    if(!Array.isArray(saved))return
    for(const entry of saved.slice(-1000))if(Array.isArray(entry)&&typeof entry[0]==='string'&&Number.isInteger(entry[1])&&entry[1]>0&&entry[1]<CHANGES_PER_VERSION)changes.set(entry[0],entry[1])
  } catch { /* The workspace still records versions without browser storage. */ }
}
function saveProgress():void {
  try{localStorage.setItem(progressKey,JSON.stringify([...changes].slice(-1000)))}catch{/* Storage may be unavailable. */}
}

export function watchHistory(): () => void {
  restoreProgress()
  let prev = getData().pages
  const counted = new Map<string,number>()
  return useApp.subscribe((s) => {
    const pages = s.data.pages
    if (pages === prev) return
    const old = prev
    prev = pages
    const now = Date.now()
    let changed=false
    for (const id in pages) {
      const a = old[id]
      const b = pages[id]
      if (!a || a === b || (a.blocks === b.blocks && a.title === b.title) || b.deletedAt) continue
      if(counted.get(id)===s.editGroup)continue
      counted.set(id,s.editGroup)
      const count = (changes.get(id) ?? 0) + 1
      changes.delete(id)
      changes.set(id,count)
      changed=true
      if (count < CHANGES_PER_VERSION) continue
      changes.delete(id)
      void api.history.save(id, { at: now, title: b.title, icon: b.icon, blocks: b.blocks }).catch(() => {})
    }
    if(changed)saveProgress()
  })
}

/** Puts a page back the way it was; the current state is kept as a version first. */
export async function restoreVersion(pageId: string, v: PageVersion): Promise<void> {
  const p = getData().pages[pageId]
  if (!p) return
  await api.history.save(pageId, { at: Date.now(), title: p.title, icon: p.icon, blocks: p.blocks }).catch(() => {})
  changes.delete(pageId)
  saveProgress()
  act((d) => { const x = d.pages[pageId]; if (!x) return; x.blocks = structuredClone(v.blocks); x.title = v.title; x.updatedAt = Date.now() })
  toast('Page restored', { undo: true })
}
