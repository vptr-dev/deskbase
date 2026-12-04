import { isDesktopOnlyPanel } from '../../../shared/page-panel-sources'
import { panelLayout } from '../../../shared/panel-layout'
import { useState } from 'react'
import type { AppData, Block } from '../types'
import { act, openView, useData } from '../store'
import { editLinkedPanel, linkedPanel, namedPagePanels, openPanelSource, pagePath, panelSourceKey, sourceWidget, type WidgetSource } from '../lib/widgetSources'
import { PanelSourcePicker } from './PanelSourcePicker'
import { fullStyle, widgetClass, widgetVars } from '../lib/widgetStyle'
import { PanelBody } from './PanelBody'
import { WidgetActionHost } from './WidgetActionHost'
import { WidgetBody, widgetDef, widgetTitle } from './Widgets'
import { Icon } from './Icon'
import { Button, Modal } from './ui'
import { PanelAppearanceFields, PanelLayoutFields, PanelSettingsTabs } from './WidgetConfig'

export function embeddablePanels(data: AppData, pageId?: string) {
  const options = namedPagePanels(data.pages,panel=>widgetTitle(panel,data).trim() || widgetDef(panel.type).name,data.connections)
    .filter(panel=>!isDesktopOnlyPanel(panel.type) && !(panel.source.page===pageId && panel.source.pageView))
  for (const panel of data.desktop.widgets) {
    if (panel.config.deskLink || isDesktopOnlyPanel(panel.type)) continue
    const source={page:null,id:panel.id}
    options.push({source,key:panelSourceKey(source),type:panel.type,name:widgetTitle(panel,data) || widgetDef(panel.type).name,
      pageName:data.desktop.spaces.find(space=>space.id===panel.space)?.name || 'Desktop'})
  }
  return options
}

export function EmbeddedWidget({ block, pageId, locked, select, patchBlock }: {
  block: Block; pageId?: string; locked?: boolean
  select: (source: WidgetSource) => void; patchBlock: (recipe: (block: Block) => void) => void
}): JSX.Element {
  const data = useData(d => d)
  const [choosing, setChoosing] = useState(false)
  const [settings, setSettings] = useState(false)
  const [tab, setTab] = useState<'layout' | 'style'>('layout')
  const source = block.widgetSource
  const origin = source && !source.block && !source.pageView ? sourceWidget(data,source) : undefined
  const link = (origin?.config.deskLink as WidgetSource | undefined) ?? source
  const w = link && linkedPanel(data,link)
  if (!w || !link || isDesktopOnlyPanel(w.type)) {
    const options = locked ? [] : embeddablePanels(data,pageId)
    const trashed = link?.page && data.pages[link.page]?.deletedAt
    return <div className="embed-widget-picker">
      {(source || locked) && <span className="muted small">{trashed ? 'Source is in Trash.' : 'Panel unavailable'}</span>}
      {!locked && <PanelSourcePicker options={options} source={link} choose={panel => select(panel.source)} />}
      {!!trashed && <Button small kind="ghost" onClick={()=>openView('@trash')}>Open Trash</Button>}
    </div>
  }
  const base = fullStyle(source?.page ? undefined : data.desktop.style, w.style)
  const overrides = block.panelConfig?.panelStyle
  const st = fullStyle(base, overrides)
  const name = widgetTitle(w,data) || widgetDef(w.type).name
  const config = { ...w.config, panelLayout: block.panelConfig?.panelLayout ?? w.config.panelLayout }
  const layout = panelLayout(config.panelLayout)
  const patch = (recipe: (cfg: Record<string,any>) => void): void => act(d => {
    editLinkedPanel(d, link, recipe)
  })
  const setPanel = (key: 'panelLayout' | 'panelStyle', value: unknown): void => patchBlock(block => {
    if (value === undefined) { if (block.panelConfig) delete block.panelConfig[key] }
    else (block.panelConfig ??= {})[key] = value
  })
  return <WidgetActionHost layoutReadOnly={locked} className={'widget embedded-widget wt-' + w.type + ' ' + widgetClass(st)} data-theme={st.theme === 'auto' ? undefined : st.theme}
    style={widgetVars(st)} widget={w} source={link} namedSource={link.page ? link : undefined} name={name}
    patchConfig={link.pageView ? undefined : patch}>
    <div className="widget-head" data-position={layout.title} data-align={layout.titleAlign}>
      {layout.title === 'hidden' || overrides && !st.header ? <div className="spacer" /> : <><Icon name={widgetDef(w.type).icon} size={14} /><strong className="grow">{name}</strong></>}
      {link.page && <button type="button" className="linked-original" aria-label="Open original"
        title={`Open original · ${pagePath(data.pages, link.page)}`} onClick={() => openPanelSource(link)}>
        <Icon name="external" size={12} /> <span>Open original</span>
      </button>}
      {!locked && <>
        <button className="icon-btn" title="Embedded panel layout" onClick={() => setSettings(true)}><Icon name="settings" size={13} /></button>
        <button className="icon-btn" title="Choose a different source" onClick={() => setChoosing(true)}><Icon name="link" size={13} /></button>
      </>}</div>
    <PanelBody config={config}><WidgetBody w={w} patchConfig={patch} setConfig={(k,v) => patch(c => { c[k] = v })} /></PanelBody>
    {settings && !locked && <Modal title="Embedded panel settings" width={820} className="panel-settings" onClose={() => setSettings(false)}>
      <div className="modal-body"><PanelSettingsTabs value={tab} onChange={setTab} sections={['layout', 'style']} />
        {tab === 'layout' ? <PanelLayoutFields current={layout} set={value => setPanel('panelLayout', value)} />
          : <PanelAppearanceFields style={st} inherit={overrides} set={value => setPanel('panelStyle', { ...overrides, ...value })} />}
      </div>
      <div className="modal-foot">
        {tab === 'layout' && block.panelConfig?.panelLayout && <Button small kind="ghost" onClick={() => setPanel('panelLayout', undefined)}>Use source layout</Button>}
        {tab === 'style' && overrides && <Button small kind="ghost" onClick={() => setPanel('panelStyle', undefined)}>Use source appearance</Button>}
        <div className="spacer" /><Button kind="primary" onClick={() => setSettings(false)}>Done</Button>
      </div>
    </Modal>}
    {choosing && !locked && <PanelSourcePicker options={embeddablePanels(data, pageId)} source={link}
      initialOpen onDismiss={() => setChoosing(false)} choose={panel => select(panel.source)} />}
  </WidgetActionHost>
}
