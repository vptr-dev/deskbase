import { useSourceChoice } from '../components/PanelSourceChoice'
import { connectionGroup } from '../lib/pickerConnections'
import { desktopAvailability, missingPanelHint } from '../lib/panelAvailability'
import { initialConfig } from './DashboardPage'
import { insertPanelCategory } from '../components/NamedSources'
import { linkedPanel } from '../lib/widgetSources'
import { askAboutBlocks, BLOCK_SKILLS } from '../lib/assistant'
import { RenameSource } from '../components/RenameSource'
import { CatalogBrowser, type CatalogEntry } from '../components/CatalogBrowser'
import { isDesktop } from '../lib/api'
import { showPageOnDesktop } from '../lib/desktop'
import { openPanelLinks } from '../components/PanelLinks'
import { isMoodBoard } from '../../../shared/mood-board'
import { pagePanel } from '../../../shared/page-panel-sources'
import { WORKFLOW_BLOCKS, isWorkflowType, workflowFields, type WorkflowType } from '../lib/workflowBlocks'
import { InlinePanel, inlineWidgetChoices } from '../components/InlinePanel'
import { InlineConnection } from '../components/InlineConnection'
import { confirmAction } from '../lib/confirmation'
import { creativeBlock } from '../lib/creativeProjects'
import { pageCatalog } from '../lib/pageCatalog'
import { availablePageTitle } from '../lib/pageNames'
import { CreativeStudio } from '../components/CreativeStudio'
import { DocumentTools, type EditorRequest } from '../components/DocumentTools'
import { splitAtHeading } from '../lib/documentTools'
import { makeChecklistTask, openChecklistTask } from '../lib/checklistTasks'
import { EmbeddedWidget } from '../components/EmbeddedWidget'
import { blockTextColor } from '../lib/look'
import { blockAlignment, blockWidth, panelBlock } from '../lib/blockLayout'
import { blockDropAt, placeBeside } from '../lib/columnLayout'
import { ResizableColumns } from '../components/ResizableColumns'
import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { act, batchButtonEdits, getData, openPage, openView, toast, updatePage, useApp, useData } from '../store'
import { blocksToText, clearSelection, useSelection, type ColumnRef } from '../lib/selection'
import type { Block, BlockType, Page, PageType, ViewType, WidgetType } from '../types'
import { uid } from '../lib/util'
import { databaseStarters, newDatabase, newPage, typeInfo, type DatabaseStarter } from '../lib/defaults'
import { openFromClick } from '../lib/tabs'
import { blockRefs as refs, blockTextInput, focusBlock } from '../lib/links'
import { AutoText, Button, Checkbox, OptionalColor, IconPickerButton, Menu, MenuButton, Modal, Popover, useDropHighlight, type MenuItem } from '../components/ui'
import { Glyph, Icon } from '../components/Icon'
import { ToolBody } from './ToolBody'
import { DatabaseView } from './DatabasePage'
import { VIEW_TYPES } from '../lib/db'
import {
  BlockLayoutFields, BookmarkBlock, BreadcrumbBlock, ButtonBlock, EmbedBlock, EquationBlock, ImageBlock, InlineText, LinkBlock, PagePicker, SyncedBlock, TocBlock, UrlInput,
  blockLink, findBlock, imageFromFile, mentionOptions, parseBlockLink, type MentionState
} from '../components/Blocks'

type SectionStarter = 'p' | 'todo' | 'table' | 'meeting'
interface SlashItem { type: BlockType; label: string; icon: string; hint: string; cols?: number; sectionStart?: SectionStarter; tool?: PageType; creative?: string; category?: string; keywords?: string; panel?: WidgetType; panelConfig?: Record<string, any>; databaseStarter?: DatabaseStarter; databaseView?: ViewType; tagKey?: string; initial?: Partial<Block>; choices?: SlashItem[] }
const blockGroups: Partial<Record<BlockType, string>> = {
  bullet: 'Lists', number: 'Lists', todo: 'Lists', toggle: 'Lists',
  divider: 'Page layout', columns: 'Page layout', tabs: 'Page layout', section: 'Page layout',
  link: 'Links and media', bookmark: 'Links and media', embed: 'Links and media', image: 'Links and media',
  code: 'Data and actions', equation: 'Data and actions', table: 'Data and actions', button: 'Data and actions', panel: 'Data and actions'
}
const blockCategory = (item: SlashItem): string => item.category ?? blockGroups[item.type] ?? 'Writing'

function groupedBlockItems(items: SlashItem[], choose: (item: SlashItem) => void): MenuItem[] {
  const categories = [...new Set(items.map(blockCategory))]
  return categories.flatMap(category => [
    {label:category, heading:true},
    ...items.filter(item => blockCategory(item) === category)
      .map(item => ({label:item.label,icon:item.icon,hint:item.hint,onClick:() => choose(item)}))
  ])
}

const SECTION_STARTERS: SlashItem[] = [
  { type:'section', label:'Blank section', icon:'rows', hint:'Group blocks under a title' },
  { type:'section', label:'Text section', icon:'type', hint:'Start with a paragraph', sectionStart:'p' },
  { type:'section', label:'Checklist section', icon:'listChecks', hint:'Start with a to-do item', sectionStart:'todo' },
  { type:'section', label:'Meeting notes', icon:'calendar', hint:'Agenda, notes, decisions and follow-up', sectionStart:'meeting' },
  { type:'section', label:'Table section', icon:'table', hint:'Start with a table', sectionStart:'table' }
]

const DOCUMENT_BLOCKS: SlashItem[] = [
  { type: 'p', label: 'Text', icon: 'type', hint: '' },
  { type:'h1', label:'Heading', icon:'heading1', hint:'Plain or collapsible', choices:[
    { type:'h1', label:'Heading 1', icon:'heading1', hint:'#' },
    { type:'h2', label:'Heading 2', icon:'heading2', hint:'##' },
    { type:'h3', label:'Heading 3', icon:'heading3', hint:'###' },
    { type:'toggle-h1', label:'Toggle heading 1', icon:'heading1', hint:'>#', keywords:'collapsible heading' },
    { type:'toggle-h2', label:'Toggle heading 2', icon:'heading2', hint:'>##', keywords:'collapsible heading' },
    { type:'toggle-h3', label:'Toggle heading 3', icon:'heading3', hint:'>###', keywords:'collapsible heading' }
  ] },
  { type:'bullet', label:'Bulleted list', icon:'list', hint:'Unordered items' },
  { type:'number', label:'Numbered list', icon:'list-ordered', hint:'Ordered steps' },
  { type:'todo', label:'To-do checklist', icon:'square-check-big', hint:'Check off items' },
  { type:'toggle', label:'Toggle', icon:'list-collapse', hint:'>>' },
  { type: 'quote', label: 'Quote', icon: 'quote', hint: '"' },
  { type: 'callout', label: 'Callout', icon: 'lightbulb', hint: '!' },
  { type: 'code', label: 'Code', icon: 'code', hint: '```' },
  { type: 'divider', label: 'Divider', icon: 'minus', hint: '---' },
  { type:'section', label:'Section', icon:'rows', hint:'A titled group of blocks', choices:SECTION_STARTERS },
  { type: 'table', label: 'Table', icon: 'table', hint: '' },
  { type:'tabs', label:'Tabs', icon:'tabs', hint:'Group blocks into switchable sections' },
  { type:'columns', label:'Layout', icon:'columns', hint:'Columns', choices:[
    ...[2,3,4,5,6,8,12].map(cols=>({type:'columns' as const,label:cols+' columns',icon:'columns',hint:'',cols}))
  ] },
  { type:'breadcrumb', label:'Breadcrumb', icon:'folder', hint:'Show the parent page path', category:'Page structure' },
  { type:'toc', label:'Table of contents', icon:'list', hint:'Jump to headings on this page', category:'Page structure' },
  { type:'synced', label:'Synced block', icon:'refresh', hint:'Link to an original block', category:'Page structure' },
  { type: 'link', label: 'Link to page', icon: 'pageLink', hint: '' },
  { type:'bookmark', label:'Web content', icon:'bookmark', hint:'Bookmark or embed', choices:[
    {type:'bookmark',label:'Bookmark',icon:'bookmark',hint:''},{type:'embed',label:'Embed',icon:'embed',hint:''}
  ] },
  { type: 'image', label: 'Image', icon: 'image', hint: '' },
  { type:'embed', label:'Media and files', icon:'file-text', hint:'Paste a link to a file or recording', choices:[
    {type:'embed',label:'Video',icon:'video',hint:'Video URL',initial:{style:'video'}},
    {type:'embed',label:'Audio',icon:'volume-2',hint:'Audio URL',initial:{style:'audio'}},
    {type:'embed',label:'PDF',icon:'file-text',hint:'PDF URL',initial:{style:'pdf'}},
    {type:'embed',label:'File',icon:'paperclip',hint:'File URL',initial:{style:'file'}}
  ]},
  { type: 'equation', label: 'Equation', icon: 'sigma', hint: '$$' },
  { type: 'date', label: 'Date', icon: 'calendar', hint: 'Pick a date', category: 'Data and actions' },
  { type: 'divider', label: 'Spacer', icon: 'move-vertical', hint: 'Leave blank space between blocks', initial: { style: 'space' } },
  { type: 'callout', label: 'Warning', icon: 'triangle-alert', hint: 'Highlight a warning', initial: { icon: 'triangle-alert', bg: 'orange' } },
  { type: 'panel', panel: 'value', label: 'Tracked value', icon: 'gem', hint: 'Display a live workspace number' },
  { type: 'button', label: 'Button', icon: 'pointer', hint: '' }
]

const PANEL_BLOCKS: SlashItem[] = [
  { type: 'tool', tool: 'database', label: 'Database', icon: 'database', hint: 'Choose a view and start with editable fields', category: 'Data and sources', tagKey: 'page-type:database',
    choices: VIEW_TYPES.map(view => ({ type:'tool', tool:'database', databaseView:view.type, label:view.name, icon:view.icon, hint:'Create a database with this view' })) },
  ...pageCatalog.flatMap<SlashItem>(item => {
    if (item.creative) return [{ type: item.name === 'Mood board' ? 'mood-board' : 'studio', creative: item.name,
      label: item.name, icon: item.icon, hint: item.desc, category: item.group==='Creative'?'Creativity':item.group, keywords: item.keywords, tagKey: item.tagKey }]
    if (item.type === 'doc') return []
    return [{ type: 'tool', tool: item.type, label: item.name,
      icon: item.icon, hint: item.desc, category: item.group, keywords: item.keywords, tagKey: item.tagKey }]
  }),
  { type: 'panel', panel: 'custom-tracker', label: 'Custom tracker', icon: 'activity', hint: 'Build a workflow from your own fields', category: 'Workflow presets', keywords: 'workflow', tagKey: 'panel-type:custom-tracker' },
  { type: 'database', label: 'Existing database', icon: 'database', hint: 'Show a database you already use', category: 'Data and sources' },
  { type: 'widget', label: 'Linked view', icon: 'layout', hint: 'Show a named panel from another page', category: 'Data and sources', keywords: 'source embed widget' },
  { type: 'tool', label: 'Existing tool', icon: 'pageLink', hint: 'Use a live copy of a planner, list or other tool', category: 'Data and sources', keywords: 'embed link source' },
  ...databaseStarters.map<SlashItem>(preset => ({
    type: 'tool', tool: 'database', databaseStarter: preset.id, label: preset.name, icon: preset.icon,
    hint: preset.description, category: 'Database presets', tagKey: 'page-preset:database-' + preset.id
  })),
  { type: 'panel', label: 'Workflow templates', icon: 'workflow', hint: 'Ready-made forms with editable fields', category: 'Workflow presets',
    choices: Object.entries(WORKFLOW_BLOCKS).filter(([type]) => type !== 'custom-tracker').map(([type, block]) => ({
      type: 'panel', panel: type as WorkflowType, label: block.name, icon: block.icon,
      hint: block.description, category: block.group, keywords: block.description.toLowerCase(), tagKey: 'panel-type:' + type
    })) },
  { type: 'connection', label: 'Connection', icon: 'plug', hint: 'Live feed', category: 'Connections', keywords: 'calendar rss github mail trello slack youtube account', tagKey: 'page-type:connection' }
]

function inlinePanelBlocks(): SlashItem[] {
  return inlineWidgetChoices().filter(({ type }) => type !== 'custom-tracker').map(panel => {
    const starter = pageCatalog.find(item => !item.creative && item.type === panel.type)
    return {
      type: 'panel', panel: panel.type, label: panel.name,
      icon: panel.icon, hint: panel.desc,
      category: insertPanelCategory(panel),
      tagKey: starter?.tagKey ?? 'panel-type:' + panel.type,
      panelConfig: panel.config
    }
  })
}


// Keep creation and live views together, including in the empty-block chooser.
export function documentPanelCatalog(): SlashItem[] {
  const catalog = [...PANEL_BLOCKS]
  const key = (name: string) => name.toLowerCase().replace(/\bpanels?\b|[^a-z0-9]/g, '')
  for (const view of inlinePanelBlocks()) {
    const index = catalog.findIndex(item => key(item.label) === key(view.label))
    if (index < 0) { catalog.push(view); continue }
    const starter = catalog[index]
    const liveLabel = view.panel === 'mood-board' ? 'Link existing board'
      : view.panel === 'calendar' ? 'Compact calendar' : 'Live view'
    catalog[index] = {
      ...view, hint: view.panel === 'mood-board' ? 'Create a board or link an existing one' : 'Create new or add a ' + liveLabel.toLowerCase(),
      choices: [
        ...(starter.choices?.map(item => ({ ...item, category: view.label })) ?? [{ ...starter, category: view.label, label: 'Create new' }]),
        { ...view, category: view.label, label: liveLabel }
      ]
    }
  }
  return catalog
}

function blockMatches(item: SlashItem, query: string): boolean {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const searchable = (block: SlashItem): string => [block.label, block.label.replace(/\s/g, ''), block.type, block.hint, block.keywords, block.category].join(' ').toLowerCase()
  const text = searchable(item)
  return terms.every(term => text.includes(term)) || !!item.choices?.some(choice =>
    terms.every(term => `${text} ${searchable(choice)}`.includes(term)))
}

function exactBlockChoice(item: SlashItem, query: string): SlashItem | undefined {
  const term = query.trim().toLowerCase()
  if (term) return item.choices?.find(choice => [choice.label.toLowerCase(), choice.type==='section' ? undefined : choice.type, choice.hint].includes(term))
}

