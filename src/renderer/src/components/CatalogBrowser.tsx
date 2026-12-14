import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { cardTags, catalogTagNames } from '../lib/catalogTags'
import { CONN_INFO } from '../lib/connections'
import type { PageCatalogItem } from '../lib/pageCatalog'
import { useData } from '../store'
import type { Connection } from '../types'
import { CatalogTagEditor, CatalogTagLabels, type CatalogTagCard } from './CatalogTagEditor'
import { Icon } from './Icon'
import { Button } from './ui'

export interface CatalogEntry {
  id: string
  group: string
  icon: string
  label: string
  description?: string
  keywords?: string
  tags?: string[]
  tagKey?: string
  fallbackTagKey?: string
  chosen?: boolean
  choose: (query: string) => void
  matchesQuery?: (query: string) => boolean
  pinned?: boolean
  togglePin?: () => void
}

const collapsedGroups = new Set(['Connections', 'Panel views', 'Panel tools'])

export function pageCatalogEntry(item: PageCatalogItem, choose: () => void): CatalogEntry {
  return { id: item.tagKey, tagKey: item.tagKey, label: item.name, icon: item.icon, description: item.desc,
    group: item.group, keywords: item.keywords, choose }
}

export function connectionCatalog(connections: Connection[], choose: (id?: string, name?: string) => void): CatalogEntry[] {
  const group = 'Connections'
  return [{ id: 'connection', group, icon: 'plug', label: 'Connection', tagKey: 'page-type:connection',
    description: 'Choose a connection after adding it', choose: () => choose() }, ...connections.map(connection => {
    const info = CONN_INFO[connection.kind]
    const name = connection.name || info.name
    const id = `connection:${connection.id}`
    return { id, tagKey: id, group, icon: info.icon, label: name, description: `${info.name}${connection.off ? ' · Paused' : ''}`,
      choose: () => choose(connection.id, name) }
  })]
}

