import type { Block } from '../types'

export const blockAlignments = [
  { value: 'left', label: 'Left' },
  { value: 'center', label: 'Centre' },
  { value: 'right', label: 'Right' }
] as const

export function validBlockWidth(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 10 && value <= 100
}

export function blockAlignment(block: Block): Block['layoutAlign'] {
  return block.layoutAlign ?? (block.type === 'image' ? block.imageAlign : undefined)
}

export function blockWidth(block: Block): number {
  if (validBlockWidth(block.layoutWidth)) return block.layoutWidth
  const imageWidth = Number(block.style)
  return block.type === 'image' && validBlockWidth(imageWidth) ? imageWidth : 100
}

export function panelBlock(block: Block): boolean {
  return ['panel', 'widget', 'tool', 'database', 'connection', 'studio', 'mood-board'].includes(block.type)
}
