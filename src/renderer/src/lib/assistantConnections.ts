import type { AiToolCall } from '../../../shared/ai-core'
import type { FeedItem } from '../../../shared/feeds'
import type { ImportPage, ImportResult } from '../../../shared/import-types'
import type { AppData, Block, Connection } from '../types'
import { getData } from '../store'
import { api } from './api'
import { loadFeed, pausedFeed, useFeeds, useMedia } from './connections'
import { plainText } from './links'

const text = (value: unknown, limit = 200): string => typeof value === 'string'
  ? value.trim().replace(/\s+/g, ' ').slice(0, limit)
  : ''
const key = (value: unknown): string => text(value).toLowerCase()
const nameOf = (connection: Connection): string => connection.name || connection.kind
const active = (connection: Connection): boolean => !connection.off && !pausedFeed(connection)

function notionId(value: unknown): string | null {
  if (typeof value !== 'string') return null
  let id = value.trim()
  if (id.length > 512) return null
  if (id.startsWith('https://')) {
    try {
      const url = new URL(id)
      if (url.username || url.password || !/(^|\.)(notion\.so|notion\.site)$/.test(url.hostname)) return null
      id = url.pathname.replace(/\/$/, '').split('/').pop()?.match(/(?:[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}|[\da-f]{32})$/i)?.[0] || ''
    } catch { return null }
  }
  if (!/^(?:[\da-f]{32}|[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i.test(id)) return null
  return id.replace(/-/g, '').toLowerCase().replace(/^(\w{8})(\w{4})(\w{4})(\w{4})(\w{12})$/, '$1-$2-$3-$4-$5')
}

function byName(list: Connection[], selector: unknown): Connection {
  const named = key(selector)
  const exact = list.find(connection => connection.id === text(selector))
  const matches = named ? list.filter(connection => key(nameOf(connection)) === named) : list
  if (exact) return exact
  if (matches.length === 1) return matches[0]
  if (!matches.length) throw new Error('No enabled connection matches that name or ID.')
  throw new Error('Choose one connection by ID: ' + matches.map(c => nameOf(c) + ' [' + c.id + ']').join(', '))
}

function notionConnections(d: AppData): Connection[] {
  return d.connections.filter(connection => connection.kind === 'notion' && active(connection))
}

/** Uses the configured Notion connection. Links supply page IDs, never URLs to fetch. */
export async function loadAssistantNotionPage(connection: unknown, page: unknown): Promise<ImportResult> {
  const source = byName(notionConnections(getData()), connection)
  const id = notionId(page)
  if (!id && !text(page)) throw new Error('Choose a Notion page by title, link or ID.')
  const matches = id ? [] : (await api.conn.notionList(source.id)).filter(item => key(item.title) === key(page))
  if (!id && matches.length !== 1) throw new Error(matches.length
    ? 'Several Notion pages share that title. Choose a page ID from list_notion_pages.'
    : 'That page was not found. Check the title or share it with the Notion connection.')
  const result = await api.conn.notionImport(source.id, [id ?? matches[0].id])
  if (!notionConnections(getData()).some(item => item.id === source.id)) throw new Error('The Notion connection is no longer enabled.')
  if (!result.pages.length) throw new Error(result.warnings[0] || 'Notion did not return a readable page.')
  return result
}

function pagePreview(result: ImportResult): string {
  const out: string[] = []
  function addBlocks(blocks: Block[], depth: number): void {
    for (const block of blocks.slice(0, 65)) {
      if (out.length >= 160) return
      const value = text(plainText(block.text), 400)
      if (value || block.type === 'image' || block.type === 'table') {
        out.push('  '.repeat(depth) + '[' + block.type + '] ' +
          (block.type === 'todo' ? (block.checked ? '[x] ' : '[ ] ') : '') + value)
      }
      if (block.type === 'table') for (const row of (block.rows ?? []).slice(0, 8)) out.push(row.map(cell => text(plainText(cell), 80)).join(' | '))
      if (depth < 5) for (const column of block.cols ?? []) addBlocks(column, depth + 1)
    }
  }
  function visit(page: ImportPage, depth: number): void {
    if (out.length >= 160) return
    out.push('  '.repeat(depth) + '## ' + text(page.title) + ' (' + page.type + ') [' + (page.notionId || '') + ']')
    addBlocks(page.blocks, depth + 1)
    if (page.db) {
      out.push('Fields: ' + page.db.props.map(prop => prop.name + ' (' + prop.type + ')').join(', '))
      out.push('Rows: ' + (page.rows?.length ?? 0))
      for (const row of (page.rows ?? []).slice(0, 20)) {
        const fields = page.db.props.slice(0, 12).flatMap(prop => {
          const value = row.props[prop.id]
          if (value == null) return []
          const show = (cell: unknown): string => prop.options?.find(option => option.id === cell)?.name ?? text(String(cell), 90)
          return [prop.name + ': ' + (Array.isArray(value) ? value.slice(0, 8).map(show).join(', ') : show(value))]
        })
        out.push('- ' + text(row.title) + (fields.length ? ' | ' + fields.join(' | ') : ''))
      }
    }
    if (depth < 5) for (const child of page.children) visit(child, depth + 1)
  }
  result.pages.forEach(page => visit(page, 0))
  return out.join('\n').slice(0, 14000) + '\n\nThis preview shows selected content. Copying uses the imported page tree.' +
    (result.warnings.length ? '\nImport notes: ' + result.warnings.map(warning => text(warning, 300)).slice(0, 4).join(' ') : '')
}

function itemLine(item: FeedItem, detail = false): string {
  const fields = [
    item.kind, item.repo, item.project, item.state, item.author,
    item.unread ? 'unread' : undefined, item.due ? 'due ' + item.due + (item.dueTime ? ' ' + item.dueTime : '') : undefined,
    typeof item.date === 'number' && Number.isFinite(item.date) && Math.abs(item.date) <= 8.64e15
      ? new Date(item.date).toISOString().slice(0, 16) : undefined,
    item.labels?.map(label => label.name).join(', ')
  ].filter(Boolean).map(value => text(value, 160))
  const summary = text(plainText(item.summary || ''), detail ? 2000 : 180)
  return '- [' + text(item.id, 180) + '] ' + text(item.title, 260) +
    (fields.length ? ' · ' + fields.join(' · ') : '') + (summary ? ' — ' + summary : '')
}

export async function lookupAssistantConnection(d: AppData, call: AiToolCall): Promise<string | undefined> {
  const a = call.args ?? {}
  switch (call.name) {
    case 'list_connections': {
      const rows = d.connections.filter(connection => !key(a.kind) || key(connection.kind) === key(a.kind))
      return rows.map(connection => '- ' + nameOf(connection) + ' [' + connection.id + '] · ' + connection.kind +
        (connection.off ? ' · off' : pausedFeed(connection) ? ' · paused' : '')).join('\n') || 'No matching connections are configured.'
    }
    case 'list_notion_pages': {
      const source = byName(notionConnections(d), a.connection)
      const query = key(a.query)
      const pages = (await api.conn.notionList(source.id)).filter(page => !query || key(page.title).includes(query))
      return nameOf(source) + ' [' + source.id + ']:\n' +
        (pages.slice(0, 50).map(page => '- ' + text(page.title) + ' (' + page.kind + ') [' + page.id + ']').join('\n') || 'No shared pages match.')
    }
    case 'read_notion_page':
      return pagePreview(await loadAssistantNotionPage(a.connection, a.page))
    case 'read_trello_board': {
      const page = Object.values(d.pages).filter(p => !p.deletedAt && p.trelloBoard && (p.id === a.page || key(p.title) === key(a.page)))
      if (page.length !== 1 || !page[0].trelloBoard) return 'Choose a single Deskbase project with a linked Trello board by its title or ID.'
      const board = await api.trello.read(page[0].id, page[0].trelloBoard)
      const query = key(a.query)
      const list = key(a.list)
      return [text(board.name), ...board.lists.filter(column => !list || key(column.name) === list || key(column.id) === list)
        .slice(0, 15).map(column => {
          const cards = board.cards.filter(card => card.list === column.id && (!query || key(card.name).includes(query)))
          return text(column.name) + ' (' + cards.length + ')\n' + cards.slice(0, 20).map(card => '- ' + text(card.name) +
            (card.done ? ' (done)' : '') + (card.due ? ' · due ' + text(card.due) : '')).join('\n')
        })].join('\n\n').slice(0, 14000)
    }
    case 'connections':
    case 'read_connection_item': {
      const kind = key(a.kind)
      const feeds = d.connections.filter(connection => !connection.off && connection.kind !== 'notion' &&
        (!kind || kind === 'all' || connection.kind === kind))
      const exact = call.name === 'read_connection_item'
      const selected = exact || text(a.connection) ? [byName(feeds, a.connection)] : feeds.slice(0, 12)
      const query = key(a.query)
      const result = await Promise.all(selected.map(async connection => {
        const name = nameOf(connection)
        const refresh = (exact || !!text(a.connection)) && a.refresh === true
        let result = useFeeds.getState().results[connection.id]
        if (active(connection) && (refresh || (!result && (exact || !!a.connection)))) result = await loadFeed(connection, refresh)
        if (!result) return name + ': no cached results. Select this connection to load it.'
        const freshness = result.offlineAt ? ' · cached' : result.ok ? '' : ' · unavailable'
        const items = (result.items ?? []).filter(item => (!query || [item.title, item.summary, item.author, item.project].some(field => key(field).includes(query))) &&
          (a.unread !== true || item.unread === true))
        if (exact) {
          const id = text(a.item, 240)
          if (!id) return 'Specify an item ID or exact title from ' + name + '.'
          const matches = items.filter(item => item.id === id || key(item.title) === key(id)).map(item => itemLine(item, true))
          const events = (result.events ?? []).filter(event => event.id === id || key(event.title) === key(id))
            .map(event => '- ' + text(event.title, 260) + ' · ' + text(event.start) +
              (event.time ? ' ' + text(event.time) : '') +
              (event.end ? ' to ' + text(event.end) : '') + (event.endTime ? ' ' + text(event.endTime) : '') +
              (event.location ? ' · ' + text(event.location) : '') + (event.notes ? '\n' + text(plainText(event.notes), 2000) : ''))
          const found = [...matches, ...events]
          return found.length === 1 ? name + freshness + '\n' + found[0] : name + ': choose an item ID from the connection results.'
        }
        const events = (result.events ?? []).filter(event => !query || key(event.title).includes(query)).slice(0, 12)
        const rows = [...items.slice(0, 12).map(item => itemLine(item)), ...events.map(event => '- [' +
          text(event.id, 180) + '] ' + text(event.start) + (event.time ? ' ' + text(event.time) : '') + ' ' + text(event.title) +
          (event.location ? ' · ' + text(event.location) : ''))]
        return name + ' [' + connection.id + ']' + freshness + ':\n' + (rows.join('\n') || (result.ok ? 'No matching items.' : 'Could not refresh this connection.'))
      }))
      const media = useMedia.getState().state
      if (!exact && !a.connection && (!kind || kind === 'all' || kind === 'media') && media.title &&
          (!query || key(media.title).includes(query))) result.push('Now playing: ' + text(media.title) + (media.artist ? ' by ' + text(media.artist) : ''))
      return result.join('\n\n').slice(0, 14000) || 'No matching feeds. Use list_connections to see configured connections.'
    }
    default: return undefined
  }
}
