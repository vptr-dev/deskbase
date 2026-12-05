import { panelLayout } from '../../../shared/panel-layout'
import { useState } from 'react'
import type { AppData, Block } from '../types'
import { act, getData, openView, useData } from '../store'
import { canEditPanelSource, canonicalPanelSource, editLinkedPanel, linkedPanel, linkedPanelConfig, openPanelSource, panelSources, patchPanelPresentation, type WidgetSource } from '../lib/widgetSources'
import { PanelSourcePicker } from './PanelSourcePicker'
import { fullStyle, widgetClass, widgetVars } from '../lib/widgetStyle'
import { PanelBody } from './PanelBody'
import { WidgetActionHost } from './WidgetActionHost'
import { type AnyWidget, WidgetBody, widgetDef, widgetTitle } from './Widgets'
import { Icon } from './Icon'
import { Button, Modal, useDoc } from './ui'
import { PanelAppearanceFields, PanelSettingsTabs, WidgetConfigFields } from './WidgetConfig'

export function embeddablePanels(data: AppData, pageId?: string) {
  return panelSources(data,panel=>widgetTitle(panel,data).trim() || widgetDef(panel.type).name)
    .filter(panel=>{const origin=canonicalPanelSource(data,panel.source);return !(origin?.page===pageId && origin?.pageView)})
}

