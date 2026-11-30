import { useState } from 'react'
import { RenameSource } from './RenameSource'
import { Icon } from './Icon'
import { useData } from '../store'
import { typeInfo } from '../lib/defaults'
import type { Page } from '../types'
import { PreferenceGroup } from './ui'

export function isCalendarSource(page: Page): boolean {
  return !page.deletedAt && !page.rowOf && !page.template && ['calendar', 'tasks', 'board', 'project'].includes(page.type)
}

export function CalendarSources({ local, feeds, setLocal, setFeeds, hideRename }: {
  hideRename?: boolean
  local?: string[]
  feeds?: string[]
  setLocal: (ids?: string[]) => void
  setFeeds: (ids?: string[]) => void
}): JSX.Element {
  const pages = useData(d => d.pages)
  const [renaming, setRenaming] = useState<string | null>(null)
  const active = renaming ? pages[renaming] : undefined
  const connections = useData(d => d.connections)
  const localSources = Object.values(pages).filter(isCalendarSource)
    .sort((a, b) => a.title.localeCompare(b.title))
    .map(page => ({ id: page.id, name: page.title || 'Untitled', detail: typeInfo(page.type).name }))
  const feedsAvailable = connections.filter(c => c.kind === 'calendar' && !c.off)
    .map(c => ({ id: c.id, name: c.name || 'Calendar', color: c.color }))
  return <div className="calendar-sources">
    <CalendarSourceList label="Calendars and planners" sources={localSources} ids={local} onChange={setLocal} rename={hideRename ? undefined : id => { if (!pages[id]?.locked) setRenaming(id) }} />
    {active && !hideRename && !active.deletedAt && <RenameSource page={active} onClose={() => setRenaming(null)} />}
    {feedsAvailable.length > 0 && <CalendarSourceList label="Connected calendars" sources={feedsAvailable} ids={feeds} onChange={setFeeds} />}
  </div>
}

function CalendarSourceList({ label, sources, ids, onChange, rename }: {
  label: string
  sources: { id: string; name: string; detail?: string; color?: string }[]
  rename?: (id: string) => void
  ids?: string[]
  onChange: (ids?: string[]) => void
}): JSX.Element {
  const selected = sources.filter(source => !ids || ids.includes(source.id))
  return <PreferenceGroup label={label} description={ids === undefined ? 'Showing all' : selected.length + ' of ' + sources.length + ' visible'}>
    <div className="calendar-source-actions">
      <button type="button" className="btn btn-sm" disabled={ids === undefined} onClick={() => onChange(undefined)}>Show all</button>
      <button type="button" className="btn btn-sm" disabled={!selected.length} onClick={() => onChange([])}>Hide all</button>
    </div>
    <div className="calendar-source-list">{sources.map(source => <div className="calendar-source-row" key={source.id}><label>
      <input type="checkbox" checked={!ids || ids.includes(source.id)} onChange={event => {
        const current = ids ?? sources.map(item => item.id)
        onChange(event.target.checked ? [...current, source.id] : current.filter(id => id !== source.id))
      }} />
      {source.color && <span className="calendar-source-dot" style={{ backgroundColor: source.color }} />}
      <span>{source.name}</span>
      {source.detail && <small className="muted">{source.detail}</small>}
    </label>{rename && <button type="button" className="icon-btn" title={'Rename ' + source.name} aria-label={'Rename ' + source.name} onClick={() => rename(source.id)}><Icon name="edit" size={13} /></button>}</div>)}</div>
  </PreferenceGroup>
}
