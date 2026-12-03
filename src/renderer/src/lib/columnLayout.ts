import type { Block } from '../types'

export const MIN_COLUMN_WIDTH = 130
export type BlockDrop = 'above' | 'below' | 'left' | 'right'

export function blockDropAt(box: DOMRect, x: number, y: number): BlockDrop {
  const edge = Math.min(box.width * 0.22, 88)
  const verticalMargin = Math.min(box.height * 0.2, 15)
  if (box.width > 80 && y > box.top + verticalMargin && y < box.bottom - verticalMargin) {
    if (x < box.left + edge) return 'left'
    if (x > box.right - edge) return 'right'
  }
  return y < box.top + box.height / 2 ? 'above' : 'below'
}

export function resizeColumns(widths: number[], divider: number, delta: number): number[] {
  const first = widths[divider]
  const next = widths[divider + 1]
  if (!Number.isFinite(delta) || first === undefined || next === undefined || first + next <= MIN_COLUMN_WIDTH * 2) return widths
  const change = Math.max(MIN_COLUMN_WIDTH - first, Math.min(delta, next - MIN_COLUMN_WIDTH))
  if (!change) return widths
  const resized = [...widths]
  resized[divider] += change
  resized[divider + 1] -= change
  return resized
}

function toggleGroup(list: Block[], block: Block): Block[] {
  const at = list.indexOf(block)
  if (at < 0) return []
  let end = at + 1
  if (block.type === 'toggle' || block.type.startsWith('toggle-h')) {
    while (end < list.length && (list[end].indent ?? 0) > (block.indent ?? 0)) end++
  }
  return list.slice(at, end)
}

/** Move blocks into a two-column layout at the target's position. */
export function placeBeside(from: Block[], to: Block[], picked: Block[], target: Block,
  side: 'left' | 'right', id: string, sourceContainsTarget: (blocks: Block[]) => boolean): boolean {
  const targetGroup = toggleGroup(to, target)
  const moving = new Set(picked.flatMap(block => toggleGroup(from, block)))
  const chosen = from.filter(block => moving.has(block))
  if (!targetGroup.length || !chosen.length || targetGroup.some(block => moving.has(block)) || sourceContainsTarget(chosen)) return false

  for (let i = from.length - 1; i >= 0; i--) if (moving.has(from[i])) from.splice(i, 1)
  const at = to.indexOf(target)
  const indent = target.indent ?? 0
  const chosenIndent = Math.min(...chosen.map(block => block.indent ?? 0))
  for (const block of targetGroup) block.indent = ((block.indent ?? 0) - indent) || undefined
  for (const block of chosen) block.indent = ((block.indent ?? 0) - chosenIndent) || undefined
  to.splice(at, targetGroup.length, {
    id, type: 'columns', text: '', indent: indent || undefined, fullWidth: target.fullWidth,
    cols: side === 'left' ? [chosen, targetGroup] : [targetGroup, chosen]
  })
  return true
}
