/**
 * Data schema migrations.
 *
 * Every time the shape of saved data changes, bump CURRENT_SCHEMA and add a
 * migration keyed by the version it upgrades FROM. Migrations must be pure,
 * must never throw away user content, and must tolerate partial data.
 * A backup of the file is written automatically before any migration runs.
 */

import { emojiToIcon, isEmoji } from '../shared/emoji-icons'
import { migratePagePanels } from '../shared/page-panel-sources'
import type { AppData } from '../renderer/src/types'

export const CURRENT_SCHEMA = 76

type Raw = Record<string, any>

const migrations: Record<number, (d: Raw) => Raw> = {
  // 0 -> 1: files written before versioning existed (or empty objects).
  0: (d) => ({ ...d, schema: 1 }),
  // 1 -> 2: assistant chat history (0.2.0).
  1: (d) => ({ ...d, assistant: d.assistant ?? { messages: [] } }),
  // 2 -> 3: game wishlist fields, habit weekly targets, quests, inventory, task goal links (0.3.0).
  2: (d) => {
    const games: Raw = { ...(d.games ?? {}) }
    for (const [k, g] of Object.entries(games)) {
      if (g && typeof g === 'object') games[k] = { price: '', releaseDate: null, ...g }
    }
    const habits: Raw = { ...(d.habits ?? {}) }
    for (const [k, h] of Object.entries(habits)) {
      if (h && typeof h === 'object') habits[k] = { period: 'day', dayNotes: {}, frozen: [], ...h }
    }
    return {
      ...d,
      games,
      habits,
      tasks: Object.fromEntries(Object.entries(d.tasks ?? {}).map(([k, t]: [string, any]) => [k, t && typeof t === 'object' ? { goalId: null, ...t } : t])),
      quests: d.quests ?? { date: '', list: [] },
      inventory: d.inventory ?? { freezes: 0 }
    }
  },
  // 3 -> 4: XP potions, quest reroll, countdowns, game covers and time estimates (0.4.0).
  3: (d) => {
    const games: Raw = { ...(d.games ?? {}) }
    for (const [k, g] of Object.entries(games)) {
      if (g && typeof g === 'object') games[k] = { cover: null, estimate: null, ...g }
    }
    const inv = d.inventory && typeof d.inventory === 'object' ? d.inventory : {}
    return {
      ...d,
      games,
      inventory: { freezes: 0, potions: 0, potionUntil: 0, ...inv },
      countdowns: Array.isArray(d.countdowns) ? d.countdowns : []
    }
  },
  // 4 -> 5: the game layer and game library were removed (0.5.0). Their data moves to `legacy`
  // untouched; pages of removed types become plain pages in the trash. Adds values and rules.
  4: (d) => {
    const legacy: Raw = { ...(d.legacy && typeof d.legacy === 'object' ? d.legacy : {}) }
    for (const k of ['games', 'xpLog', 'quests', 'inventory', 'rewards']) if (d[k] !== undefined) legacy[k] = d[k]
    const p: Raw = d.profile && typeof d.profile === 'object' ? d.profile : {}
    legacy.profile = { xp: p.xp, gold: p.gold, stats: p.stats, achievements: p.achievements, title: p.title }
    const now = Date.now()
    const pages: Raw = { ...(d.pages ?? {}) }
    for (const [k, pg] of Object.entries(pages)) {
      if (pg && typeof pg === 'object' && ['games', 'character', 'rewards'].includes(pg.type)) {
        pages[k] = { ...pg, type: 'doc', legacyType: pg.type, deletedAt: pg.deletedAt ?? now }
      }
    }
    const { games, xpLog, quests, inventory, rewards, ...rest } = d
    void games; void xpLog; void quests; void inventory; void rewards
    return {
      ...rest,
      pages,
      legacy,
      profile: { name: typeof p.name === 'string' ? p.name : '', avatar: typeof p.avatar === 'string' ? p.avatar : '' },
      values: d.values && typeof d.values === 'object' ? d.values : {},
      rules: Array.isArray(d.rules) ? d.rules : []
    }
  },
  // 5 -> 6: emoji icons become line icons (originals kept in legacy.emoji), the single
  // desktop dashboard becomes the first free-floating desktop widget, appearance settings (0.6.0).
  5: (d) => {
    const legacy: Raw = { ...(d.legacy && typeof d.legacy === 'object' ? d.legacy : {}) }
    const emoji: Raw = { ...(legacy.emoji && typeof legacy.emoji === 'object' ? legacy.emoji : {}) }
    const conv = (kind: string, id: string, icon: unknown, fallback: string): string => {
      if (typeof icon !== 'string' || !icon) return ''
      if (!isEmoji(icon)) return icon
      emoji[`${kind}:${id}`] = icon
      return emojiToIcon(icon, fallback)
    }
    const mapItems = (key: string, fallback: string): Raw => {
      const src: Raw = d[key] && typeof d[key] === 'object' ? d[key] : {}
      const out: Raw = {}
      for (const [k, v] of Object.entries(src)) out[k] = v && typeof v === 'object' ? { ...v, icon: conv(key, k, v.icon, fallback) || fallback } : v
      return out
    }
    const pages: Raw = {}
    for (const [k, p] of Object.entries((d.pages ?? {}) as Raw)) pages[k] = p && typeof p === 'object' ? { ...p, icon: conv('pages', k, p.icon, 'file-text') } : p
    const settings: Raw = { ...(d.settings && typeof d.settings === 'object' ? d.settings : {}) }
    const old: Raw = settings.widget && typeof settings.widget === 'object' ? settings.widget : {}
    delete settings.widget
    const widgets: Raw[] = []
    if (old.pageId && pages[old.pageId]) {
      widgets.push({
        id: 'dash-' + String(old.pageId),
        type: 'dashboard',
        config: { pageId: old.pageId, displayId: old.displayId ?? null },
        x: 0, y: 0, w: 0, h: 0,
        style: { material: old.background === 'acrylic' ? 'acrylic' : 'clear', opacity: typeof old.opacity === 'number' ? old.opacity : 100, header: false, padding: 12 },
        layer: old.layer === 'top' ? 'top' : 'desktop',
        hidden: !old.enabled,
        createdAt: Date.now()
      })
    }
    legacy.emoji = emoji
    const profile: Raw = d.profile && typeof d.profile === 'object' ? d.profile : {}
    const { profile: _drop, ...rest } = d
    void _drop
    return {
      ...rest,
      pages,
      habits: mapItems('habits', 'circle-check'),
      goals: mapItems('goals', 'target'),
      metrics: mapItems('metrics', 'activity'),
      values: mapItems('values', 'gem'),
      countdowns: Array.isArray(d.countdowns) ? d.countdowns.map((c: Raw, i: number) => (c && typeof c === 'object' ? { ...c, icon: conv('countdowns', String(c.id ?? i), c.icon, 'calendar') || 'calendar' } : c)) : [],
      settings,
      desktop: { enabled: true, snap: true, grid: 8, spaces: [{ id: 'main', name: 'Main', icon: 'monitor' }], active: 'main', widgets: widgets.map((w) => ({ ...w, space: 'main' })) },
      legacy: { ...legacy, profile: { ...(legacy.profile ?? {}), name: profile.name, avatar: profile.avatar } }
    }
  },
  // 6 -> 7: one surface (glass, blur, frosted, solid) for the whole app. The shared panel style
  // follows it ('auto') instead of always blurring, with the clearer 0.5 glass values (0.7.0).
  6: (d) => {
    const desktop: Raw = d.desktop && typeof d.desktop === 'object' ? { ...d.desktop } : {}
    const style: Raw = desktop.style && typeof desktop.style === 'object' ? { ...desktop.style } : {}
    if (style.material === undefined || style.material === 'blur') style.material = 'auto'
    if (style.opacity === undefined || style.opacity === 42) style.opacity = 50
    if (style.border === undefined || style.border === 40) style.border = 60
    return { ...d, desktop: { ...desktop, style } }
  },
  // 7 -> 8: panels always live on the desktop layer, and a whole dashboard on the desktop (one
  // window covering the screen) becomes one panel per card, at the same spot (0.8.0).
  7: (d) => {
    const desktop: Raw = d.desktop && typeof d.desktop === 'object' ? { ...d.desktop } : {}
    const pages: Raw = d.pages && typeof d.pages === 'object' ? d.pages : {}
    const out: Raw[] = []
    for (const w of (Array.isArray(desktop.widgets) ? desktop.widgets : []) as Raw[]) {
      if (!w || typeof w !== 'object') continue
      const page = w.type === 'dashboard' ? pages[w.config?.pageId] : null
      if (page && Array.isArray(page.widgets) && page.widgets.length) {
        const full = !(Number(w.w) > 0 && Number(w.h) > 0)
        const ox = full ? 24 : Number(w.x) || 0
        const oy = full ? 24 : Number(w.y) || 0
        const cols = Number(page.view?.cols) || 12
        const colW = full ? 1600 / cols : Math.max(40, Number(w.w) / cols)
        const rowH = Number(page.view?.rowH) || 76
        for (const c of page.widgets as Raw[]) {
          if (!c || typeof c !== 'object' || c.type === 'dashboard') continue
          out.push({
            id: String(w.id) + '-' + String(c.id), type: c.type, config: { ...(c.config ?? {}) }, ...(typeof c.title === 'string' ? { title: c.title } : {}),
            x: Math.round(ox + (Number(c.x) || 0) * colW), y: Math.round(oy + (Number(c.y) || 0) * rowH),
            w: Math.max(120, Math.round((Number(c.w) || 3) * colW - 12)), h: Math.max(64, Math.round((Number(c.h) || 2) * rowH - 12)),
            style: { ...(c.style ?? {}) }, layer: 'desktop', locked: false, hidden: Boolean(w.hidden), space: w.space, createdAt: Date.now()
          })
        }
        continue
      }
      out.push({ ...w, layer: 'desktop' })
    }
    return { ...d, desktop: { ...desktop, widgets: out } }
  }
}