function BlockLibrary({ catalog, panelsOnly, close, choose, templates }: {
  catalog: SlashItem[]; panelsOnly?: boolean; close: () => void; choose: (item: SlashItem, query: string, config?:Record<string,unknown>) => void; templates?: () => void
}): JSX.Element {
  const sourceChoice=useSourceChoice()
  const [section, setSection] = useState('Panels')
  const data = useData(d => d)
  const eligible = useMemo(() => panelsOnly ? desktopAvailability(data) : undefined, [data, panelsOnly])
  const pins = useData(d => d.settings.blockPins)
  const [family, setFamily] = useState<SlashItem | null>(null)
  const keyOf = (item: SlashItem) =>
    [item.type, item.initial && item.label, item.tool, item.panel, item.creative, item.cols, item.databaseStarter, item.databaseView, item.sectionStart].filter(Boolean).join(':')
  const entry = (item: SlashItem, group = blockCategory(item)): CatalogEntry => {
    const key = keyOf(item)
    const id = item.choices ? `family:${key}` : key
    const aliases = item.panel && item.choices ? [id, ...item.choices.map(keyOf), ...(item.panel === 'database' ? ['tool:database'] : [])] : [id]
    const pinned = panelsOnly && aliases.some(alias => pins?.includes(alias))
    const hasDatabaseViews = item.choices?.some(choice => choice.databaseView)
    const missingSource = item.panel && eligible && !eligible(item.panel)
    return {
      tags: item.databaseStarter || (item.panel && isWorkflowType(item.panel)) || item.label==='Workflow templates' ? ['Workflow'] : undefined,
      id, label: item.label, icon: item.icon, group, description: hasDatabaseViews ? 'Choose a view for a new database' :
        missingSource ? item.choices?.[0].hint ?? (item.category === 'Connections' ? 'Set up connection' : item.hint) : item.hint || undefined,
      tagKey: panelsOnly ? item.tagKey : undefined,
      matchesQuery: query => blockMatches(item, query),
      choose: query => {
        if (missingSource) {
          if (item.category === 'Connections') { close(); openView('@connections'); return }
          if (item.choices && !hasDatabaseViews) { choose(item.choices[0], query); return }
        }
        const exact = exactBlockChoice(item, query)
        if (item.choices && !exact) setFamily(item)
        else {
          const selected = exact ?? item
          if (selected.panel && panelsOnly) sourceChoice.request(selected.panel,config=>choose(selected,query,config))
          else choose(selected,query)
        }
      }, pinned,
      togglePin: panelsOnly && !family?.panel ? () => act(d => {
        const current = d.settings.blockPins ?? []
        d.settings.blockPins = current.some(key => aliases.includes(key)) ? current.filter(key => !aliases.includes(key)) : [...current, id]
      }, { history: false }) : undefined
    }
  }
  const split = panelsOnly && catalog.some(item => item.category === 'Connections')
  const tabFor = (item: SlashItem) => item.category === 'Connections' ? 'Connections'
    : item.type === 'tool' && item.tool && item.tool !== 'database' && !item.databaseStarter ? 'Tools' : 'Panels'
  const current = split ? catalog.filter(item => tabFor(item) === section && (
    !item.panel || item.choices || item.category === 'Connections' || isWorkflowType(item.panel) || eligible?.(item.panel)
  )) : catalog
  const entries = family?.choices ? family.choices.map(item => entry(item, item.category ?? family.label))
    : current.map(item => entry(item, item.category === 'Connections' ? item.panel && eligible ? connectionGroup(item.panel, eligible) : 'Manage connections' : blockCategory(item)))
  if (split && !family && section === 'Connections') {
    const order = ['Connected', 'Not connected', 'Manage connections']
    entries.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group))
  }
  const pinned = !panelsOnly || family ? [] : [...entries, ...current.flatMap(item => item.panel ? [] : item.choices ?? []).map(item => entry(item))]
    .filter(item => item.pinned).map(item => ({ ...item, id: 'pin:' + item.id, group: 'Pinned' }))
  const items = [...pinned, ...entries.filter(item => family || !item.pinned)]
  const groups = [...new Set([...(panelsOnly ? ['Pinned'] : []), ...items.map(item => item.group)])]
  return <Modal title={panelsOnly ? 'Insert a panel' : 'Insert a block'} width={820} className="creation-dialog" onClose={close}>
    {sourceChoice.dialog}
    {split && !family && <div className="picker-tabs">{['Panels','Tools','Connections'].map(name =>
      <button key={name} aria-pressed={section===name} onClick={()=>setSection(name)}>{name}</button>)}</div>}
    {family && <div className="block-picker-path"><Button small kind="ghost" icon="chevron-left" onClick={() => setFamily(null)}>{panelsOnly ? 'All panels' : 'All blocks'}</Button>
      <strong>{family.label}</strong></div>}
    <CatalogBrowser key={family?.label ?? section} items={items} groups={groups}
      searchLabel={family ? 'Search ' + family.label.toLowerCase() : panelsOnly ? 'Search panels' : 'Search blocks'}
      empty={panelsOnly ? 'No matching panels.' : 'No matching blocks.'}
      filterTags={panelsOnly} focusSearch searchHint={eligible && !family && section==='Panels' ? q=>missingPanelHint(inlineWidgetChoices(),eligible,q) : undefined} />
    {!panelsOnly && !family && templates && <div className="modal-foot"><Button small kind="ghost" icon="copy" onClick={templates}>Block templates</Button></div>}
  </Modal>
}

function BlockVariants({item,close,choose}:{item:SlashItem;close:()=>void;choose:(option:SlashItem)=>void}):JSX.Element {
  const [query,setQuery]=useState('')
  const options=item.choices?.filter(choice=>!query.trim()||blockMatches(choice,query.trim().toLowerCase()))??[]
  return <Modal title={item.label} width={465} onClose={close}><div className="modal-body block-variants">
    {(item.choices?.length??0)>8&&<input autoFocus type="search" className="input input-sm" placeholder="Find a template" aria-label="Find a workflow template" value={query} onChange={event=>setQuery(event.target.value)} />}
    {options.map(option=><Button key={option.label} icon={option.icon} onClick={()=>choose(option)}>{option.label}</Button>)}
    {!options.length&&<span className="muted small">No matching templates</span>}
  </div></Modal>
}