export function CatalogBrowser({ items, groups, searchLabel, empty, filterTags, focusSearch, searchHint, groupContent, secondarySection, preview }: {
  items: CatalogEntry[]; groups: string[]; searchLabel: string; empty: string
  filterTags?: boolean; focusSearch?: boolean; searchHint?: (query:string)=>string; groupContent?: (group: string) => ReactNode
  secondarySection?: { after: string; title: string; collapse?: boolean }
  preview?: (entry:CatalogEntry)=>ReactNode
}): JSX.Element {
  const [category, setCategory] = useState('')
  const [query, setQuery] = useState('')
  const [tag, setTag] = useState('')
  const [exclude,setExclude] = useState(false)
  const [previewId,setPreviewId] = useState('')
  const [tagEditor, setTagEditor] = useState<{ card?: CatalogTagCard } | null>(null)
  const tagSettings = useData(data => filterTags ? data.settings.catalogTags : undefined)
  const results = useRef<HTMLDivElement>(null)
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const choices = items.map(item => ({ item, tags: filterTags ? cardTags(tagSettings, item.tagKey ?? item.id, item.tags, item.fallbackTagKey) : item.tags ?? [] }))
  const tags = filterTags ? catalogTagNames(tagSettings, choices.flatMap(choice => choice.tags)) : []
  const tagValue = (name: string): string => `tag:${name.toLowerCase()}`
  const selectedTag = tag === 'untagged' || tags.some(name => tagValue(name) === tag) ? tag : ''
  useEffect(() => { if (tag !== selectedTag) setTag(selectedTag) }, [tag, selectedTag])
  const availableGroups = groups.filter(group => items.some(item => item.group === group))
  const currentCategory = availableGroups.includes(category) ? category : ''
  const visible = choices.filter(({ item, tags }) => {
    const text = [item.label, item.description, item.group, item.keywords, ...tags].join(' ').toLowerCase()
    const matchesTag = !selectedTag || (selectedTag === 'untagged' ? !tags.length : tags.some(name => tagValue(name) === selectedTag))
    return (!currentCategory || item.group === currentCategory) && (!selectedTag || matchesTag !== exclude) &&
      (item.matchesQuery ? item.matchesQuery(query) : terms.every(term => text.includes(term)))
  })
  const secondaryGroups = secondarySection ? groups.slice(groups.indexOf(secondarySection.after) + 1) : []
  const firstSecondaryGroup = secondaryGroups.find(group => visible.some(({ item }) => item.group === group))
  const previewEntry = preview && visible.find(({item})=>item.id===previewId)?.item
  return <div className="modal-body creation-browser" data-preview={!!preview || undefined}>
    <nav className="creation-categories" aria-label="Categories">
      <select className="input compact-categories" aria-label="Category" value={currentCategory} onChange={event=>setCategory(event.target.value)}>
        <option value="">All categories</option>
        {availableGroups.map(group=><option key={group}>{group}</option>)}
      </select>
      {['', ...availableGroups].map(group => <button type="button" className="chip-btn" key={group} aria-pressed={currentCategory === group}
        onClick={() => setCategory(group)}>{group || 'All'}</button>)}
    </nav>
    <div className="creation-results" ref={results}>
      <div className="catalog-search-row">
        <div className="creation-search"><Icon name="search" size={15} />
          <input autoFocus={focusSearch} type="search" className="input" aria-label={searchLabel} placeholder={searchLabel} value={query} onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key !== 'ArrowDown' && (e.key !== 'Enter' || !terms.length)) return
              const first = Array.from(results.current?.querySelectorAll<HTMLButtonElement>('.type-card') ?? [])
                .find(card => !card.closest('details:not([open])'))
              if (!first) return
              e.preventDefault()
              if (e.key === 'Enter') first.click()
              else first.focus()
            }} />
        </div>
        {filterTags && <>
          <select className="input input-sm" value={selectedTag} aria-label="Filter by tag" onChange={e => setTag(e.target.value)}>
            <option value="">All tags</option>
            <option value="untagged">Untagged</option>
            {tags.map(name => <option key={name} value={tagValue(name)}>{name}</option>)}
          </select>
          {selectedTag && <select aria-label="Tag visibility" className="input input-sm" value={exclude?'hide':'only'} onChange={e=>setExclude(e.target.value==='hide')}>
            <option value="only">Only matching</option><option value="hide">Hide matching</option>
          </select>}
          <Button small kind="ghost" icon="tag" onClick={() => setTagEditor({})}>Manage tags</Button>
        </>}
      </div>
      {groups.map(group => {
        const choices = visible.filter(({ item }) => item.group === group)
        if (!choices.length) return null
        const content = <>
          {groupContent?.(group)}
          <div className="type-grid">{choices.map(({ item, tags }) => {
            const edit = (): void => setTagEditor({ card: {
              key: item.tagKey ?? item.id, label: item.label, inherited: item.tags, fallbackKey: item.fallbackTagKey
            } })
            const card = <button type="button" className="type-card" aria-current={item.chosen || undefined} onClick={() => item.choose(query)}
              onFocus={preview?()=>setPreviewId(item.id):undefined} onMouseEnter={preview?()=>setPreviewId(item.id):undefined}
              aria-keyshortcuts={filterTags ? 'Shift+F10 ContextMenu' : undefined}
              title={filterTags ? 'Right-click to assign tags' : undefined}
              onContextMenu={filterTags ? event => { event.preventDefault(); event.stopPropagation(); event.currentTarget.focus(); edit() } : undefined}
              onKeyDown={filterTags ? event => {
                if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
                event.preventDefault()
                edit()
              } : undefined}>
              <span className="creation-card-info">
                <span className="type-icon"><Icon name={item.icon} size={17} /></span>
                <span className="creation-card-text">
                  <strong>{item.label}</strong>
                  {item.description && <small className="muted">{item.description}</small>}
                </span>
                {item.chosen && <Icon name="check" size={15} />}
              </span>
              {!!tags.length && <span className="catalog-card-tags"><CatalogTagLabels tags={tags} /></span>}
            </button>
            return item.togglePin ? <div key={item.id} className="catalog-pinnable">
              {card}
              <button type="button" className="icon-btn catalog-pin" aria-pressed={!!item.pinned}
                aria-label={`${item.pinned ? 'Unpin' : 'Pin'} ${item.label}`}
                title={item.pinned ? 'Unpin panel' : 'Pin panel'} onClick={item.togglePin}>
                <Icon name={item.pinned ? 'x' : 'pin'} size={13} />
              </button>
            </div> : <div className="catalog-card" key={item.id}>{card}</div>
          })}</div>
        </>
        return <Fragment key={group}>
          {secondarySection && group === firstSecondaryGroup && <h3 className="catalog-secondary-heading">{secondarySection.title}</h3>}
          {(collapsedGroups.has(group) || (secondarySection?.collapse && secondaryGroups.includes(group))) ? <details className="creation-group catalog-collapsible" aria-label={group}
            open={currentCategory === group || terms.length > 0 || !!selectedTag}>
            <summary><Icon name="chevron-right" size={14} />{group}</summary>
            {content}
          </details> : <section className="creation-group" aria-label={group}><h4>{group}</h4>{content}</section>}
        </Fragment>
      })}
      {!visible.length && <div className="catalog-empty muted small"><Icon name="search" size={17} />{searchHint?.(query) || empty}</div>}
    </div>
    {preview && <aside className="catalog-source-preview" aria-label="Panel preview">
      {previewEntry ? preview(previewEntry) : <p className="muted small">Point to a panel or focus it to see what it shows.</p>}
    </aside>}
    {tagEditor && <CatalogTagEditor names={tags} card={tagEditor.card} close={() => setTagEditor(null)} />}
  </div>
}
