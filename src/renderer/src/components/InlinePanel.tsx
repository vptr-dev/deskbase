import { isDesktopLauncher } from '../../../shared/desktop-launcher'
import { isDesktop } from '../lib/api'
import { addDesktopWidget } from '../lib/desktop'
import { widgetTitle } from './Widgets'
import { useData } from '../store'
import { useState } from 'react'
import type { Block } from '../types'
import { Icon } from './Icon'
import { PanelBody } from './PanelBody'
import { MenuButton, Modal, SourceSelect } from './ui'
import { WidgetActionHost } from './WidgetActionHost'
import { WidgetConfigFields } from './WidgetConfig'
import { WIDGETS, WidgetBody } from './Widgets'

const desktopOnly = new Set(['desktop-mode', 'dashboard', 'media', 'workspaces', 'network', 'battery', 'system', 'reading'])
const panels = WIDGETS.filter(definition => !desktopOnly.has(definition.type) && !isDesktopLauncher(definition.type))

export function InlinePanel({ block, pageId, locked, patch }: {
  block: Block
  pageId: string
  locked?: boolean
  patch: (recipe: (block: Block) => void) => void
}): JSX.Element {
  const data = useData(d => d)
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
    title: block.text || undefined,
    config: block.panelConfig ?? definition.config ?? {}
  }
  const set = (key: string, value: any): void => {
    patch(b => { (b.panelConfig ??= structuredClone(definition.config ?? {}))[key] = value })
  }
  const name = widgetTitle(widget, data) || definition.name
  return <WidgetActionHost layoutReadOnly={locked} widget={widget} name={name} className={'widget inline-panel wt-' + definition.type} aria-label={name + ' panel'}
    resetTimer={() => patch(b => {
      const cfg = b.panelConfig ??= {}
      cfg.endsAt = null
      cfg.left = null
    })}>
    <header className="widget-head">
      <Icon name={definition.icon} size={15} /><strong className="grow">{name}</strong>
      {!locked && <MenuButton title="Panel options" icon="ellipsis" items={[
        { label: 'Panel settings', icon: 'settings', onClick: () => setConfiguring(true) },
        ...(isDesktop ? [{ label: 'Link to desktop', icon: 'monitor', onClick: () => void addDesktopWidget(widget.type, { config: { deskLink: { page: pageId, id: block.id, block: true } } }) }] : [])
      ]} />}
    </header>
    <PanelBody fitToBounds={false}><WidgetBody w={widget} setConfig={set} /></PanelBody>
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
