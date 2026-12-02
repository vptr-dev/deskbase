import { useMemo, useState } from 'react'
import { act, useData } from '../store'
import { cleanTag, tagChoices, TAG_COLOR } from '../lib/tags'
import { Icon } from './Icon'
import { Button, Popover } from './ui'

export function TagList({ tags }: { tags?: string[] }): JSX.Element | null {
  const colors = useData(d => d.tags)
  if (!tags?.length) return null
  return <div className="record-tags">{tags.map(tag => <span className="record-tag" key={tag}>
    <span className="record-tag-dot" style={{ backgroundColor: colors[tag] || TAG_COLOR }} />{tag}
  </span>)}</div>
}

export function TagChoices({ tags, set }: { tags: string[]; set: (tags: string[]) => void }): JSX.Element {
  const data = useData(d => d)
  const options = useMemo(() => [...new Set([...tagChoices(data), ...tags])], [data.tags, data.tasks, data.journal, tags])
  const [query, setQuery] = useState('')
  const name = cleanTag(query)
  const exact = options.find(tag => tag.toLowerCase() === name.toLowerCase())
  const choose = (tag: string): void => {
    const enabled = tags.includes(tag)
    if (!enabled && !data.tags[tag]) act(d => { d.tags[tag] = TAG_COLOR }, { history: false })
    set(enabled ? tags.filter(item => item !== tag) : [...tags, tag])
  }
  return <div className="tag-choices">
    <form className="row gap-xs" onSubmit={e => { e.preventDefault(); e.stopPropagation(); if (name) { choose(exact ?? name); setQuery('') } }}>
      <input className="input input-sm grow" aria-label="Find or create a tag" placeholder="Find or create a tag" value={query} onChange={e => setQuery(e.target.value)} />
      {name && !exact && <Button small type="submit" icon="plus">Create</Button>}
    </form>
    <div className="tag-options">
      {options.filter(tag => !name || tag.toLowerCase().includes(name.toLowerCase())).map(tag =>
        <label className="row gap-xs" key={tag}><input type="checkbox" checked={tags.includes(tag)} onChange={() => choose(tag)} />{tag}</label>)}
    </div>
  </div>
}

export function RecordTags({ tags = [], set, label = 'Edit tags' }: {
  tags?: string[]; set?: (tags: string[]) => void; label?: string
}): JSX.Element | null {
  const [el, setEl] = useState<HTMLButtonElement | null>(null)
  if (!tags.length && !set) return null
  return <div className="record-tags-row">
    <TagList tags={tags} />
    {set && <button className="icon-btn" type="button" title={label} aria-label={label} aria-expanded={!!el}
      onClick={e => setEl(el ? null : e.currentTarget)}><Icon name="tag" size={15} /></button>}
    {el && set && <Popover anchor={el} onClose={reason => { if (reason === 'escape') el.focus(); setEl(null) }} width={255}>
      <TagChoices tags={tags} set={set} />
    </Popover>}
  </div>
}
