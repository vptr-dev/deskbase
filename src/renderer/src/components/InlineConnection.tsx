import { useState } from 'react'
import { panelLayout } from '../../../shared/panel-layout'
import { openFromClick } from '../lib/tabs'
import { CONN_INFO, notionPagesOf } from '../lib/connections'
import { openView, useData } from '../store'
import type { Block } from '../types'
import { connectionPanel } from '../lib/widgetSources'
import { Icon } from './Icon'
import { PanelBody } from './PanelBody'
import { Button, Modal, SourceSelect } from './ui'
import { ConnFields, PanelAppearanceFields, PanelLayoutFields, PanelSettingsTabs } from './WidgetConfig'
import { fullStyle, widgetClass, widgetVars } from '../lib/widgetStyle'
import { WidgetActionHost } from './WidgetActionHost'
import { WidgetBody } from './Widgets'

export function InlineConnection({ block, locked, patch }: {
  block: Block
  locked?: boolean
  patch: (recipe: (block: Block) => void) => void
}): JSX.Element {
  const [configuring, setConfiguring] = useState(false)
  const [tab, setTab] = useState<'content' | 'layout' | 'style'>('content')
  const connections = useData(d => d.connections)
  const connection = connections.find(c => c.id === block.connectionId)
  const data = useData(d => d)
  const linked = connectionPanel(block, connections)
  const type = linked?.type
  const set = (key: string, value: unknown): void => {
    patch(b => { (b.panelConfig ??= {})[key] = value })
  }
  const widget = linked ?? { id: block.id, type: 'note' as const, config: {} }
  const select = (id: string): void => patch(b => {
    if (connections.find(item => item.id === id)?.kind !== connection?.kind) {
      const layout = b.panelConfig?.panelLayout
      const style = b.panelConfig?.panelStyle
      b.panelConfig = layout || style ? { panelLayout: layout, panelStyle: style } : undefined
    }
    else if (b.panelConfig) delete b.panelConfig.conns
    b.connectionId = id
  })
  const name = block.text || connection?.name || 'Connection'
  const layout = panelLayout(block.panelConfig?.panelLayout)
  const overrides = block.panelConfig?.panelStyle
  const style = fullStyle(undefined, overrides)
  const showTitle = layout.title !== 'hidden' && (!overrides || style.header)
  return <WidgetActionHost layoutReadOnly={locked} widget={widget} name={name} className={'widget embedded-widget inline-connection' + (overrides ? ' ' + widgetClass(style) : '')}
    style={overrides ? widgetVars(style) : undefined} data-theme={overrides && style.theme !== 'auto' ? style.theme : undefined} aria-label="Inline connection">
    <div className="widget-head" data-position={layout.title} data-align={layout.titleAlign}>
      {showTitle && <Icon name={connection ? CONN_INFO[connection.kind].icon : 'plug'} size={15} />}
      {showTitle && block.text && !locked && <strong className="inline-connection-title">{block.text}</strong>}
      {locked ? showTitle && <strong className="grow">{name}</strong>
        : <SourceSelect label="Choose connection" value={block.connectionId ?? ''} onChange={select}
            options={connections.map(c => ({ value: c.id, label: c.name || CONN_INFO[c.kind].name, detail: CONN_INFO[c.kind].name }))} />}
      {!locked && connection && <Button small kind="ghost" icon="sliders-horizontal" title="Connection panel settings" onClick={() => setConfiguring(true)} />}
      <button className="icon-btn" title="Manage connections" aria-label="Manage connections" onClick={() => openView('@connections')}><Icon name="plug" size={14} /></button>
    </div>
    <PanelBody config={block.panelConfig}>
      {connection?.kind === 'notion' && !connection.off ? (
        <div className="inline-notion-pages">
          {notionPagesOf(data, connection.id).map(page => <button className="nav-item" key={page.id} onClick={e => openFromClick(page.id, e)}><Icon name="file" size={14} />{page.title || 'Untitled'}</button>)}
          <button className="btn btn-sm" onClick={() => openView('@connections')}>Manage synced pages</button>
        </div>
      ) : connection && type && !connection.off ? <WidgetBody key={connection.id} w={widget} setConfig={set} /> : <div className="muted small inline-connection-empty">
        {connection?.off ? 'This connection is paused.' : block.connectionId ? 'This connection is unavailable.' : connections.length ? 'Choose a connection to display.' : 'Set up a connection to display it here.'}
      </div>}
    </PanelBody>
    {configuring && !locked && connection && <Modal title="Connection panel settings" width={740} className="panel-settings" onClose={() => setConfiguring(false)}>
      <div className="modal-body inline-panel-settings">
        <PanelSettingsTabs value={tab} onChange={setTab} />
        {tab === 'layout' ? <PanelLayoutFields current={layout} set={value => set('panelLayout', value)} />
          : tab === 'style' ? <PanelAppearanceFields style={style} inherit={overrides} set={changes => set('panelStyle', { ...overrides, ...changes })} /> : <>
        <label>Panel name<input className="input" value={block.text} placeholder={connection.name} onChange={event => {
          const title = event.target.value
          patch(b => { b.text = title })
        }} /></label>
        {type && <div className="form-grid panel-form"><ConnFields type={type} c={widget.config} set={set} bound={connection.id} /></div>}
        </>}
      </div>
      <div className="modal-foot"><div className="spacer" /><Button kind="primary" onClick={() => setConfiguring(false)}>Done</Button></div>
    </Modal>}
  </WidgetActionHost>
}