// 8 → 9: desktop panels get their own border width, border color and title style.
migrations[8] = (d) => {
  const desktop = d.desktop && typeof d.desktop === 'object' ? d.desktop : null
  if (!desktop) return d
  const style = desktop.style && typeof desktop.style === 'object' ? desktop.style : {}
  return { ...d, desktop: { ...desktop, style: { borderWidth: 1, borderColor: '', titleStyle: 'caps', ...style } } }
}

// 9 → 10: new block kinds (columns, bookmarks, images, embeds, equations, buttons, links,
// synced blocks). Existing blocks only need a text string, which older data may lack.
migrations[9] = (d) => {
  const pages = d.pages && typeof d.pages === 'object' ? d.pages : null
  if (!pages) return d
  const out: Raw = {}
  for (const [id, p] of Object.entries<Raw>(pages)) {
    out[id] = p && Array.isArray(p.blocks)
      ? { ...p, blocks: p.blocks.filter((b: Raw) => b && typeof b === 'object').map((b: Raw) => ({ ...b, text: typeof b.text === 'string' ? b.text : '' })) }
      : p
  }
  return { ...d, pages: out }
}

// 10 → 11: text tone and soft letter edges in the look; blocks may have a background color.
// Everything new is optional and filled in on load, so the data itself stays as it is.
migrations[10] = (d) => d

