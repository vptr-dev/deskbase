import { addTask, batchButtonEdits, getData, openPage } from '../store'
import type { Block } from '../types'
import { plainText } from './links'
import { ensureTaskPlanner } from './widgetSources'

function findCheck(blocks: Block[], id: string): Block | undefined {
  for (const block of blocks) {
    if (block.type === 'todo' && block.id === id) return block
    for (const children of block.cols ?? []) {
      const found = findCheck(children, id)
      if (found) return found
    }
  }
}

export function makeChecklistTask(pageId: string, blockId: string, entryId?: string): string | undefined {
  let taskId: string | undefined
  batchButtonEdits(() => {
    const data = getData()
    const page = data.pages[pageId]
    if (!page || page.deletedAt) return
    const blocks = entryId ? page.entries?.find(entry => entry.id === entryId)?.blocks : page.blocks
    const block = blocks && findCheck(blocks, blockId)
    if (!block) return
    const existing = block.linkedTaskId && data.tasks[block.linkedTaskId]
    if (existing) { taskId = existing.id; return }
    const title = plainText(block.text).trim()
    if (!title) return
    taskId = addTask(ensureTaskPlanner(), {
      title,
      notes: '[[' + (page.title || 'Untitled') + ']]',
      ...(block.checked ? { done: true, status: 'done', doneAt: Date.now() } : {})
    })
    block.linkedTaskId = taskId
  })
  return taskId
}

export function openChecklistTask(id: string): void {
  const pageId = getData().tasks[id]?.pageId
  if (pageId) openPage(pageId)
}