const SHORTCUTS: [RegExp, BlockType][] = [
  [/^#\s$/, 'h1'], [/^##\s$/, 'h2'], [/^###\s$/, 'h3'], [/^\[\]\s$/, 'todo'], [/^\[ \]\s$/, 'todo'],
  [/^[-*]\s$/, 'bullet'], [/^1\.\s$/, 'number'], [/^>>\s$/, 'toggle'], [/^>#\s$/, 'toggle-h1'], [/^>##\s$/, 'toggle-h2'], [/^>###\s$/, 'toggle-h3'],
  [/^"\s$/, 'quote'], [/^!\s$/, 'callout'], [/^```$/, 'code'], [/^\$\$$/, 'equation']
]

/** Blocks edited as a line of text. */
const TEXT_TYPES = new Set<BlockType>(['p', 'h1', 'h2', 'h3', 'todo', 'bullet', 'number', 'quote', 'callout', 'code', 'toggle', 'toggle-h1', 'toggle-h2', 'toggle-h3'])
const TOGGLES = new Set<BlockType>(['toggle', 'toggle-h1', 'toggle-h2', 'toggle-h3'])
/** Blocks with no text line of their own: a new empty line follows them when they are added. */
const OBJECT_TYPES = new Set<BlockType>(['date', 'divider', 'table', 'columns', 'tabs', 'database', 'toc', 'breadcrumb', 'synced', 'link', 'bookmark', 'image', 'embed', 'connection', 'panel', 'widget', 'mood-board'])

const DIVIDERS = [['line', 'Line'], ['dashed', 'Dashed'], ['dotted', 'Dotted'], ['thick', 'Thick'], ['fade', 'Fade'], ['space', 'Space only']] as const

/** Named colors for text and backgrounds; each theme has its own shade (--tc-* and --bc-* in styles.css). */
const COLOR_NAMES = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'] as const
const bgColor = (c?: string): string | undefined => (!c ? undefined : c.startsWith('#') ? `color-mix(in srgb, ${c} 16%, transparent)` : `var(--bc-${c})`)
const EMPTY: Block[] = []
const NONE: string[] = []
const hasBlockContent = (block: Block): boolean => block.type !== 'p' || !!block.text || !!block.tags?.length

function countWords(blocks:Block[]):number {
  return blocks.reduce((total,block)=>total + (block.text.match(/\S+/g)?.length ?? 0) +
    (block.cols?.reduce((sum,group)=>sum+countWords(group),0) ?? 0),0)
}

function sectionDraft(start?: SectionStarter, text = ''): Pick<Block,'type'|'text'|'cols'|'open'> {
  const content: Block[] = []
  if (text || start==='p') content.push({ id:uid(),type:'p',text })
  if (start==='todo') content.push({id:uid(),type:'todo',text:''})
  if (start==='table') content.push({id:uid(),type:'table',text:'',rows:[['',''],['','']]})
  if (start==='meeting') {
    for (const heading of ['Agenda','Notes','Decisions','Follow-up']) {
      content.push({id:uid(),type:'h3',text:heading},{id:uid(),type:heading==='Follow-up'?'todo':'p',text:''})
    }
  }
  return { type:'section',text:start==='meeting'?'Meeting notes':'',cols:[content],open:true }
}

function unwrapLayout(layout: Block, blocks: Block[]): Block[] {
  const content: Block[] = blocks.length ? blocks : [{ id: uid(), type: 'p', text: '' }]
  if (layout.tags?.length) {
    const first = content[0]
    content[0] = { ...first, tags: [...new Set([...first.tags ?? [], ...layout.tags])] }
  }
  return content
}

function layoutList(blocks: Block[], id: string): Block[] | undefined {
  if (blocks.some(block => block.id === id)) return blocks
  for (const block of blocks) {
    for (const group of block.cols ?? []) {
      const found = layoutList(group, id)
      if (found) return found
    }
  }
}

function mergeColumn(list: Block[], layoutId: string, index: number): void {
  const at = list.findIndex(block => block.id === layoutId && block.type === 'columns')
  const layout = list[at]
  const columns = layout?.cols
  if (!columns || columns.length < 2 || !columns[index]) return
  const content = columns.splice(index, 1)[0].filter(hasBlockContent)
  if (index === 0) columns[0].unshift(...content)
  else columns[index - 1].push(...content)
  if (columns.length === 1) list.splice(at, 1, ...unwrapLayout(layout, columns[0].filter(hasBlockContent)))
  else layout.widths = undefined
}

function ColorRows({ text, bg, onText, onBg }: { text?: string; bg?: string; onText: (c: string) => void; onBg: (c: string) => void }): JSX.Element {
  const name = (n: string): string => n[0].toUpperCase() + n.slice(1)
  return (
    <div className="color-rows">
      <div className="color-label">Text color</div>
      <div className="swatches">
        <button className={`tc-swatch ${!text ? 'active' : ''}`} title="Default" onClick={() => onText('')}>A</button>
        {COLOR_NAMES.map((n) => <button key={n} className={`tc-swatch ${text === n ? 'active' : ''}`} style={{ color: `var(--tc-${n})` }} title={name(n)} onClick={() => onText(n)}>A</button>)}
      </div>
      <div className="color-label">Background</div>
      <div className="swatches">
        <button className={`bc-swatch none ${!bg ? 'active' : ''}`} title="None" onClick={() => onBg('')} />
        {COLOR_NAMES.map((n) => <button key={n} className={`bc-swatch ${bg === n ? 'active' : ''}`} style={{ background: `var(--bc-${n})` }} title={name(n)} onClick={() => onBg(n)} />)}
      </div>
    </div>
  )
}

/** A copy with new ids, columns included. */
function cloneBlock(b: Block): Block {
  const c: Block = JSON.parse(JSON.stringify(b))
  const renew = (x: Block): void => { x.id = uid(); x.cols?.forEach((col) => col.forEach(renew)) }
  renew(c)
  return c
}

/** Where a block list lives: the page itself, or one column (or tab) of a block, at any depth. */
const listOf = (p: Page | undefined, col?: ColumnRef): Block[] | undefined =>
  !p ? undefined : col ? findBlock(p.blocks, col.block)?.cols?.[col.index] : p.blocks

function deleteBlocks(pageId: string, ids: string[], column?: ColumnRef): void {
  const list = listOf(getData().pages[pageId], column)
  const selected = list?.filter(b => ids.includes(b.id)) ?? []
  if (!selected.length) return
  const remove = (): void => {
    updatePage(pageId, p => {
      const blocks = listOf(p, column)
      if (p.locked || !blocks) return
      for (let i = blocks.length - 1; i >= 0; i--) {
        if (ids.includes(blocks[i].id)) blocks.splice(i, 1)
      }
      if (!blocks.length) blocks.push({ id: uid(), type: 'p', text: '' })
    })
    clearSelection()
  }
  if (selected.length > 1 || selected.some(b => !TEXT_TYPES.has(b.type) && b.type !== 'divider')) {
    confirmAction({
      title: selected.length === 1 ? 'Delete this block?' : 'Delete selected blocks?',
      message: 'This removes the selected content from this page. You can use Undo to restore it.',
      action: 'Delete',
      confirm: remove
    })
  } else remove()
}

let movingBlocks: { pageId: string; ids: string[]; source?: ColumnRef } | null = null
const blockDropPrefix = { above: '<', below: '>', left: 'l', right: 'r' }
const blockDropClass: Record<string, string> = { '<': 'drop-above', '>': 'drop-below', l: 'drop-left', r: 'drop-right' }

function moveBlocks(pageId: string, targetId: string | undefined, targetCol: ColumnRef | undefined, before: boolean, side?: 'left' | 'right'): void {
  const drag = movingBlocks
  movingBlocks = null
  document.documentElement.classList.remove('moving-document-block')
  if (!drag || drag.pageId !== pageId || (targetId && drag.ids.includes(targetId))) return
  act(data => {
    const page = data.pages[pageId]
    if (!page || page.locked || page.deletedAt) return
    const from = listOf(page, drag.source)
    const to = listOf(page, targetCol)
    if (!from || !to || (targetId && !to.some(b => b.id === targetId))) return
    const chosen = from.filter(b => drag.ids.includes(b.id))
    if (!chosen.length || (targetCol && findBlock(chosen, targetCol.block))) return
    if (side) {
      const target = to.find(b => b.id === targetId)
      if (!target || !placeBeside(from, to, chosen, target, side, uid(), blocks => !!targetCol && !!findBlock(blocks, targetCol.block))) return
    } else {
      for (const b of chosen) from.splice(from.indexOf(b), 1)
      const at = targetId ? to.findIndex(b => b.id === targetId) + (before ? 0 : 1) : to.length
      to.splice(at, 0, ...chosen)
    }
    const fromLayout = drag.source && from !== to && !from.some(hasBlockContent) ? layoutList(page.blocks, drag.source.block) : undefined
    if (fromLayout && drag.source) mergeColumn(fromLayout, drag.source.block, drag.source.index)
    if (!from.length) from.push({ id: uid(), type: 'p', text: '' })
    page.updatedAt = Date.now()
  })
  clearSelection()
}

const INLINE_COLORS = ['red', 'orange', 'green', 'blue', 'purple', 'gray']

const BlockRow = memo(function BlockRow({ render }: { b: Block; deps: string; render: () => JSX.Element }): JSX.Element { return render() }, (a, z) => a.b === z.b && a.deps === z.deps)

export function BlockEditor({ pageId, locked, col, compatibleOnly, sectionBody }: { pageId: string; locked?: boolean; col?: ColumnRef; compatibleOnly?: boolean; sectionBody?: boolean }): JSX.Element {
  const slashCatalog = compatibleOnly
    ? DOCUMENT_BLOCKS.filter(item => TEXT_TYPES.has(item.type) || ['table', 'divider', 'image', 'bookmark', 'link', 'columns', 'section'].includes(item.type))
    : DOCUMENT_BLOCKS
  const panelCatalog = useMemo(() => compatibleOnly ? PANEL_BLOCKS.filter(item => item.type === 'mood-board')
    : documentPanelCatalog(), [compatibleOnly])
  const blocks = useData((d) => listOf(d.pages[pageId], col) ?? EMPTY)
  const spell = useData((d) => d.settings.spellcheck)
  const [move, setMove] = useState<{ids:string[]; index:number; before:boolean; side?: 'left' | 'right'} | null>(null)
  const moveControl = useRef<HTMLDivElement>(null)
  const editor = useRef<HTMLDivElement>(null)
  const caret = useRef<{el:HTMLTextAreaElement;start:number;end:number} | null>(null)
  const destinations = move ? Array.from(editor.current?.closest('.doc')?.querySelectorAll<HTMLElement>('[data-block]') ?? []).filter(el=>
    el.closest('.doc')===editor.current?.closest('.doc') && el.getClientRects().length && !move.ids.some(id=>el.closest('[data-block="'+CSS.escape(id)+'"]'))
  ) : []
  const destination = destinations[move?.index ?? 0]
  useEffect(()=>{
    if(!move || !destination)return
    moveControl.current?.focus({preventScroll:true})
    const indicator = `drop-${move.side ?? (move.before ? 'above' : 'below')}`
    destination.classList.add(indicator)
    destination.scrollIntoView({block:'nearest'})
    return ()=>destination.classList.remove(indicator)
  },[move,destination])
  const [request, setRequest] = useState<EditorRequest | null>(null)
  const [variants,setVariants]=useState<{id:string;item:SlashItem}|null>(null)
  const slashMenu = useRef<HTMLDivElement>(null)
  const [slash, setSlash] = useState<{ id: string; el: HTMLElement; q: string } | null>(null)
  const [mention, setMention] = useState<MentionState | null>(null)
  const [handleMenu, setHandleMenu] = useState<{ id: string; el: HTMLElement | { x: number; y: number } } | null>(null)
  const [addressEditor, setAddressEditor] = useState('')
  const [layoutEditor, setLayoutEditor] = useState<{ id: string; ids: string[] } | null>(null)
  const layoutBlock = layoutEditor ? blocks.find(block => block.id === layoutEditor.id) : undefined
  const layoutAnchor = layoutEditor ? editor.current?.querySelector(`[data-block="${CSS.escape(layoutEditor.id)}"] > .block-gutter .block-handle`) : undefined
  const closeBlockLayout = (): void => {
    const id = layoutEditor?.id
    setLayoutEditor(null)
    if (id) requestAnimationFrame(() => editor.current?.querySelector<HTMLElement>(
      `[data-block="${CSS.escape(id)}"] > .block-gutter .block-handle`
    )?.focus({ preventScroll: true }))
  }
  const [dragOver, setDragOver] = useDropHighlight<string>()
  useEffect(() => {
    const cancel = (): void => {
      if (movingBlocks?.pageId === pageId && movingBlocks.source?.block === col?.block && movingBlocks.source?.index === col?.index) {
        movingBlocks = null
        document.documentElement.classList.remove('moving-document-block')
      }
    }
    window.addEventListener('blur', cancel)
    return () => { window.removeEventListener('blur', cancel); cancel() }
  }, [pageId, col?.block, col?.index])
  const selectionAnchor = useRef<string | null>(null)
  const [insertMenu, setInsertMenu] = useState<{ replaceId?: string; near?: string; above?: boolean; panelsOnly?: boolean; emptyLine?: string } | null>(null)
  const [insertContext, setInsertContext] = useState<{ anchor: HTMLElement | { x: number; y: number }; emptyLine?: string } | null>(null)
  useEffect(() => {
    if (locked || col) return
    const documentPage = editor.current?.parentElement
    if (!documentPage?.classList.contains('doc')) return
    const page = documentPage.closest('.page-doc')
    const scroll = page?.closest('.scroll')
    if (!page || !scroll) return
    const onBackground = (event: Event): void => {
      if (event.defaultPrevented || !(event instanceof MouseEvent)) return
      if (event.target !== scroll && event.target !== page && event.target !== documentPage) return
      event.preventDefault()
      setSlash(null)
      setInsertContext({ anchor: { x: event.clientX, y: event.clientY } })
    }
    scroll.addEventListener('contextmenu', onBackground)
    return () => scroll.removeEventListener('contextmenu', onBackground)
  }, [locked, col])
  useEffect(() => {
    if (!locked) return
    setInsertMenu(null)
    setInsertContext(null)
    setHandleMenu(null)
    setSlash(null)
    setMention(null)
    setFmt(null)
    setMove(null)
    setAddressEditor('')
    setLayoutEditor(null)
    setDragOver(null)
  }, [locked, setDragOver])
  const columnBlock = col?.block
  const columnIndex = col?.index
  useEffect(() => () => {
    const selection = useSelection.getState()
    if (columnBlock && selection.page === pageId && selection.column?.block === columnBlock && selection.column.index === columnIndex) clearSelection()
  }, [pageId, columnBlock, columnIndex])
  const selIds = useSelection((s) => (s.page === pageId && s.column?.block === col?.block && s.column?.index === col?.index ? s.ids : NONE))
  /** A menu on a selected block acts on every selected block. */
  const targetsOf = (id: string): string[] => (selIds.length > 1 && selIds.includes(id) ? selIds : [id])
  /** The formatting bar over selected text. */
  const [fmt, setFmt] = useState<{ id: string; top: number; left: number } | null>(null)
  useEffect(() => {
    if (locked) return
    const onSel = (): void => {
      const el = document.activeElement as HTMLTextAreaElement | null
      if (!el || el.tagName !== 'TEXTAREA' || el.selectionStart === el.selectionEnd) { setFmt((f) => (f ? null : f)); return }
      const id = [...refs.entries()].find(([, x]) => x === el)?.[0]
      const b = id ? current().find((x) => x.id === id) : undefined
      if (!b || b.type === 'code' || !TEXT_TYPES.has(b.type)) { setFmt((f) => (f ? null : f)); return }
      const r = (el.closest('[data-block]') ?? el).getBoundingClientRect()
      setFmt({ id: b.id, top: r.top, left: r.left + 28 })
    }
    document.addEventListener('selectionchange', onSel)
    return () => document.removeEventListener('selectionchange', onSel)
  }, [locked, pageId])

  const edit = (fn: (b: Block[]) => void, key?: string): void => updatePage(pageId, (p) => { const l = listOf(p, col); if (l) fn(l) }, key)
  const setBlock = (id: string, fn: (b: Block) => void, key?: string): void =>
    edit((bs) => { const b = bs.find((x) => x.id === id); if (b) fn(b) }, key)
  const indentBlock = (id: string, offset: number): void => setBlock(id, block => {
    block.indent = Math.max(0, Math.min(4, (block.indent ?? 0) + offset))
  })
  const current = (): Block[] => listOf(getData().pages[pageId], col) ?? EMPTY

  /** Wraps the selected text in marks (or takes them off when they are already there). */
  const wrapSel = (id: string, open: string, close: string, select?: [number, number]): void => {
    const el = blockTextInput(id)
    const b = current().find((x) => x.id === id)
    if (!el || !b) return
    const s = el.selectionStart
    const e = el.selectionEnd
    const t = b.text
    let next: string
    let ns: number
    let ne: number
    if (t.slice(s - open.length, s) === open && t.slice(e, e + close.length) === close && open) {
      next = t.slice(0, s - open.length) + t.slice(s, e) + t.slice(e + close.length); ns = s - open.length; ne = e - open.length
    } else if (e - s >= open.length + close.length && t.slice(s, s + open.length) === open && t.slice(e - close.length, e) === close) {
      next = t.slice(0, s) + t.slice(s + open.length, e - close.length) + t.slice(e); ns = s; ne = e - open.length - close.length
    } else {
      next = t.slice(0, s) + open + t.slice(s, e) + close + t.slice(e); ns = s + open.length; ne = e + open.length
      if (select) { ns = e + open.length + select[0]; ne = e + open.length + select[1] }
    }
    setBlock(id, (x) => { x.text = next })
    requestAnimationFrame(() => { const el2 = blockTextInput(id); if (el2) { el2.focus(); el2.setSelectionRange(ns, ne) } })
  }
  /** Colors the selected text, or takes its color off. */
  const paintSel = (id: string, color: string | null, bg = false): void => {
    const el = blockTextInput(id)
    const b = current().find((x) => x.id === id)
    if (!el || !b) return
    const s = el.selectionStart
    const e = el.selectionEnd
    const t = b.text
    const tag = /\{([a-z]+(?:-bg)?)\|$/.exec(t.slice(Math.max(0, s - 16), s))
    let start = s
    let end = e
    let text = t
    if (tag && t[e] === '}') {
      text = t.slice(0, s - tag[0].length) + t.slice(s, e) + t.slice(e + 1); start = s - tag[0].length; end = e - tag[0].length
      if (!color || tag[1] === color + (bg ? '-bg' : '')) {
        setBlock(id, (x) => { x.text = text })
        requestAnimationFrame(() => { const el2 = blockTextInput(id); if (el2) { el2.focus(); el2.setSelectionRange(start, end) } })
        return
      }
    }
    if (!color) return
    const open = `{${color}${bg ? '-bg' : ''}|`
    const out = text.slice(0, start) + open + text.slice(start, end) + '}' + text.slice(end)
    setBlock(id, (x) => { x.text = out })
    requestAnimationFrame(() => { const el2 = blockTextInput(id); if (el2) { el2.focus(); el2.setSelectionRange(start + open.length, end + open.length) } })
  }
  const linkSel = (id: string): void => wrapSel(id, '[', '](https://)', [2, 10])

  const insertAfter = (id: string, block: Partial<Block> = {}): string => {
    const nb: Block = { id: uid(), type: 'p', text: '', ...block }
    edit((bs) => { const i = bs.findIndex((b) => b.id === id); bs.splice(i + 1, 0, nb) })
    if (TEXT_TYPES.has(nb.type)) focusBlock(nb.id, 'start')
    return nb.id
  }

  /** Puts the caret on the line after a block, adding an empty line when there is none. */
  const lineAfter = (id: string): void => {
    const bs = current()
    const next = bs[bs.findIndex((b) => b.id === id) + 1]
    if (next && next.type === 'p' && !next.text) focusBlock(next.id, 'start')
    else insertAfter(id)
  }

  const changeType = (id: string, type: BlockType, cols?: number): void => {
    const firstCol = uid()
    setBlock(id, (b) => {
      const was = b.text
      b.type = type
      if (OBJECT_TYPES.has(type) && type !== 'table') b.text = ''
      if (type === 'table' && !b.rows?.length) { b.rows = [[was, ''], ['', '']]; b.text = '' }
      if (type === 'columns') b.cols = Array.from({ length: cols ?? 2 }, (_, i) => [{ id: i === 0 ? firstCol : uid(), type: 'p' as BlockType, text: i === 0 ? was : '' }])
      if (type === 'tabs') { b.cols = [[{ id: firstCol, type: 'p' as BlockType, text: was }], [{ id: uid(), type: 'p' as BlockType, text: '' }]]; b.labels = ['', ''] }
      if (type === 'button' && !b.action) b.action = { kind: 'todos', target: '' }
    })
    if (type === 'columns' || type === 'tabs') { lineAfter(id); focusBlock(firstCol, 'end') }
    else if (OBJECT_TYPES.has(type)) lineAfter(id)
    else if (TEXT_TYPES.has(type)) focusBlock(id)
  }

  /** The + beside a block: a new line below (or above) with the block menu open. */
  const addNear = (id: string, above: boolean): void => { clearSelection(); openBlockPicker(id, above) }

  const applyInsert = (id: string, s: SlashItem, query = '', source?:Record<string,unknown>): void => {
    if (locked || ![...slashCatalog, ...panelCatalog].some(item => item === s || item.choices?.includes(s))) return
    if (s.choices) {
      const exact = exactBlockChoice(s, query)
      if(exact)applyInsert(id,exact)
      else setVariants({id,item:s})
      return
    }
    if (s.type==='section') {
      setBlock(id,block=>Object.assign(block,sectionDraft(s.sectionStart,block.text.replace(/\/[^/]*$/, ''))))
      focusBlock(id,'start')
      return
    }
    const workflow=s.panel&&isWorkflowType(s.panel)?s.panel:undefined
    if (s.type === 'tool' || s.creative || workflow) {
      const term=query.trim().toLowerCase()
      const preset=s.creative==='Mood board' && (term==='pegboard'||term==='peg board')?'Pegboard':
        s.creative==='Mood board'&&term==='reference sheet'?'Reference sheet':s.creative
      const creative = preset ? creativeBlock(preset, pageId) : undefined
      const tool = creative?.source ?? (s.tool ? newPage(s.tool, s.databaseStarter ? s.label : undefined, pageId, getData().settings.defaultCurrency) : undefined)
      if (tool?.db && s.databaseStarter) tool.db = newDatabase(s.databaseStarter)
      if (tool?.db && s.databaseView) {
        const view = tool.db.views[0]
        const type = s.databaseView
        view.type = type
        view.name = VIEW_TYPES.find(item => item.type === type)?.name ?? view.name
        if (type === 'calendar' || type === 'timeline') view.dateProp = tool.db.props.find(prop => prop.type === 'date')?.id
        if (type === 'board' || type === 'sections') view.groupBy = tool.db.props.find(prop => prop.type === 'status')?.id
        if (type === 'checklist') {
          const check = { id:uid(), name:'Done', type:'checkbox' as const }
          tool.db.props.unshift(check)
          view.checkProp = check.id
        }
      }
      let nextId = ''
      act(d => {
        const page = d.pages[pageId]
        const list = listOf(page, col)
        const at = list?.findIndex(b => b.id === id) ?? -1
        if (!page || !list || at < 0) return
        const line = list[at]
        const before = line.type === 'panel' ? '' : line.text.replace(/\/[^/]*$/, '')
        const block: Block = creative?.block ?? (workflow
          ? {id:uid(),type:'panel',text:workflow==='custom-tracker'?'Workflow':s.label,panelType:'custom-tracker',panelConfig:{fields:workflowFields(workflow)}}
          : { id: uid(), type: s.tool === 'database' ? 'database' : 'tool', text: '', ref: tool?.id })
        const index = before ? at + 1 : at
        if (before) line.text = before
        else {
          block.id = line.id
          block.indent = line.indent
          block.bg = line.bg
          block.color = line.color
          block.fullWidth = line.fullWidth
          block.layoutAlign = line.layoutAlign
          block.layoutWidth = line.layoutWidth
          if (line.tags?.length) block.tags = [...line.tags]
        }
        list.splice(index, before ? 0 : 1, block)
        if (tool) { tool.inlineTool = true; tool.title = availablePageTitle(d.pages, tool); d.pages[tool.id] = tool; page.children.push(tool.id) }
        let next = list[index + 1]
        if (!next || next.type !== 'p' || next.text) {
          next = { id: uid(), type: 'p', text: '' }
          list.splice(index + 1, 0, next)
        }
        page.updatedAt = Date.now()
        nextId = next.id
      })
      if ((tool || creative || workflow) && nextId) focusBlock(nextId, 'start')
      return
    }
    setBlock(id, (x) => {
      x.text = x.text.replace(/\/[^/]*$/, '')
      if (s.panel) {
        x.panelType = s.panel
        x.panelConfig = structuredClone({ ...s.panelConfig, ...initialConfig(s.panel, getData()), ...source })
        if (s.panel === 'value') {
          const values = Object.keys(getData().values)
          if (values.length === 1) x.panelConfig.valueId = values[0]
        }
      }
    })
    changeType(id, s.type, s.cols)
    if (s.initial) setBlock(id, block => { Object.assign(block, s.initial) })
  }

  const openBlockPicker = (near?: string, above?: boolean, panelsOnly?: boolean): void => {
    setSlash(null)
    setInsertContext(null)
    setInsertMenu({ near, above, panelsOnly })
  }

  const showInsertContext = (event: React.MouseEvent, emptyLine?: string): void => {
    event.preventDefault()
    event.stopPropagation()
    setSlash(null)
    setInsertContext({ anchor: { x: event.clientX, y: event.clientY }, emptyLine })
  }

  const slashMatches = (q: string): SlashItem[] => {
    return slashCatalog.filter(item => blockMatches(item, q))
  }

  const pickMention = (insert: string): void => {
    if (!mention) return
    const b = current().find((x) => x.id === mention.id)
    if (!b) return setMention(null)
    const el = blockTextInput(b.id)
    const caret = el?.selectionStart ?? b.text.length
    const before = b.text.slice(0, caret)
    let after = b.text.slice(caret)
    const at = mention.kind === '[[' ? before.lastIndexOf('[[') : before.lastIndexOf('@')
    if (at < 0) return setMention(null)
    if (mention.kind === '[[' && after.startsWith(']]')) after = after.slice(2)
    const text = before.slice(0, at) + insert + ' ' + after.replace(/^ /, '')
    setBlock(b.id, (x) => { x.text = text })
    focusBlock(b.id, at + insert.length + 1)
    setMention(null)
  }

  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>, b: Block, idx: number): void => {
    const el = e.currentTarget
    if (locked || e.nativeEvent.isComposing) return
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.key === 'Enter') {
      e.preventDefault()
      openBlockPicker(b.id, false, e.shiftKey)
      return
    }
    if (e.altKey && e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault()
      e.stopPropagation()
      indentBlock(b.id, e.key === 'ArrowRight' ? 1 : -1)
      return
    }
    if(e.altKey && e.shiftKey && e.key.toLowerCase()==='m'){e.preventDefault();setMove({ids:targetsOf(b.id),index:0,before:true});return}
    if (mention && ['ArrowUp', 'ArrowDown', 'Enter', 'Escape', 'Tab'].includes(e.key)) {
      if (e.key === 'Escape') { e.preventDefault(); setMention(null) }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        const first = mentionOptions(mention)[0]
        if (first) pickMention(first.insert); else setMention(null)
      }
      return
    }
    if (slash && ['ArrowUp', 'ArrowDown', 'Enter', 'Escape'].includes(e.key)) {
      e.preventDefault()
      if (e.key === 'Escape') setSlash(null)
      else if (e.key === 'Enter') {
        const match = slashMatches(slash.q)[0]
        if (match) applyInsert(b.id, match,slash.q)
        setSlash(null)
      } else {
        const choices = slashMenu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')
        if (choices?.length) choices[e.key === 'ArrowDown' ? 0 : choices.length - 1].focus()
      }
      return
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && b.type !== 'code' && !locked) {
      const k = e.key.toLowerCase()
      const sel = el.selectionStart !== el.selectionEnd
      const run = (fn: () => void): void => { e.preventDefault(); e.stopPropagation(); fn() }
      if (k === 'b' && !e.shiftKey) return run(() => wrapSel(b.id, '**', '**'))
      if (k === 'i' && !e.shiftKey) return run(() => wrapSel(b.id, '*', '*'))
      if (k === 'x' && e.shiftKey) return run(() => wrapSel(b.id, '~~', '~~'))
      if (k === 'e' && !e.shiftKey) return run(() => wrapSel(b.id, '`', '`'))
      if (k === 'h' && e.shiftKey) return run(() => paintSel(b.id, 'yellow', true))
      if (k === 'k' && sel) return run(() => linkSel(b.id))
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && b.type === 'todo') {
      e.preventDefault()
      setBlock(b.id, x => { x.checked = !x.checked })
      return
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && b.type !== 'code') {
      e.preventDefault()
      const before = el.value.slice(0, el.selectionStart)
      const after = el.value.slice(el.selectionEnd)
      const listy = ['todo', 'bullet', 'number'].includes(b.type)
      if (listy && !el.value) { changeType(b.id, 'p'); return }
      setBlock(b.id, (x) => { x.text = before })
      insertAfter(b.id, { type: listy ? b.type : 'p', text: after, indent: TOGGLES.has(b.type) && b.open ? (b.indent ?? 0) + 1 : b.indent })
      return
    }
    if (e.key === 'Backspace' && el.selectionStart === 0 && el.selectionEnd === 0) {
      if (b.indent) { e.preventDefault(); setBlock(b.id, (x) => { x.indent = Math.max(0, (x.indent ?? 0) - 1) }); return }
      if (b.type !== 'p') { e.preventDefault(); changeType(b.id, 'p'); return }
      if (idx > 0) {
        e.preventDefault()
        const prev = blocks[idx - 1]
        if (prev.type === 'divider') { edit((bs) => { bs.splice(idx - 1, 1) }); return }
        if (!refs.has(prev.id)) {
          // Nothing to join with (an image, a bookmark…): an empty line just goes away.
          if (!b.text && !b.tags?.length) { edit((bs) => { bs.splice(idx, 1) }); if (blocks.length === 1) insertAfter(prev.id) }
          return
        }
        const pos = prev.text.length
        edit((bs) => {
          bs[idx - 1].text += b.text
          if (b.tags?.length) bs[idx - 1].tags = [...new Set([...bs[idx - 1].tags ?? [], ...b.tags])]
          bs.splice(idx, 1)
        })
        focusBlock(prev.id, pos)
      }
      return
    }
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault()
      const to = e.key === 'ArrowUp' ? idx - 1 : idx + 1
      if (to < 0 || to >= blocks.length) return
      edit((bs) => { const [m] = bs.splice(idx, 1); bs.splice(to, 0, m) })
      focusBlock(b.id)
      return
    }
    if (e.key === 'ArrowUp' && idx > 0 && !el.value.slice(0, el.selectionStart).includes('\n')) {
      let j = idx - 1
      while (j > 0 && !refs.has(blocks[j].id)) j--
      if (!refs.has(blocks[j].id)) return
      e.preventDefault()
      focusBlock(blocks[j].id, 'end')
      return
    }
    if (e.key === 'ArrowDown' && idx < blocks.length - 1 && !el.value.slice(el.selectionEnd).includes('\n')) {
      let j = idx + 1
      while (j < blocks.length - 1 && !refs.has(blocks[j].id)) j++
      if (!refs.has(blocks[j].id)) return
      e.preventDefault()
      focusBlock(blocks[j].id, 'start')
      return
    }
    if (e.ctrlKey && e.key.toLowerCase() === 'd') {
      e.preventDefault()
      insertAfter(b.id, cloneBlock(b))
    }
  }

  const onChange = (b: Block, v: string, el: HTMLTextAreaElement | null): void => {
    for (const [re, type] of SHORTCUTS) {
      if (re.test(v) && b.type === 'p') {
        setBlock(b.id, (x) => { x.type = type; x.text = '' })
        if (type === 'equation') setSlash(null)
        return
      }
    }
    if (v === '---' && b.type === 'p') { setBlock(b.id, (x) => { x.text = '' }); changeType(b.id, 'divider'); return }
    setBlock(b.id, (x) => { x.text = v }, 'type:' + b.id)
    const caret = el?.selectionStart ?? v.length
    const before = v.slice(0, caret)
    const m = before.match(/(?:^|\s)\/([^/\r\n]*)$/)
    if (m && el && b.type !== 'code') setSlash({ id: b.id, el, q: m[1] })
    else if (slash) setSlash(null)
    const link = before.match(/\[\[([^\]\n]{0,60})$/)
    const at = before.match(/(?:^|\s)@([\w-]{0,24})$/)
    if (el && b.type !== 'code' && link) setMention({ id: b.id, el, q: link[1], kind: '[[' })
    else if (el && b.type !== 'code' && at) setMention({ id: b.id, el, q: at[1], kind: '@' })
    else if (mention) setMention(null)
  }

  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>, b: Block): void => {
    const images = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'))
    if (images.length) {
      e.preventDefault()
      let after = b.id
      const empty = b.type === 'p' && !b.text
      images.forEach((f, i) => {
        const id = i === 0 && empty ? b.id : uid()
        if (!(i === 0 && empty)) { const prev = after; edit((bs) => { bs.splice(bs.findIndex((x) => x.id === prev) + 1, 0, { id, type: 'image', text: '' }) }) }
        else setBlock(b.id, (x) => { x.type = 'image'; x.text = '' })
        after = id
        imageFromFile(f).then((url) => setBlock(id, (x) => { x.url = url })).catch(() => toast('That file is not an image', { kind: 'error' }))
      })
      lineAfter(after)
      return
    }
    const ref = parseBlockLink(e.clipboardData.getData('text'))
    if (ref && b.type === 'p' && !b.text) {
      e.preventDefault()
      setRequest({ action:'paste', id:b.id, ref })
    }
  }

  // Blocks nested under a closed toggle are hidden.
  const hidden = new Set<string>()
  let hideBelow: number | null = null
  for (const b of blocks) {
    const ind = b.indent ?? 0
    if (hideBelow !== null) {
      if (ind > hideBelow) { hidden.add(b.id); continue }
      hideBelow = null
    }
    if (TOGGLES.has(b.type) && !b.open) hideBelow = ind
  }

  const [blockActionSearch, setBlockActionSearch] = useState('')
  const [showSkills, setShowSkills] = useState(false)
  const skills = useData(d => d.assistant.settings.presets)
  useEffect(() => { setBlockActionSearch(''); setShowSkills(false) }, [handleMenu?.id])
  const ask = (id: string, prompt?: string, preset?: string): void => {
    const ids = targetsOf(id)
    const text = blocksToText(blocks.filter(block => ids.includes(block.id)))
    askAboutBlocks(getData().pages[pageId]?.title || 'Untitled page', text, prompt, preset)
  }

  const menuFor = (id: string): MenuItem[] => {
    const b = blocks.find((x) => x.id === id)
    if (!b) return []
    const items: MenuItem[] = [
      { label: 'Ask AI', icon: 'sparkles', onClick: () => ask(id) },
      { label: 'Skills', icon: 'wand', onClick: () => { setShowSkills(true); setBlockActionSearch('') } },
      { label: '', divider: true },
      ...(targetsOf(id).length > 1 ? [{ label: `${targetsOf(id).length} blocks`, disabled: true }] : []),
      { label: 'Delete', icon: 'trash', danger: true, hint: 'Del', onClick: () => deleteBlocks(pageId, targetsOf(id), col) },
      { label: 'Duplicate', icon: 'copy', hint: 'Ctrl D', onClick: () => { const ts = targetsOf(id); edit((bs) => { const picked = bs.filter((x) => ts.includes(x.id)); const last = Math.max(...picked.map((x) => bs.indexOf(x))); bs.splice(last + 1, 0, ...picked.map(cloneBlock)) }) } },
      { label: 'Insert above', icon: 'plus', onClick: () => addNear(id, true) },
      { label: 'Insert below', icon: 'plus', onClick: () => addNear(id, false) },
      { label: 'Block layout', icon: 'layout', onClick: () => setLayoutEditor({ id, ids: targetsOf(id) }) }
    ]
    if (TEXT_TYPES.has(b.type) || b.type === 'divider') {
      items.push({ label: 'Copy as synced block', icon: 'refresh', onClick: () => { navigator.clipboard.writeText(blockLink(pageId, id)).then(() => toast('Synced block copied. Paste it on an empty line.', { icon: 'refresh' })).catch(() => {}) } })
    }
    if (TEXT_TYPES.has(b.type)) items.push(
      { label: 'Indent', hint: 'Alt Shift →', disabled: (b.indent ?? 0) >= 4, onClick: () => indentBlock(id, 1) },
      { label: 'Outdent', hint: 'Alt Shift ←', disabled: !b.indent, onClick: () => indentBlock(id, -1) }
    )
    if (b.type === 'divider') {
      items.push({ divider: true, label: '' }, ...DIVIDERS.map(([v, label]) => ({ label, checked: (b.style || 'line') === v, onClick: () => setBlock(id, (x) => { x.style = v === 'line' ? undefined : v }) })))
    }
    items.push(
      {label:'Move with keyboard', onClick:()=>setMove({ids:targetsOf(id),index:0,before:true})},
      {label:'Save as block template', onClick:()=>setRequest({ action:'save', id, ids:current().filter(x=>targetsOf(id).includes(x.id)).map(x=>x.id) })},
      {label:'Insert block template below', onClick:()=>setRequest({action:'shelf',id})},
      {label:'Resolve page links', onClick:()=>setRequest({action:'links',id})}
    )
    if (!col) items.push({label:'Full-width section',checked:!!b.fullWidth,onClick:()=>setBlock(id,x=>{x.fullWidth=!x.fullWidth})})
    if (!col && /^(toggle-)?h[123]$/.test(b.type)) items.push({label:'Split page here', onClick:()=>splitAtHeading(pageId,id)})
    if (TEXT_TYPES.has(b.type)) items.push({label:'Paragraph history',onClick:()=>setRequest({action:'history',id})})
    if (b.type === 'todo' && b.text.trim()) {
      const linked = b.linkedTaskId && getData().tasks[b.linkedTaskId]
      items.push(linked ? {label:'Open task planner', icon:'pageLink',onClick:()=>openChecklistTask(linked.id)} : {
        label:'Make a task',icon:'square-check-big',onClick:()=>{if (makeChecklistTask(pageId,id)) toast('Added to Task planner',{undo:true})}
      })
    }
    if (b.type==='link' && b.ref) items.push({label:'Preview linked page',onClick:()=>setRequest({action:'read',id})})
    const source = { page: pageId, id: b.id, block: true }
    if (linkedPanel(getData(),source)) items.push({label:'Link panel',icon:'link',onClick:()=>openPanelLinks(source)})
    if (b.type==='columns'||b.type==='tabs') {
      const next=b.type==='columns'?'tabs':'columns'
      items.push({label:next==='tabs'?'Show as tabs':'Show as columns',disabled:next==='columns'&&(b.cols?.length??0)>12,
        onClick:()=>setBlock(id,block=>{block.type=next})})
    }
    if (b.type==='section') items.push({label:'Unwrap section',icon:'rows',onClick:()=>edit(list=>{
      const index = list.findIndex(item=>item.id===id)
      if (index<0) return
      const section = list[index]
      const {cols,open,...heading} = section
      const body = (cols?.[0] ?? []).filter(hasBlockContent)
      const content: Block[] = section.text.trim() ? [{...heading,type:'h2'},...body] : body
      list.splice(index,1,...unwrapLayout(section,content))
    })})
    if (b.type === 'columns') {
      const n = b.cols?.length ?? 0
      items.push({ divider: true, label: '' },
        { label: 'Add a column', icon: 'plus', disabled: n >= 12, onClick: () => setBlock(id, (x) => { x.cols = [...(x.cols ?? []), [{ id: uid(), type: 'p', text: '' }]]; x.widths = undefined }) },
        { label: 'Merge last column', icon: 'minus', disabled: n < 2, onClick: () => edit(bs => mergeColumn(bs, id, n - 1)) },
        { label: 'Even widths', icon: 'columns', disabled: !b.widths, onClick: () => setBlock(id, (x) => { x.widths = undefined }) },
        { label: 'Unwrap columns', icon: 'rows', onClick: () => edit(bs => {
          const i = bs.findIndex(x => x.id === id)
          if (i < 0) return
          const layout = bs[i]
          bs.splice(i, 1, ...unwrapLayout(layout, (layout.cols ?? []).flat().filter(hasBlockContent)))
        }) })
    }
    if (b.type === 'tabs') {
      items.push({ divider: true, label: '' },
        { label: 'Add a tab', icon: 'plus', onClick: () => setBlock(id, (x) => { x.cols = [...(x.cols ?? []), [{ id: uid(), type: 'p', text: '' }]]; x.labels = [...(x.labels ?? []), ''] }) },
        { label: 'Unwrap tabs', icon: 'rows', onClick: () => edit((bs) => {
          const i = bs.findIndex((x) => x.id === id)
          if (i < 0) return
          const t = bs[i]
          const inner: Block[] = []
          ;(t.cols ?? []).forEach((c, ci) => {
            const body = c.filter(hasBlockContent)
            if (!body.length) return
            inner.push({ id: uid(), type: 'h3', text: t.labels?.[ci] || `Tab ${ci + 1}` }, ...body)
          })
          bs.splice(i, 1, ...unwrapLayout(t, inner))
        }) })
    }
    if ((b.type === 'image' || b.type === 'bookmark' || b.type === 'embed') && b.url) {
      items.push({ divider: true, label: '' }, { label: b.type === 'embed' ? 'Embed settings' : 'Change address', icon: 'link', onClick: () => setAddressEditor(id) })
      if (b.type === 'bookmark') items.push({ label: 'Show as embed', icon: 'embed', onClick: () => setBlock(id, (x) => { x.type = 'embed' }) })
      if (b.type === 'embed') items.push({ label: 'Show as bookmark', icon: 'bookmark', onClick: () => setBlock(id, (x) => { x.type = 'bookmark'; x.meta = undefined }) })
    }
    if (b.type === 'link' && b.ref) items.push({ divider: true, label: '' }, { label: 'Choose another page', icon: 'pageLink', onClick: () => setBlock(id, (x) => { x.ref = undefined }) })
    if (b.type === 'synced') items.push({ divider: true, label: '' }, { label: 'Turn into plain text', icon: 'type', onClick: () => {
      const [pg, bl] = (b.ref ?? '/').split('/')
      const src = getData().pages[pg]?.blocks
      const find = (list: Block[] | undefined): Block | undefined => { for (const y of list ?? []) { if (y.id === bl) return y; for (const c of y.cols ?? []) { const f = find(c); if (f) return f } } return undefined }
      const s = find(src)
      setBlock(id, (x) => { x.type = s && TEXT_TYPES.has(s.type) ? s.type : 'p'; x.text = s?.text ?? ''; x.ref = undefined })
    } })
    return items
  }

  const live = useRef({ onKey, onChange, onPaste, selIds })
  live.current = { onKey, onChange, onPaste, selIds }
  let num = 0
  return (
    <div ref={editor} onBlurCapture={e=>{
      const el=e.target
      if(el instanceof HTMLTextAreaElement && editor.current?.contains(el)) caret.current={el,start:el.selectionStart,end:el.selectionEnd}
    }} onContextMenu={event => {
      if (!locked && event.target === event.currentTarget) showInsertContext(event)
    }} data-column-owner={col?.block} data-column-index={col?.index} className={`blocks ${locked ? 'locked' : ''} ${col ? 'nested' : ''}`}>
      {variants && !locked && <BlockVariants item={variants.item} close={()=>{setVariants(null);focusBlock(variants.id)}} choose={option=>{
        setVariants(null);applyInsert(variants.id,option)
      }} />}
      {move && <div ref={moveControl} tabIndex={0} autoFocus className="block-move-picker" onKeyDown={e=>{
        if(e.key==='Escape'){e.preventDefault();setMove(null);return}
        if(!destination)return
        if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();setMove({...move,index:(move.index+(e.key==='ArrowDown'?1:-1)+destinations.length)%destinations.length})}
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          const left = e.key === 'ArrowLeft'
          setMove({ ...move, before: left, side: e.shiftKey ? (left ? 'left' : 'right') : undefined })
        }
        if(e.key==='Enter'){e.preventDefault();const list=destination.parentElement?.dataset
          movingBlocks={pageId,ids:move.ids,source:col}
          moveBlocks(pageId,destination.dataset.block!,list?.columnOwner?{block:list.columnOwner,index:Number(list.columnIndex)}:undefined,move.before,move.side)
          setMove(null);focusBlock(move.ids[0])
        }
      }}><span aria-live="polite">{destination ? (destination.parentElement?.dataset.columnIndex ? 'Column '+(Number(destination.parentElement.dataset.columnIndex)+1) : 'Page')+' · '+(move.side === 'left' ? 'Left of' : move.side === 'right' ? 'Right of' : move.before ? 'Before' : 'After')+' '+(destination.textContent?.trim().slice(0,40)||'empty block') : 'No other destination'}</span>
        <small>↑ ↓ destination · ← → before or after · Shift ← → beside · Enter to move</small><button onClick={()=>setMove(null)}>Cancel</button></div>}
      {request && <DocumentTools request={request} pageId={pageId} close={()=>{
        setRequest(null)
        const position=caret.current
        if(request.action==='read' && position?.el.isConnected)requestAnimationFrame(()=>{position.el.focus({preventScroll:true});position.el.setSelectionRange(position.start,position.end)})
        else focusBlock(request.id)
      }} insert={copies=>edit(bs=>{
        const index=bs.findIndex(x=>x.id===request.id)
        if(index>=0)bs.splice(index+1,0,...copies)
        else if(request.id==='')bs.push(...copies)
      })} replace={replacement=>{edit(bs=>{const i=bs.findIndex(x=>x.id===request.id);if(i>=0)bs.splice(i,1,replacement)});lineAfter(replacement.id)}}/>}
        {insertContext && !locked && <Popover anchor={insertContext.anchor} onClose={() => setInsertContext(null)}>
          <Menu autoFocus onClose={() => setInsertContext(null)} items={[
            { label: 'Insert a block', icon: 'plus', onClick: () => setInsertMenu({ emptyLine: insertContext.emptyLine }) },
            { label: 'Insert a panel', icon: 'layout', onClick: () => setInsertMenu({ panelsOnly: true, emptyLine: insertContext.emptyLine }) }
          ]} />
        </Popover>}
        {insertMenu && !locked && <BlockLibrary key={insertMenu.panelsOnly ? 'panels' : 'blocks'} catalog={insertMenu.panelsOnly ? panelCatalog : slashCatalog}
          panelsOnly={insertMenu.panelsOnly} close={() => setInsertMenu(null)}
          choose={(item, query, source) => {
            setInsertMenu(null)
            batchButtonEdits(() => {
              if (insertMenu.replaceId) {
                applyInsert(insertMenu.replaceId, item, query, source)
                return
              }
              const tail = current().at(-1)
              const emptyLine = current().find(block => block.id === insertMenu.emptyLine && block.type === 'p' && !block.text)
              let id = emptyLine?.id ?? (insertMenu.near || insertMenu.emptyLine ? undefined : tail?.type === 'p' && !tail.text ? tail.id : undefined)
              if (!id) {
                const placeholder: Block = { id: uid(), type: 'p', text: '' }
                edit(bs => {
                  const index = bs.findIndex(b => b.id === (insertMenu.near ?? insertMenu.emptyLine))
                  bs.splice(index < 0 ? bs.length : index + (insertMenu.above ? 0 : 1), 0, placeholder)
                })
                id = placeholder.id
              }
              applyInsert(id, item, query, source)
            })
          }}
          templates={compatibleOnly || insertMenu.above ? undefined : () => {
            setInsertMenu(null)
            setRequest({ action: 'shelf', id: insertMenu.near ?? current().at(-1)?.id ?? '' })
          }} />}
      {blocks.map((b, idx) => {
        if (hidden.has(b.id)) return null
        num = b.type === 'number' ? num + 1 : 0
        const n = num
        // A row draws again only when its block or its place changes, so typing in one line of a
        // long page doesn't redraw every other line. Handlers read the editor's latest state.
        const deps = `${pageId}|${idx}|${n}|${locked ? 1 : 0}|${spell ? 1 : 0}|${dragOver?.slice(1) === b.id ? dragOver[0] : ''}|${selIds.includes(b.id) ? 1 : 0}|${blocks.length === 1 ? 1 : 0}|${compatibleOnly ? 1 : 0}`
        return <BlockRow key={b.id} b={b} deps={deps} render={() => {
        const set = (fn: (x: Block) => void, key?: string): void => setBlock(b.id, fn, key)
        const isToggle = TOGGLES.has(b.type)
        const headLevel = b.type.startsWith('toggle-h') ? b.type.slice(-2) : null
        const width = blockWidth(b)
        const common = {
          value: b.text,
          spellCheck: spell,
          inputRef: (el: HTMLTextAreaElement | null) => { if (el) refs.set(b.id, el); else refs.delete(b.id) },
          onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => live.current.onKey(e, b, idx),
          onChange: (v: string) => live.current.onChange(b, v, blockTextInput(b.id) ?? null),
          onPaste: (e: React.ClipboardEvent<HTMLTextAreaElement>) => live.current.onPaste(e, b),
          placeholder: idx === 0 && blocks.length === 1 && b.type === 'p' ? 'Type / for blocks' : b.type.startsWith('h') || headLevel ? 'Heading' : b.type === 'p' ? '' : isToggle ? 'Toggle' : 'List item'
        }
        let content: JSX.Element
        switch (b.type) {
          case 'date': content = <input type="date" className="input block-date" aria-label="Block date" readOnly={locked}
            value={b.text} onChange={event => set(block => { block.text = event.target.value })} />; break
          case 'divider': content = <hr className={`hr-${b.style || 'line'}`} />; break
          case 'table': content = <TableBlock block={b} locked={locked} onEdit={(fn) => setBlock(b.id, (x) => { x.rows = x.rows?.length ? x.rows : [['']]; fn(x.rows) }, 'tbl:' + b.id)} />; break
          case 'toc': content = <TocBlock pageId={pageId} />; break
          case 'breadcrumb': content = <BreadcrumbBlock pageId={pageId}/>; break
          case 'bookmark': content = <BookmarkBlock block={b} locked={locked} set={set} />; break
          case 'image': content = <ImageBlock block={b} locked={locked} set={set} />; break
          case 'studio': case 'mood-board': content = <CreativeStudio block={b} locked={locked} set={set}/>; break
          case 'connection': content = <InlineConnection block={b} locked={locked} patch={set} />; break
          case 'panel': content = <InlinePanel block={b} pageId={pageId} locked={locked} patch={set} choosePanel={() => setInsertMenu({ panelsOnly:true, replaceId:b.id })} />; break
          case 'widget': content = <EmbeddedWidget block={b} pageId={pageId} locked={locked}
            select={source => set(x => { x.widgetSource = source })} patchBlock={set} />; break
          case 'embed': content = <EmbedBlock block={b} locked={locked} set={set} />; break
          case 'equation': content = <EquationBlock block={b} locked={locked} set={set} />; break
          case 'button': content = <ButtonBlock block={b} locked={locked} set={set} addTodos={(lines) => { let after = b.id; for (const t of lines) after = insertAfter(after, { type: 'todo', text: t, indent: b.indent }) }} />; break
          case 'link': content = <LinkBlock block={b} pageId={pageId} locked={locked} set={set} />; break
          case 'synced': content = <SyncedBlock block={b} locked={locked} set={set} />; break
          case 'tabs': content = <TabsBlock block={b} pageId={pageId} locked={locked} compatibleOnly={compatibleOnly} set={set} />; break
          case 'section': content = <SectionBlock block={b} pageId={pageId} locked={locked} compatibleOnly={compatibleOnly} set={set} />; break
          case 'tool': content = <InlineTool block={b} pageId={pageId} locked={locked} set={set} onPick={ref => set(x => { x.ref = ref })} />; break
          case 'database': content = <InlineDatabase block={b} pageId={pageId} locked={locked} set={set} />; break
          case 'columns':
            content = <ResizableColumns count={b.cols?.length ?? 0} widths={b.widths} locked={locked}
              onResize={widths => set(block => { block.widths = widths }, `column-width:${b.id}`)}
              onMerge={index => edit(bs => mergeColumn(bs, b.id, index))}
              renderColumn={ci => <BlockEditor pageId={pageId} locked={locked} compatibleOnly={compatibleOnly} col={{ block: b.id, index: ci }} />} />
            break
          default:
            content = (
              <div className="block-body">
                {b.type === 'todo' && <Checkbox color={b.iconColor} checked={!!b.checked} onChange={(v) => setBlock(b.id, (x) => { x.checked = v })} size={17} />}
                {b.type === 'bullet' && <span className="bullet">•</span>}
                {b.type === 'number' && <span className="numlabel">{n}.</span>}
                {isToggle && (
                  <button className={`toggle-arrow ${b.open ? 'open' : ''} ${headLevel ? 'toggle-arrow-' + headLevel : ''}`} onClick={() => setBlock(b.id, (x) => { x.open = !x.open })}><Icon name="chevron" size={13} stroke={2.4} /></button>
                )}
                {b.type === 'callout' && (
                  <span className="callout-icon">
                    {locked ? <Glyph value={b.icon || 'lightbulb'} size={16} /> : <IconPickerButton size="sm" value={b.icon || 'lightbulb'} onChange={(v) => setBlock(b.id, (x) => { x.icon = v || undefined })} />}
                  </span>
                )}
                <div className="block-text">
                  {b.type === 'code'
                    ? <AutoText className="bt bt-code" {...common} readOnly={locked} />
                    : <InlineText className={`bt bt-${headLevel ?? b.type} ${b.checked ? 'checked' : ''}`} locked={locked} {...common} />}
                  {isToggle && b.open && (
                    <AutoText className="bt toggle-body" readOnly={locked} value={b.body ?? ''} placeholder="Empty toggle. Click to write." onChange={(v) => setBlock(b.id, (x) => { x.body = v }, 'body:' + b.id)} />
                  )}
                </div>
              </div>
            )
        }
        return (
          <div
            key={b.id}
            data-block={b.id}
            onContextMenu={e => {
              const target = e.target as HTMLElement
              if (locked || e.defaultPrevented || !e.currentTarget.contains(target) || target.closest('[data-block]') !== e.currentTarget) return
              if (target.closest('.inline-tool-body, .inline-db, .embedded-widget, a, button, select, input, iframe')) return
              if (b.type === 'p' && !b.text) { showInsertContext(e, b.id); return }
              e.preventDefault()
              e.stopPropagation()
              const handle = e.currentTarget.querySelector<HTMLElement>(':scope > .block-gutter .block-handle')
              setHandleMenu({ id: b.id, el: handle ?? { x: e.clientX, y: e.clientY } })
            }}
            className={`block ${b.fullWidth && !col ? 'block-wide' : ''} block-${b.type} ${headLevel ? 'block-' + headLevel : ''} ${dragOver?.slice(1) === b.id ? blockDropClass[dragOver[0]] : ''} ${selIds.includes(b.id) ? 'selected' : ''} ${b.bg ? 'has-bg' : ''}`}
            style={{ paddingLeft: 28 + (b.indent ?? 0) * 24, color: blockTextColor(b.color), ['--ind' as string]: (b.indent ?? 0) * 24 + 'px', ['--bgc' as string]: bgColor(b.bg) }}
            onDragOver={e => {
              if (locked || movingBlocks?.pageId !== pageId) return
              if (movingBlocks.ids.some(id => e.currentTarget.closest('[data-block="' + CSS.escape(id) + '"]'))) {
                setDragOver(null)
                return
              }
              e.preventDefault(); e.stopPropagation()
              e.dataTransfer.dropEffect = 'move'
              const box = e.currentTarget.getBoundingClientRect()
              const direction = blockDropAt(box, e.altKey ? e.clientX : box.left + box.width / 2, e.clientY)
              setDragOver(blockDropPrefix[direction] + b.id)
            }}
            onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(null) }}
            onDrop={e => {
              if (locked || movingBlocks?.pageId !== pageId) return
              e.preventDefault(); e.stopPropagation()
              const box = e.currentTarget.getBoundingClientRect()
              const direction = blockDropAt(box, e.altKey ? e.clientX : box.left + box.width / 2, e.clientY)
              moveBlocks(pageId, b.id, col, direction === 'above', direction === 'left' || direction === 'right' ? direction : undefined)
              setDragOver(null)
            }}
          >
            {!locked && (
              <div className="block-gutter">
                <button className="gutter-btn block-handle" draggable onDragStart={e => {
                  e.stopPropagation()
                  movingBlocks = { pageId, source: col, ids: live.current.selIds.includes(b.id) ? live.current.selIds : [b.id] }
                  document.documentElement.classList.add('moving-document-block')
                  e.dataTransfer.effectAllowed = 'move'
                  e.dataTransfer.setData('application/x-deskbase-block', b.id)
                }} onDragEnd={() => { movingBlocks = null; document.documentElement.classList.remove('moving-document-block'); setDragOver(null) }} onClick={e => {
                  e.currentTarget.focus({ preventScroll: true })
                  setHandleMenu(null)
                  const ids = current().map(x => x.id)
                  const at = ids.indexOf(b.id)
                  const anchor = Math.max(0, ids.indexOf(selectionAnchor.current ?? b.id))
                  const old = live.current.selIds
                  const next = e.shiftKey ? ids.slice(Math.min(at, anchor), Math.max(at, anchor) + 1)
                    : e.ctrlKey || e.metaKey ? old.includes(b.id) ? old.filter(id => id !== b.id) : [...old, b.id] : [b.id]
                  useSelection.setState({ page: pageId, ids: next, column: col })
                  if (!e.shiftKey) selectionAnchor.current = b.id
                }} onContextMenu={e => {
                  e.preventDefault()
                  e.stopPropagation()
                  setHandleMenu({ id: b.id, el: e.currentTarget })
                }} onKeyDown={e => {
                  if (e.key === 'Delete' && !e.defaultPrevented) {
                    e.preventDefault()
                    deleteBlocks(pageId, targetsOf(b.id), col)
                  } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
                    e.preventDefault()
                    setHandleMenu({ id: b.id, el: e.currentTarget })
                  }
                }} title="Select block. Right-click for options. Hold Alt while dragging to create columns." aria-label="Select block" aria-pressed={selIds.includes(b.id)}>
                  <Icon name="grip" size={15} stroke={2.4} />
                </button>
              </div>
            )}
            <div className="block-main" data-layout-align={blockAlignment(b)} data-panel-height={b.panelHeight && panelBlock(b) ? true : undefined}
              style={{ width: width < 100 ? `${width}%` : undefined, height: panelBlock(b) ? b.panelHeight : undefined }}>
              {content}
              {!locked && panelBlock(b) && <button type="button" className="inline-panel-resize" title="Resize panel"
                aria-label="Resize panel" onClick={() => setLayoutEditor({id: b.id, ids: [b.id]})}
                onPointerDown={event => {
                  if (event.button !== 0) return
                  const handle = event.currentTarget
                  const frame = handle.parentElement!
                  const available = frame.getBoundingClientRect().width * 100 / width
                  const start = frame.getBoundingClientRect()
                  const x = event.clientX, y = event.clientY, pid = event.pointerId
                  let moved = false
                  handle.setPointerCapture(pid)
                  const move = (e: PointerEvent): void => {
                    if (e.pointerId !== pid || Math.hypot(e.clientX - x, e.clientY - y) < 3 && !moved) return
                    moved = true
                    const alignment = blockAlignment(b)
                    const delta = (e.clientX - x) * (alignment === 'center' ? 2 : alignment === 'right' ? -1 : 1)
                    set(block => {
                      block.layoutWidth = Math.max(10, Math.min(100, Math.round((start.width + delta) * 100 / available)))
                      block.panelHeight = Math.max(48, Math.min(4000, Math.round(start.height + e.clientY - y)))
                    }, 'resize-panel:' + b.id)
                  }
                  const end = (): void => {
                    handle.removeEventListener('pointermove', move)
                    handle.removeEventListener('lostpointercapture', end)
                    if (moved) {
                      const cancelClick = (e: MouseEvent): void => e.stopImmediatePropagation()
                      handle.addEventListener('click', cancelClick, {once:true})
                      setTimeout(() => handle.removeEventListener('click', cancelClick), 0)
                    }
                  }
                  handle.addEventListener('pointermove', move)
                  handle.addEventListener('lostpointercapture', end)
                }}><Icon name="resize" size={13}/></button>}
            </div>
          </div>
        )
        }} />
      })}
      {!locked && sectionBody && <div className={`section-add-block${dragOver==='section-tail' ? ' drop-below' : ''}`}
        onDragOver={event=>{
          if (movingBlocks?.pageId!==pageId || movingBlocks.ids.some(id=>event.currentTarget.closest(`[data-block="${CSS.escape(id)}"]`))) return
          event.preventDefault()
          event.stopPropagation()
          event.dataTransfer.dropEffect='move'
          setDragOver('section-tail')
        }} onDragLeave={()=>setDragOver(null)} onDrop={event=>{
          if (movingBlocks?.pageId!==pageId) return
          event.preventDefault()
          event.stopPropagation()
          moveBlocks(pageId,undefined,col,false)
          setDragOver(null)
        }}>
        <Button small kind="ghost" icon="plus" className="section-insert-button" onClick={()=>openBlockPicker()}>Add block</Button>
      </div>}
      {!locked && <div className="blocks-tail" role="button" tabIndex={0} aria-label="Insert a block"
        onContextMenu={event => showInsertContext(event)} onKeyDown={event => {
          if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
            event.preventDefault()
            setInsertContext({ anchor: event.currentTarget })
          } else if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            openBlockPicker(undefined, false, event.altKey && event.shiftKey)
          }
        }} onClick={() => {
          const last = blocks[blocks.length - 1]
          if (!last || last.text || last.type !== 'p') insertAfter(last?.id ?? '')
          else focusBlock(last.id)
        }} /> }

      {slash && (
        <Popover anchor={slash.el} onClose={() => setSlash(null)} width={250}>
          <div className="slash-menu" ref={slashMenu}>
            <Menu
              onClose={() => setSlash(null)}
              items={groupedBlockItems(slashMatches(slash.q), item => applyInsert(slash.id, item,slash.q))}
            />
          </div>
        </Popover>
      )}
      {!locked && layoutEditor && layoutBlock && layoutAnchor && <Popover anchor={layoutAnchor} side="right" width={330} className="block-actions-popover" onClose={closeBlockLayout}>
        <div className="pad strong">Block layout</div>
        <div className="modal-body">
          <BlockLayoutFields block={layoutBlock} narrowOnAlign={b => !TEXT_TYPES.has(b.type) && b.type !== 'button' && b.type !== 'equation'}
            set={(recipe, key) => edit(list => {
              for (const block of list) if (layoutEditor.ids.includes(block.id)) recipe(block)
            }, key)} />
        </div>
        <div className="modal-foot block-layout-footer"><Button small onClick={closeBlockLayout}>Done</Button></div>
      </Popover>}
      {!locked && addressEditor && (() => {
        const block = blocks.find(b => b.id === addressEditor)
        if (!block) return null
        return <Modal title={block.type === 'embed' ? 'Embed settings' : 'Change address'} width={470} onClose={() => setAddressEditor('')}>
          <div className="modal-body form">
            <UrlInput placeholder="Address" initial={block.url ?? ''} onSubmit={url => {
              if (url !== block.url) setBlock(block.id, b => { b.url = url; b.meta = undefined })
              setAddressEditor('')
            }} />
            {block.type === 'embed' && <label>Frame height<select className="input" value={block.embedHeight ?? ''} onChange={e => {
              const value = Number(e.target.value)
              setBlock(block.id, b => { b.embedHeight = value || undefined })
            }}>
              <option value="">Automatic</option><option value={240}>Compact</option><option value={400}>Medium</option><option value={640}>Tall</option>
            </select></label>}
          </div>
        </Modal>
      })()}
      {fmt && !locked && !slash && !mention && (
        createPortal(
        <div className="fmt-bar" style={{ top: Math.max(8, Math.min(fmt.top - 42, window.innerHeight - 46)), left: Math.max(8, Math.min(fmt.left, window.innerWidth - 300)) }} onMouseDown={(e) => e.preventDefault()}>
          <button title="Bold (Ctrl B)" onClick={() => wrapSel(fmt.id, '**', '**')}><Icon name="bold" size={14} /></button>
          <button title="Italic (Ctrl I)" onClick={() => wrapSel(fmt.id, '*', '*')}><Icon name="italic" size={14} /></button>
          <button title="Strike-through (Ctrl Shift X)" onClick={() => wrapSel(fmt.id, '~~', '~~')}><s className="fmt-s">S</s></button>
          <button title="Code (Ctrl E)" onClick={() => wrapSel(fmt.id, '`', '`')}><Icon name="code" size={14} /></button>
          <button title="Link (Ctrl K)" onClick={() => linkSel(fmt.id)}><Icon name="link" size={14} /></button>
          <span className="fmt-sep" />
          {INLINE_COLORS.map((c) => <button key={c} className="fmt-color" title={c[0].toUpperCase() + c.slice(1)} onClick={() => paintSel(fmt.id, c)}><span style={{ color: `var(--tc-${c})` }}>A</span></button>)}
          <button className="fmt-color" title="Highlight (Ctrl Shift H)" onClick={() => paintSel(fmt.id, 'yellow', true)}><span className="fmt-hl">A</span></button>
          <button title="No color" onClick={() => paintSel(fmt.id, null)}><Icon name="x" size={13} /></button>
        </div>,
        document.body)
      )}
      {mention && mentionOptions(mention).length > 0 && (
        <Popover anchor={mention.el} onClose={() => setMention(null)} width={260}>
          <Menu onClose={() => setMention(null)} items={mentionOptions(mention).map((o) => ({ label: o.label, icon: o.icon, hint: o.hint, onClick: () => pickMention(o.insert) }))} />
        </Popover>
      )}
      {handleMenu && (
        <Popover anchor={handleMenu.el} onClose={() => setHandleMenu(null)} side="right" className="block-actions-popover" width={244}>
          <div className="block-action-search">
            <Icon name="search" size={14} />
            <input className="input-bare grow" autoFocus placeholder={showSkills ? 'Search skills' : 'Search actions'} aria-label={showSkills ? 'Search skills' : 'Search block actions'} value={blockActionSearch} onChange={e => setBlockActionSearch(e.target.value)}
              onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); e.currentTarget.parentElement?.nextElementSibling?.querySelector<HTMLButtonElement>('button')?.focus() } }} />
          </div>
          <Menu onClose={() => { if (showSkills) return; setShowSkills(false) }} items={(showSkills ? [
            { label: 'Back to actions', icon: 'left', onClick: () => { setShowSkills(false); setBlockActionSearch('') } },
            ...BLOCK_SKILLS.map(skill => ({ ...skill, onClick: () => { ask(handleMenu.id, skill.prompt); setHandleMenu(null) } })),
            ...skills.map(skill => ({ label: skill.name, icon: skill.icon, onClick: () => {
              ask(handleMenu.id, 'Apply this skill to the selected content.', skill.id); setHandleMenu(null)
            } }))
          ] : menuFor(handleMenu.id).map(item => item.label === 'Skills' ? item : { ...item, onClick: item.onClick ? () => { setHandleMenu(null); item.onClick?.() } : undefined }))
            .filter(item => !blockActionSearch.trim() || item.label.toLowerCase().includes(blockActionSearch.trim().toLowerCase()))} />
          {!showSkills && !blockActionSearch && (() => {
            const b = blocks.find((x) => x.id === handleMenu.id)
            if (!b) return null
            const ts = new Set(targetsOf(b.id))
            const paint = (fn: (x: Block) => void): void => edit((bs) => { for (const x of bs) if (ts.has(x.id)) fn(x) })
            return <>
              {TEXT_TYPES.has(b.type) && (
                <div className="turn-into">
                  <div className="color-label">Turn into</div>
                  <div className="turn-grid">
                    {DOCUMENT_BLOCKS.flatMap(s=>s.choices??[s]).filter((s) => TEXT_TYPES.has(s.type)).map((s) => (
                      <button key={s.label} className={`turn-btn ${s.type === b.type ? 'active' : ''}`} title={s.label} onClick={() => { [...ts].forEach((t) => changeType(t, s.type)); setHandleMenu(null) }}>
                        <Icon name={s.icon} size={15} />
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {b.type === 'todo' && <div className="color-rows">
                <div className="color-label">Checkbox icon</div>
                <OptionalColor label="To-do icon color" value={b.iconColor} onChange={color => paint(x => { if (x.type === 'todo') x.iconColor = color })} />
              </div>}
              <ColorRows text={b.color} bg={b.bg} onText={(c) => paint((x) => { x.color = c || undefined })} onBg={(c) => paint((x) => { x.bg = c || undefined })} />
            </>
          })()}
        </Popover>
      )}
    </div>
  )
}

function SectionBlock({block,pageId,locked,compatibleOnly,set}: {
  block:Block; pageId:string; locked?:boolean; compatibleOnly?:boolean; set:(edit:(block:Block)=>void,key?:string)=>void
}):JSX.Element {
  const bodyId = useId()
  const root = useRef<HTMLElement>(null)
  const open = block.open!==false
  const children = block.cols?.[0] ?? EMPTY
  useEffect(()=>{
    if (open || !children.length) return
    const reveal = (event:Event):void=>{
      if (event instanceof CustomEvent && typeof event.detail==='string' && findBlock(children,event.detail)) {
        set(section=>{section.open=true})
      }
    }
    window.addEventListener('desk:reveal-block',reveal)
    return ()=>window.removeEventListener('desk:reveal-block',reveal)
  },[open,children,set])
  return <section className="page-section" ref={root} aria-label={block.text.trim() || 'Untitled section'}>
    <header className="page-section-header">
      <button type="button" className="icon-btn section-disclosure" aria-label={open ? 'Collapse section' : 'Expand section'}
        aria-expanded={open} aria-controls={bodyId} onClick={()=>set(section=>{section.open=!open})}>
        <Icon name={open ? 'down' : 'right'} size={15}/>
      </button>
      {locked ? <h2 className="page-section-title">{block.text.trim() || 'Untitled section'}</h2> :
        <textarea rows={1} className="autotext bt page-section-title" aria-label="Section title" placeholder="Section title" value={block.text}
          ref={element=>{if(element)refs.set(block.id,element);else refs.delete(block.id)}}
          onChange={event=>set(section=>{section.text=event.target.value.replace(/[\r\n]+/g,' ')},'section-title:'+block.id)}
          onKeyDown={event=>{
            if (event.key!=='Enter' || event.nativeEvent.isComposing) return
            event.preventDefault()
            if (!open) set(section=>{section.open=true})
            const first = children[0]
            if (first && (TEXT_TYPES.has(first.type) || first.type==='section')) focusBlock(first.id,'start')
            else requestAnimationFrame(()=>root.current?.querySelector<HTMLElement>('.page-section-body :is(input, textarea, .section-insert-button)')?.focus())
          }}/>}
    </header>
    <div id={bodyId} className="page-section-body" hidden={!open}>
      {open && <BlockEditor pageId={pageId} locked={locked} compatibleOnly={compatibleOnly} col={{block:block.id,index:0}} sectionBody />}
    </div>
  </section>
}

function InlineTool({ block, pageId, locked, onPick, set }: { block: Block; pageId: string; locked?: boolean; onPick: (id: string) => void; set:(edit:(draft:Block)=>void)=>void }): JSX.Element {
  const target = useData(d => block.ref ? d.pages[block.ref] : undefined)
  const [renaming, setRenaming] = useState(false)
  const [picking, setPicking] = useState(false)
  const [toolMenu,setToolMenu]=useState<{x:number;y:number}|null>(null)
  if (!target || target.deletedAt || target.type === 'doc' || target.id === pageId) {
    return <section className="inline-tool tool-picker">
      <div className="tool-picker-title"><Icon name="pageLink" size={18}/><strong>{block.ref ? 'Tool unavailable' : 'Existing tool'}</strong></div>
      {!locked && <>
        <span className="muted">Choose a tool to show here. Edits sync with the original.</span>
        <PagePicker exclude={pageId} toolsOnly onPick={onPick} />
      </>}
    </section>
  }
  const info = typeInfo(target.type)
  const name = target.title || info.name
  const hidden=block.panelConfig?.hideConfigure===true
  const actions:MenuItem[]=[
    {label:'Switch source',icon:'layers',onClick:()=>setPicking(true)},
    {label:'Rename source',icon:'edit',disabled:target.locked,onClick:()=>setRenaming(true)},
    ...(!target.inlineTool?[{label:'Open original',icon:'external',onClick:()=>openPage(target.id)}]:[]),
    ...(isDesktop&&pagePanel(target)?[{label:'Show on desktop',icon:'monitor',onClick:()=>showPageOnDesktop(target.id)}]:[]),
    {label:hidden?'Show Configure button':'Hide Configure button',icon:'settings',onClick:()=>set(draft=>{(draft.panelConfig??={}).hideConfigure=!hidden})}
  ]
  return <section className="inline-tool tool-linked" aria-label={name} onContextMenu={event=>{
    if(locked||event.defaultPrevented||event.target instanceof Element&&event.target.closest('input,textarea,[contenteditable=true]'))return
    event.preventDefault();event.stopPropagation();setToolMenu({x:event.clientX,y:event.clientY})
  }}>
    <header className="inline-tool-head">
      <Glyph value={target.icon || info.icon} size={17} color={target.iconColor} />
      <strong>{name}</strong>
      <span className="small muted">{info.name}</span>
      {!target.inlineTool && <button className="icon-btn" title="Open original" onClick={() => openPage(target.id)}><Icon name="external" size={15}/></button>}
      {!locked && <Button small kind="ghost" icon="layers" expanded={picking} onClick={() => setPicking(!picking)}>{picking ? 'Cancel' : 'Switch'}</Button>}
      {!locked&&!hidden&&<MenuButton title="Configure" icon="ellipsis" items={actions}/>}
      {toolMenu&&!locked&&<Popover anchor={toolMenu} onClose={()=>setToolMenu(null)}><Menu autoFocus items={actions} onClose={()=>setToolMenu(null)}/></Popover>}
    </header>
    {picking && !locked && <div className="tool-picker">
      <PagePicker exclude={pageId} toolsOnly only={target.type} onPick={id => { onPick(id); setPicking(false) }} />
    </div>}
    {renaming && !locked && <RenameSource page={target} onClose={() => setRenaming(false)} />}
    <div className="inline-tool-body"><ToolBody key={target.id} page={target} embedded layoutReadOnly={locked}
      projectNotes={target.type === 'project' && target.blocks.some(block => block.text || block.type !== 'p' || block.tags?.length)
        ? <BlockEditor pageId={target.id} locked={locked || target.locked} /> : undefined} /></div>
  </section>
}

/** A database shown right in the page, like Notion's inline databases. */
function InlineDatabase({ block, pageId, locked, set }: { block: Block; pageId: string; locked?: boolean; set: (fn: (b: Block) => void, key?: string) => void }): JSX.Element {
  const target = useData((d) => (block.ref ? d.pages[block.ref] : undefined))
  const dbs = useData((d) => Object.values(d.pages).filter((p) => p.type === 'database' && !p.deletedAt && p.id !== pageId).length)
  const [picking, setPicking] = useState(false)
  const [renaming, setRenaming] = useState(false)
  if (!block.ref || !target || target.deletedAt || target.type !== 'database') {
    if (locked) return <div />
    return (
      <div className="block-empty">
        <Icon name="database" size={16} />
        <span>{block.ref ? 'This database was deleted' : 'Database'}</span>
        {dbs > 0 && <Button small kind="ghost" onClick={() => setPicking((v) => !v)}>Show an existing one</Button>}
        {picking && <PagePicker exclude={pageId} only="database" onPick={(id) => set((b) => { b.ref = id })} />}
      </div>
    )
  }
  return (
    <div className="inline-db">
      <header className="inline-tool-head inline-db-title">
        <Glyph value={target.icon || 'database'} size={17} color={target.iconColor || undefined} />
        <strong>{target.title || 'Untitled database'}</strong>
        {!locked && <MenuButton title="Database options" icon="ellipsis" items={[
          { label: 'Rename source', icon: 'edit', disabled: target.locked, onClick: () => setRenaming(true) },
          { label: 'Switch source', icon: 'layers', onClick: () => setPicking(value => !value) },
          ...(!target.inlineTool ? [{ label: 'Open source page', icon: 'pageLink', onClick: () => openPage(target.id) }] : []),
          ...(isDesktop ? [{ label: 'Show on desktop', icon: 'monitor', onClick: () => showPageOnDesktop(target.id) }] : [])
        ]} />}
      </header>
      {picking && !locked && <PagePicker exclude={pageId} only="database" onPick={id => { set(b => { b.ref = id }); setPicking(false) }} />}
      {renaming && !locked && <RenameSource page={target} onClose={() => setRenaming(false)} />}
      <DatabaseView dbId={target.id} embedded layoutReadOnly={locked} />
    </div>
  )
}

/** Notion-style tabs: each tab holds its own blocks. Double-click a tab to rename it, right-click for more. */
function TabsBlock({ block, pageId, locked, compatibleOnly, set }: { block: Block; pageId: string; locked?: boolean; compatibleOnly?: boolean; set: (fn: (b: Block) => void, key?: string) => void }): JSX.Element {
  const tabId = useId()
  const [active, setActive] = useState(0)
  useLayoutEffect(() => {
    const reveal = (event: Event): void => {
      const id = (event as CustomEvent<string>).detail
      const tab = block.cols?.findIndex(blocks => !!findBlock(blocks, id)) ?? -1
      if (tab >= 0) setActive(tab)
    }
    window.addEventListener('desk:reveal-block', reveal)
    return () => window.removeEventListener('desk:reveal-block', reveal)
  }, [block, pageId])
  const [renaming, setRenaming] = useState<number | null>(null)
  const [menu, setMenu] = useState<{ i: number; x: number; y: number } | null>(null)
  const n = Math.max(1, block.cols?.length ?? 1)
  const at = Math.min(active, n - 1)
  const draggedTab = useRef<number | null>(null)
  const [tabTarget, setTabTarget] = useDropHighlight<string>()
  const labels = block.labels ?? []
  const name = (i: number): string => labels[i] || `Tab ${i + 1}`
  const move = (i: number, to: number): void => {
    if (to < 0 || to >= n) return
    set((x) => {
      const cols = x.cols ?? []
      const ls = x.labels ?? cols.map(() => '')
      ;[cols[i], cols[to]] = [cols[to], cols[i]]
      ;[ls[i], ls[to]] = [ls[to], ls[i]]
      x.labels = ls
    })
    clearSelection()
    setActive(to)
  }
  return (
    <div className="tabs-block">
      <div className="tabs-bar" role="tablist" aria-label="Block tabs">
        {Array.from({ length: n }, (_, i) => (renaming === i && !locked ? (
          <input key={i} className="tabs-input" autoFocus value={labels[i] ?? ''} placeholder={`Tab ${i + 1}`}
            onChange={(e) => set((x) => { const ls = x.labels ?? []; while (ls.length < n) ls.push(''); ls[i] = e.target.value; x.labels = ls }, 'tabname:' + block.id)}
            onBlur={() => setRenaming(null)} onKeyDown={e => {
              if (e.key !== 'Enter' && e.key !== 'Escape') return
              e.preventDefault()
              setRenaming(null)
              requestAnimationFrame(() => document.getElementById(`${tabId}-${i}`)?.focus())
            }} />
        ) : (
          <button key={i} type="button" role="tab" id={`${tabId}-${i}`} aria-controls={tabId + '-panel'} aria-selected={i === at}
            tabIndex={i === at ? 0 : -1} className={`tabs-tab ${i === at ? 'active' : ''} ${tabTarget === String(i) ? 'drop-target-tab' : ''}`}
            onKeyDown={e => {
              if (e.key === 'F2' && !locked) { e.preventDefault(); setRenaming(i); return }
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
              e.preventDefault()
              const next = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : (i + (e.key === 'ArrowRight' ? 1 : n - 1)) % n
              setActive(next)
              document.getElementById(`${tabId}-${next}`)?.focus()
            }}
            draggable={!locked} onDragStart={e => {
              e.stopPropagation(); draggedTab.current = i; e.dataTransfer.setData('application/x-deskbase-tab', block.id); e.dataTransfer.effectAllowed = 'move'
            }} onDragEnd={() => { draggedTab.current = null }} onDragOver={e => {
              const drag = movingBlocks
              if (locked || (draggedTab.current === null && (drag?.pageId !== pageId || drag.ids.includes(block.id)))) return
              e.preventDefault(); e.stopPropagation()
              e.dataTransfer.dropEffect = 'move'
              setTabTarget(String(i))
            }} onDragLeave={e => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setTabTarget(null)
            }} onDrop={e => {
              if (locked) return
              if (draggedTab.current !== null) {
                e.preventDefault(); e.stopPropagation()
                move(draggedTab.current, i)
                draggedTab.current = null
              } else if (movingBlocks?.pageId === pageId) {
                e.preventDefault(); e.stopPropagation()
                moveBlocks(pageId, undefined, { block: block.id, index: i }, false)
                setActive(i)
              }
              setTabTarget(null)
            }} onClick={() => setActive(i)} onDoubleClick={() => !locked && setRenaming(i)}
            onContextMenu={(e) => { if (locked) return; e.preventDefault(); setMenu({ i, x: e.clientX, y: e.clientY }) }}>
            {name(i)}
          </button>
        )))}
        {!locked && (
          <button className="tabs-add" title="Add a tab" onClick={() => { set((x) => { x.cols = [...(x.cols ?? []), [{ id: uid(), type: 'p', text: '' }]]; x.labels = [...(x.labels ?? []), ''] }); setActive(n); setRenaming(n) }}>
            <Icon name="plus" size={13} stroke={2} />
          </button>
        )}
      </div>
      <div className="tabs-body" role="tabpanel" id={tabId + '-panel'} aria-labelledby={`${tabId}-${at}`}>
        <BlockEditor key={at} pageId={pageId} locked={locked} compatibleOnly={compatibleOnly} col={{ block: block.id, index: at }} />
      </div>
      {menu && (
        <Popover anchor={menu} onClose={() => setMenu(null)} width={200}>
          <Menu onClose={() => setMenu(null)} items={[
            { label: 'Rename', icon: 'edit', onClick: () => setRenaming(menu.i) },
            { label: 'Move left', icon: 'left', disabled: menu.i === 0, onClick: () => move(menu.i, menu.i - 1) },
            { label: 'Move right', icon: 'right', disabled: menu.i >= n - 1, onClick: () => move(menu.i, menu.i + 1) },
            { divider: true, label: '' },
            { label: 'Delete tab', icon: 'trash', danger: true, disabled: n <= 1, onClick: () => confirmAction({
              title: 'Delete page tab?',
              message: 'This removes the tab and all of its blocks. You can use Undo to restore them.',
              action: 'Delete tab',
              confirm: () => {
                set(x => {
                  if ((x.cols?.length ?? 0) <= 1) return
                  x.cols?.splice(menu.i, 1)
                  x.labels?.splice(menu.i, 1)
                })
                clearSelection()
                setActive(Math.max(0, menu.i - 1))
              }
            }) }
          ]} />
        </Popover>
      )}
    </div>
  )
}

