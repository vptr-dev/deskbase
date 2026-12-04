import { isDesktopOnlyPanel } from '../../../shared/page-panel-sources'
import { panelFamily } from '../../../shared/panel-families'
import { panelLayout } from '../../../shared/panel-layout'
import { isWorkflowType } from '../lib/workflowBlocks'
import { databaseStarter, pageCatalog, pageGroups, type PageCatalogItem } from '../lib/pageCatalog'
import { isDesktop } from '../lib/api'
import { addDesktopWidget } from '../lib/desktop'
import { useData } from '../store'
import { useState } from 'react'
import type { Block } from '../types'
import { Icon } from './Icon'
import { panelCategory } from './NamedSources'
import { PanelBody } from './PanelBody'
import { Button, MenuButton, Modal } from './ui'
import { CatalogBrowser, connectionCatalog, pageCatalogEntry, type CatalogEntry } from './CatalogBrowser'
import { WidgetActionHost } from './WidgetActionHost'
import { PanelAppearanceFields, PanelSettingsTabs, WidgetConfigFields } from './WidgetConfig'
import { fullStyle, widgetClass, widgetVars } from '../lib/widgetStyle'
import { WIDGETS, WidgetBody, widgetDef, widgetTitle } from './Widgets'

const excludedFromInlinePicker = new Set(['dashboard', 'pageview', 'media', 'workspaces', 'network', 'battery', 'system', 'reading', 'mood-board'])
export function inlineWidgetChoices(): typeof WIDGETS {
  return WIDGETS.filter(({ type }) => !excludedFromInlinePicker.has(type) && !isDesktopOnlyPanel(type) &&
    (!isWorkflowType(type) || type === 'custom-tracker'))
}
const panelStarters = [...pageCatalog, databaseStarter]
const essentialsOrder = [
  'page-type:list', 'page-type:database', 'page-type:tasks', 'page-type:calendar',
  'panel-type:custom-tracker', 'panel-type:checklist', 'panel-type:button', 'page-type:doc'
]

