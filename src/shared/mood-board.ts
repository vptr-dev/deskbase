import type { Block, MoodBoardSettings, StudioEntry } from '../renderer/src/types'

export const isMoodBoard = (block: Block): boolean => block.type==='studio' && (!block.style || block.style==='Mood board' || block.style==='Pegboard')
export const accentHex = (value: unknown): value is string => typeof value==='string' && /^#[a-f0-9]{6}$/i.test(value)
const bounded = (value: number | undefined, min: number, max: number, fallback: number): number =>
  typeof value==='number' && Number.isFinite(value) ? Math.max(min,Math.min(max,value)) : fallback

export function boardCard(entry: Pick<StudioEntry,'x'|'y'|'width'|'height'|'angle'>, snap = false) {
  const width=bounded(entry.width,8,100,22), height=bounded(entry.height,8,100,22)
  const round=(value:number):number=>snap?Math.round(value/2)*2:value
  return {
    width,height,x:bounded(round(entry.x??12),0,100-width,Math.min(12,100-width)),
    y:bounded(round(entry.y??12),0,100-height,Math.min(12,100-height)),
    angle:bounded(entry.angle,-45,45,0)
  }
}

export function boardUrl(value: string | undefined): string | undefined {
  if (!value) return undefined
  try {
    const url=new URL(value)
    return ['https:','http:'].includes(url.protocol) && !url.username && !url.password ? url.href : undefined
  } catch { return undefined }
}

export function boardSettings(raw?: MoodBoardSettings): Required<Omit<MoodBoardSettings,'tint'>> & {tint?:string} {
  return {
    layout:raw?.layout==='gallery'?'gallery':'canvas',
    surface:raw?.surface==='grid'||raw?.surface==='cork'||raw?.surface==='plain'?raw.surface:'dots',
    ratio:raw?.ratio==='square'||raw?.ratio==='tall'?raw.ratio:'wide',
    shape:raw?.shape==='square'||raw?.shape==='pinned'?raw.shape:'rounded',
    snap:raw?.snap===true,captions:raw?.captions!==false,tint:accentHex(raw?.tint)?raw.tint:undefined
  }
}
