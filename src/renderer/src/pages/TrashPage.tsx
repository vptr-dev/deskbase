import { useState } from 'react'
import { confirmAction } from '../lib/confirmation'
import { typeInfo } from '../lib/defaults'
import { purgePages, restorePage, toast, useData } from '../store'
import { Glyph, Icon } from '../components/Icon'
import { Button } from '../components/ui'

export function TrashPage(): JSX.Element {
  const pages = useData(d => d.pages)
  const [query, setQuery] = useState('')
  const deleted = Object.values(pages).filter(page => {
    const parent = page.rowOf || page.parentId
    return !!page.deletedAt && !(parent && pages[parent]?.deletedAt)
  }).sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0))
  const filtered = deleted.filter(page => (page.title || 'Untitled').toLowerCase().includes(query.trim().toLowerCase()))
  return <div className="page page-trash">
    <header className="page-header"><h1 className="page-title static">Trash</h1></header>
    {!deleted.length ? <p className="muted">Trash is empty.</p> : <section className="trash-card glass" aria-label="Deleted pages">
      <div className="trash-toolbar">
        <div className="trash-search"><Icon name="search" size={15} /><input className="input" type="search" aria-label="Search Trash" placeholder="Search deleted pages" value={query} onChange={e => setQuery(e.target.value)} /></div>
        <Button small kind="ghost" icon="trash" onClick={() => confirmAction({
          title: 'Empty Trash?',
          message: 'This permanently deletes all pages in Trash and their contents.',
          action: 'Delete forever',
          confirm: () => purgePages(deleted.map(page => page.id))
        })}>Empty Trash</Button>
      </div>
      {filtered.length ? <ul className="trash-list">
        {filtered.map(page => {
          const title = page.title || 'Untitled'
          const parent = pages[page.rowOf || page.parentId || '']
          return <li className="trash-entry" key={page.id}>
            <Glyph value={page.icon || typeInfo(page.type).icon} size={18} />
            <div className="trash-entry-name">
              <strong>{title}</strong>
              <small className="muted">{parent ? parent.title + ' · ' : ''}{page.deletedAt ? new Date(page.deletedAt).toLocaleDateString() : ''}</small>
            </div>
            <Button small kind="ghost" icon="restore" title={'Restore ' + title} onClick={() => {
              restorePage(page.id)
              toast('Restored ' + title)
            }}>Restore</Button>
            <Button small kind="ghost" icon="trash" title={'Permanently delete ' + title} onClick={() => confirmAction({
              title: 'Permanently delete page?',
              message: 'This permanently deletes "' + title + '" and its contents.',
              action: 'Delete forever',
              confirm: () => purgePages([page.id])
            })} />
          </li>
        })}
      </ul> : <p className="muted trash-empty">No deleted pages match your search.</p>}
    </section>}
  </div>
}