export function InlinePanel({ block, pageId, locked, patch, createBlock }: {
  block: Block
  pageId: string
  locked?: boolean
  patch: (recipe: (block: Block) => void) => void
  createBlock: (item: PageCatalogItem) => void
}): JSX.Element {
  const data = useData(d => d)
  const [configuring, setConfiguring] = useState(false)
  const [settingsTab, setSettingsTab] = useState<'content' | 'layout' | 'style'>('content')
  const [choosing, setChoosing] = useState(false)
  const definition = WIDGETS.find(panel => panel.type === block.panelType)
  if (!definition) {
    const choosePanel = (panel: typeof WIDGETS[number]): void => {
      patch(b => { b.panelType = panel.type; b.panelConfig = structuredClone(panel.config ?? {}) })
      setChoosing(false)
    }
    const panels = choosing ? inlineWidgetChoices() : []
    const items: CatalogEntry[] = choosing ? panelStarters.map(item => pageCatalogEntry(item, () => {
      if (!item.creative && item.type === 'doc') choosePanel(widgetDef('pageview'))
      else { setChoosing(false); createBlock(item) }
    })) : []
    items.push(...panels.map(panel => {
      const starter = panelStarters.find(item => !item.creative && item.type === panel.type)
      const id = `panel-type:${panel.type}`
      return { id, tagKey: starter?.tagKey ?? id, label: starter ? `${starter.name} panel` : panel.name,
        group: panelCategory(panel.type, panel.group) === 'Connections' ? 'Connections' : starter ? 'Panel views'
          : panel.group === 'Plan' ? 'Planning' : panel.group === 'Track' ? 'Tracking' : 'Panel tools',
        icon: panel.icon, description: panel.desc, keywords: panelFamily(panel.type, false)?.name, choose: () => choosePanel(panel) }
    }))
    if (choosing) items.push(...connectionCatalog(data.connections, (id, name) => {
      patch(b => {
        b.type = 'connection'
        b.connectionId = id
        b.text = name ?? ''
        delete b.panelType
        delete b.panelConfig
      })
      setChoosing(false)
    }))
    const byId = new Map(items.map(item => [item.id, item]))
    const essentials = essentialsOrder.flatMap(id => {
      const item = byId.get(id)
      if (!item) return []
      return [{ ...item, group: 'Essential panels', ...(id === 'page-type:doc' ? { description: 'Show an existing page here' } : {}) }]
    })
    const custom = items.filter(item => !essentialsOrder.includes(item.id))
    return <div className="widget inline-panel inline-panel-empty">
      {locked ? 'Panel unavailable' : <Button small icon="layout" onClick={() => setChoosing(true)}>Choose a panel</Button>}
      {choosing && !locked && <Modal title="Choose a panel" width={820} className="creation-dialog" onClose={() => setChoosing(false)}>
        <CatalogBrowser items={[...essentials, ...custom]} groups={['Essential panels', ...pageGroups, 'Connections', 'Panel views', 'Panel tools']}
          searchLabel="Search panels" empty="No panels match." secondarySection={{ after: 'Essential panels', title: 'Custom panels' }} filterTags focusSearch />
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
  const layout = panelLayout(widget.config.panelLayout)
  const overrides = widget.config.panelStyle
  const style = fullStyle(undefined, overrides)
  const showTitle = layout.title !== 'hidden' && (!overrides || style.header)
  return <WidgetActionHost layoutReadOnly={locked} widget={widget} name={name}
    style={overrides ? widgetVars(style) : undefined}
    data-theme={overrides && style.theme !== 'auto' ? style.theme : undefined}
    className={`widget inline-panel wt-${definition.type}${overrides ? ' ' + widgetClass(style) : ''}`} aria-label={name + ' panel'}
    patchConfig={patchConfig} source={{page:pageId,id:block.id,block:true}}
    resetTimer={() => patch(b => {
      const cfg = b.panelConfig ??= {}
      cfg.endsAt = null
      cfg.left = null
    })}>
    {(showTitle || !locked) && <header className="widget-head" data-position={layout.title} data-align={layout.titleAlign}>
      {showTitle ? <><Icon name={definition.icon} size={15} /><strong className="grow">{name}</strong></> : <div className="spacer" />}
      {!locked && <MenuButton title="Panel options" icon="ellipsis" items={[
        { label: 'Panel settings', icon: 'settings', onClick: () => setConfiguring(true) },
        ...(isDesktop ? [{ label: 'Link to desktop', icon: 'monitor', onClick: () => void addDesktopWidget(widget.type, { config: { deskLink: { page: pageId, id: block.id, block: true } } }) }] : [])
      ]} />}
    </header>}
    <PanelBody config={widget.config} fitToBounds={false}><WidgetBody w={widget} setConfig={set} patchConfig={patchConfig} /></PanelBody>
    {configuring && !locked && <Modal title="Panel settings" width={860} className="panel-settings" onClose={() => setConfiguring(false)}>
      <div className="modal-body inline-panel-settings">
        <PanelSettingsTabs value={settingsTab} onChange={setSettingsTab} />
        {settingsTab === 'content' && <div className="inline-panel-fields">
          <label>Panel name<input className="input" value={block.text} placeholder={definition.name} onChange={event => {
            const title = event.target.value
            patch(b => { b.text = title })
          }} /></label>
        </div>}
        {settingsTab === 'style' ? <PanelAppearanceFields style={style} inherit={overrides} set={value => set('panelStyle', { ...overrides, ...value })} />
          : <WidgetConfigFields w={widget} section={settingsTab} set={set} selfPageId={pageId} patch={recipe => patch(b => {
          const draft = { ...widget, config: b.panelConfig ??= structuredClone(definition.config ?? {}) }
          recipe(draft)
          b.text = draft.title ?? ''
          b.panelConfig = draft.config
        })} />}
      </div>
      <div className="modal-foot">
        {settingsTab === 'style' && !!overrides && <Button kind="ghost" onClick={() => patch(b => { if (b.panelConfig) delete b.panelConfig.panelStyle })}>Reset style</Button>}
        <div className="spacer" /><Button kind="primary" onClick={() => setConfiguring(false)}>Done</Button>
      </div>
    </Modal>}
  </WidgetActionHost>
}
