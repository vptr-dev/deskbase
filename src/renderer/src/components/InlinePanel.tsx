import { isDesktopOnlyPanel } from '../../../shared/page-panel-sources'
import { panelFamily } from '../../../shared/panel-families'
import { isWorkflowType } from '../lib/workflowBlocks'
import { isDesktop } from '../lib/api'
import { addDesktopWidget } from '../lib/desktop'
import { widgetTitle } from './Widgets'
import { useData } from '../store'
import { useState } from 'react'
import type { Block } from '../types'
import { Icon } from './Icon'
import { PanelBody } from './PanelBody'
import { Button, MenuButton, Modal } from './ui'
import { CatalogBrowser } from './CatalogBrowser'
import { WidgetActionHost } from './WidgetActionHost'
import { WidgetConfigFields } from './WidgetConfig'
import { WIDGETS, WidgetBody } from './Widgets'

const excludedFromInlinePicker = new Set(['dashboard', 'media', 'workspaces', 'network', 'battery', 'system', 'reading', 'mood-board'])

export function InlinePanel({ block, pageId, locked, patch }: {
  block: Block
  pageId: string
  locked?: boolean
  patch: (recipe: (block: Block) => void) => void
}): JSX.Element {
  const data = useData(d => d)
  const [configuring, setConfiguring] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const definition = WIDGETS.find(panel => panel.type === block.panelType)
  if (!definition) {
    const panels = choosing ? WIDGETS.filter(({ type }) => !excludedFromInlinePicker.has(type) && !isDesktopOnlyPanel(type) &&
      (!isWorkflowType(type) || type === 'custom-tracker')) : []
    const items = panels.map(panel => ({
      id: panel.type, label: panel.name, group: panel.group, icon: panel.icon,
      description: panel.desc, keywords: panelFamily(panel.type, false)?.name,
      choose: () => {
        patch(b => { b.panelType = panel.type; b.panelConfig = structuredClone(panel.config ?? {}) })
        setChoosing(false)
      }
    }))
    return <div className="widget inline-panel inline-panel-empty">
      {locked ? 'Panel unavailable' : <Button small icon="layout" onClick={() => setChoosing(true)}>Choose a panel</Button>}
      {choosing && !locked && <Modal title="Choose a panel" width={820} className="creation-dialog" onClose={() => setChoosing(false)}>
        <CatalogBrowser items={items} groups={[...new Set(items.map(item => item.group))]} searchLabel="Search panels"
          empty="No panels match." focusSearch />
      </Modal>}
    </div>
  }
  const widget = {
    id: block.id,
    type: definition.type,
    title: block.text || undefined,
    config: block.panelConfig ?? definition.config ?? {}
  }
  const set = (key: string, value: any): void => {
    patch(b => { (b.panelConfig ??= structuredClone(definition.config ?? {}))[key] = value })
  }
  const patchConfig = (edit:(config:Record<string,any>)=>void):void =>
    patch(b=>edit(b.panelConfig ??= structuredClone(definition.config ?? {})))
  const name = widgetTitle(widget, data) || definition.name
  return <WidgetActionHost layoutReadOnly={locked} widget={widget} name={name} className={'widget inline-panel wt-' + definition.type} aria-label={name + ' panel'}
    patchConfig={patchConfig} source={{page:pageId,id:block.id,block:true}}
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
    <PanelBody fitToBounds={false}><WidgetBody w={widget} setConfig={set} patchConfig={patchConfig} /></PanelBody>
    {configuring && !locked && <Modal title="Panel settings" width={660} onClose={() => setConfiguring(false)}>
      <div className="modal-body inline-panel-settings">
        <div className="inline-panel-fields">
          <label>Panel name<input className="input" value={block.text} placeholder={definition.name} onChange={event => {
            const title = event.target.value
            patch(b => { b.text = title })
          }} /></label>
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