// 11 → 12: tabs blocks (each tab holds its own blocks), callout icons, page covers and full width,
// and new panel kinds, all optional and filled in on load. Panels used to be ordinary windows, and
// closing one from the taskbar hid it; when every panel ended up hidden that way, they come back.
migrations[11] = (d) => {
  const desktop = d.desktop && typeof d.desktop === 'object' ? d.desktop : null
  const widgets: Raw[] = Array.isArray(desktop?.widgets) ? desktop!.widgets : []
  if (!widgets.length || !widgets.every((w) => w && w.hidden)) return d
  return { ...d, desktop: { ...desktop, widgets: widgets.map((w) => ({ ...w, hidden: false })) } }
}

// 12 → 13: database relations, rollups and formulas, timeline and chart views, templates (pages and
// rows marked as templates), and how much Blur and Frosted panels blur. All optional; nothing to change.
migrations[12] = (d) => d

// 13 → 14: the assistant keeps several chats instead of one list of messages, and has its own
// settings (instructions, presets, access, length). The old messages become the first chat.
migrations[13] = (d) => {
  const a = d.assistant && typeof d.assistant === 'object' ? d.assistant : {}
  if (Array.isArray(a.chats)) return d
  const messages: Raw[] = Array.isArray(a.messages) ? a.messages.filter((m: Raw) => m && typeof m.content === 'string') : []
  const first = messages.find((m) => m.role === 'user')
  const id = 'c' + Date.now().toString(36)
  const chats = messages.length ? [{ id, title: first ? String(first.content).slice(0, 48) : 'Chat', createdAt: Number(messages[0].at) || Date.now(), updatedAt: Number(messages[messages.length - 1].at) || Date.now(), messages }] : []
  return { ...d, assistant: { chats, active: chats.length ? id : null } }
}

// 14 → 15: connections (calendar feeds, news feeds, GitHub, the Notion API). Starts empty.
migrations[14] = (d) => ({ ...d, connections: Array.isArray(d.connections) ? d.connections : [] })

// 15 → 16: mail (IMAP) and Todoist connections; a mail connection keeps its account. Nothing to change.
migrations[15] = (d) => d

// 16 -> 17: optional task and habit schedules, relative reminders and calendar preferences. Existing presets remain valid.
migrations[16] = (d) => d