function TableBlock({ block, locked, onEdit }: { block: Block; locked?: boolean; onEdit: (fn: (rows: string[][]) => void) => void }): JSX.Element {
  const [cellMenu, setCellMenu] = useState<{ row: number; col: number; anchor: HTMLElement | { x: number; y: number } } | null>(null)
  const rows = block.rows?.length ? block.rows : [['']]
  const width = Math.max(1, ...rows.map((r) => r.length))
  const pad = (r: string[]): string[] => [...r, ...Array(width - r.length).fill('')]
  const fix = (rs: string[][]): void => { rs.forEach((r, i) => { if (r.length < width) rs[i] = pad(r) }) }
  const cellActions = (row: number, col: number): MenuItem[] => {
    const addRow = (at: number): void => onEdit(rs => { fix(rs); rs.splice(at, 0, Array(width).fill('')) })
    const addCol = (at: number): void => onEdit(rs => { fix(rs); rs.forEach(r => r.splice(at, 0, '')) })
    const remove = (kind: 'row' | 'column', filled: boolean, perform: () => void): void => {
      if (filled) confirmAction({ title: 'Delete ' + kind + '?', message: 'This removes the text in these cells. You can use Undo to restore it.', action: 'Delete ' + kind, confirm: perform })
      else perform()
    }
    return [
      { label: 'Insert row above', icon: 'plus', onClick: () => addRow(row) },
      { label: 'Insert row below', icon: 'plus', onClick: () => addRow(row + 1) },
      { label: 'Insert column to the left', icon: 'plus', onClick: () => addCol(col) },
      { label: 'Insert column to the right', icon: 'plus', onClick: () => addCol(col + 1) },
      { divider: true, label: '' },
      { label: 'Delete row', icon: 'trash', danger: true, disabled: rows.length <= 1, onClick: () =>
        remove('row', rows[row].some(Boolean), () => onEdit(rs => { if (rs.length > 1) rs.splice(row, 1) })) },
      { label: 'Delete column', icon: 'trash', danger: true, disabled: width <= 1, onClick: () =>
        remove('column', rows.some(r => !!r[col]), () => onEdit(rs => { fix(rs); rs.forEach(r => r.splice(col, 1)) })) }
    ]
  }
  return (
    <div className="tbl-wrap">
      <table className="tbl">
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri} className={ri === 0 ? 'tbl-head' : ''}>
              {pad(r).map((c, ci) => (
                <td key={ci} onContextMenu={e => {
                  if (locked) return
                  e.preventDefault(); e.stopPropagation()
                  setCellMenu({ row: ri, col: ci, anchor: { x: e.clientX, y: e.clientY } })
                }} onKeyDown={e => {
                  if (locked || (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10'))) return
                  e.preventDefault(); e.stopPropagation()
                  setCellMenu({ row: ri, col: ci, anchor: e.currentTarget })
                }}>
                  <AutoText className="tbl-cell" onPaste={e=>{
                    const text=e.clipboardData.getData('text/plain')
                    if(locked || !text.includes('\t'))return
                    e.preventDefault()
                    const cells=text.replace(/\r\n?/g,'\n').replace(/\n$/,'').split('\n').map(row=>row.split('\t'))
                    onEdit(rs=>{
                      cells.forEach((values,dy)=>{
                        const dest=rs[ri+dy] ?? (rs[ri+dy]=[])
                        while(dest.length<ci)dest.push('')
                        values.forEach((value,dx)=>{dest[ci+dx]=value})
                      })
                    })
                  }} value={c} onChange={(v) => onEdit((rs) => { fix(rs); rs[ri][ci] = v })} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {cellMenu && !locked && <Popover anchor={cellMenu.anchor} onClose={() => setCellMenu(null)} width={240}>
        <Menu autoFocus onClose={() => setCellMenu(null)} items={cellActions(cellMenu.row, cellMenu.col)} />
      </Popover>}
    </div>
  )
}

/** Elements a selection box never starts on: text, controls and embedded content. */
const NO_BOX = 'textarea, input, select, button, a, iframe, img, label, [role="link"], .rich, .page-top, .page-cover, .subpages, .tbl-wrap, .embed, .img-block, .bookmark, .equation-out, .block-gutter, .inline-tool, .inline-db, .inline-connection, .inline-panel, .backlinks, .synced-from, .page-link, .check, .page-picker, .popover, .modal, .row-props'

/** Hold the mouse on an empty part of the page and drag: a box selects the blocks it touches. */
function useBlockSelection(pageId: string, root: React.RefObject<HTMLDivElement>, locked?: boolean): { x: number; y: number; w: number; h: number } | null {
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  useEffect(() => {
    const doc = root.current
    const scroller = doc?.closest<HTMLElement>('.scroll')
    if (!doc || !scroller) return
    let start: { x: number; y: number; top: number } | null = null
    let textRange: { row:HTMLElement; editor:HTMLElement; column?:ColumnRef } | null = null
    let textActive = false
    let keyboardRange: { ids:string[]; anchor:number; edge:number } | undefined
    let active = false
    let last = { x: 0, y: 0 }
    let raf = 0
    let eatClick = false
    const select = (ids: string[], column?: ColumnRef): void => {
      const cur = useSelection.getState()
      if (cur.page !== pageId || cur.column !== column || cur.ids.join() !== ids.join()) {
        useSelection.setState({ page: pageId, ids, column })
      }
    }
    const update = (): void => {
      if (textRange) {
        const {row,editor,column} = textRange
        const rows = Array.from(editor.querySelectorAll<HTMLElement>(':scope > .block'))
        const first = rows.indexOf(row)
        if (first<0) return
        let lastIndex = rows.findIndex(item=>item.getBoundingClientRect().bottom>last.y)
        if (lastIndex<0) lastIndex=rows.length-1
        if (!textActive && lastIndex===first) return
        if (!textActive) {
          textActive=true
          const field = document.activeElement
          if (field instanceof HTMLTextAreaElement && row.contains(field)) {
            field.setSelectionRange(field.selectionStart,field.selectionStart)
            field.blur()
          }
          window.getSelection()?.removeAllRanges()
          raf=requestAnimationFrame(tick)
        }
        select(rows.slice(Math.min(first,lastIndex),Math.max(first,lastIndex)+1).map(item=>item.dataset.block!),column)
        return
      }
      if (!start) return
      const sy = start.y - (scroller.scrollTop - start.top)
      const x1 = Math.min(start.x, last.x), x2 = Math.max(start.x, last.x)
      const y1 = Math.min(sy, last.y), y2 = Math.max(sy, last.y)
      setBox({ x: x1, y: y1, w: x2 - x1, h: y2 - y1 })
      const els = [...doc.querySelectorAll<HTMLElement>(':scope > .blocks > .block')]
      select(els.filter((el) => { const r = el.getBoundingClientRect(); return r.bottom > y1 && r.top < y2 && r.right > x1 && r.left < x2 }).map((el) => el.dataset.block!))
    }
    // Near the top or bottom edge the page scrolls while the box is dragged.
    const tick = (): void => {
      if (!active && !textActive) return
      const r = scroller.getBoundingClientRect()
      const edge = 46
      const v = last.y < r.top + edge ? -Math.ceil((r.top + edge - last.y) / 3) : last.y > r.bottom - edge ? Math.ceil((last.y - r.bottom + edge) / 3) : 0
      if (v) { scroller.scrollTop += v; update() }
      raf = requestAnimationFrame(tick)
    }
    const down = (e: MouseEvent): void => {
      if (e.defaultPrevented) return
      if (e.button !== 0) return
      const t = e.target as HTMLElement
      if (!scroller.contains(t) || t.closest('.popover, .modal')) return
      if (t === scroller && e.offsetX >= scroller.clientWidth) return // the scrollbar
      eatClick=false
      if (t.closest(NO_BOX)) {
        if (!t.closest('.block-gutter')) clearSelection()
        const row = t.closest<HTMLElement>('.block')
        const editor = row?.parentElement
        if (t.closest('textarea.bt,.rich') && row && editor?.classList.contains('blocks') && doc.contains(editor)) {
          const owner = editor.dataset.columnOwner
          textRange={row,editor,column:owner ? {block:owner,index:Number(editor.dataset.columnIndex)} : undefined}
          last={x:e.clientX,y:e.clientY}
        }
        return
      }
      clearSelection()
      start = { x: e.clientX, y: e.clientY, top: scroller.scrollTop }
      last = { x: e.clientX, y: e.clientY }
      e.preventDefault()
    }
    const move = (e: MouseEvent): void => {
      if (textRange) {
        last={x:e.clientX,y:e.clientY}
        update()
        if (textActive) e.preventDefault()
        return
      }
      if (!start) return
      last = { x: e.clientX, y: e.clientY }
      if (!active && Math.hypot(last.x - start.x, last.y - start.y) > 5) {
        active = true
        ;(document.activeElement as HTMLElement | null)?.blur?.()
        raf = requestAnimationFrame(tick)
      }
      if (active) update()
    }
    const up = (): void => {
      if (active || textActive) eatClick = true
      start = null
      active = false
      textRange = null
      textActive = false
      cancelAnimationFrame(raf)
      setBox(null)
    }
    const click = (e: MouseEvent): void => { if (eatClick) { eatClick = false; e.stopPropagation(); e.preventDefault() } }
    const key = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null
      if (e.defaultPrevented || doc.closest('[data-tab-active="false"]') || useApp.getState().overlay || document.querySelector('[aria-modal="true"]') ||
          target?.closest?.('.inline-tool, .inline-connection, .inline-panel, .popover, .modal') ||
          (target && target !== document.body && !doc.contains(target))) return
      const typing = !!(e.target as HTMLElement)?.closest?.('input, textarea, select, [contenteditable]')
      const mod = e.ctrlKey || e.metaKey
      const k = e.key.toLowerCase()
      const sel = useSelection.getState()
      const column = sel.page === pageId && sel.ids.length ? sel.column : undefined
      const blocks = listOf(getData().pages[pageId], column) ?? []
      if (mod && k === 'a' && !typing) { e.preventDefault(); select(blocks.map(b => b.id), column); return }
      if (sel.page !== pageId || !sel.ids.length || typing) return
      const ids = new Set(sel.ids)
      const picked = blocks.filter(b => ids.has(b.id))
      if (!picked.length) { clearSelection(); return }
      const edit = (fn: (bs: Block[]) => void): void => updatePage(pageId, p => {
        const list = listOf(p, column)
        if (!p.locked && list) fn(list)
      })
      const remove = (): void => deleteBlocks(pageId, sel.ids, column)
      if (e.altKey && !locked && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault()
        edit(bs => {
          const up = e.key === 'ArrowUp'
          const order = up ? [...bs] : [...bs].reverse()
          for (const block of order) {
            if (!ids.has(block.id)) continue
            const at = bs.indexOf(block), next = at + (up ? -1 : 1)
            if (bs[next] && !ids.has(bs[next].id)) [bs[next], bs[at]] = [bs[at], bs[next]]
          }
        })
      } else if (e.key === 'Escape') { e.preventDefault(); clearSelection() }
      else if ((e.key === 'Backspace' || e.key === 'Delete') && !locked) { e.preventDefault(); remove() }
      else if (mod && (k === 'c' || k === 'x')) {
        e.preventDefault()
        void navigator.clipboard.writeText(blocksToText(picked)).then(() => {
          if (k === 'x' && !locked) remove()
        }).catch(() => toast('Clipboard unavailable.', { kind: 'error' }))
      } else if (mod && k === 'd' && !locked) {
        e.preventDefault()
        const copies = picked.map(cloneBlock)
        edit((bs) => { const lastIdx = Math.max(...picked.map((p) => bs.findIndex((x) => x.id === p.id))); bs.splice(lastIdx + 1, 0, ...copies) })
        select(copies.map((c) => c.id),column)
      } else if (e.key === 'Tab' && !locked) {
        e.preventDefault()
        edit((bs) => { for (const b of bs) if (ids.has(b.id) && ['p', 'todo', 'bullet', 'number'].includes(b.type)) b.indent = Math.max(0, Math.min(4, (b.indent ?? 0) + (e.shiftKey ? -1 : 1))) })
      } else if (e.key === 'Enter') {
        e.preventDefault()
        clearSelection()
        if (picked[0]) focusBlock(picked[0].id)
      } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !mod) {
        e.preventDefault()
        const idx = blocks.map((b) => b.id)
        const ends = picked.map((p) => idx.indexOf(p.id))
        const up = e.key==='ArrowUp'
        const first = Math.min(...ends), last = Math.max(...ends)
        const range = e.shiftKey && keyboardRange?.ids===sel.ids ? keyboardRange : undefined
        const edge = range?.edge ?? (up ? first : last)
        const at = Math.max(0,Math.min(idx.length-1,edge+(up ? -1 : 1)))
        if (e.shiftKey) {
          const anchor = range?.anchor ?? (up ? last : first)
          select(idx.slice(Math.min(anchor,at),Math.max(anchor,at)+1),column)
          keyboardRange={ids:useSelection.getState().ids,anchor,edge:at}
        } else {
          select([idx[at]],column)
          keyboardRange=undefined
        }
      }
    }
    window.addEventListener('mousedown', down)
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
    window.addEventListener('click', click, true)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('mousedown', down)
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
      window.removeEventListener('click', click, true)
      window.removeEventListener('keydown', key)
      cancelAnimationFrame(raf)
      clearSelection()
    }
  }, [pageId, locked])
  return box
}

export function QuickPageNote({ pageId }: { pageId: string }): JSX.Element {
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState('')
  if (!adding) return <div className="view-note"><Button small kind="ghost" icon="plus" onClick={() => setAdding(true)}>Add a note</Button></div>
  return <form className="view-note view-note-form" onSubmit={event => {
    event.preventDefault()
    const note = text.trim()
    if (!note) return
    act(d => {
      const page = d.pages[pageId]
      if (!page || page.deletedAt) return
      page.blocks.push({ id: uid(), type: 'p', text: note })
      page.updatedAt = Date.now()
    })
    setText('')
    setAdding(false)
  }}>
    <textarea className="input" autoFocus aria-label="New note" placeholder="Write a note" value={text}
      onChange={event => setText(event.target.value)} />
    <div className="row gap-xs">
      <Button type="submit" kind="primary" small disabled={!text.trim()}>Add note</Button>
      <Button small kind="ghost" onClick={() => { setText(''); setAdding(false) }}>Cancel</Button>
    </div>
  </form>
}

export function DocPage({ pageId }: { pageId: string }): JSX.Element {
  const locked = useData((d) => d.pages[pageId]?.locked)
  const root = useRef<HTMLDivElement>(null)
  const box = useBlockSelection(pageId, root, locked)
  const showWords = useData(d => d.pages[pageId]?.view?.wordCount !== false)
  const words = useData(d=>countWords(d.pages[pageId]?.blocks ?? []))
  useEffect(() => {
    // Focus the first block of a fresh empty page.
    const page = (window as any).__lastCreated
    if (page === pageId && root.current?.closest('[data-tab-active="true"]')) {
      const first = root.current.querySelector<HTMLTextAreaElement>('.blocks textarea')
      first?.focus()
    }
  }, [pageId])
  return (
    <div className="doc" ref={root}>
      <BlockEditor pageId={pageId} locked={locked} />
      {locked && <QuickPageNote pageId={pageId} />}
      {showWords && words > 0 && <div className="doc-foot">{words} {words === 1 ? 'word' : 'words'}</div>}
      {box && createPortal(<div className="select-box" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />, document.body)}
    </div>
  )
}

export function clearChecked(pageId: string): void {
  act((d) => { const p = d.pages[pageId]; if (p) p.blocks = p.blocks.filter((b) => !(b.type === 'todo' && b.checked)) })
}