export function EmbeddedWidget({ block, pageId, locked, select, patchBlock }: {
  block: Block; pageId?: string; locked?: boolean
  select: (source: WidgetSource) => void; patchBlock: (recipe: (block: Block) => void) => void
}): JSX.Element {
  const data = useData(d => d)
  const native = useDoc() !== document
  const [choosing, setChoosing] = useState(false)
  const [settings, setSettings] = useState(false)
  const [tab, setTab] = useState<'content' | 'layout' | 'style'>('content')
  const source = block.widgetSource
  const link = source && canonicalPanelSource(data,source)
  const w = link && linkedPanel(data,link)
  if (!w || !link) {
    const options = locked ? [] : embeddablePanels(data,pageId)
    const trashed = source?.page && data.pages[source.page]?.deletedAt
    return <div className="embed-widget-picker">
      {(source || locked) && <span className="muted small">{trashed ? 'Source is in Trash.' : 'Panel unavailable'}</span>}
      {!locked && <PanelSourcePicker options={options} source={source} choose={panel => select(canonicalPanelSource(getData(),panel.source) ?? panel.source)} />}
      {!!trashed && <Button small kind="ghost" onClick={()=>openView('@trash')}>Open Trash</Button>}
    </div>
  }
  const base = fullStyle(link.page ? undefined : data.desktop.style, w.style)
  const overrides = block.panelConfig?.panelStyle
  const st = fullStyle(base, overrides)
  const name = widgetTitle(w,data) || widgetDef(w.type).name
  const placement = block.panelConfig ?? {}
  const config = linkedPanelConfig(w,{config:{ ...placement,presentation:{panelLayout:placement.panelLayout,...placement.presentation} }})
  const layout = panelLayout(config.panelLayout)
  const patch = (recipe: (cfg: Record<string,any>) => void): void => act(d => {
    editLinkedPanel(d, link, recipe)
  })
  const setPanel = (key: 'panelStyle', value: unknown): void => patchBlock(block => {
    if (value === undefined) { if (block.panelConfig) delete block.panelConfig[key] }
    else (block.panelConfig ??= {})[key] = value
  })
  const editable = canEditPanelSource(data,link)
  const updateFields = (recipe:(widget:AnyWidget)=>void):void => {
    const edit = (config:typeof w.config):void => {
      const draft={...w,config}
      recipe(draft)
      if (draft.config!==config) {
        for (const key of Object.keys(config)) if (!Object.hasOwn(draft.config,key)) delete config[key]
        Object.assign(config,draft.config)
      }
    }
    if (tab==='layout') patchBlock(block=>{
      const placement = block.panelConfig ??= {}
      if (placement.panelLayout) {
        placement.presentation={panelLayout:placement.panelLayout,...placement.presentation}
        delete placement.panelLayout
      }
      patchPanelPresentation(w.config,placement,edit)
    })
    else if (link.pageView) patchBlock(block=>{
      const placement = block.panelConfig ??= {}
      const config = {...w.config,...placement.sourceView}
      edit(config)
      placement.sourceView=Object.fromEntries(Object.entries(config).filter(([key,value])=>
        !['pageId','dbId','calendarSourceIds'].includes(key) && JSON.stringify(value)!==JSON.stringify(w.config[key])))
    })
    else patch(edit)
  }
  return <WidgetActionHost layoutReadOnly={locked} className={'widget embedded-widget wt-' + w.type + ' ' + widgetClass(st)} data-theme={st.theme === 'auto' ? undefined : st.theme}
    style={widgetVars(st)} widget={{...w,config}} source={link} namedSource={link} name={name} tabIndex={0}
    globalActions={locked ? [] : [
      {label:'Panel settings',icon:'settings',onClick:()=>setSettings(true)},
      {label:'Change linked source',icon:'link',onClick:()=>setChoosing(true)}
    ]}
    patchConfig={editable ? patch : undefined}>
    <div className="widget-head" data-position={layout.title} data-align={layout.titleAlign}>
      {layout.title === 'hidden' || overrides && !st.header ? <div className="spacer" /> : <><Icon name={widgetDef(w.type).icon} size={14} /><strong className="grow">{name}</strong></>}
      <button type="button" className="linked-original" aria-label="Open original" title="Open original" onClick={() => openPanelSource(link,native)}>
        <Icon name="external" size={12} /> <span>Open original</span>
      </button></div>
    <PanelBody config={config} fitToBounds={false}><WidgetBody desktop={native} w={{...w,config}} patchConfig={editable ? patch : undefined} setConfig={(k,v) => patch(c => { c[k] = v })} /></PanelBody>
    {settings && !locked && <Modal title="Embedded panel settings" width={820} className="panel-settings" onClose={() => setSettings(false)}>
      <div className="modal-body"><PanelSettingsTabs value={tab} onChange={setTab} />
        {tab==='content' && <div className="panel-link-card">
          <span>{link.pageView ? 'Options apply to this linked view.' : editable ? 'Content changes sync to every placement.' : 'The source page is locked.'}</span>
          <Button small kind="ghost" icon="external" onClick={()=>openPanelSource(link)}>Open original</Button>
        </div>}
        {tab === 'style' ? <PanelAppearanceFields style={st} inherit={overrides} set={value => setPanel('panelStyle', { ...overrides, ...value })} />
          : (tab==='layout' || editable || link.pageView) && <WidgetConfigFields w={tab==='content' && !link.pageView ? w : {...w,config}}
            section={tab} fixedSource={link.pageView} selfPageId={pageId} set={(key,value)=>updateFields(widget=>{widget.config[key]=value})} patch={updateFields}/>}
      </div>
      <div className="modal-foot">
        {tab === 'layout' && (placement.panelLayout || placement.presentation) && <Button small kind="ghost" onClick={() => patchBlock(block=>{
          if (block.panelConfig) { delete block.panelConfig.panelLayout; delete block.panelConfig.presentation }
        })}>Use source layout</Button>}
        {tab === 'style' && overrides && <Button small kind="ghost" onClick={() => setPanel('panelStyle', undefined)}>Use source appearance</Button>}
        <div className="spacer" /><Button kind="primary" onClick={() => setSettings(false)}>Done</Button>
      </div>
    </Modal>}
    {choosing && !locked && <PanelSourcePicker options={embeddablePanels(data, pageId)} source={source}
      initialOpen onDismiss={() => setChoosing(false)} choose={panel => select(canonicalPanelSource(getData(),panel.source) ?? panel.source)} />}
  </WidgetActionHost>
}