// 17 -> 18: project pages can carry a Trello board short link.
migrations[17] = (d) => d


// 18 -> 19: inline tool blocks reference a page using the existing ref field.
migrations[18] = (d) => d

// 19 -> 20: workspace colors and additional connection and panel kinds are optional.
migrations[19] = d => d

// 20 -> 21: optional appearance colors, wishlist pages and additional panel/button actions.
migrations[20] = d => d

// Named tracker sources and optional page tools are initialized by the renderer.
migrations[21] = d => d
// Existing calendars retain their combined view and existing list entries retain their progress.
migrations[22] = d => d
// Document snippets and section widths are optional.
migrations[23] = d => d
// Optional workspace landing pages, quiet hours and arrangements.
migrations[24] = d => d
// Task occurrence overrides and repeat exceptions are optional.
migrations[25] = d => d
// Wishlist and collection metadata extend existing item records.
migrations[26] = d => d
// Study schedules, sessions and diagram masks extend existing decks.
migrations[27] = d => d
// Household pages keep recipes, meals, pantry and grocery receipts together.
migrations[28] = d => d
// Money and outings tools use optional local page records.
migrations[29] = d => d
// Named offline media queues retain locally saved watch progress.
migrations[30] = d => d
// Home profiles and routine action metadata extend existing pages and buttons.
migrations[31] = d => d
// Schema 33 adds optional inline connection references. Older blocks are already valid.
migrations[32] = d => d
// Page panels and connection view options are optional and coexist with linked widget blocks.
migrations[33] = d => d
// Theme picker metadata and workspace switch rules are optional. Legacy daily
// schedules continue to work until they are edited.
migrations[34] = d => d
migrations[35] = d => {
  const pages = d.pages ?? {}
  for (const owner of Object.values(pages) as any[]) {
    if (owner.type !== 'doc') continue
    const pending = [...(Array.isArray(owner.blocks) ? owner.blocks : [])]
    while (pending.length) {
      const block = pending.pop()
      if (!block || typeof block !== 'object') continue
      if (Array.isArray(block.cols)) {
        for (const column of block.cols) if (Array.isArray(column)) pending.push(...column)
      }
      if (block.type !== 'tool' && block.type !== 'database') continue
      const source = Object.hasOwn(pages, block.ref) ? pages[block.ref] : undefined
      if (source && source.parentId === owner.id && !source.source && !source.rowOf && !source.template) source.inlineTool = true
    }
  }
  return d
}

// Control styling, dashboard spacing and linked desktop panels use optional settings.
migrations[36] = d => d

// The desktop mode panel uses the existing panel records. Existing positions and saved page modes are preserved.
migrations[37] = d => d

// Desktop libraries use new panel types and optional local configuration.
migrations[38] = d => d

// The page owns panel content. Existing desktop placements and workflow values are retained.
migrations[39] = d => {
  if (!d.pages || typeof d.pages !== 'object') d.pages = {}
  if (!Array.isArray(d.rootOrder)) d.rootOrder=Object.keys(d.pages)
  migratePagePanels(d as AppData)
  return d
}

// Workflow runs, habit reminders and time tools extend existing records with optional settings.
migrations[40] = d => d

// Measured goals, recurring countdowns, streak settings and optional fasting history.
migrations[41] = d => d

// Desktop brightness panels save their selected displays and appearance in panel config.
migrations[42] = d => d

// System controls and expanded mood boards use optional panel and block settings.
migrations[43] = d => d

// The renderer upgrades legacy board blocks and retains card ids, positions, and images.
migrations[44] = d => d

// Panel modes and linked checklist tasks use optional fields on existing records.
migrations[45] = d => d

// The desktop grid is an optional edit aid. Existing coordinates and snap settings are preserved.
migrations[46] = d => d

// All existing desktop layouts belong to the first app workspace.
migrations[47] = d => {
  if (!d.desktop || typeof d.desktop !== 'object' || Array.isArray(d.desktop)) return d
  const desktop = d.desktop
  desktop.workspaces = [{ id: 'main', name: 'Main', icon: 'layout', lastDesktop: desktop.active }]
  if (Array.isArray(desktop.spaces)) {
    desktop.spaces = desktop.spaces.map((space: any) => space && typeof space === 'object' ? { ...space, workspaceId: 'main' } : space)
  }
  return d
}

// The Windows grid has its own visibility mode and can share an offset with snapping.
migrations[48] = d => d

// Default currency, page and block tags, and optional project tools keep their defaults on read.
migrations[49] = d => d

// Block picker pins and image options have the same defaults as existing pages.
migrations[50] = d => d

