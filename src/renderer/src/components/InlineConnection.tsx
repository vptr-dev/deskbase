import { useState } from 'react'
import { openFromClick } from '../lib/tabs'
import { CONN_INFO, notionPagesOf } from '../lib/connections'
import { openView, useData } from '../store'
import type { Block, ConnectionKind } from '../types'
import { Icon } from './Icon'
import { PanelBody } from './PanelBody'
import { Button, Modal, SourceSelect } from './ui'
import { ConnFields } from './WidgetConfig'
import { WidgetActionHost } from './WidgetActionHost'
import { WidgetBody } from './Widgets'

function panelType(kind: Exclude<ConnectionKind, 'notion'>) {
  if (kind === 'calendar') return 'events' as const
  if (kind === 'rss') return 'feed' as const
  return kind
}

export function InlineConnection({ block, locked, patch }: {
  block: Block
  locked?: boolean
  patch: (recipe: (block: Block) => void) => void
}): JSX.Element {
  const [configuring, setConfiguring] = useState(false)
  const connections = useData(d => d.connections)
  const connection = connections.find(c => c.id === block.connectionId)
  const data = useData(d => d)
  const type = connection && connection.kind !== 'notion' ? panelType(connection.kind) : null
  const set = (key: string, value: unknown): void => {
    patch(b => { (b.panelConfig ??= {})[key] = value })
  }
  const widget = {
    id: block.id,
    type: type ?? ('note' as const),
    config: { conns: connection ? [connection.id] : [], count: 8, summary: true, ...block.panelConfig, conn: connection?.id }
  }
  const select = (id: string): void => patch(b => {
    if (connections.find(item => item.id === id)?.kind !== connection?.kind) delete b.panelConfig
    else if (b.panelConfig) delete b.panelConfig.conns
    b.connectionId = id
  })
  const name = block.text || connection?.name || 'Connection'
  return <WidgetActionHost layoutReadOnly={locked} widget={widget} name={name} className="widget embedded-widget inline-connection" aria-label="Inline connection">
    <div className="widget-head">
      <Icon name={connection ? CONN_INFO[connection.kind].icon : 'plug'} size={15} />
      {block.text && !locked && <strong className="inline-connection-title">{block.text}</strong>}
      {locked ? <strong className="grow">{name}</strong>
        : <SourceSelect label="Choose connection" value={block.connectionId ?? ''} onChange={select}
            options={connections.map(c => ({ value: c.id, label: c.name || CONN_INFO[c.kind].name, detail: CONN_INFO[c.kind].name }))} />}
      {!locked && type && <Button small kind="ghost" icon="sliders-horizontal" title="Connection panel settings" onClick={() => setConfiguring(true)} />}
      <button className="icon-btn" title="Manage connections" aria-label="Manage connections" onClick={() => openView('@connections')}><Icon name="plug" size={14} /></button>
    </div>
    <PanelBody>
      {connection?.kind === 'notion' && !connection.off ? (
        <div className="inline-notion-pages">
          {notionPagesOf(data, connection.id).map(page => <button className="nav-item" key={page.id} onClick={e => openFromClick(page.id, e)}><Icon name="file" size={14} />{page.title || 'Untitled'}</button>)}
          <button className="btn btn-sm" onClick={() => openView('@connections')}>Manage synced pages</button>
        </div>
      ) : connection && type && !connection.off ? <WidgetBody key={connection.id} w={widget} setConfig={set} /> : <div className="muted small inline-connection-empty">
        {connection?.off ? 'This connection is paused.' : block.connectionId ? 'This connection is unavailable.' : connections.length ? 'Choose a connection to display.' : 'Set up a connection to display it here.'}
      </div>}
    </PanelBody>
    {configuring && !locked && connection && type && <Modal title="Connection panel settings" width={600} onClose={() => setConfiguring(false)}>
      <div className="modal-body inline-panel-settings">
        <label>Panel name<input className="input" value={block.text} placeholder={connection.name} onChange={event => {
          const title = event.target.value
          patch(b => { b.text = title })
        }} /></label>
        <div className="style-fields"><ConnFields type={type} c={widget.config} set={set} bound={connection.id} /></div>
      </div>
    </Modal>}
  </WidgetActionHost>
}
