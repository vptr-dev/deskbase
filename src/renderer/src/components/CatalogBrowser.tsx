import { useRef, useState, type ReactNode } from 'react'
import { Icon } from './Icon'

export interface CatalogEntry {
  id: string
  group: string
  icon: string
  label: string
  description?: string
  keywords?: string
  tags?: string[]
  chosen?: boolean
  choose: () => void
  pinned?: boolean
  togglePin?: () => void
}

export function CatalogBrowser({ items, groups, searchLabel, empty, filterTags, focusSearch, groupContent }: {
  items: CatalogEntry[]; groups: string[]; searchLabel: string; empty: string
  filterTags?: boolean; focusSearch?: boolean; groupContent?: (group: string) => ReactNode
}): JSX.Element {
  const [category, setCategory] = useState('')
  const [query, setQuery] = useState('')
  const [tag, setTag] = useState('')
  const results = useRef<HTMLDivElement>(null)
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const tags = [...new Set(items.flatMap(item => item.tags ?? []))].sort()
  const selectedTag = tags.includes(tag) ? tag : ''
  const currentCategory = groups.includes(category) ? category : ''
  const visible = items.filter(item => {
    const text = [item.label, item.description, item.group, item.keywords, ...item.tags ?? []].join(' ').toLowerCase()
    return (!currentCategory || item.group === currentCategory) && (!selectedTag || item.tags?.includes(selectedTag)) && terms.every(term => text.includes(term))
  })
  return <div className="modal-body creation-browser">
    <nav className="creation-categories" aria-label="Categories">
      {['', ...groups].map(group => <button type="button" className="chip-btn" key={group} aria-pressed={currentCategory === group}
        onClick={() => setCategory(group)}>{group || 'All'}</button>)}
    </nav>
    <div className="creation-results" ref={results}>
      <div className="catalog-search-row">
        <div className="creation-search"><Icon name="search" size={15} />
          <input autoFocus={focusSearch} type="search" className="input" aria-label={searchLabel} placeholder={searchLabel} value={query} onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key !== 'ArrowDown' && (e.key !== 'Enter' || !terms.length)) return
              const first = results.current?.querySelector<HTMLButtonElement>('.type-card')
              if (!first) return
              e.preventDefault()
              if (e.key === 'Enter') first.click()
              else first.focus()
            }} />
        </div>
        {filterTags && tags.length > 0 && <select className="input input-sm" value={selectedTag} aria-label="Filter by tag" onChange={e => setTag(e.target.value)}>
          <option value="">All tags</option>{tags.map(name => <option key={name}>{name}</option>)}
        </select>}
      </div>
      {groups.map(group => {
        const choices = visible.filter(item => item.group === group)
        if (!choices.length) return null
        return <section key={group} className="creation-group">
          <h4>{group}</h4>
          {groupContent?.(group)}
          <div className="type-grid">{choices.map(item => {
            const card = <button type="button" className="type-card" aria-current={item.chosen || undefined} onClick={item.choose}>
              <span className="type-icon"><Icon name={item.icon} size={17} /></span>
              <span className="creation-card-text">
                <strong>{item.label}</strong>
                {item.description && <small className="muted">{item.description}</small>}
                {!!item.tags?.length && <small className="catalog-tag-text">{item.tags.join(' · ')}</small>}
              </span>
              {item.chosen && <Icon name="check" size={15} />}
            </button>
            return item.togglePin ? <div key={item.id} className="catalog-pinnable">
              {card}
              <button type="button" className="icon-btn catalog-pin" aria-pressed={!!item.pinned} aria-label={`Pin ${item.label}`}
                title={item.pinned ? 'Remove from pinned blocks' : 'Pin block'} onClick={item.togglePin}>
                <Icon name="pin" size={13} />
              </button>
            </div> : <div className="catalog-card" key={item.id}>{card}</div>
          })}</div>
        </section>
      })}
      {!visible.length && <div className="catalog-empty muted small"><Icon name="search" size={17} />{empty}</div>}
    </div>
  </div>
}