// Picker tag settings are optional. Older page and block tags remain available as picker labels.
migrations[51] = d => d

// Optional block placement keeps the alignment and width of existing images as defaults.
migrations[52] = d => d

// Page headers use optional visibility preferences. Existing artwork and properties are retained.
migrations[53] = d => d

// Custom sidebar headings are optional. Existing root pages stay under Pages.
migrations[54] = d => d

// Desktop media preferences and database views are optional for existing records.
migrations[55] = d => d

// Startup follows the last opened page. Sidebar heading visibility defaults to shown.
migrations[56] = d => {
  if (d.settings && typeof d.settings === 'object') delete d.settings.startPage
  return d
}

// App workspace icon backgrounds are optional. Existing workspaces use the neutral default.
migrations[57] = d => d

// Panel layouts and stack switcher preferences are optional and keep the old defaults.
migrations[58] = d => d

// Existing contents blocks become the page outline.
migrations[59] = d => {
  for (const page of Object.values(d.pages ?? {}) as Raw[]) {
    if (!page || !Array.isArray(page.blocks)) continue
    let outline = false
    const strip = (blocks: Raw[]): Raw[] => blocks.filter(block => {
      if (!block || typeof block !== 'object') return true
      if (block.type === 'toc') { outline = true; return false }
      if (Array.isArray(block.cols)) block.cols = block.cols.map((group: unknown) => Array.isArray(group) ? strip(group) : group)
      return true
    })
    page.blocks = strip(page.blocks)
    if (outline && page.view?.outline === undefined) page.view = { ...page.view, outline: true }
  }
  return d
}

// New panel layout and desktop-view preferences are optional for existing panels.
migrations[60] = d => d

// Corner shape and efficient rendering are optional. Existing styles keep their defaults.
migrations[61] = d => d

// Named list views are optional. Normalization keeps previous lists on their existing view.
migrations[62] = d => d

// Brightness panels keep Automatic unless a method was explicitly selected.
migrations[63] = d => d

// Titled sections are a new block type. Existing blocks keep their structure.
migrations[64] = d => d

// Square interface preferences default to off for both surfaces.
migrations[65] = d => d
// Motion preferences use defaults when absent. Panel options are read on demand.
migrations[66] = d => d
// Optional panel appearance, interaction and notification settings.
// Desktop finish and pointer actions are optional. Leave existing placements unchanged.
migrations[67] = d => d
// Panel-specific appearance settings are opt-in.
migrations[68] = d => d
// Optional desktop shadows and wallpaper filters.
migrations[69] = d => d
// Breadcrumb blocks and typed media embeds use the existing block records.
migrations[70] = d => d

// Move a copy of each saved desktop look into its own library, and freeze inherited app defaults.
migrations[71] = d => {
  const desktop = d.desktop ??= {}
  const settings = d.settings ?? {}
  const style = desktop.style ??= {}
  if (!style.theme || style.theme === 'auto') style.theme = settings.theme === 'light' ? 'light' : 'dark'
  if (!style.accent) style.accent = typeof settings.accent === 'string' && settings.accent.startsWith('#') ? settings.accent : '#0a84ff'
  const look = settings.look ?? {}
  if (!style.material || style.material === 'auto') {
    const surface = look.panelSurface && look.panelSurface !== 'same' ? look.panelSurface : look.surface
    style.material = surface === 'solid' ? 'tint' : surface === 'clear' ? 'blur' : 'acrylic'
  }
  if (!Array.isArray(desktop.themes)) desktop.themes = Array.isArray(settings.savedThemes)
    ? settings.savedThemes.filter((item: any) => item?.panels && typeof item.name === 'string')
      .map((item: any) => ({ name:item.name, style:{...style,...item.panels} }))
    : []
  return d
}

// Screen Time periods and the optional software boost keep existing panel defaults.
migrations[72] = d => d

// New panel and appearance options are optional on existing workspaces.
migrations[73] = d => d

// System readings are optional. Panels without them use their saved hardware selections.
migrations[74] = d => d

// Older entries may lack timestamps and the new list and notification preferences.
migrations[75] = d => d

export function migrate(input: Raw): { data: Raw; from: number; changed: boolean } {
  let data: Raw = input && typeof input === 'object' ? input : {}
  const from = typeof data.schema === 'number' ? data.schema : 0
  let v = from
  while (v < CURRENT_SCHEMA) {
    const step = migrations[v]
    if (!step) throw new Error(`No migration from schema ${v}`)
    data = step(data)
    v += 1
    data.schema = v
  }
  return { data, from, changed: from !== v }
}
