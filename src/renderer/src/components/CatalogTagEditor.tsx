import { useState } from 'react'
import { cleanTag } from '../lib/tags'
import { addCatalogTag, assignCatalogTag, cardTags, deleteCatalogTag } from '../lib/catalogTags'
import { confirmAction } from '../lib/confirmation'
import { act, useData } from '../store'
import { isWorkflowType } from '../lib/workflowBlocks'
import { catalogTagNames } from '../lib/catalogTags'
import { Button, Modal, Segmented } from './ui'

export interface CatalogTagCard { key: string; label: string; inherited?: string[]; fallbackKey?: string }

export function CatalogTagLabels({ tags }: { tags: string[] }): JSX.Element {
  return <span className="catalog-tag-labels">
    {tags.map(tag => <span className="catalog-tag-label" key={tag}>{tag}</span>)}
  </span>
}

export function CatalogTagEditor({ names, card, close }: {
  names: string[]
  card?: CatalogTagCard
  close: () => void
}): JSX.Element {
  const [draft, setDraft] = useState('')
  const preferences = useData(d => d.settings.catalogTags)
  const name = cleanTag(draft)
  const duplicate = names.some(tag => tag.toLowerCase() === name.toLowerCase())
  const assigned = card ? cardTags(preferences, card.key, card.inherited, card.fallbackKey) : []
  const checked = new Set(assigned.map(tag => tag.toLowerCase()))
  return <Modal title={card ? `Tags for ${card.label}` : 'Manage picker tags'} width={430} onClose={close}>
    <div className="modal-body catalog-tag-editor">
      <form className="row gap-sm" onSubmit={event => {
        event.preventDefault()
        if (!name || duplicate) return
        act(({ settings }) => {
          const created = addCatalogTag(settings, name)
          if (card && created) assignCatalogTag(settings, card.key, created, true, card.inherited, card.fallbackKey)
        })
        setDraft('')
      }}>
        <input autoFocus className="input grow" aria-label="New tag name" placeholder="New tag" maxLength={60}
          value={draft} onChange={event => setDraft(event.target.value)} />
        <Button type="submit" small icon="plus" disabled={!name || duplicate}>Add tag</Button>
      </form>
      {duplicate && <small role="status" className="muted">That tag already exists.</small>}
      <div className="catalog-tag-options" role="group" aria-label={card ? 'Assign tags' : 'Saved tags'}>
        {names.map(tag => card ? <label key={tag} className="row gap-sm">
          <input type="checkbox" checked={checked.has(tag.toLowerCase())} onChange={event => {
            const enabled = event.target.checked
            act(({ settings }) => assignCatalogTag(settings, card.key, tag, enabled, card.inherited, card.fallbackKey))
          }} />{tag}
        </label> : <div className="row between gap-sm" key={tag}>
          <span>{tag}</span>
          <Button small kind="ghost" icon="trash" title={`Delete tag ${tag}`} onClick={() => confirmAction({
            title: 'Delete picker tag?',
            message: `“${tag}” will be removed from all picker cards.`,
            action: 'Delete tag',
            confirm: () => act(({ settings }) => deleteCatalogTag(settings, tag))
          })} />
        </div>)}
        {!names.length && <small className="muted">No tags yet.</small>}
      </div>
      {!card && <small className="muted">Right-click a card to assign tags. Use Shift+F10 from the keyboard.</small>}
    </div>
    {card && <div className="modal-foot catalog-tag-footer">
      <div className="catalog-tag-summary" role="status" aria-label="Assigned tags">
        {assigned.length ? <CatalogTagLabels tags={assigned} /> : <small className="muted">No tags assigned</small>}
      </div>
      <Button small onClick={close}>Done</Button>
    </div>}
  </Modal>
}

// Keep filtering separate from category order and share tag assignments between pickers.
export function usePanelTags(items: readonly { type: string; name: string }[]) {
  const settings = useData(d => d.settings.catalogTags)
  const [card, setCard] = useState<CatalogTagCard>()
  const [filter, setFilter] = useState('')
  const [exclude, setExclude] = useState(false)
  const inherited = (type: string) => isWorkflowType(type) ? ['Workflow'] : []
  const tagsFor = (type: string) => cardTags(settings, 'panel-type:' + type, inherited(type))
  const names = [...new Set(items.flatMap(item => tagsFor(item.type)))].sort()
  const tag = names.includes(filter) || filter === '*' ? filter : ''
  const matches = (type: string) => {
    const tags = tagsFor(type)
    return !tag || (tag === '*' ? tags.length > 0 : tags.includes(tag)) !== exclude
  }
  const tagProps = ({ type, name }: { type: string; name: string }) => ({
    title: 'Right-click to edit tags',
    onContextMenu: (event: React.MouseEvent) => {
      event.preventDefault()
      event.stopPropagation()
      setCard({ key: 'panel-type:' + type, label: name, inherited: inherited(type) })
    }
  })
  const controls = <>
    <select className="input input-sm" aria-label="Filter by tag" value={tag} onChange={e => setFilter(e.target.value)}>
      <option value="">All tags</option><option value="*">Any tag</option>
      {names.map(name => <option key={name}>{name}</option>)}
    </select>
    {tag && <Segmented small value={exclude ? 'hide' : 'only'} options={[{ value: 'only', label: 'Only' }, { value: 'hide', label: 'Hide' }]} onChange={v => setExclude(v === 'hide')} />}
    {card && <CatalogTagEditor names={catalogTagNames(settings, names)} card={card} close={() => setCard(undefined)} />}
  </>
  return { tagsFor, matches, tagProps, controls }
}
