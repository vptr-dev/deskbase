import { useState } from 'react'
import { connectionPanelType, panelSourceKey, type NamedPanel, type WidgetSource } from '../lib/widgetSources'
import { CONN_INFO } from '../lib/connections'
import { createConnectionPage, openView, useData } from '../store'
import { widgetDef } from './Widgets'
import { Button, Modal } from './ui'
import { CatalogBrowser, type CatalogEntry } from './CatalogBrowser'

export function PanelSourcePicker({ options, source, choose, initialOpen, onDismiss }: {
  options: NamedPanel[]; source?: WidgetSource; choose: (panel: NamedPanel) => void; initialOpen?: boolean; onDismiss?: () => void
}): JSX.Element {
  const [open, setOpen] = useState(!!initialOpen)
  const connections = useData(d => d.connections)
  const selected = options.find(panel => source && panel.key === panelSourceKey(source))
  const close = (): void => { setOpen(false); onDismiss?.() }
  const select = (panel: NamedPanel): void => { choose(panel); close() }
  const entries: CatalogEntry[] = options.map(panel => ({
    id: panel.key, label: panel.name, icon: widgetDef(panel.type).icon, tags: panel.tags,
    tagKey: panel.source.pageView ? `page:${panel.source.id}`
      : `source:${panel.source.block ? 'block' : panel.source.page ? 'panel' : 'desktop'}:${panel.source.id}`,
    fallbackTagKey: panel.connectionId ? `connection:${panel.connectionId}` : undefined,
    group: panel.connectionId ? 'Connections' : panel.source.pageView ? 'Pages' : panel.source.page ? 'Page blocks & panels' : 'Desktop panels',
    description: `${panel.pageName} · ${widgetDef(panel.type).name}`, chosen: panel === selected,
    choose: () => select(panel)
  }))
  for (const connection of connections) {
    const type = connectionPanelType(connection.kind)
    if (!type || connection.off || options.some(panel => panel.connectionId === connection.id)) continue
    const info = CONN_INFO[connection.kind]
    const name = connection.name || info.name
    entries.push({ id: 'connection:' + connection.id, tagKey: 'connection:' + connection.id, group: 'Connections', label: name, icon: info.icon,
      description: `${info.name} · Creates a source page`, choose: () => {
        const source = createConnectionPage(connection.id, name, null, false)
        select({ source, key: panelSourceKey(source), name, pageName: name, type, connectionId: connection.id })
      } })
  }
  return <>
    {!initialOpen && <Button small icon="link" title="Choose a source" onClick={() => setOpen(true)}>{selected?.name || 'Choose a source'}</Button>}
    {open && <Modal title="Choose a source" width={820} className="creation-dialog" onClose={close}>
      <CatalogBrowser items={entries} groups={['Pages', 'Page blocks & panels', ...(entries.some(e => e.group === 'Desktop panels') ? ['Desktop panels'] : []), 'Connections']}
        searchLabel="Search sources" empty="No sources match." filterTags focusSearch />
      <div className="modal-foot"><Button small kind="ghost" icon="plug" onClick={() => { close(); openView('@connections') }}>Manage connections</Button></div>
    </Modal>}
  </>
}
