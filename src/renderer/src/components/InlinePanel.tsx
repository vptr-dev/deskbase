import { useState } from 'react'
import type { Block } from '../types'
import { Icon } from './Icon'
import { PanelBody } from './PanelBody'
import { Button, Modal, SourceSelect } from './ui'
import { WidgetActionHost } from './WidgetActionHost'
import { WidgetConfigFields } from './WidgetConfig'
import { WIDGETS, WidgetBody } from './Widgets'

const desktopOnly = new Set(['list', 'dashboard', 'media', 'workspaces', 'network', 'battery', 'system', 'database', 'dbchart'])
const panels = WIDGETS.filter(definition => !desktopOnly.has(definition.type))

export function InlinePanel({ block, pageId, locked, patch }: {
  block: Block
  pageId: string
  locked?: boolean
  patch: (recipe: (block: Block) => void) => void
}): JSX.Element {
  const [configuring, setConfiguring] = useState(false)
  const definition = WIDGETS.find(panel => panel.type === block.panelType)
  const picker = <SourceSelect label="Panel type" value={definition?.type ?? ''} onChange={type => {
    const next = panels.find(item => item.type === type)
    if (next) patch(b => {
      b.panelType = next.type
      b.panelConfig = structuredClone(next.config ?? {})
    })
  }} options={panels.map(panel => ({
    value: panel.type, label: panel.type === 'calendar' ? 'Calendar' : panel.name, detail: panel.group
  }))} />
  if (!definition) return <div className="widget inline-panel inline-panel-empty">{locked ? 'Panel unavailable' : picker}</div>
  const widget = {
    id: block.id,
    type: definition.type,
    title: block.text,
    config: block.panelConfig ?? definition.config ?? {}
  }
  const set = (key: string, value: any): void => {
    if (locked) return
    patch(b => { (b.panelConfig ??= structuredClone(definition.config ?? {}))[key] = value })
  }
  const name = widget.title || (definition.type === 'calendar' ? 'Calendar' : definition.name)
  return <WidgetActionHost widget={widget} name={name} className={'widget inline-panel wt-' + definition.type} aria-label={name + ' panel'}
    resetTimer={locked ? undefined : () => patch(b => {
      const cfg = b.panelConfig ??= {}
      cfg.endsAt = null
      cfg.left = null
    })}>
    <header className="widget-head">
      <Icon name={definition.icon} size={15} /><strong className="grow">{name}</strong>
      {!locked && <Button small kind="ghost" icon="settings" title="Panel settings" onClick={() => setConfiguring(true)} />}
    </header>
    <PanelBody><WidgetBody w={widget} setConfig={set} locked={locked} /></PanelBody>
    {configuring && !locked && <Modal title="Panel settings" width={660} onClose={() => setConfiguring(false)}>
      <div className="modal-body inline-panel-settings">
        <div className="inline-panel-fields">
          <label>Panel name<input className="input" value={block.text} placeholder={definition.name} onChange={event => {
            const title = event.target.value
            patch(b => { b.text = title })
          }} /></label>
          <label>Panel type{picker}</label>
        </div>
        <WidgetConfigFields w={widget} set={set} selfPageId={pageId} patch={recipe => patch(b => {
          const draft = { ...widget, config: b.panelConfig ??= structuredClone(definition.config ?? {}) }
          recipe(draft)
          b.text = draft.title ?? ''
        })} />
      </div>
    </Modal>}
  </WidgetActionHost>
}
