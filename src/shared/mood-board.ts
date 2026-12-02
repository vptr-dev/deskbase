import type { Block, BoardString, MoodBoardSettings, StudioEntry } from '../renderer/src/types'

export const isMoodBoard = (block: Block): boolean => block.type==='mood-board' ||
  (block.type==='studio' && (!block.style || ['Mood board','Pegboard','Reference sheet'].includes(block.style)))
export const boardTitle = (block:Block): string => block.text.trim() ||
  (block.style==='Pegboard'||block.style==='Reference sheet' ? block.style : 'Mood board')
export const accentHex = (value: unknown): value is string => typeof value==='string' && /^#[a-f0-9]{6}$/i.test(value)
const bounded = (value: number | undefined, min: number, max: number, fallback: number): number =>
  typeof value==='number' && Number.isFinite(value) ? Math.max(min,Math.min(max,value)) : fallback

export function boardCard(entry: Pick<StudioEntry,'x'|'y'|'width'|'height'|'angle'>, snap = false) {
  const width=bounded(entry.width,8,100,22), height=bounded(entry.height,8,100,22)
  const round=(value:number):number=>snap?Math.round(value/2)*2:value
  return {
    width,height,x:bounded(round(entry.x??12),0,100-width,Math.min(12,100-width)),
    y:bounded(round(entry.y??12),0,100-height,Math.min(12,100-height)),
    angle:bounded(entry.angle,-180,180,0)
  }
}

export function boardUrl(value: string | undefined): string | undefined {
  if (!value) return undefined
  try {
    const url=new URL(value)
    return ['https:','http:'].includes(url.protocol) && !url.username && !url.password ? url.href : undefined
  } catch { return undefined }
}

export const wrapBoardAngle = (value: number): number => ((value + 180) % 360 + 360) % 360 - 180

export function boardStrings(raw: Block['boardStrings'], entries: StudioEntry[]): BoardString[] {
  if (!Array.isArray(raw)) return []
  const cards = new Set(entries.map(card=>card.id))
  const pairs = new Set<string>()
  const ids = new Set<string>()
  return raw.filter(string=>{
    if (!string || typeof string.id!=='string' || !cards.has(string.from) || !cards.has(string.to) || string.from===string.to) return false
    const key=JSON.stringify([string.from,string.to].sort())
    if(pairs.has(key)||ids.has(string.id))return false
    pairs.add(key)
    ids.add(string.id)
    return true
  }).map(string=>({id:string.id,from:string.from,to:string.to,color:accentHex(string.color)?string.color:undefined,
    dashed:string.dashed===true,label:typeof string.label==='string'?string.label:undefined}))
}

export function boardSettings(raw?: MoodBoardSettings): Required<Omit<MoodBoardSettings,'tint'>> & {tint?:string} {
  return {
    layout:raw?.layout==='gallery'?'gallery':'canvas',
    surface:raw?.surface==='grid'||raw?.surface==='cork'||raw?.surface==='plain'?raw.surface:'dots',
    ratio:raw?.ratio==='square'||raw?.ratio==='tall'?raw.ratio:'wide',
    shape:raw?.shape==='square'||raw?.shape==='pinned'?raw.shape:'rounded',
    snap:raw?.snap===true,captions:raw?.captions!==false,tint:accentHex(raw?.tint)?raw.tint:undefined,
    ratings:raw?.ratings===true,showStrings:raw?.showStrings!==false
  }
}

export function boardOptions(block: Block): ReturnType<typeof boardSettings> {
  const starter: MoodBoardSettings = block.style==='Pegboard' ? {shape:'pinned',surface:'dots',snap:true} :
    block.style==='Reference sheet' ? {layout:'gallery',ratings:true} : {}
  return boardSettings({...starter,...block.moodBoard})
}
