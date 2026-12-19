import { ComputerShortcutFields } from './ComputerShortcuts'
import { HardwareFields } from './HardwarePanels'
import { isMetricPanel, usesCombinedMetrics } from '../lib/systemMetrics'
import { meterShapes, isMeter } from './DataMeters'
import { metrics, rankMetrics } from './PerformancePanels'
import { palettes, paletteStyle } from '../lib/panelDisplay'
import { create } from 'zustand'
import { desktopPointerKeys } from '../../../shared/page-panel-sources'
import { PanelRange, SettingFinder } from './PanelControls'
import { formatValue, valueNow } from '../lib/values'
import { isDesktopLauncher } from '../../../shared/desktop-launcher'
import { activePanelMode, editPanelMode, panelModeConfig } from '../../../shared/panel-families'
import { panelLayout, type PanelLayout } from '../../../shared/panel-layout'
import { PanelViewPicker } from './PanelViewPicker'
import { BrightnessFields } from './BrightnessPanel'
import { SystemFields } from './SystemControls'
import { LauncherCategoriesFields, LauncherLibrarySettings } from './LauncherLibrarySettings'
import { launcherCategories } from '../lib/launcherLibrary'
import { desktopPanelName, useDesk } from '../lib/desktop'
import { canonicalPanelSource, linkedPanel, panelSourceKey, panelSources, type WidgetSource } from '../lib/widgetSources'
import { PanelSourcePicker } from './PanelSourcePicker'
import { photoFoldersOf } from './DesktopMediaPanels'
import { screenTimePeriod, screenTimePeriods } from '../../../shared/desktop-media'
import { isWorkflowType, workflowLayout } from '../lib/workflowBlocks'
import { WorkflowBlockSettings } from './WorkflowBlock'
import { api, isDesktop } from '../lib/api'
import { desktopSpaceName } from '../lib/workspaces'
import { NamedSourceFields } from './NamedSources'
import { ButtonActionFields, CopyRoutine, defaultAction } from './ButtonActions'
import type { PanelButton } from './PersonalWidgets'
import { isService, type ServiceId } from '../../../shared/services'
import { cloneElement, createContext, isValidElement, useContext, useId, useState, type ReactElement, type ReactNode } from 'react'
import { findBlock } from './Blocks'
import { getData, updatePage, openView, setSettings, toast, useData } from '../store'
import type { Place } from '../types'

const setSettingsPlace = (p: Place): void => setSettings((s) => { s.place = p })
import type { DeskMaterial, Page, WidgetStyle } from '../types'
import { STATS, type AnyWidget, flatBlocks, sectionNames, widgetDef, widgetTitle } from './Widgets'
import { createValue } from './Values'
import { Button, Popover, PreferenceGroup, Segmented, SourceSelect, Toggle } from './ui'
import { Icon } from './Icon'
import { chartGroupable } from './DbChart'
import { pickImageData } from '../lib/image'
import { FONT_CHOICES } from '../lib/look'
import { PlaceSearch } from './PanelKit'
import { ENGINES, searchSources, LauncherWidget, type LaunchItem, allZones, launcherItems, localZone, zoneCity } from './PanelKit2'
import { fullStyle, widgetClass, widgetVars } from '../lib/widgetStyle'

const PanelSettingsSection = createContext<'all'|'content'|'layout'>('all')
export const usePanelSettingsSection = () => useContext(PanelSettingsSection)
const layoutFields = new Set(['Style','Look','Layout','Face','Graph','Shape','Marks','Fit','Switch with','Controls','Show monitor names','Labels','Align','Size','Weight','Glass text','Show filenames'])

export function Field({ label, children, sub, layout, dependent }: { dependent?: boolean; label: string; children: ReactNode; sub?: string; layout?: boolean }): JSX.Element | null {
  const section=usePanelSettingsSection()
  const heading = useId()
  const visual=layout ?? layoutFields.has(label)
  if (section==='layout' ? !visual : section==='content' && visual) return null
  const control = isValidElement(children) && (children.type === Toggle || ['input', 'textarea', 'select'].includes(String(children.type)))
    ? children as ReactElement<{ id?: string; 'aria-label'?: string }> : null
  const id = control?.props.id ?? heading + '-input'
  return (
    <div className="panel-field" data-dependent={dependent || undefined}>
      <label id={heading} className="field-label" htmlFor={control ? id : undefined}>{label}{sub && <span className="muted small" data-help>{sub}</span>}</label>
      <div className="row gap-sm wrap field-body" role={control ? undefined : 'group'} aria-labelledby={control ? undefined : heading}>
        {control ? cloneElement(control, { id }) : children}
      </div>
    </div>
  )
}

const panelSections = [
  { value: 'content', label: 'Content' }, { value: 'layout', label: 'Layout' }, { value: 'style', label: 'Appearance' },
  { value: 'place', label: 'Position' }, { value: 'stack', label: 'Stack' }
] as const

export function PanelSettingsTabs<T extends typeof panelSections[number]['value']>({ value, onChange, desktop, sections }: {
  value: T; onChange: (value: T) => void; desktop?: boolean; sections?: readonly T[]
}): JSX.Element {
  const options = (desktop ? panelSections : panelSections.slice(0, 3))
    .filter(item => !sections || sections.includes(item.value as T)).map(item => ({ ...item, value: item.value as T }))
  return <div className="panel-settings-nav">
    <Segmented className="panel-settings-tabs" value={value} onChange={onChange} options={options} />
    <SettingFinder key={value} section={options.find(o => o.value === value)?.label ?? 'Panel'}/>
  </div>
}

function PagePicker({ value, onChange, pages, empty = 'Choose a page', label = 'Page source' }: {
  value: string; onChange: (v: string | null) => void; pages: Page[]; empty?: string; label?: string
}): JSX.Element {
  const all = useData(d => d.pages)
  return <SourceSelect label={label} value={value} onChange={id => onChange(id || null)} options={[
    {value:'',label:empty},
    ...pages.filter(page => !page.template).sort((a,b) => a.title.localeCompare(b.title)).map(page => ({
      value:page.id, label:page.title || 'Untitled',
      detail:page.source?.kind === 'notion' ? 'Notion' : page.parentId && all[page.parentId]?.title !== page.title ? all[page.parentId]?.title : undefined
    }))
  ]}/>
}

/** Settings for what a widget shows. `patch` changes the widget, `set` one config key. */
function PanelMenuPreferences({ type, desktop }: { type:AnyWidget['type']; desktop?: boolean }) {
  const pref=useData(d=>d.settings.panelMenus?.[type])
  const library=desktop ? ['Link panel'] : ['Copy widget text','Save snapshot to page','Link panel']
  if(['tasks','quickadd','agenda','week','calendar'].includes(type))library.unshift('Add a task')
  if(type==='timer')library.unshift('Reset timer')
  if(isService(type) || ['events','feed','github','mail','todoist'].includes(type))library.unshift('Refresh connection')
  const supported=(label:string):boolean=>
    label!=='Embed widget in page' && !(desktop && ['Copy widget text','Copy title','Copy link','Save snapshot to page'].includes(label))
  const choices=[...new Set([...library,...pref?.pinned ?? [],...pref?.hidden ?? []])].filter(supported)
  const pinnedCount=pref?.pinned.filter(supported).length ?? 0
  function set(label:string,mode:string):void{
    setSettings(s=>{
      const menus=s.panelMenus??={}
      const next=menus[type]??={pinned:[],hidden:[]}
      if(mode==='pin' && next.pinned.filter(supported).length>=3)return
      next.pinned=next.pinned.filter(name=>name!==label)
      next.hidden=next.hidden.filter(name=>name!==label)
      if(mode==='pin')next.pinned.push(label)
      if(mode==='hide')next.hidden.push(label)
    })
  }
  if (!choices.length) return null
  return <PreferenceGroup label="Right-click actions">
    <div className="doc-tool-dialog">{choices.map(label=>{
      const pinned=pref?.pinned.includes(label)
      return <label key={label}>{label}<select className="input input-sm" aria-label={label+' menu placement'} value={pinned?'pin':pref?.hidden.includes(label)?'hide':'show'} onChange={e=>set(label,e.target.value)}>
        <option value="show">Show</option><option value="pin" disabled={!pinned && pinnedCount>=3}>Pin to top</option><option value="hide">More actions</option>
      </select></label>
    })}</div>
  </PreferenceGroup>
}

type ConfigProps = {
  w: AnyWidget
  set: (key: string, value: any) => void
  patch: (fn: (w: AnyWidget) => void) => void
  selfPageId?: string
  desktop?: boolean
  fixedSource?: boolean
  section?: 'content' | 'layout'
}

function PanelGroupFields({ id,config,set,patch }: { id:string;config:AnyWidget['config'];set:ConfigProps['set'];patch:ConfigProps['patch'] }): JSX.Element {
  const data = useData(d=>d)
  const [query,search] = useState('')
  const targets:string[] = Array.isArray(config.toggleTargets) ? config.toggleTargets : []
  const choices = data.desktop.widgets.filter(panel=>panel.type!=='panel-toggle').map(panel=>({
    panel, name:desktopPanelName(panel,data), layout:data.desktop.spaces.find(space=>space.id===panel.space)?.name ?? 'Desktop'
  }))
  const visible = choices.filter(item=>(item.name+' '+item.layout).toLowerCase().includes(query.trim().toLowerCase()))
  const reset = (key:string,value:boolean):void=>{
    useDesk.setState(state=>{
      const expandedGroups = {...state.expandedGroups}
      delete expandedGroups[id]
      return {expandedGroups}
    })
    patch(panel=>{panel.config[key]=value;delete panel.config.toggleExpanded})
  }
  return <>
    <Field label="Panels controlled" sub="Choose the desktop placements this button should reveal.">
      {choices.length ? <div className="panel-group-targets">
        {choices.length>5 && <input className="input" type="search" aria-label="Search desktop panels" placeholder="Search desktop panels" value={query} onChange={event=>search(event.target.value)}/>}
        <div className="panel-group-choices">{visible.map(({panel,name,layout})=><label className="list-option" key={panel.id}>
          <input type="checkbox" checked={targets.includes(panel.id)} onChange={event=>set('toggleTargets',event.target.checked
            ? [...targets,panel.id] : targets.filter(target=>target!==panel.id))}/>
          <span>{name}<small className="muted d-block">{layout}{panel.hidden?' · Hidden':''}</small></span>
        </label>)}
        {!visible.length && <span className="muted small">No matching panels.</span>}</div>
      </div> : <span className="muted small">Add a desktop panel first.</span>}
    </Field>
    <Field label="Start expanded"><Toggle checked={config.toggleDefault===true} onChange={value=>reset('toggleDefault',value)}/></Field>
    <Field label="Remember after restarting"><Toggle checked={config.toggleRemember===true} onChange={value=>reset('toggleRemember',value)}/></Field>
    <Field label="Button contents"><Segmented small value={config.toggleLook ?? 'full'} onChange={value=>set('toggleLook',value)}
      options={[{value:'full',label:'Icon and text'},{value:'icon',label:'Icon'},{value:'text',label:'Text'}]}/></Field>
    <Field label="Collapsed label"><input className="input" value={config.toggleOpenLabel ?? ''} placeholder="Show panels" onChange={event=>set('toggleOpenLabel',event.target.value)}/></Field>
    <Field label="Expanded label"><input className="input" value={config.toggleCloseLabel ?? ''} placeholder="Hide panels" onChange={event=>set('toggleCloseLabel',event.target.value)}/></Field>
    <Field label="Show panel count"><Toggle checked={config.toggleCount===true} onChange={value=>set('toggleCount',value)}/></Field>
  </>
}

export function WidgetConfigFields(props: ConfigProps): JSX.Element {
  const {w,patch,desktop}=props
  const mode=activePanelMode(w.type,w.config,!!desktop)
  const patchMode: ConfigProps['patch'] = recipe=>patch(panel=>{
    editPanelMode(panel.type,panel.config,mode,config=>{
      const view={...panel,type:mode,config}
      recipe(view)
      if (view.config!==config) {
        for (const key of Object.keys(config)) if (!Object.hasOwn(view.config,key)) delete config[key]
        Object.assign(config,view.config)
      }
    })
  })
  return <PanelSettingsSection.Provider value={props.section ?? 'all'}>
    {props.section!=='content' && <PanelViewPicker type={w.type} config={w.config} desktop={desktop} patch={edit=>patch(panel=>edit(panel.config))}/>}
    {mode===w.type ? <PanelConfigFields key={mode} {...props}/> : <PanelConfigFields key={mode} {...props}
      w={{...w,type:mode,config:panelModeConfig(w.type,w.config,mode)}} patch={patchMode}
      set={(key,value)=>patchMode(panel=>{panel.config[key]=value})}/>}
    {props.section !== 'content' && <PanelLayoutFields current={w.config.panelLayout} desktop={desktop} set={value => props.set('panelLayout', value)} />}
  </PanelSettingsSection.Provider>
}

// This clipboard lives in the renderer only. Transferring geometry never moves
// panel data, captions or placement-specific header settings.
const useLayoutCopy = create<{ layout?: PanelLayout }>(() => ({}))

const layoutPresets: { name: string; values: PanelLayout }[] = [
  { name: 'Compact', values: { padding:6, gap:4, scale:90, width:100, overflow:'scroll' } },
  { name: 'Roomy', values: { padding:14, gap:10, scale:100, width:100, overflow:'scroll' } },
  { name: 'Fit to panel', values: { padding:10, gap:8, scale:100, width:100, overflow:'fit', minScale:85 } }
]

export function PanelLayoutFields({ current, desktop, set }: { current: unknown; desktop?: boolean; set: (value: PanelLayout) => void }): JSX.Element {
  const layout = panelLayout(current)
  const copied = useLayoutCopy(state => state.layout)
  function copySpacing(): void {
    const { align, vertical, width, padding, scale, overflow, minScale, gap } = layout
    useLayoutCopy.setState({ layout: { align, vertical, width, padding, scale, overflow, minScale, gap } })
    toast('Layout copied. Paste it from another panel’s Layout tab.')
  }
  const update = (next: Partial<PanelLayout>): void => set(panelLayout({ ...layout, ...next }))
  function slider(label: string, key: 'scale' | 'padding' | 'width' | 'minScale' | 'gap', min: number, max: number, fallback: number, unit: string): JSX.Element {
    return <Field label={label} layout>
      <PanelRange label={label} min={min} max={max} value={layout[key] ?? fallback} unit={unit}
        change={n => update({ [key]: n })} automatic={layout[key] === undefined && ['padding','gap'].includes(key)}
        reset={layout[key] === undefined ? undefined : () => update({ [key]: undefined })}/>
    </Field>
  }
  return <section className="panel-content-layout">
    <div className="row wrap gap-sm"><h3 className="grow">Content layout</h3>
      <Button small kind="ghost" icon="copy" onClick={copySpacing}>Copy layout</Button>
      {copied && <Button small kind="ghost" onClick={() => { update(copied); toast('Layout applied') }}>Paste layout</Button>}
      <Button small kind="ghost" disabled={!Object.keys(layout).length} onClick={() => set({})}>Reset layout</Button>
    </div>
    <div className="form-grid panel-form">
      <Field label="Content presets" layout>
        <div className="preset-options">{layoutPresets.map(({ name, values }) =>
          <button key={name} type="button" aria-pressed={Object.entries(values).every(([k,v]) => layout[k as keyof PanelLayout] === v)}
            onClick={() => update(values)}>{name}</button>)}</div>
      </Field>
      <Field label="Horizontal alignment" layout><Segmented small value={layout.align ?? 'auto'}
        options={[{ value: 'auto', label: 'Default' }, { value: 'start', label: 'Left' }, { value: 'center', label: 'Centre' }, { value: 'end', label: 'Right' }]}
        onChange={value => update({ align: value === 'auto' ? undefined : value })} /></Field>
      <Field label="Vertical alignment" layout><Segmented small value={layout.vertical ?? 'auto'}
        options={[{ value: 'auto', label: 'Default' }, { value: 'start', label: 'Top' }, { value: 'center', label: 'Middle' }, { value: 'end', label: 'Bottom' }]}
        onChange={value => update({ vertical: value === 'auto' ? undefined : value })} /></Field>
      {slider('Content scale', 'scale', 25, 300, 100, '%')}
      <Field label="When content overflows" layout><Segmented small value={layout.overflow ?? 'auto'}
        options={[{ value: 'auto', label: 'Default' }, { value: 'fit', label: 'Shrink to fit' }, { value: 'scroll', label: 'Scroll' }, { value: 'clip', label: 'Clip edges' }]}
        onChange={value => update({ overflow: value === 'auto' ? undefined : value })} /></Field>
      {!desktop && <>
        <Field label="Title position" layout><Segmented small value={layout.title ?? 'top'}
          options={[{ value: 'top', label: 'Top' }, { value: 'bottom', label: 'Bottom' }, { value: 'hidden', label: 'Hidden' }]}
          onChange={value => update({ title: value })} /></Field>
        {layout.title !== 'hidden' && <Field dependent label="Title alignment" layout><Segmented small value={layout.titleAlign ?? 'auto'}
          options={[{ value: 'auto', label: 'Default' }, { value: 'start', label: 'Left' }, { value: 'center', label: 'Centre' }, { value: 'end', label: 'Right' }]}
          onChange={value => update({ titleAlign: value === 'auto' ? undefined : value })} /></Field>}
      </>}
    </div>
    <PreferenceGroup label="Fine-tune spacing and text">
      <div className="form-grid panel-form">
        {slider('Content width', 'width', 50, 100, 100, '%')}
        {slider('Inner padding', 'padding', 0, 36, 12, ' px')}
        {slider('Space between items', 'gap', 0, 28, 8, ' px')}
        {(layout.overflow === 'fit' || !layout.overflow) && slider('Smallest fit scale', 'minScale', 15, 100, 70, '%')}
        <Field label="Caption" layout><textarea className="input" rows={2} maxLength={240} value={layout.caption ?? ''}
          placeholder="Optional text shown inside the panel" onChange={e => update({ caption: e.target.value })}/></Field>
        {!!layout.caption?.trim() && <Field dependent label="Caption position" layout><Segmented small value={layout.captionPosition ?? 'bottom'}
          options={[{ value: 'top', label: 'Above content' }, { value: 'bottom', label: 'Below content' }]}
          onChange={value => update({ captionPosition: value })} /></Field>}
      </div>
    </PreferenceGroup>
  </section>
}

function PanelConfigFields({ w, set, patch, selfPageId, section, desktop, fixedSource }: ConfigProps): JSX.Element {
  const [viewName,setViewName]=useState('')
  const [shortcutPreview,setShortcutPreview]=useState<LaunchItem[]|null>(null)
  const [launcherPreview,setLauncherPreview]=useState('row')
  const launcherCategoryList = useId()
  const d = useData((x) => x)
  const c = w.config
  const isWorkflow = isWorkflowType(w.type)
  const instanceKeys=[...desktopPointerKeys,'checkInTime','checkInWeekdays','checkInDays','checkInText','panelQuietFrom','panelQuietUntil','notifyTimerEnd','panelMode','panelModes','endsAt','left','startedAt','elapsed','laps','pinnedEverywhere','visibleInSpaces','displayId','clickThrough','footerButton','stackId','stackFront','stackOrder','stackControls','stackWheel','deskLink','panelLink','presentation','sourceView','toggleTargets','toggleExpanded', ...(fixedSource ? ['pageId','dbId','calendarSourceIds'] : [])]
  const applyLayout = (config: Record<string, any>): void => patch(panel => {
    if (isWorkflow) Object.assign(panel.config, workflowLayout(config))
    else panel.config = { ...structuredClone(config), ...Object.fromEntries(instanceKeys.map(key=>[key,panel.config[key]])) }
  })
  const saveLayout = (): void => {
    const name = viewName.trim()
    if (!name) return
    const config: Record<string, any> = isWorkflow ? workflowLayout(c) : structuredClone(c)
    for (const key of instanceKeys) delete config[key]
    setSettings(s => {
      s.panelViews = [...(s.panelViews ?? []).filter(view => view.type !== w.type || view.name !== name),{ name,type:w.type,config }]
    })
    setViewName('')
  }
  const live = Object.values(d.pages).filter((p) => !p.deletedAt && !p.rowOf && !p.view?.desktopPanelSources)
  const values = Object.values(d.values).sort((a, b) => a.order - b.order)
  const dbs = live.filter((p) => p.type === 'database')
  const lists = live.filter((p) => p.type === 'tasks' || p.type === 'board' || p.type === 'project')
  const docs = live.filter((p) => p.id !== selfPageId)
  const db = c.dbId ? d.pages[c.dbId]?.db : undefined
  const flagProps = db?.props.filter((p) => ['status', 'select', 'multi', 'checkbox'].includes(p.type)) ?? []
  const flagProp = flagProps.find((p) => p.id === c.prop)
  const page = c.pageId ? d.pages[c.pageId] : undefined
  const headings = page ? sectionNames(page.blocks) : []
  const extraPageIds: string[] = Array.isArray(c.extraPages) ? c.extraPages.filter(id => id !== c.pageId && docs.some(p => p.type === 'doc' && p.id === id)) : []
  const tables = page ? flatBlocks(page.blocks).filter((b) => b.type === 'table' && b.rows?.length) : []
  const tableIndex = c.tableId ? tables.findIndex(t=>t.id===c.tableId) : Number(c.table) || 0
  const table = tables[tableIndex]
  const placeField = (
    <Field label="Place" sub={c.place ? '' : d.settings.place ? `Same as other panels: ${d.settings.place.name}` : ''}>
      {c.place && <span className="chip">{c.place.name}</span>}
      {c.place && <Button small kind="ghost" onClick={() => set('place', null)}>Use the shared place</Button>}
      <PlaceSearch compact onPick={(p) => (d.settings.place ? set('place', p) : setSettingsPlace(p))} />
    </Field>
  )

  const valuePicker = () => (
    <Field label="Value">
      <SourceSelect label="Value" value={c.valueId ?? ''} onChange={id => set('valueId', id || null)}
        options={[{value:'',label:'Choose a value'},...values.map(v => ({value:v.id,label:(v.name || 'Untitled') + ' · ' + formatValue(v, valueNow(v, d.settings.weekStart))}))]}/>
      <Button small kind="ghost" icon="plus" onClick={() => { const id = createValue('New value'); set('valueId', id) }}>New value</Button>
    </Field>
  )
  const dbPicker = (withFlag: boolean): JSX.Element => (
    <>
      {!fixedSource && <Field label="Database">
        <PagePicker value={c.dbId ?? ''} pages={dbs} onChange={(v) => patch((x) => { x.config.dbId = v; x.config.viewId = null; x.config.prop = null; x.config.option = null })} />
      </Field>}
      {withFlag && db && (
        <Field label="Count rows where">
          <select className="input input-sm" value={c.prop ?? ''} onChange={(e) => patch((x) => { x.config.prop = e.target.value || null; x.config.option = null })}>
            <option value="">{w.type === 'stat' ? 'All rows' : 'Choose a property'}</option>
            {flagProps.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          {flagProp && flagProp.type !== 'checkbox' && (
            <select className="input input-sm" value={c.option ?? ''} onChange={(e) => set('option', e.target.value || null)}>
              <option value="">Choose…</option>
              {(flagProp.options ?? []).map((o) => <option key={o.id} value={o.id}>is {o.name}</option>)}
            </select>
          )}
          {flagProp?.type === 'checkbox' && <span className="muted small">is checked</span>}
        </Field>
      )}
    </>
  )
  const sectionPicker = page && headings.length > 0 && (
    <Field label="Section" sub="Only what's under one heading or toggle">
      <select className="input input-sm grow" value={c.section ?? ''} onChange={(e) => set('section', e.target.value || null)}>
        <option value="">Whole page</option>
        {[...new Set(headings)].map((h) => <option key={h} value={h}>{h}</option>)}
      </select>
    </Field>
  )

  const editButton = (config: PanelButton, save: (patch: PanelButton) => void): JSX.Element => <>
    <Field label="Button label"><input className="input input-sm" value={config.label ?? ''} placeholder="Button" onChange={e => save({ label: e.target.value })} /></Field>
    <ButtonActionFields action={config.action ?? defaultAction} onChange={action => save({ action })} />
    <CopyRoutine action={config.action ?? defaultAction} label={config.label || 'Routine'}/>
  </>
  return (
    <div className="form-grid panel-form">
      {section!=='layout' && isWorkflowType(w.type) && <div className="workflow-config"><WorkflowBlockSettings type={w.type} config={c} set={set} patch={recipe => patch(widget => recipe(widget.config))} /></div>}
      {section==='layout' && isWorkflowType(w.type) && <>
        <Field layout label="Field layout"><Segmented small value={c.layout ?? 'auto'} onChange={value=>set('layout',value)}
          options={[{value:'auto',label:'Fit panel'},{value:'stacked',label:'Stacked'}]}/></Field>
        <Field layout label="Compact fields"><Toggle checked={!!c.compact} onChange={value=>set('compact',value)}/></Field>
      </>}
      {section!=='layout' && !fixedSource && !(w.type==='quickadd' && lists.length) && <NamedSourceFields key={w.id+w.type} w={w} patch={patch} />}
      {w.type === 'button' && <>
        {section !== 'layout' && editButton(c, changes => patch(widget => { Object.assign(widget.config, changes) }))}
        <Field label="Button style" layout><Segmented small value={c.buttonKind ?? 'primary'}
          options={[{ value: 'primary', label: 'Accent' }, { value: 'default', label: 'Neutral' }, { value: 'ghost', label: 'Plain' }]}
          onChange={value => set('buttonKind', value)} /></Field>
        <Field label="Button width" layout><Segmented small value={c.buttonWidth ?? 'full'}
          options={[{ value: 'full', label: 'Fill space' }, { value: 'fit', label: 'Fit label' }]}
          onChange={value => set('buttonWidth', value)} /></Field>
      </>}
      {w.type === 'wishlist' && <>
        {!fixedSource && <Field label="Wishlist"><PagePicker value={c.pageId ?? ''} pages={live.filter(p => p.type === 'wishlist')} empty="First wishlist" onChange={v => set('pageId', v)} /></Field>}
        <Field label="Wishlist detail" layout><Segmented small value={c.wishlistLayout ?? 'compact'}
          options={[{ value: 'compact', label: 'Compact' }, { value: 'budget', label: 'Budget' }, { value: 'full', label: 'Full page controls' }]}
          onChange={value => set('wishlistLayout', value)} /></Field>
        {c.wishlistLayout==='budget' && <Field dependent layout label="Show priority purchases"><Toggle checked={c.wishBudgetItems!==false} onChange={v=>set('wishBudgetItems',v)}/></Field>}
      </>}
      {(['reading','list','workout','study'] as string[]).includes(w.type) && <>
        <Field layout label="Panel layout"><Segmented small value={c.toolLayout ?? 'page'} onChange={value=>set('toolLayout',value)} options={[
          {value:'page',label:'Full page tools'},
          w.type==='reading' ? {value:'shelf',label:'Reading shelf'} :
          w.type==='list' ? {value:'overview',label:'Entry cards'} :
          w.type==='workout' ? {value:'sessions',label:'Session log'} : {value:'review',label:'Review card'}
        ]}/></Field>
        {w.type==='reading' && c.toolLayout==='shelf' && <Field dependent label="Quick log amount"><input className="input" type="number" min={1} max={1000}
          value={c.readingStep ?? 10} onChange={event=>{if (event.target.valueAsNumber>0) set('readingStep',Math.min(1000,event.target.valueAsNumber))}}/></Field>}
        {w.type==='list' && c.toolLayout==='overview' && <Field dependent layout label="Show visible custom fields">
          <Toggle checked={c.listOverviewFields!==false} onChange={value=>set('listOverviewFields',value)}/></Field>}
        {w.type==='workout' && c.toolLayout==='sessions' && <Field dependent layout label="Compare previous weight">
          <Toggle checked={c.workoutComparison!==false} onChange={value=>set('workoutComparison',value)}/></Field>}
        {w.type==='study' && c.toolLayout==='review' && <Field dependent layout label="Show next review date">
          <Toggle checked={c.studyShowNext!==false} onChange={value=>set('studyShowNext',value)}/></Field>}
      </>}
      {['reading', 'workout', 'list', 'study'].includes(w.type) && (!c.toolLayout || c.toolLayout==='page') && <Field label="Source page shortcut" layout>
        <Segmented small value={c.toolShortcut ?? 'hidden'}
          options={[{ value: 'hidden', label: 'Hidden' }, { value: 'top', label: 'Top' }, { value: 'bottom', label: 'Bottom' }]}
          onChange={value => set('toolShortcut', value)} />
      </Field>}
      {w.type === 'mood-board' && <>
        {!fixedSource && <Field label="Linked board"><SourceSelect label="Linked board" value={c.blockId ?? ''}
          options={panelSources(d,p=>p.title || 'Mood board').filter(s=>s.type==='mood-board' && s.source.block && s.source.page)
            .map(s=>({value:s.source.id,label:s.name,detail:s.pageName}))}
          onChange={id=>{
            const item=panelSources(d,p=>p.title || 'Mood board').find(s=>s.source.block && s.source.id===id)
            if (item) patch(x=>{x.config.pageId=item.source.page;x.config.blockId=id})
          }}/></Field>}
        <Field label="Board layout" layout><Segmented small value={c.boardPanelLayout ?? 'source'}
          options={[{ value: 'source', label: 'Use source' }, { value: 'canvas', label: 'Canvas' }, { value: 'gallery', label: 'Gallery' }, {value:'strip',label:'Card strip'}]}
          onChange={value => set('boardPanelLayout', value)} /></Field>
        {c.boardPanelLayout==='strip' && <Field layout dependent label="Show card notes"><Toggle checked={c.boardStripNotes!==false} onChange={v=>set('boardStripNotes',v)}/></Field>}
        <Field label="Show open board button" layout><Toggle checked={c.boardOpenButton !== false} onChange={value => set('boardOpenButton', value)} /></Field>
      </>}
      {w.type === 'tracker' && <>
        <Field label="Tracker"><SourceSelect label="Tracker" value={c.metricId ?? ''} onChange={id => set('metricId',id)} options={[
          {value:'',label:'First tracker'},
          ...Object.values(d.metrics).filter(m => live.some(p => p.id === m.pageId && !p.template)).map(m => ({
            value:m.id,label:m.name,detail:d.pages[m.pageId]?.title !== m.name ? d.pages[m.pageId]?.title : undefined
          }))
        ]}/></Field>
        <Field label="Quick log amount"><input className="input input-sm" type="number" step="any" min="0.01" value={c.step ?? 1} onChange={e => { if (e.target.valueAsNumber > 0) set('step', e.target.valueAsNumber) }} /></Field>
      </>}
      {w.type === 'tracker' && <>
        <Field label="Tracker layout" layout><Segmented small value={c.trackerLayout ?? 'today'} onChange={v=>set('trackerLayout',v)}
          options={[{value:'today',label:'Today'},{value:'ledger',label:'Daily ledger'}]}/></Field>
        {c.trackerLayout==='ledger' && <Field layout dependent label="Days shown"><Segmented small value={c.trackerDays ?? 7} onChange={v=>set('trackerDays',v)}
          options={[{value:7,label:'7 days'},{value:14,label:'14 days'}]}/></Field>}
        <Field label="Show" layout>
          <Chip label="Daily goal" on={c.trackerGoal !== false} onChange={value => set('trackerGoal', value)} />
          <Chip label="Logging controls" on={c.trackerLogging !== false} onChange={value => set('trackerLogging', value)} />
        </Field>
        {c.trackerLogging !== false && <Field dependent label="Logging controls position" layout><Segmented small value={c.trackerControls ?? 'bottom'}
          options={[{ value: 'top', label: 'Top' }, { value: 'bottom', label: 'Bottom' }]}
          onChange={value => set('trackerControls', value)} /></Field>}
      </>}
      {w.type === 'value' && <>{valuePicker()}
        <Field layout label="Goal display" sub="For values with a target and Show goal enabled."><Choice value={c.valueLook ?? 'bar'} onChange={v=>set('valueLook',v)} options={[{value:'bar',label:'Bar'},...meterShapes]}/></Field>
        <Field label="Step"><input className="input input-sm w-80" type="number" step="any" value={c.step ?? 1} onChange={(e) => set('step', Number(e.target.value) || 1)} /></Field>
        <Field label="Show" layout>
          <Chip label="Value name" on={c.valueName !== false} onChange={value => set('valueName', value)} />
          <Chip label="Show goal" on={c.valueGoal !== false} onChange={value => set('valueGoal', value)} />
          <Chip label="Small chart" on={c.showChart !== false} onChange={value => set('showChart', value)} />
          <Chip label="Adjust buttons" on={c.valueControls !== false} onChange={value => set('valueControls', value)} />
        </Field>
        {c.showChart!==false && <Field layout dependent label="Chart range"><Segmented small value={c.valueDays ?? 14} onChange={v=>set('valueDays',v)}
          options={[7,14,30,90].map(value=>({value,label:value+' days'}))}/></Field>}
      </>}
      {w.type === 'chart' && <>
        <Field label="Show">
          <select className="input input-sm" value={c.source ?? 'tasks'} onChange={(e) => set('source', e.target.value)}>
            <option value="tasks">Tasks completed</option>
            <option value="habits">Habits done</option>
            <option value="focus">Focus minutes</option>
            <option value="value">A value</option>
            <option value="metric">A tracker</option>
          </select>
        </Field>
        {c.source === 'value' && <>{valuePicker()}<Field dependent label="Running total"><Toggle checked={!!c.cumulative} onChange={(v) => set('cumulative', v)} /></Field></>}
        {c.source === 'metric' && (
          <Field dependent label="Tracker">
            <SourceSelect label="Tracker" value={c.metricId ?? ''} onChange={id => set('metricId',id || null)}
              options={[{value:'',label:'Choose a tracker'},...Object.values(d.metrics).filter(m => !d.pages[m.pageId]?.deletedAt).map(m => ({value:m.id,label:m.name}))]}/>
          </Field>
        )}
        <Field label="Days"><Segmented small value={c.days ?? 14} onChange={(v) => set('days', v)} options={[7, 14, 30, 90].map((n) => ({ value: n, label: String(n) }))} /></Field>
        <Field label="Style"><Choice value={c.kind ?? 'bar'} onChange={(v) => set('kind', v)} options={[{ value: 'bar', label: 'Bars' }, { value: 'line', label: 'Line' }, {value:'steps',label:'Steps'}, {value:'stems',label:'Lollipop'}]} /></Field>
        <Field label="Show total" layout><Toggle checked={c.chartTotal !== false} onChange={value => set('chartTotal', value)} /></Field>
      </>}
      {w.type === 'progress' && <>
        <Field label="Track"><Segmented small value={c.source ?? 'value'} onChange={(v) => set('source', v)} options={[{ value: 'value', label: 'Value vs goal' }, { value: 'db', label: 'Database rows' }]} /></Field>
        {(c.source ?? 'value') === 'value' ? valuePicker() : dbPicker(true)}
        <Field label="Progress display" layout><Choice value={c.progressView ?? 'ring'}
          options={[{value:'ring',label:'Ring'},{value:'bar',label:'Bar'},{value:'number',label:'Percentage'},...meterShapes]}
          onChange={value => set('progressView',value)} /></Field>
        <Field label="Show" layout>
          <Chip label="Source name" on={c.progressLabel !== false} onChange={value => set('progressLabel',value)} />
          <Chip label="Current and target" on={c.progressDetails !== false} onChange={value => set('progressDetails',value)} />
        </Field>
      </>}
      {w.type === 'stat' && <>
        <Field label="Number">
          <select className="input input-sm" value={c.stat ?? 'tasksToday'} onChange={(e) => set('stat', e.target.value)}>
            {STATS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </Field>
        {c.stat === 'rows' && dbPicker(true)}
        <Field label="Label"><input className="input input-sm" placeholder="Default" value={c.label ?? ''} onChange={(e) => set('label', e.target.value)} /></Field>
        <Field label="Label position" layout><Segmented small value={c.statLabelPosition ?? 'bottom'}
          options={[{value:'top',label:'Above number'},{value:'bottom',label:'Below number'},{value:'hidden',label:'Hidden'}]}
          onChange={value => set('statLabelPosition',value)} /></Field>
      </>}
      {w.type === 'tasks' && <>
        <Field layout label="Filter counters" sub="Drill into today, late and priority tasks within this view."><Toggle checked={!!c.taskInsights} onChange={v=>set('taskInsights',v)}/></Field>
        {c.taskInsights && <Field layout dependent label="Priority counter"><Segmented small value={c.priorityFloor ?? 3} onChange={v=>set('priorityFloor',v)}
          options={[{value:3,label:'High'},{value:2,label:'Medium or higher'},{value:1,label:'Any priority'}]}/></Field>}
        <Field label="Show"><Segmented small value={c.filter ?? 'today'} onChange={(v) => set('filter', v)} options={[{ value: 'today', label: 'Today' }, { value: 'overdue', label: 'Overdue' }, { value: 'upcoming', label: 'Next 7 days' }, { value: 'all', label: 'All open' }, { value: 'recurring', label: 'Recurring' }]} /></Field>
        <Field label="Quick add"><Toggle checked={c.quickAdd !== false} onChange={(v) => set('quickAdd', v)} /></Field>
        {c.quickAdd !== false && <Field dependent label="Quick add position"><Segmented small value={c.quickAddPosition ?? 'top'}
          options={[{ value: 'top', label: 'Top' }, { value: 'bottom', label: 'Bottom' }]} onChange={value => set('quickAddPosition', value)} /></Field>}
        <Field label="Sort tasks"><select className="input" value={c.taskSort ?? 'source'} onChange={e => set('taskSort', e.target.value)}>
          <option value="source">Default order</option><option value="due">Due date</option><option value="priority">Priority</option><option value="created">Newest first</option><option value="title">Title</option>
        </select></Field>
        <Field label="Group tasks"><select className="input" value={c.taskGroup ?? 'source'} onChange={e => set('taskGroup', e.target.value)}>
          <option value="source">Follow planner view</option><option value="none">No grouping</option>
          <option value="due">Due date</option><option value="priority">Priority</option><option value="tag">First tag</option>
        </select></Field>
        <Field label="Search in panel"><Toggle checked={!!c.taskSearch} onChange={v => set('taskSearch', v)}/></Field>
        <Field label="Hide completed tasks"><Toggle checked={!!c.taskHideDone} onChange={v => set('taskHideDone', v)}/></Field>
        {!c.pageId && <Field label="Include dated database tasks"><Toggle checked={c.databaseTasks !== false} onChange={value => set('databaseTasks', value)} /></Field>}
        <Field label="Task details" layout>
          {([['date','Due dates'], ['tags','Tags'], ['priority','Priority'], ['repeat','Repeat'], ['details','Descriptions']] as const).map(([key, label]) => {
            const hidden: string[] = Array.isArray(c.taskHiddenFields) ? c.taskHiddenFields : []
            return <Chip key={key} label={label} on={!hidden.includes(key)}
              onChange={visible => set('taskHiddenFields', visible ? hidden.filter(field => field !== key) : [...hidden, key])} />
          })}
        </Field>
      </>}
      {w.type === 'agenda' && <>
        <Field layout label="Day navigator" sub="Select a day to filter the agenda and set the date for new entries."><Toggle checked={!!c.agendaStrip} onChange={v=>set('agendaStrip',v)}/></Field><Field label="Days"><Segmented small value={c.days ?? 5} onChange={(v) => set('days', v)} options={[3, 5, 7, 14].map((n) => ({ value: n, label: String(n) }))} /></Field>
        <Field label="Include">
          <Chip label="Planner tasks" on={c.agendaTasks !== false} onChange={value => set('agendaTasks', value)} />
          <Chip label="Calendar events" on={c.events !== false} onChange={value => set('events', value)} />
          <Chip label="Dated database rows" on={c.agendaRows !== false} onChange={value => set('agendaRows', value)} />
          <Chip label="Dated checklists" on={c.agendaChecklists !== false} onChange={value => set('agendaChecklists', value)} />
          <Chip label="Overdue entries" on={c.agendaOverdue !== false} onChange={value => set('agendaOverdue', value)} />
        </Field>
        {c.agendaOverdue !== false && <Field dependent label="Overdue entries shown"><select className="input" value={c.agendaOverdueLimit ?? 5} onChange={event=>set('agendaOverdueLimit',Number(event.target.value))}>
          {[3,5,10,20].map(limit=><option key={limit}>{limit}</option>)}
        </select></Field>}
        {c.events !== false && <>
          <Field dependent label="Daily order"><Segmented small value={c.agendaOrder ?? 'events'} onChange={v => set('agendaOrder', v)}
            options={[{value:'events',label:'Events first'},{value:'time',label:'By time'}]}/></Field>
          <Field dependent label="Include all-day events"><Toggle checked={c.agendaAllDay !== false} onChange={v => set('agendaAllDay', v)}/></Field>
        </>}
        <Field label="Wrap long entries" layout><Toggle checked={!!c.agendaWrap} onChange={v => set('agendaWrap',v)}/></Field>
        <Field label="Day heading" layout><Segmented small value={c.agendaDateStyle ?? 'relative'} onChange={value=>set('agendaDateStyle', value)}
          options={[{value:'relative',label:'Relative'},{value:'date',label:'Weekday and date'},{value:'none',label:'Hidden'}]}/></Field>
        {c.agendaDateStyle !== 'none' && <Field dependent label="Daily totals" layout><Toggle checked={!!c.agendaCounts} onChange={v => set('agendaCounts',v)}/></Field>}
        {c.agendaDateStyle !== 'none' && <Field dependent label="Show empty days" layout><Toggle checked={c.agendaEmpty !== false} onChange={value => set('agendaEmpty', value)} /></Field>}
        <Field label="Show times" layout><Toggle checked={c.agendaTimes !== false} onChange={value=>set('agendaTimes',value)}/></Field>
        <Field label="Show event locations" layout><Toggle checked={c.agendaLocations === true} onChange={value=>set('agendaLocations',value)}/></Field>
        <Field label="Spacing" layout><Segmented small value={c.agendaDensity ?? 'normal'} onChange={value=>set('agendaDensity',value)}
          options={[{value:'compact',label:'Compact'},{value:'normal',label:'Regular'},{value:'roomy',label:'Roomy'}]}/></Field>
        <Field label="Add entry button" layout><Segmented small value={c.agendaAddPosition ?? 'top'}
          options={[{ value: 'top', label: 'Top' }, { value: 'bottom', label: 'Bottom' }, { value: 'hidden', label: 'Hidden' }]}
          onChange={value => set('agendaAddPosition', value)} /></Field>
      </>}
      {w.type === 'week' && <>
        <Field label="Date range"><Segmented small value={c.weekRange ?? 'week'}
          options={[{ value: 'week', label: 'Calendar week' }, { value: 'rolling', label: 'Next seven days' }]} onChange={value => set('weekRange', value)} /></Field>
        <Field label="Layout" layout><Segmented small value={c.weekLayout ?? 'row'}
          options={[{ value: 'row', label: 'Across' }, { value: 'list', label: 'Down' }]} onChange={value => set('weekLayout', value)} /></Field>
        <Field label="Show" layout>
          <Chip label="Task counts" on={c.weekTasks !== false} onChange={value => set('weekTasks', value)} />
          <Chip label="Habit progress" on={c.weekHabits !== false} onChange={value => set('weekHabits', value)} />
        </Field>
      </>}
      {w.type === 'habits' && <>
        <Field layout label="Recent logs"><Segmented small value={c.habitHistory ?? 0} onChange={v=>set('habitHistory',v)}
          options={[{value:0,label:'Off'},{value:7,label:'7 days'},{value:14,label:'14 days'}]}/></Field>
        <Field label="Habits"><Segmented small value={c.habitsDue ?? 'today'}
          options={[{ value: 'today', label: 'Due today' }, { value: 'all', label: 'All habits' }]} onChange={value => set('habitsDue', value)} /></Field>
        <Field label="Sort habits"><select className="input" value={c.habitSort ?? 'default'} onChange={e => set('habitSort', e.target.value)}>
          <option value="default">Default order</option><option value="name">Name</option><option value="open">Unfinished first</option>
        </select></Field>
        <Field label="Progress bars" layout><Toggle checked={!!c.habitProgress} onChange={v => set('habitProgress',v)}/></Field>
        <Field label="Hide logged habits"><Toggle checked={!!c.hideLogged} onChange={value => set('hideLogged', value)} /></Field>
        <Field label="Show" layout>
          <Chip label="Habit icons" on={c.habitIcons !== false} onChange={value => set('habitIcons', value)} />
          <Chip label="Daily targets" on={!!c.habitTargets} onChange={value => set('habitTargets', value)} />
          <Chip label="Manage button" on={c.habitManage !== false} onChange={value => set('habitManage', value)} />
        </Field>
      </>}
      {w.type === 'goals' && <Field layout label="Goal layout"><Segmented small value={c.goalLayout ?? 'list'} onChange={v=>set('goalLayout',v)}
        options={[{value:'list',label:'List'},{value:'cards',label:'Goal cards'}]}/></Field>}
      {w.type === 'goals' && <>
        <Field label="Order"><select className="input" value={c.goalSort ?? 'source'} onChange={e=>set('goalSort',e.target.value)}>
          <option value="source">Original order</option><option value="deadline">Due first</option><option value="progress">Least progress</option>
        </select></Field>
        <Field label="Goal type"><Segmented small value={c.goalKind ?? 'all'} onChange={v=>set('goalKind',v)}
          options={[{value:'all',label:'All'},{value:'measured',label:'Measured aims'},{value:'steps',label:'Other goals'}]}/></Field>
        <Field label="Include completed goals"><Toggle checked={!!c.goalCompleted} onChange={value => set('goalCompleted', value)} /></Field>
        <Field label="Progress display" layout><Segmented small value={c.goalDisplay ?? 'bar'}
          options={[{ value: 'bar', label: 'Bar' }, { value: 'ring', label: 'Ring' }, { value: 'percent', label: 'Percentage' }]}
          onChange={value => set('goalDisplay', value)} /></Field>
        <Field label="Show" layout>
          <Chip label="Deadlines" on={c.goalDates!==false} onChange={v=>set('goalDates',v)}/>
          <Chip label="Next milestone" on={!!c.goalNext} onChange={v=>set('goalNext',v)}/>
          <Chip label="Goal icons" on={c.goalIcons !== false} onChange={value => set('goalIcons', value)} />
          <Chip label="Quantity details" on={c.goalQuantity !== false} onChange={value => set('goalQuantity', value)} />
        </Field>
      </>}
      {(isService(w.type) || w.type === 'events' || w.type === 'feed' || w.type === 'github' || w.type === 'mail' || w.type === 'todoist') && <ConnFields type={w.type} c={c} set={set} />}
      {w.type === 'media' && <>
        <Field label="Look"><Segmented small value={c.look ?? 'card'} onChange={(v) => set('look', v)} options={[{ value: 'card', label: 'Cover' }, { value: 'big', label: 'Big cover' }, { value: 'line', label: 'Text only' }, {value:'transport',label:'Transport strip'}]} /></Field>
        {(!c.look || c.look === 'card') && <Field dependent label="Cover position" layout><Segmented small value={c.mediaArtPosition ?? 'left'}
          options={[{ value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }]} onChange={v => set('mediaArtPosition', v)} /></Field>}
        <Field label="Show" layout><Chip on={c.progress !== false} label="Progress" onChange={v => set('progress', v)} />
          <Chip on={c.mediaArtist !== false} label="Artist" onChange={v => set('mediaArtist', v)} />
          <Chip on={c.app !== false} label="App name" onChange={v => set('app', v)} />
          <Chip on={c.mediaControls !== false} label="Playback controls" onChange={v => set('mediaControls', v)} /></Field>
        {c.mediaControls !== false && c.look!=='transport' && <Field dependent label="Playback controls position" layout><Segmented small value={c.mediaPosition ?? 'bottom'}
          options={[{ value: 'top', label: 'Above track' }, { value: 'bottom', label: 'Below track' }]} onChange={v => set('mediaPosition', v)} /></Field>}
      </>}
      {w.type === 'database' && <>{dbPicker(false)}
        {db && (
          <Field label="View">
            <select className="input input-sm" value={c.viewId ?? ''} onChange={(e) => set('viewId', e.target.value || null)}>
              <option value="">Show view tabs</option>
              {db.views.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </Field>
        )}
        {!desktop && <Field label="Table display" layout>
          <Chip label="Compact rows" on={!!c.appDatabaseCompact} onChange={value => set('appDatabaseCompact', value)} />
          <Chip label="Show toolbar" on={c.appDatabaseToolbar !== false} onChange={value => set('appDatabaseToolbar', value)} />
        </Field>}
      </>}
      {(w.type === 'pageview' || w.type === 'checklist') && <>
        {!fixedSource && <Field label="Page"><PagePicker value={c.pageId ?? ''} pages={docs.filter((p) => p.type === 'doc')} onChange={(v) => patch((x) => { x.config.pageId = v; x.config.section = null })} /></Field>}
        {w.type==='pageview' && <Field label="Additional pages">
          <SourceSelect label="Add a page to this panel" value="" placeholder="Add a page"
            options={docs.filter(p => p.type === 'doc' && p.id !== c.pageId && !extraPageIds.includes(p.id))
              .map(p => ({ value:p.id, label:p.title || 'Untitled' }))}
            onChange={id => set('extraPages', [...extraPageIds, id])} />
          {extraPageIds.map(id => <Button key={id} small kind="ghost" icon="x" title={'Remove ' + (d.pages[id].title || 'page')}
            onClick={() => set('extraPages', extraPageIds.filter(key => key !== id))}>{d.pages[id].title || 'Untitled'}</Button>)}
        </Field>}
        {w.type==='pageview' && !!extraPageIds.length && <Field label="Page switcher" layout>
          <Segmented small value={c.pageSwitcher ?? 'tabs'}
            options={[{value:'tabs',label:'Tabs'},{value:'picker',label:'Dropdown'}]} onChange={value => set('pageSwitcher', value)} />
        </Field>}
        {sectionPicker}
        <Field label="Only today" sub="The part that starts with today's weekday"><Toggle checked={!!c.today} onChange={(v) => set('today', v)} /></Field>
        {w.type === 'checklist' && <>
          <Field layout label="Checklist layout"><Segmented small value={c.checklistLayout ?? 'list'} onChange={v=>set('checklistLayout',v)}
            options={[{value:'list',label:'List'},{value:'byPage',label:'By page'}]}/></Field>
          <Field label="Include subpages"><Toggle checked={!!c.subpages} onChange={(v) => set('subpages', v)} /></Field>
          <Field label="Progress position" layout><Segmented small value={c.checklistProgress ?? 'top'}
            options={[{ value: 'top', label: 'Top' }, { value: 'bottom', label: 'Bottom' }, { value: 'hidden', label: 'Hidden' }]}
            onChange={value => set('checklistProgress', value)} /></Field>
        </>}
        <Field label="Hide checked items"><Toggle checked={!!c.hideChecked} onChange={(v) => set('hideChecked', v)} /></Field>
        {page?.source?.kind === 'notion' && <div className="field-note"><Icon name="refresh" size={13} /> This page comes from Notion and refreshes on its own.</div>}
      </>}
      {w.type === 'dashboard' && !fixedSource && <Field label="Dashboard"><PagePicker value={c.pageId ?? ''} pages={docs.filter((p) => p.type === 'dashboard')} onChange={(v) => set('pageId', v)} /></Field>}
      {w.type === 'clock' && <>
        <Field label="Style"><Choice value={c.style ?? 'digital'} onChange={(v) => set('style', v)} options={CLOCK_STYLES} /></Field>
        {c.style==='orbit' && <Field layout dependent label="Hour ring"><Segmented small value={c.orbitSpan ?? 'half'} onChange={v=>set('orbitSpan',v)}
          options={[{value:'half',label:'12 hours'},{value:'day',label:'24 hours'}]}/></Field>}
        {c.style==='arc' && <Field layout dependent label="Progress around dial"><Segmented small value={c.arcCycle ?? 'day'} onChange={v=>set('arcCycle',v)}
          options={[{value:'day',label:'Day'},{value:'hour',label:'Hour'}]}/></Field>}
        {c.style === 'analog' && <Field dependent label="Face"><Segmented small value={c.face ?? 'classic'} onChange={(v) => set('face', v)} options={FACES} /></Field>}
        <Field label="Show">
          {!['big','ring', 'word', 'sun'].includes(c.style) && <Chip on={c.style === 'bars' ? c.seconds !== false : !!c.seconds} label="Seconds" onChange={(v) => set('seconds', v)} />}
          <Chip on={c.date !== false} label="Date" onChange={(v) => set('date', v)} />
          {c.style === 'word' && <Chip on={c.prefix !== false} label={"It's"} onChange={(v) => set('prefix', v)} />}
        </Field>
        {c.date !== false && ['bars', 'word', 'flip', 'minimal','arc','orbit','timeline','digital','big'].includes(c.style ?? 'digital') && <Field dependent label="Date format"><Segmented small value={c.dateFmt ?? (!c.style || c.style==='digital' || c.style==='big' ? 'long' : 'short')} onChange={(v) => set('dateFmt', v)} options={[{ value: 'short', label: 'Fri 20 Nov' }, { value: 'long', label: 'Friday 20 November' }, { value: 'numeric', label: '20/11/2026' }]} /></Field>}
        <Field label="Hours"><Segmented small value={c.h24 ?? 'auto'} onChange={(v) => set('h24', v)} options={[{ value: 'auto', label: 'App setting' }, { value: '12', label: '12-hour' }, { value: '24', label: '24-hour' }]} /></Field>
        <Field label="Time zone"><ZonePicker value={c.tz ?? ''} onChange={(v) => set('tz', v)} /></Field>
        {c.tz && <Field dependent label="City name"><input className="input input-sm grow" placeholder={zoneCity(c.tz)} value={c.label ?? ''} onChange={(e) => set('label', e.target.value)} /></Field>}
        <Field label="Custom label"><input className="input" maxLength={60} value={c.clockTitle??''} onChange={event=>set('clockTitle',event.target.value)}/></Field>
        <Field label="Second time zone"><ZonePicker value={c.clockExtraZone??''} onChange={value=>set('clockExtraZone',value)} /></Field>
        <Field label="Alignment" layout><Segmented small value={c.clockAlign??'center'} onChange={value=>set('clockAlign',value)}
          options={[{value:'start',label:'Left'},{value:'center',label:'Center'},{value:'end',label:'Right'}]}/></Field>
        {!['analog','orbit','arc','sun'].includes(c.style)&&<>
        <Field label="Time text" layout><select className="input" value={c.clockType??'system'} onChange={event=>set('clockType',event.target.value)}>
          <option value="system">App typeface</option><option value="mono">Monospaced</option><option value="serif">Serif</option>
        </select></Field>
        <Field label="Time size" layout><PanelRange label="Time size" unit="%" min={70} max={130} value={c.clockScale??100} change={value=>set('clockScale',value)}/></Field>
        </>}
        {c.date!==false&&!['analog','orbit','arc','sun','ring'].includes(c.style)&&<Field label="Date position" layout><Segmented small value={c.clockCaption??'bottom'} onChange={value=>set('clockCaption',value)}
          options={[{value:'top',label:'Above time'},{value:'bottom',label:'Below time'}]}/></Field>}
        {(!c.style||c.style==='digital'||c.style==='big')&&<Field label="Finish" layout><Segmented small value={c.clockFinish??'ink'} onChange={value=>set('clockFinish',value)}
          options={[{value:'ink',label:'Solid text'},{value:'glass',label:'Glass'}]}/></Field>}
        {c.style === 'sun' && placeField}
      </>}
      {w.type === 'worldclock' && <>
        <Field layout label="Working hours" sub="Evaluated in each city’s local time."><Toggle checked={!!c.officeHours} onChange={v=>set('officeHours',v)}/></Field>
        {c.officeHours && <>
          {['officeStart','officeEnd'].map((key,i)=><Field key={key} layout dependent label={i?'End hour':'Start hour'}>
            <select className="input" value={c[key] ?? (i?17:9)} onChange={e=>set(key,Number(e.target.value))}>
              {Array.from({length:24},(_,n)=><option key={n} value={n}>{String(n).padStart(2,'0')}:00</option>)}
            </select>
          </Field>)}
          <Field layout dependent label="Show open cities first"><Toggle checked={!!c.officeFirst} onChange={v=>set('officeFirst',v)}/></Field>
        </>}
        <Field label="Cities">
          <div className="zone-list">
            {(Array.isArray(c.zones) && c.zones.length ? c.zones : [localZone(), 'America/New_York', 'Asia/Tokyo']).map((z: string, i: number, all: string[]) => (
              <div key={z + i} className="zone-row">
                <span className="grow ellipsis">{zoneCity(z)} <span className="muted small">{z}</span></span>
                <button className="icon-btn" title="Remove" onClick={() => set('zones', all.filter((_, j) => j !== i))}><Icon name="x" size={13} /></button>
              </div>
            ))}
            <ZonePicker value="" placeholder="Add a city…" onChange={(v) => { if (!v) return; const all = Array.isArray(c.zones) && c.zones.length ? c.zones : [localZone(), 'America/New_York', 'Asia/Tokyo']; if (!all.includes(v)) set('zones', [...all, v].slice(0, 8)) }} />
          </div>
        </Field>
        <Field label="Style"><Segmented small value={c.style ?? 'list'} onChange={(v) => set('style', v)} options={[{ value: 'list', label: 'List' }, { value: 'cards', label: 'Cards' }, { value: 'analog', label: 'Analog' }]} /></Field>
        {c.style === 'analog' && <Field dependent label="Face"><Segmented small value={c.face ?? 'minimal'} onChange={(v) => set('face', v)} options={FACES} /></Field>}
        <Field label="Show">
          <Chip on={c.offset !== false} label="Time difference" onChange={(v) => set('offset', v)} />
          <Chip on={c.daynight !== false} label="Day or night" onChange={(v) => set('daynight', v)} />
          <Chip on={!!c.seconds} label="Seconds" onChange={(v) => set('seconds', v)} />
        </Field>
        <Field label="Hours"><Segmented small value={c.h24 ?? 'auto'} onChange={(v) => set('h24', v)} options={[{ value: 'auto', label: 'App setting' }, { value: '12', label: '12-hour' }, { value: '24', label: '24-hour' }]} /></Field>
      </>}
      {w.type === 'calendar' && <>
        <Field label="Look"><Segmented small value={c.look ?? 'grid'} onChange={(v) => set('look', v)} options={[{ value: 'grid', label: 'Month' }, { value: 'big', label: 'Big date' }, { value: 'strip', label: 'Days in a row' }]} /></Field>
        {c.look === 'strip' && <Field dependent label="Days" layout><Segmented small value={String(c.days ?? 7)} onChange={(v) => set('days', Number(v))} options={['5', '7', '10', '14'].map((n) => ({ value: n, label: n }))} /></Field>}
        {c.look === 'strip' && <Field dependent label="Starting" layout><Segmented small value={c.from ?? 'today'} onChange={(v) => set('from', v)} options={[{ value: 'today', label: 'Today' }, { value: 'week', label: 'Start of the week' }]} /></Field>}
        {c.look !== 'big' && <Field dependent label="Today's list" layout><Toggle checked={c.list !== false} onChange={(v) => set('list', v)} /></Field>}
        <Field label="Month name"><Toggle checked={c.title !== false} onChange={(v) => set('title', v)} /></Field>
        <Field label="Calendar events"><Toggle checked={c.events !== false} onChange={(v) => set('events', v)} /></Field>
      </>}
      {w.type === 'weather' && <>
        {placeField}
        <Field label="Style"><Segmented small value={c.style ?? 'standard'} onChange={(v) => set('style', v)} options={[{ value: 'standard', label: 'Days' }, { value: 'hourly', label: 'Hourly' }, { value:'trend',label:'Trend' }, { value: 'detailed', label: 'Detailed' }, { value: 'compact', label: 'Compact' }]} /></Field>
        {(!c.style || c.style === 'standard') && <Field dependent label="Days ahead" layout><Segmented small value={Number(c.days ?? 4)} onChange={(v) => set('days', v)} options={[0, 3, 4, 5, 6].map((n) => ({ value: n, label: n ? String(n) : 'None' }))} /></Field>}
        {c.style==='trend' && <Field dependent layout label="Rain alert on graph"><Segmented small value={c.rain===false ? 0 : c.rainThreshold ?? 50} onChange={v=>patch(panel=>{
          panel.config.rain=v!==0
          if(v)panel.config.rainThreshold=v
        })} options={[0,20,50,80].map(value=>({value,label:value?value+'%':'Off'}))}/></Field>}
        {(c.style === 'hourly' || c.style==='trend') && <Field dependent label="Hours" layout><Segmented small value={Number(c.hours ?? 6)} onChange={(v) => set('hours', v)} options={[4, 6, 8, 12].map((n) => ({ value: n, label: String(n) }))} /></Field>}
        <Field label="Show">
          {(!c.style || c.style === 'standard' || c.style === 'hourly') && <Chip on={!!c.rain} label="Chance of rain" onChange={(v) => set('rain', v)} />}
          <Chip on={c.cond !== false} label="Condition" onChange={(v) => set('cond', v)} />
          <Chip on={c.showPlace !== false} label="Place" onChange={(v) => set('showPlace', v)} />
          {(!c.style || c.style === 'standard' || c.style === 'detailed') && <Chip on={c.hl !== false} label="High and low" onChange={(v) => set('hl', v)} />}
          {c.style === 'detailed' && <>
            <Chip on={c.feels !== false} label="Feels like" onChange={(v) => set('feels', v)} />
            <Chip on={c.humidity !== false} label="Humidity" onChange={(v) => set('humidity', v)} />
            <Chip on={c.wind !== false} label="Wind" onChange={(v) => set('wind', v)} />
            <Chip on={c.rain !== false} label="Rain" onChange={(v) => set('rain', v)} />
          </>}
        </Field>
        <Field label="Units"><Segmented small value={c.temperatureUnit ?? 'shared'} onChange={(v) => set('temperatureUnit', v === 'shared' ? undefined : v)}
          options={[{value:'shared',label:'Use app units'},{value:'c',label:'°C'},{value:'f',label:'°F'}]} /></Field>
      </>}
      {w.type === 'daylight' && <>
        {placeField}
        <Field label="Style"><Segmented small value={c.style ?? 'curve'} onChange={(v) => set('style', v)} options={[{ value: 'curve', label: 'Curve' }, { value: 'arc', label: 'Arc' }, { value: 'bar', label: 'Day bar' }, { value: 'times', label: 'Times' }]} /></Field>
        <Field label="Show">
          {(!c.style || c.style === 'curve') && <Chip on={c.other !== false} label="Other time" onChange={(v) => set('other', v)} />}
          {c.style && c.style !== 'curve' && <Chip on={c.length !== false} label="Day length" onChange={(v) => set('length', v)} />}
          {c.style && c.style !== 'curve' && c.length !== false && <Chip on={c.change !== false} label="Change since yesterday" onChange={(v) => set('change', v)} />}
          <Chip on={!!c.showPlace} label="Place name" onChange={(v) => set('showPlace', v)} />
        </Field>
      </>}
      {(w.type==='app-usage' || w.type==='gpu') && <Field label="Refresh readings">
        <Segmented small value={c.refresh ?? 5} onChange={v=>set('refresh',v)} options={[2,5,10].map(value=>({value,label:value+' seconds'}))}/>
      </Field>}
      {w.type==='app-usage' && (!usesCombinedMetrics(w.type,c)||c.metricApps!==false) && <>
        <Field label="Metrics shown"><div className="system-shortcut-settings">{rankMetrics(undefined).map(key=>{
          const shown=rankMetrics(c.rankMetrics)
          return <label key={key} className="row gap-xs"><input type="checkbox" checked={shown.includes(key)} disabled={shown.length===1&&shown.includes(key)}
            onChange={event=>set('rankMetrics',event.target.checked?[...shown,key]:shown.filter(item=>item!==key))}/>{metrics[key]}</label>
        })}</div></Field>
        <Field label="Additional values"><Toggle checked={!!c.rankColumns} onChange={value=>set('rankColumns',value)}/></Field>
        <Field label="Row density" layout><select className="input" value={c.rankDensity??'normal'} onChange={event=>set('rankDensity',event.target.value)}>
          <option value="compact">Compact</option><option value="normal">Regular</option><option value="spaced">Spaced</option>
        </select></Field>
        <Field label="Hide apps from the panel"><Toggle checked={!!c.rankHideButtons} onChange={value=>set('rankHideButtons',value)}/></Field>
        {Array.isArray(c.rankHidden)&&!!c.rankHidden.length&&<Field label="Hidden apps"><div className="row wrap gap-xs">
          {c.rankHidden.map((name:string)=><Button small key={name} onClick={()=>set('rankHidden',c.rankHidden.filter((item:string)=>item!==name))}>Show {name}</Button>)}
        </div></Field>}
        <Field label="Rank by" sub="RAM uses private working memory. GPU shows the busiest engine for each app.">
          <Choice value={c.rankBy ?? 'ram'} onChange={v=>set('rankBy',v)} options={Object.entries(metrics).map(([value,label])=>({value,label}))}/>
        </Field>
        <Field label="Rows"><Segmented small value={c.rowCount ?? 5} onChange={v=>set('rowCount',v)} options={[3,5,8,12,20].map(value=>({value,label:String(value)}))}/></Field>
        <Field label="Group processes by name"><Toggle checked={c.groupApps!==false} onChange={v=>set('groupApps',v)}/></Field>
        <Field label="Show names containing"><input className="input" placeholder="All apps" value={c.showOnly ?? ''} onChange={e=>set('showOnly',e.target.value)}/></Field>
        <Field label="Exclude apps" sub="Separate exact names with commas."><input className="input" placeholder="System, Registry" value={c.excludeApps ?? ''} onChange={e=>set('excludeApps',e.target.value)}/></Field>
        <Field layout label="Rankings"><Choice value={c.rankLook ?? 'bars'} onChange={v=>set('rankLook',v)} options={[{value:'bars',label:'Bars'},{value:'segments',label:'Segments'},{value:'plain',label:'Text only'}]}/></Field>
        <Field layout label="Show"><Chip label="Metric switcher" on={c.rankSwitch!==false} onChange={v=>set('rankSwitch',v)}/><Chip label="Rank numbers" on={c.rankNumbers!==false} onChange={v=>set('rankNumbers',v)}/></Field>
        {c.rankLook!=='plain' && <Field layout dependent label="Scale CPU and GPU to top app"><Toggle checked={c.relativeBars!==false} onChange={v=>set('relativeBars',v)}/></Field>}
      </>}
      {w.type==='gpu' && !c.metricView && <>
        <Field label="Readings" sub="Available sensors depend on the graphics driver.">
          <Segmented small value={c.gpuEngines?'engines':'card'} onChange={v=>set('gpuEngines',v==='engines')} options={[{value:'card',label:'Graphics card'},{value:'engines',label:'Top engines'}]}/>
        </Field>
        {c.gpuEngines ? <Field dependent label="Engines shown"><Segmented small value={c.engineCount ?? 4} onChange={v=>set('engineCount',v)} options={[2,3,4,6,8].map(value=>({value,label:String(value)}))}/></Field> : <>
          <Field dependent label="Sensors">
            {([['gpuLoad','GPU load'],['gpuMemory','VRAM'],['gpuTemp','Temperature'],['gpuWatts','Power'],['gpuFan','Fan'],['gpuShared','Shared memory']] as const).map(([key,label],i)=>
              <Chip key={key} label={label} on={c[key] ?? i<3} onChange={v=>set(key,v)}/>)}
          </Field>
          {c.gpuTemp!==false && <Field dependent label="Highlight temperature at"><PanelRange label="Temperature" min={50} max={105} unit="°C" value={c.tempWarning ?? 80} change={v=>set('tempWarning',v)}/></Field>}
        </>}
        <Field layout label="Card name"><Toggle checked={c.gpuName!==false} onChange={v=>set('gpuName',v)}/></Field>
        <Field layout label="Look"><Choice value={c.look ?? 'bars'} onChange={v=>set('look',v)} options={[{value:'bars',label:'Bars'},{value:'history',label:'History'},...meterShapes]}/></Field>
        {c.look==='history' && <Field layout dependent label="Samples to keep"><Segmented small value={c.gpuSamples ?? 20} onChange={v=>set('gpuSamples',v)} options={[10,20,40,60].map(value=>({value,label:String(value)}))}/></Field>}
      </>}
      {['timeleft','gpu','system'].includes(w.type) && !c.metricView && isMeter(c.look) && <Field layout dependent label="Columns">
        <Segmented small value={c.meterColumns ?? 0} onChange={v=>set('meterColumns',v)} options={[0,1,2,3,4].map(value=>({value,label:value?String(value):'Auto'}))}/>
      </Field>}
      {isMetricPanel(w.type) && <HardwareFields primary={w.type} cfg={c} set={set}/>}
      {w.type === 'system' && !usesCombinedMetrics(w.type,c) && <>
        <Field label="Show">
          <label className="row gap-xs small"><Toggle checked={c.cpu !== false} onChange={(v) => set('cpu', v)} />CPU</label>
          <label className="row gap-xs small"><Toggle checked={c.ram !== false} onChange={(v) => set('ram', v)} />Memory</label>
          <label className="row gap-xs small"><Toggle checked={c.disk !== false} onChange={(v) => set('disk', v)} />Disk</label>
          <label className="row gap-xs small"><Toggle checked={!!c.net} onChange={(v) => set('net', v)} />Network</label>
        </Field>
        <Field label="Look"><Choice value={c.look ?? 'rings'} onChange={(v) => set('look', v)} options={[{ value: 'rings', label: 'Rings' }, { value: 'bars', label: 'Bars' }, { value: 'numbers', label: 'Numbers' }, { value: 'graph', label: 'Graph' }, { value:'monitor',label:'Monitor' },...meterShapes]} /></Field>
        {(c.look==='monitor' || isMeter(c.look)) && <>
          {c.look==='monitor' && <Field layout dependent label="Recent samples"><Segmented small value={c.historyPoints ?? 40} onChange={v=>set('historyPoints',v)}
            options={[10,20,40,60].map(value=>({value,label:String(value)}))}/></Field>}
          <Field layout dependent label="Highlight usage above"><PanelRange label="Usage threshold" min={20} max={100} value={c.loadWarning ?? 85} change={v=>set('loadWarning',v)} unit="%"/></Field>
        </>}
        <Field label="Extra">
          {c.look !== 'graph' && <Chip on={c.look==='monitor'?c.details!==false:!!c.details} label="Details" onChange={(v) => set('details', v)} />}
          {(c.look === 'numbers' || c.look === 'graph' || c.look==='monitor' || isMeter(c.look)) && <Chip on={!!c.uptime} label="Uptime" onChange={(v) => set('uptime', v)} />}
        </Field>
        <Field label="Disk"><input className="input input-sm w-60" maxLength={1} placeholder="C" value={c.drive ?? ''} onChange={(e) => set('drive', e.target.value.replace(/[^a-z]/gi, '').toUpperCase())} /><input className="input input-sm w-80" placeholder="SSD" value={c.diskLabel ?? ''} onChange={(e) => set('diskLabel', e.target.value)} /></Field>
      </>}
      {section!=='layout' && w.type==='timer' && <details className="lab-section"><summary>Run a routine when the timer ends</summary>
        <label><input type="checkbox" checked={!!c.onFinish} onChange={e=>set('onFinish',e.target.checked?{kind:'task',target:''}:undefined)}/> Enable timer action</label>
        {c.onFinish && <><ButtonActionFields action={c.onFinish} onChange={value=>set('onFinish',value)}/><CopyRoutine action={c.onFinish} label={c.label || 'Timer routine'}/></>}
      </details>}
      {w.type === 'timer' && <>
        <Field label="Minutes"><input className="input input-sm w-80" type="number" min={1} max={600} value={c.minutes ?? 5} onChange={(e) => patch((x) => { x.config.minutes = Math.max(1, Math.min(600, Number(e.target.value) || 1)); x.config.endsAt = null; x.config.left = null })} /></Field>
        <Field label="Label"><input className="input input-sm grow" placeholder="Optional" value={c.label ?? ''} onChange={(e) => set('label', e.target.value)} /></Field>
        <Field label="Finished message"><input className="input input-sm" aria-label="Finished timer message" placeholder="Done"
          value={c.timerDoneText ?? ''} maxLength={32} onChange={e => set('timerDoneText', e.target.value)} /></Field>
        <Field label="Click finished timer to restart"><Toggle checked={!!c.timerRestart} onChange={v => set('timerRestart', v)} /></Field>
        <Field label="Look"><Choice value={c.look ?? 'dial'} onChange={(v) => set('look', v)} options={[{ value: 'dial', label: 'Dial' }, { value: 'bar', label: 'Bar' }, { value: 'minimal', label: 'Text' },...meterShapes]} /></Field>
        {isMeter(c.look) && <Field layout dependent label="Fill shows"><Segmented small value={c.timerFill ?? 'remaining'} onChange={v=>set('timerFill',v)} options={[{value:'remaining',label:'Time left'},{value:'elapsed',label:'Elapsed'}]}/></Field>}
        {(!c.look || c.look === 'dial') && <Field dependent label="Dial marks" layout><Segmented small value={c.timerMarks ?? 'seconds'}
          onChange={value => set('timerMarks',value)} options={[{value:'seconds',label:'Every second'},{value:'five',label:'Every five seconds'},{value:'none',label:'Hidden'}]} /></Field>}
      </>}
      {w.type === 'stopwatch' && <Field label="Show">
        <Chip on={c.hundredths !== false} label="Hundredths" onChange={(v) => set('hundredths', v)} />
        <Chip on={c.lapButton ?? c.laps !== false} label="Lap button" onChange={(v) => set('lapButton', v)} />
        <Chip on={c.showLaps !== false} label="Lap list" onChange={(v) => set('showLaps', v)} />
      </Field>}
      {w.type === 'timeleft' && <>
        <Field label="Look"><Choice value={c.look ?? 'bars'} onChange={(v) => set('look', v)} options={[{ value: 'bars', label: 'Bars' }, { value: 'rings', label: 'Rings' }, { value:'marks',label:'Marks' },...meterShapes]} /></Field>
        {isMeter(c.look) && <Field layout dependent label="Fill shows"><Segmented small value={c.timeDirection ?? 'remaining'} onChange={v=>set('timeDirection',v)} options={[{value:'remaining',label:'Time left'},{value:'elapsed',label:'Elapsed'}]}/></Field>}
        {c.look==='marks' && <Field dependent label="Marks"><Segmented small value={c.shape ?? 'lines'} onChange={value=>set('shape',value)} options={[
          {value:'lines',label:'Lines'},{value:'squares',label:'Squares'},{value:'dots',label:'Dots'}
        ]}/></Field>}
        <Field label="Show">
          {(['day', 'week', 'month', 'year'] as const).map((k) => <Chip key={k} on={c[k] !== false} label={k[0].toUpperCase() + k.slice(1)} onChange={(v) => set(k, v)} />)}
          {(['minute','hour','quarter','life'] as const).map(k=><Chip key={k} on={!!c[k]} label={k[0].toUpperCase()+k.slice(1)} onChange={value=>set(k,value)}/>)}
          {c.look !== 'rings' && <Chip on={c.left !== false} label={isMeter(c.look)?'Time left below meter':'Time left'} onChange={(v) => set('left', v)} />}
        </Field>
      </>}
      {w.type === 'moon' && <>
        <Field label="Look"><Segmented small value={c.look ?? 'stack'} onChange={(v) => set('look', v)} options={[{ value: 'stack', label: 'Stacked' }, { value: 'row', label: 'Side by side' }]} /></Field>
        <Field label="Show">
          <Chip on={c.name !== false} label="Phase" onChange={(v) => set('name', v)} />
          <Chip on={c.lit !== false} label="How much is lit" onChange={(v) => set('lit', v)} />
          <Chip on={c.next !== false} label="Next full moon" onChange={(v) => set('next', v)} />
        </Field>
      </>}
      {w.type === 'brightness' && <><BrightnessFields cfg={c} set={set}/><Field label="Control background"><Toggle checked={c.controlBackground!==false} onChange={value=>set('controlBackground',value)}/></Field></> }
      {(w.type==='volume'||w.type==='accessibility'||w.type==='wifi'&&!usesCombinedMetrics(w.type,c)) && <SystemFields type={w.type} cfg={c} set={set} />}
      {w.type === 'battery' && !usesCombinedMetrics(w.type,c) && <>
        <Field label="Look"><Choice value={c.look ?? 'ring'} onChange={(v) => set('look', v)}
          options={[{ value: 'ring', label: 'Ring' }, { value: 'bar', label: 'Bar' }, { value:'number',label:'Percentage' },...meterShapes]} /></Field>
        <Field label="Charging status and time remaining" layout><Toggle checked={c.details !== false} onChange={(v) => set('details', v)} /></Field>
        <Field label="Warn at"><Segmented small value={c.batteryLow ?? 20} onChange={value => set('batteryLow', value)}
          options={[{value:0,label:'Off'},{value:10,label:'10%'},{value:20,label:'20%'},{value:30,label:'30%'}]} /></Field>
      </>}
      {w.type === 'network' && !c.metricView && <>
        <Field label="Graph"><Toggle checked={c.graph !== false} onChange={(v) => set('graph', v)} /></Field>
        <Field label="Speeds in"><Segmented small value={c.unit ?? 'bytes'} onChange={(v) => set('unit', v)} options={[{ value: 'bytes', label: 'MB/s' }, { value: 'bits', label: 'Mb/s' }]} /></Field>
        <Field label="Address and totals"><Toggle checked={!!c.details} onChange={(v) => set('details', v)} /></Field>
        <Field label="Direction" layout><Segmented small value={c.netDirection ?? 'both'} onChange={value => set('netDirection', value)}
          options={[{value:'both',label:'Both'},{value:'down',label:'Download'},{value:'up',label:'Upload'}]} /></Field>
      </>}
      {w.type === 'dbchart' && <DbChartFields c={c} set={set} />}
      {w.type === 'activity' && <Field layout label="Activity layout"><Segmented small value={c.activityLook ?? 'grid'} onChange={v=>set('activityLook',v)}
        options={[{value:'grid',label:'Daily heatmap'},{value:'weeks',label:'Weekly totals'}]}/></Field>}
      {w.type === 'activity' && <>
        <Field label="Count"><Segmented small value={c.source ?? 'all'} onChange={(v) => set('source', v)} options={[{ value: 'all', label: 'Everything' }, { value: 'tasks', label: 'Tasks' }, { value: 'habits', label: 'Habits' }, { value: 'focus', label: 'Focus' }, { value: 'pages', label: 'Pages' }]} /></Field>
        <Field label="Weeks"><Segmented small value={String(c.weeks ?? 20)} onChange={(v) => set('weeks', Number(v))} options={['12', '20', '26', '52'].map((n) => ({ value: n, label: n }))} /></Field>
        <Field label="Totals and streak"><Toggle checked={c.stats !== false} onChange={(v) => set('stats', v)} /></Field>
      </>}
      {w.type === 'deadlines' && <>
        <Field layout label="Deadline layout"><Segmented small value={c.deadlineLook ?? 'list'} onChange={v=>set('deadlineLook',v)}
          options={[{value:'list',label:'Days left'},{value:'grouped',label:'Due groups'}]}/></Field>
        {c.deadlineLook==='grouped' && <Field dependent layout label="Show source type"><Toggle checked={c.deadlineSource!==false} onChange={v=>set('deadlineSource',v)}/></Field>}
      </>}
      {w.type === 'deadlines' && <>
        <Field label="Show">
          <Chip on={c.countdowns !== false} label="Deadlines" onChange={(v) => set('countdowns', v)} />
          <Chip on={c.tasks !== false} label="Tasks" onChange={(v) => set('tasks', v)} />
          <Chip on={c.rows !== false} label="Database rows" onChange={(v) => set('rows', v)} />
          <Chip on={c.overdue !== false} label="Late ones" onChange={(v) => set('overdue', v)} />
        </Field>
        <Field label="Looking ahead"><Segmented small value={String(c.days ?? 60)} onChange={(v) => set('days', Number(v))} options={[{ value: '14', label: '2 weeks' }, { value: '30', label: 'Month' }, { value: '60', label: '2 months' }, { value: '365', label: 'Year' }]} /></Field>
        <Field label="How many"><Segmented small value={String(c.count ?? 6)} onChange={(v) => set('count', Number(v))} options={['4', '6', '10'].map((n) => ({ value: n, label: n }))} /></Field>
      </>}
      {w.type === 'recent' && <>
        <Field layout label="Recent pages layout"><Segmented small value={c.recentLayout ?? 'list'} onChange={v=>set('recentLayout',v)}
          options={[{value:'list',label:'List'},{value:'groups',label:'Grouped'}]}/></Field>
        {c.recentLayout==='groups' && <Field layout dependent label="Show page type"><Toggle checked={c.recentKind!==false} onChange={v=>set('recentKind',v)}/></Field>}
        <Field label="Favorites first"><Toggle checked={c.favorites !== false} onChange={(v) => set('favorites', v)} /></Field>
        <Field label="How many"><Segmented small value={String(c.count ?? 8)} onChange={(v) => set('count', Number(v))} options={['5', '8', '12'].map((n) => ({ value: n, label: n }))} /></Field>
        <Field label="Show" layout>
          <Chip label="Page icons" on={c.recentIcons !== false} onChange={value => set('recentIcons', value)} />
          <Chip label="Favorite stars" on={c.recentStars !== false} onChange={value => set('recentStars', value)} />
        </Field>
      </>}
      {(['brightness','volume','value','system','cpu','ram','disk','network','gpu','battery','timer','timeleft','progress','countdown'] as string[]).includes(w.type)&&<>
        <Field label="Meter text" layout><div className="row wrap gap-sm">
          {([['meterShowValue','Value'],['meterShowLabel','Label'],['meterShowDetail','Details']] as const).map(([key,label])=>
            <Chip key={key} label={label} on={c[key]!==false} onChange={value=>set(key,value)}/>)}
        </div></Field>
        <Field label="Meter text size" layout><PanelRange label="Meter text size" min={70} max={125} unit="%" value={c.meterTextScale??100} change={value=>set('meterTextScale',value)}/></Field>
        <Field label="Meter value position" sub="Moves the number inside dials and meters." layout><Segmented small value={c.meterTextPosition??'default'} onChange={value=>set('meterTextPosition',value)}
          options={[{value:'higher',label:'Higher'},{value:'default',label:'Default'},{value:'lower',label:'Lower'}]}/></Field>
        {(w.type==='brightness'||w.type==='volume')&&<Field label="Drag sensitivity" layout><select className="input" value={c.meterSensitivity??1}
          onChange={event=>set('meterSensitivity',Number(event.target.value))}>
          <option value={0.5}>Fine</option><option value={1}>Standard</option><option value={1.5}>Fast</option>
        </select></Field>}
      </>}
      {w.type==='shortcuts'&&<ComputerShortcutFields config={c} set={set}/>}
      {w.type === 'search' && <>
        <Field label="Search with"><select className="input" aria-label="Default search source" value={c.engine??'google'} onChange={event=>set('engine',event.target.value)}>
          {Object.entries(ENGINES).map(([id,entry])=><option key={id} value={id}>{entry.name}</option>)}
        </select></Field>
        <Field label="Source switcher"><Toggle checked={c.searchPicker!==false} onChange={value=>set('searchPicker',value)}/></Field>
        {c.searchPicker!==false&&<Field label="Available sources"><div className="system-shortcut-settings">
          {Object.entries(ENGINES).map(([id,entry])=>{const sources=searchSources(c.searchSources);return <label key={id}>
            <input type="checkbox" checked={sources.includes(id)} onChange={event=>set('searchSources',event.target.checked?[...sources,id]:sources.filter(source=>source!==id))}/>{entry.name}
          </label>})}</div></Field>}
        <Field label="File Explorer folder" sub="Leave this empty to use Windows Search’s default locations.">
          <Button small icon="folder" onClick={()=>void api.launcherFiles.pick('folder').then(folder=>{if(folder)set('searchFolder',folder)})}>{c.searchFolder?'Change folder':'Choose folder'}</Button>
          {c.searchFolder&&<><span className="small ellipsis">{c.searchFolder}</span><Button small kind="ghost" onClick={()=>set('searchFolder',undefined)}>Clear</Button></>}
        </Field>
        <Field label="Results shown"><PanelRange label="Results shown" min={3} max={15} unit="" value={c.searchCount??6} change={value=>set('searchCount',value)}/></Field>
        <Field label="Placeholder"><input className="input input-sm" aria-label="Search placeholder" value={c.searchPlaceholder ?? ''} onChange={e => set('searchPlaceholder', e.target.value)} /></Field>
        <Field label="Keep the query after searching"><Toggle checked={!!c.searchRetain} onChange={v => set('searchRetain', v)} /></Field>
        <Field label="Search button" layout><Segmented small value={c.searchButton ?? 'hidden'}
          options={[{ value: 'hidden', label: 'Enter key' }, { value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }]}
          onChange={v => set('searchButton', v)} /></Field>
      </>}
      {w.type === 'panel-toggle' && section!=='layout' && <PanelGroupFields id={w.id} config={c} set={set} patch={patch}/>}
      {(w.type === 'desktop-mode' || w.type === 'workspaces') && <Field label="Switch background" layout>
        <Segmented small value={c.switchBackground ?? 'normal'} onChange={value => set('switchBackground', value)}
          options={[{value:'normal',label:'Normal'}, {value:'none',label:'None'}, {value:'fill',label:'Fill panel'}]} />
      </Field>}
      {w.type === 'desktop-mode' && <>
        <Field label="Switch with mouse wheel"><Toggle checked={c.modeWheel!==false} onChange={v => set('modeWheel', v)} /></Field>
        <Field label="Icon-only switch" layout><Toggle checked={!!c.modeCompact} onChange={v => set('modeCompact', v)} /></Field>
      </>}
      {w.type === 'quote' && <>
        <Field label="Look"><Segmented small value={c.look ?? 'plain'} onChange={(v) => set('look', v)} options={[{ value: 'plain', label: 'Plain' }, { value: 'mark', label: 'Quote mark' }, { value: 'serif', label: 'Serif' }, { value: 'big', label: 'Big' }]} /></Field>
        <Field label="Change"><Segmented small value={c.every ?? 'day'} onChange={(v) => set('every', v)}
          options={[{ value: 'day', label: 'Daily' }, { value: 'hour', label: 'Hourly' }, { value:'manual',label:'On click' }]} /></Field>
        <Field label="Show author" layout><Toggle checked={c.quoteAuthor !== false} onChange={value => set('quoteAuthor', value)} /></Field>
        <Field label="Your quotes" sub="One per line. Use Quote | Author to add an attribution."><textarea className="input input-area grow" rows={4} value={c.lines ?? ''} onChange={(e) => set('lines', e.target.value)} placeholder="Leave empty for the built-in quotes" /></Field>
        {String(c.lines ?? '').trim() && <Field dependent label="Mix in built-in quotes"><Toggle checked={!!c.builtIn} onChange={(v) => set('builtIn', v)} /></Field>}
      </>}
      {w.type === 'word-definition' && <>
        <Field label="Change"><Segmented small value={c.wordEvery ?? 'day'} onChange={v => set('wordEvery', v)} options={[{value:'day',label:'Daily'}, {value:'hour',label:'Hourly'}, {value:'manual',label:'On click'}]} /></Field>
        <Field label="Your words" sub="One per line in Word | Definition format."><textarea className="input input-area grow" rows={5} value={c.words ?? ''} onChange={e => set('words', e.target.value)} placeholder="Leave empty for the built-in vocabulary" /></Field>
        <Field label="Reveal definition on click"><Toggle checked={!!c.wordReveal} onChange={value => set('wordReveal', value)} /></Field>
      </>}
      {w.type === 'screen-time' && <>
        <Field label="Start automatically" sub="Track when Deskbase starts on Windows."><Toggle checked={c.screenAuto === true} onChange={v => set('screenAuto', v)} /></Field>
        <Field label="Period"><select className="input" aria-label="Screen time period" value={screenTimePeriod(c.screenPeriod).value}
          onChange={event=>set('screenPeriod',screenTimePeriod(event.target.value).value)}>
          {screenTimePeriods.map(period=><option key={period.value} value={period.value}>{period.label}</option>)}
        </select></Field>
        <Field label="Layout"><Segmented small value={c.screenLook ?? 'apps'} onChange={v => set('screenLook', v)} options={[{value:'apps',label:'App breakdown'}, {value:'total',label:'Total only'}]} /></Field>
        {c.screenLook !== 'total' && <>
          <Field dependent label="Apps shown" layout><Segmented small value={c.screenApps ?? 8} onChange={value => set('screenApps',value)}
            options={[3,5,8,12].map(value=>({value,label:String(value)}))} /></Field>
          <Field dependent label="Usage bars" layout><Toggle checked={c.screenBars !== false} onChange={value => set('screenBars',value)} /></Field>
        </>}
      </>}
      {w.type==='workspaces' && <>
        <Field label="Switch with"><Segmented small value={c.look??'cycle'} onChange={v=>set('look',v)} options={[{value:'tabs',label:'Tabs'},{value:'picker',label:'Dropdown'},{value:'cycle',label:'Stepper'}]}/></Field>
        <Field label="Show panel counts"><Toggle checked={!!c.workspaceCounts} onChange={value => set('workspaceCounts',value)} /></Field>
        {c.look === 'tabs' && <Field dependent label="Show workspace icons" layout><Toggle checked={c.workspaceIcons !== false} onChange={value => set('workspaceIcons',value)} /></Field>}
      </>}
      {isDesktopLauncher(w.type) && section!=='layout' && <LauncherLibrarySettings key={w.id + w.type} hideLayout={section==='content'}
        kind={w.type === 'game-launcher' ? 'games' : 'apps'} config={c} set={set}
        patch={recipe => patch(widget => recipe(widget.config))} />}
      {isDesktopLauncher(w.type) && section==='layout' && <><Field layout label="Layout">
        <Segmented small value={c.launcherView ?? (w.type==='game-launcher'?'grid':'list')} onChange={value=>set('launcherView',value)}
          options={[{value:'grid',label:'Grid'},{value:'list',label:'List'},{value:'dock',label:'Favourites dock'}]}/>
      </Field>
      {c.launcherView==='dock' && <>
        <Field layout dependent label="Maximum shortcuts"><Segmented small value={c.launcherDockCount ?? 8} onChange={v=>set('launcherDockCount',v)} options={[4,8,12,20].map(value=>({value,label:String(value)}))}/></Field>
        <Field layout dependent label="Show names"><Toggle checked={c.launcherLabels!==false} onChange={v=>set('launcherLabels',v)}/></Field>
      </>}
      </>}
      {w.type === 'launcher' && <>
        <Field label="Look"><Segmented small value={c.look ?? 'grid'} onChange={(v) => set('look', v)} options={[{ value: 'grid', label: 'Grid' }, { value: 'row', label: 'Row' }, { value: 'list', label: 'List' },{value:'folders',label:'Folders'},{value:'search',label:'Search'}]} /></Field>
        <Field label="Labels"><Toggle checked={c.labels !== false} onChange={(v) => set('labels', v)} /></Field>
        <LauncherCategoriesFields config={c} items={launcherItems(c)} field="items" patch={recipe=>patch(widget=>recipe(widget.config))}/>
        <datalist id={launcherCategoryList}>{launcherCategories(c,launcherItems(c)).map(name=><option key={name}>{name}</option>)}</datalist>
        <Field label="Search scope"><select className="input input-sm" value={c.searchScope || 'all'} onChange={e=>set('searchScope',e.target.value)}>
          <option value="all">All shortcuts</option><option value="device">On this device</option><option value="workspace">Current workspace</option><option value="project">Project</option>
        </select>{c.searchScope==='project' && <PagePicker pages={live} value={c.projectPage || ''} empty="Use the open page" onChange={v=>set('projectPage',v)}/>}</Field>
        <Field label="Recently modified files"><span className="small ellipsis">{c.recentFolder || 'No folder selected'}</span>
          <Button small disabled={!isDesktop} onClick={async()=>{const folder=await api.launcherFiles.pick('folder');if(folder)set('recentFolder',folder)}}>Choose folder</Button>
          {c.recentFolder && <Button small onClick={()=>set('recentFolder','')}>Clear</Button>}
          <textarea className="input" aria-label="Excluded path fragments" placeholder="Exclude paths containing these names, one per line" value={c.excludedPaths || ''} onChange={e=>set('excludedPaths',e.target.value)}/>
        </Field>
        <details className="launcher-demo"><summary>Preview launcher layouts</summary><Segmented small value={launcherPreview} onChange={setLauncherPreview} options={[{value:'row',label:'Strip'},{value:'folders',label:'Folders'},{value:'search',label:'Search'}]}/>
          <LauncherWidget cfg={{...c,look:launcherPreview}} id={w.id} preview/>
        </details>
        <div className="launch-edit">
          {launcherItems(c).map((it, i) => (
            <div key={i} className="launch-edit-row">
              <input className="input input-sm" placeholder="Name" value={it.label ?? ''} onChange={(e) => patch((x) => { x.config.items[i].label = e.target.value })} />
              <input className="input input-sm" aria-label="Shortcut category" list={launcherCategoryList} placeholder="Category" value={it.category??''} onChange={e=>patch(x=>{x.config.items[i].category=e.target.value})}/>
              <input className="input input-sm grow" placeholder="Website, app link or C:\Path\to\file" value={it.target ?? ''} onChange={(e) => patch((x) => { x.config.items[i].target = e.target.value; x.config.items[i].folder=false })} />
              <select className="input input-sm" value={it.icon ?? ''} onChange={(e) => patch((x) => { x.config.items[i].icon = e.target.value || undefined })}>
                <option value="">Letter</option>
                {LAUNCH_ICONS.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
              <details className="launcher-options"><summary>Shortcut options</summary>
                <div className="row gap-xs wrap">{(['file','folder'] as const).map(mode=><Button key={mode} small disabled={!isDesktop} onClick={async()=>{
                  const path=await api.launcherFiles.pick(mode)
                  if(!path)return
                  patch(x=>{const item=x.config.items[i];if(item && item.target===it.target){item.target=path;item.folder=mode==='folder';if(!item.label)item.label=path.split(/[\\/]/).filter(Boolean).at(-1)||path}})
                }}>Browse {mode}</Button>)}</div>
                <label><input type="checkbox" checked={!!it.separator} onChange={e=>patch(x=>{x.config.items[i].separator=e.target.checked})}/> Divider above</label>
                <label>Desktop workspace<select className="input" value={it.workspace || ''} onChange={e=>patch(x=>{x.config.items[i].workspace=e.target.value})}><option value="">None</option>{d.desktop.spaces.filter(s=>!s.archived).map(s=><option key={s.id} value={s.id}>{desktopSpaceName(d.desktop, s)}</option>)}</select></label>
                <label>Project<PagePicker pages={live} value={it.project||''} empty="None" onChange={v=>patch(x=>{x.config.items[i].project=v})}/></label>
                <label>Link a Deskbase page<select className="input" value={it.target?.startsWith('page:')?it.target.slice(5):''} onChange={e=>patch(x=>{x.config.items[i].target=e.target.value?'page:'+e.target.value:'';x.config.items[i].folder=false})}>
                  <option value="">Website, app or file</option>{Object.values(d.pages).filter(p=>!p.deletedAt&&!p.rowOf).map(p=><option key={p.id} value={p.id}>{p.title || 'Untitled'}</option>)}
                </select></label>
                <label>Icon colour<input type="color" value={it.color || '#64748b'} onChange={e=>patch(x=>{x.config.items[i].color=e.target.value})}/></label>
                <label>Search aliases<input className="input input-sm" value={it.aliases || ''} onChange={e=>patch(x=>{x.config.items[i].aliases=e.target.value})}/></label>
                <label>Additional targets, one per line<textarea className="input" value={it.extraTargets || ''} onChange={e=>patch(x=>{x.config.items[i].extraTargets=e.target.value})}/></label>
                <label>Alternate target<input className="input" value={it.secondary || ''} onChange={e=>patch(x=>{x.config.items[i].secondary=e.target.value})}/></label>
                <div className="row gap-xs">{[-1,1].map(dir=><Button key={dir} small disabled={i+dir<0 || i+dir>=launcherItems(c).length} onClick={()=>patch(x=>{const items=x.config.items;items.splice(i+dir,0,items.splice(i,1)[0])})}>{dir<0?'Move earlier':'Move later'}</Button>)}</div>
              </details>
              <button className="icon-btn" title="Remove" onClick={() => patch((x) => { x.config.items.splice(i, 1) })}><Icon name="x" size={13} /></button>
            </div>
          ))}
          <Button small kind="ghost" icon="plus" onClick={() => patch((x) => { x.config.items = [...launcherItems(x.config), { label: '', target: '', category:x.config.defaultCategory ?? '' }].slice(0, 24) })}>Add a link</Button>
          <Button small kind="ghost" disabled={!isDesktop || launcherItems(c).length>=24} onClick={async()=>{
            const folder=await api.launcherFiles.pick('folder')
            if(!folder)return
            const files=await api.launcherFiles.list(folder,'shortcuts',(c.excludedPaths||'').split('\n')).catch(()=>[])
            setShortcutPreview(files.filter(f=>!launcherItems(c).some(it=>it.target===f.path)).slice(0,24-launcherItems(c).length).map(f=>({label:f.name.replace(/\.(lnk|url)$/i,''),target:f.path})))
          }}>Import Windows shortcuts</Button>
          {shortcutPreview && <div className="shortcut-import-preview">
            {shortcutPreview.length ? <ul>{shortcutPreview.map(it=><li key={it.target}>{it.label}</li>)}</ul> : <p>No new shortcuts found.</p>}
            <Button small disabled={!shortcutPreview.length} onClick={()=>{patch(x=>{const items=launcherItems(x.config);x.config.items=[...items,...shortcutPreview.filter(it=>!items.some(current=>current.target===it.target))].slice(0,24)});setShortcutPreview(null)}}>Import {shortcutPreview.length} shortcuts</Button>
            <Button small onClick={()=>setShortcutPreview(null)}>Cancel</Button>
          </div>}
        </div>
      </>}
      {(w.type === 'sections' || w.type === 'table') && (
        <Field label="Page"><PagePicker value={c.pageId ?? ''} pages={docs.filter((p) => p.type === 'doc' && !p.rowOf && (w.type === 'sections' || flatBlocks(p.blocks).some((b) => b.type === 'table')))} onChange={(v) => patch((x) => { x.config.pageId = v; x.config.section = null; x.config.table = 0; delete x.config.tableId; x.config.sumCol = -1; x.config.dayCol = -1 })} /></Field>
      )}
      {w.type === 'sections' && <>
        {sectionPicker}
        <Field label="Show next" sub="To-dos when you open a section"><Segmented small value={Number(c.next ?? 3)} onChange={(v) => set('next', v)} options={[1, 3, 5, 8].map((n) => ({ value: n, label: String(n) }))} /></Field>
        <Field label="Overall %"><Toggle checked={c.total !== false} onChange={(v) => set('total', v)} /></Field>
      </>}
      {w.type === 'table' && page && <>
        {tables.length > 1 && (
          <Field label="Table">
            <select className="input input-sm grow" value={tableIndex} onChange={(e) => patch((x) => { x.config.table = Number(e.target.value); x.config.tableId = tables[x.config.table]?.id; x.config.sumCol = -1; x.config.dayCol = -1 })}>
              {tables.map((t, i) => <option key={t.id} value={i}>{t.text || (t.rows?.[0] ?? []).filter(Boolean).join(', ') || `Table ${i + 1}`}</option>)}
            </select>
          </Field>
        )}
        {table && <>
          <Field label="Table name"><input className="input input-sm" aria-label="Table name" value={table.text} onChange={e=>updatePage(page.id,p=>{const b=findBlock(p.blocks,table.id);if(b)b.text=e.target.value})}/></Field>
          <Field label="Total of">
            <select className="input input-sm" value={c.sumCol ?? -1} onChange={(e) => set('sumCol', Number(e.target.value))}>
              <option value={-1}>No total</option>
              {(table.rows?.[0] ?? []).map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
            </select>
            <input className="input input-sm w-60" placeholder="£" value={c.prefix ?? ''} onChange={(e) => set('prefix', e.target.value.slice(0, 3))} />
          </Field>
          <Field label="Day of month" sub="Sort by the next date in this column">
            <select className="input input-sm" value={c.dayCol ?? -1} onChange={(e) => set('dayCol', Number(e.target.value))}>
              <option value={-1}>None</option>
              {(table.rows?.[0] ?? []).map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
            </select>
          </Field>
        </>}
      </>}
      {w.type === 'countdown' && <>
        {!!d.countdowns.length && <Field label="Saved countdown or streak"><SourceSelect label="Saved countdown or streak" value={c.countdownId ?? ''} onChange={value=>set('countdownId',value || undefined)}
          options={[{value:'',label:'Manual date'},...d.countdowns.map(entry=>({value:entry.id,label:entry.title || 'Untitled',detail:`${entry.mode==='since'?'Streak':'Countdown'} · ${entry.date}`}))]}/></Field>}
        {!c.countdownId && <>
        <Field dependent label="What"><input className="input input-sm" value={c.title ?? ''} placeholder="Trip, launch, birthday…" onChange={(e) => set('title', e.target.value)} /></Field>
        <Field dependent label="Date"><input className="input input-sm" type="date" value={c.date ?? ''} onChange={(e) => set('date', e.target.value)} /></Field>
        <Field dependent label="Every year"><Toggle checked={!!c.yearly} onChange={(v) => set('yearly', v)} /></Field>
        </>}
        {d.countdowns.find(entry=>entry.id===c.countdownId)?.mode==='since' ? <Field label="Show start date"><Toggle checked={!!c.showStart} onChange={value=>set('showStart',value)} /></Field> : <>
          <Field label="Look"><Choice value={c.look ?? 'number'} onChange={(v) => set('look', v)} options={[{ value: 'number', label: 'Number' }, { value: 'clock', label: 'Countdown' }, { value: 'ring', label: 'Ring' }, { value: 'bar', label: 'Bar' },...meterShapes]} /></Field>
          {c.look === 'clock' && !c.countdownId && <Field dependent label="Time"><input className="input input-sm w-80" type="time" value={c.time ?? ''} onChange={(e) => set('time', e.target.value)} /></Field>}
          {(isMeter(c.look) || c.look === 'ring' || c.look === 'bar') && <Field dependent label="Counting from" sub="The ring or bar fills up from this day"><input className="input input-sm" type="date" value={c.from ?? ''} onChange={(e) => set('from', e.target.value)} /></Field>}
        </>}
      </>}
      {w.type === 'focus' && <>
        <Field layout label="Daily progress"><Toggle checked={!!c.focusProgress} onChange={v=>set('focusProgress',v)}/></Field>
        {c.focusProgress && <Field dependent layout label="Daily target"><PanelRange label="Focus target" min={10} max={480} value={c.focusTarget ?? 90} change={v=>set('focusTarget',v)} unit=" min"/></Field>}
        <Field label="Controls position" layout><Segmented small value={c.focusControlsPosition ?? 'bottom'}
          options={[{ value: 'top', label: 'Above timer' }, { value: 'bottom', label: 'Below timer' }]}
          onChange={value => set('focusControlsPosition', value)} /></Field>
        <Field label="Show session type" layout><Toggle checked={c.focusLabel !== false} onChange={value => set('focusLabel', value)} /></Field>
      </>}
      {w.type === 'quickadd' && <>
        <Field label="Default date"><Segmented small value={c.quickDue ?? 'none'} onChange={v=>set('quickDue',v)}
          options={[{value:'none',label:'None'},{value:'today',label:'Today'},{value:'tomorrow',label:'Tomorrow'}]}/></Field>
        <Field label="Default priority"><Segmented small value={c.quickPriority ?? 0} onChange={v=>set('quickPriority',v)}
          options={['None','Low','Medium','High'].map((label,value)=>({value,label}))}/></Field>
        <Field label="Default tag"><input className="input" value={c.quickTag ?? ''} placeholder="Optional tag" onChange={e=>set('quickTag',e.target.value)}/></Field>
        <Field label="Default planner"><PagePicker value={c.pageId ?? ''} pages={lists} empty="First planner" label="Planner" onChange={(v) => set('pageId', v)} /></Field>
        <Field label="Placeholder"><input className="input input-sm" aria-label="Quick add placeholder" value={c.quickPlaceholder ?? ''} onChange={e => set('quickPlaceholder', e.target.value)} /></Field>
        <Field label="Show" layout>
          <Chip label="Scheduling options" on={c.quickSchedule !== false} onChange={value => set('quickSchedule', value)} />
          <Chip label="Start expanded" on={c.quickSubmit !== false} onChange={value => set('quickSubmit', value)} />
        </Field>
      </>}
      {w.type === 'note' && <>
        <Field layout label="Writing counter"><Segmented small value={c.noteStats ?? 'off'} onChange={v=>set('noteStats',v)}
          options={['Off','Words','Lines','Characters'].map(label=>({value:label.toLowerCase(),label}))}/></Field>
        {c.noteStats && c.noteStats!=='off' && <Field layout dependent label={'Target in '+c.noteStats} sub="Set to zero for count only.">
          <input type="number" className="input" min={0} value={c.noteTarget ?? 0} onChange={e=>set('noteTarget', Math.max(0,Math.floor(Number(e.target.value))))}/>
        </Field>}
        <Field label="Note text"><textarea className="input" rows={4} value={c.text ?? ''} onChange={e => set('text', e.target.value)} /></Field>
        <Field label="Placeholder"><input className="input input-sm" aria-label="Note placeholder" value={c.notePlaceholder ?? ''} onChange={e => set('notePlaceholder', e.target.value)} /></Field>
        <Field label="Read-only note"><Toggle checked={!!c.noteReadOnly} onChange={value => set('noteReadOnly', value)} /></Field>
        <Field label="Text" layout>
          <Chip label="Wrap lines" on={c.noteWrap !== false} onChange={value => set('noteWrap', value)} />
          <Chip label="Monospace" on={!!c.noteMonospace} onChange={value => set('noteMonospace', value)} />
        </Field>
      </>}
      {w.type === 'page' && <>
        <Field label="Shortcut layout" layout><Segmented small value={c.shortcutLook ?? 'button'} onChange={v=>set('shortcutLook',v)}
          options={[{value:'button',label:'Link'},{value:'bookmark',label:'Bookmark'}]}/></Field>
        {c.shortcutLook==='bookmark' && <Field layout dependent label="Secondary line"><Segmented small value={c.shortcutInfo ?? 'location'} onChange={v=>set('shortcutInfo',v)}
          options={[{value:'location',label:'Parent page'},{value:'updated',label:'Updated date'},{value:'none',label:'Hidden'}]}/></Field>}
        <Field label="Page"><PagePicker value={c.pageId ?? ''} pages={docs} onChange={(v) => set('pageId', v)} /></Field>
        <Field label="Link label"><input className="input input-sm" aria-label="Page link label" value={c.pageLabel ?? ''} placeholder="Use page title" onChange={e => set('pageLabel', e.target.value)} /></Field>
        <Field label="Open in a separate tab"><Toggle checked={!!c.pageNewTab} onChange={value => set('pageNewTab', value)} /></Field>
        <Field label="Show" layout>
          <Chip label="Page icon" on={c.pageIcon !== false} onChange={value => set('pageIcon', value)} />
          <Chip label="Arrow" on={c.pageArrow !== false} onChange={value => set('pageArrow', value)} />
        </Field>
      </>}
      {w.type === 'text' && <>
        <Field label="Text"><textarea className="input input-area grow" rows={2} value={c.text ?? ''} placeholder="Stay curious" onChange={(e) => set('text', e.target.value)} /></Field>
        <Field label="Small line"><input className="input input-sm grow" value={c.sub ?? ''} placeholder="Optional" onChange={(e) => set('sub', e.target.value)} /></Field>
        <Field label="Size"><PanelRange label="Size" min={12} max={96} value={c.size ?? 28} unit="px" change={n => set('size', n)}/></Field>
        <Field label="Weight"><Segmented small value={c.weight ?? 650} onChange={(v) => set('weight', v)} options={[{ value: 300, label: 'Light' }, { value: 450, label: 'Regular' }, { value: 650, label: 'Bold' }, { value: 800, label: 'Heavy' }]} /></Field>
        <Field label="Align"><Segmented small value={c.align ?? 'start'} onChange={(v) => set('align', v)} options={[{ value: 'start', label: 'Left' }, { value: 'center', label: 'Center' }, { value: 'end', label: 'Right' }]} /></Field>
        <Field label="Vertical position"><Segmented small value={c.textPosition ?? 'center'} onChange={value=>set('textPosition',value)}
          options={[{value:'top',label:'Top'},{value:'center',label:'Center'},{value:'bottom',label:'Bottom'}]}/></Field>
        <Field label="Line spacing"><Segmented small value={c.textLineHeight ?? 1.25} onChange={value=>set('textLineHeight',value)}
          options={[{value:1.1,label:'Tight'},{value:1.25,label:'Normal'},{value:1.6,label:'Loose'}]}/></Field>
        <Field label="Italic"><Toggle checked={c.textItalic === true} onChange={value=>set('textItalic',value)}/></Field>
        <Field label="Glass text"><Toggle checked={c.glass !== false} onChange={(v) => set('glass', v)} /></Field>
        <Field label="Long text" layout><Segmented small value={c.headingWrap ?? 'wrap'}
          options={[{value:'wrap',label:'Wrap lines'},{value:'single',label:'Single line'}]} onChange={value => set('headingWrap', value)} /></Field>
      </>}
      {w.type === 'image' && <>
        <Field label="Single photo">
          <Button small icon="image" onClick={async () => {
            const src = await pickImageData()
            if (src) patch(panel => { panel.config.src = src; delete panel.config.photoFolders })
          }}>{c.src && !photoFoldersOf(c).length ? 'Replace photo' : 'Choose photo'}</Button>
          {c.src && !photoFoldersOf(c).length && <Button small kind="ghost" onClick={() => set('src', null)}>Remove</Button>}
        </Field>
        {isDesktop && <Field label="Photo folders">
          <Button small icon="folder" onClick={async () => {
            const folder = await api.photoFolders.pick().catch(() => null)
            if (folder) patch(panel => {
              const folders = photoFoldersOf(panel.config)
              if (!folders.some(item => item.id === folder.id)) panel.config.photoFolders = [...folders, folder]
            })
          }}>Add folder</Button>
          {photoFoldersOf(c).map(folder => <Button key={folder.id} small kind="ghost" icon="x" title={`Remove ${folder.name}`} onClick={() => patch(panel => {
            panel.config.photoFolders = photoFoldersOf(panel.config).filter(item => item.id !== folder.id)
          })}>{folder.name}</Button>)}
        </Field>}
        {photoFoldersOf(c).length > 0 && <>
          <Field label="Advance"><select className="input input-sm" aria-label="Photo rotation interval" value={c.photoInterval ?? 30} onChange={e => set('photoInterval', Number(e.target.value))}>
            {[[0,'On click'],[5,'5 seconds'],[15,'15 seconds'],[30,'30 seconds'],[60,'1 minute'],[300,'5 minutes'],[900,'15 minutes'],[3600,'1 hour']].map(([seconds, label]) => <option key={seconds} value={seconds}>{label}</option>)}
          </select></Field>
          <Field label="Shuffle"><Toggle checked={c.shuffle !== false} onChange={v => set('shuffle', v)} /></Field>
          <Field label="Show filenames" layout><Toggle checked={!!c.photoNames} onChange={v => set('photoNames', v)} /></Field>
        </>}
        <Field label="Fit"><Segmented small value={c.fit ?? 'cover'} onChange={(v) => set('fit', v)} options={[{ value: 'cover', label: 'Fill' }, { value: 'contain', label: 'Fit' }]} /></Field>
        <Field label="Photo alignment" layout><Segmented small value={c.photoPosition ?? 'center'}
          options={[{ value: 'top', label: 'Top' }, { value: 'center', label: 'Centre' }, { value: 'bottom', label: 'Bottom' }]}
          onChange={value => set('photoPosition', value)} /></Field>
      </>}
      {section!=='layout' && <PreferenceGroup label="Panel notifications" description={c.checkInTime || 'Off'}>
        <div className="form-grid panel-form">
          {w.type==='timer'&&<Field label="Notify when the timer ends"><Toggle checked={c.notifyTimerEnd===true} onChange={value=>set('notifyTimerEnd',value)}/></Field>}
          <Field label="Scheduled reminder"><Toggle checked={!!c.checkInTime} onChange={v=>set('checkInTime',v?'09:00':undefined)}/></Field>
          {(c.checkInTime||c.notifyTimerEnd)&&<>
            <Field label="Quiet hours start"><input type="time" className="input" value={c.panelQuietFrom??''} onChange={event=>set('panelQuietFrom',event.target.value)}/></Field>
            <Field label="Quiet hours end"><input type="time" className="input" value={c.panelQuietUntil??''} onChange={event=>set('panelQuietUntil',event.target.value)}/></Field>
          </>}
          {c.checkInTime && <div className="dependent-fields">
            <Field label="Time"><input type="time" className="input" value={c.checkInTime} onChange={e=>set('checkInTime',e.target.value)}/></Field>
            <Field label="Message"><input className="input" placeholder={w.title || widgetDef(w.type).name} value={c.checkInText ?? ''} onChange={e=>set('checkInText',e.target.value)}/></Field>
            <Field label="Repeat on"><div className="row wrap gap-xs">
              {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((day,index)=>{
                const selected:number[]=Array.isArray(c.checkInDays)?c.checkInDays:c.checkInWeekdays?[1,2,3,4,5]:[0,1,2,3,4,5,6]
                return <Chip key={day} label={day} on={selected.includes(index)} onChange={on=>set('checkInDays',on?[...selected,index]:selected.filter(value=>value!==index))}/>
              })}
            </div></Field>
            {(!d.settings.notifications || d.settings.alerts?.panels===false) && <p className="muted small">Panel reminders are disabled in Settings → Notifications.</p>}
          </div>}
        </div>
      </PreferenceGroup>}
      {section!=='layout' && <PreferenceGroup label="Advanced options">
        <div className="form-grid">
          <Field label="Reduce panel motion"><Toggle checked={!!w.config.reduceMotion} onChange={value=>set('reduceMotion',value)}/></Field>
          <PanelMenuPreferences type={w.type} desktop={desktop}/>
        </div>
      </PreferenceGroup>}
      {section !== 'layout' && <PreferenceGroup label="Saved panel views">
            <div className="panel-saved-views">
              {(d.settings.panelViews??[]).filter(v=>v.type===w.type).map(v=><div key={v.name} className="panel-saved-view">
                <Button small onClick={()=>applyLayout(v.config)}>{v.name}</Button>
                <Button small kind="ghost" icon="x" title={'Remove view '+v.name} onClick={()=>setSettings(s=>{s.panelViews=s.panelViews?.filter(i=>i.type!==w.type||i.name!==v.name)})}/>
              </div>)}
              <form className="row wrap gap-sm" onSubmit={e=>{e.preventDefault();saveLayout()}}>
                <input className="input" aria-label="View name" value={viewName} placeholder="View name" onChange={e=>setViewName(e.target.value)}/>
                <Button type="submit" disabled={!viewName.trim()}>Save current view</Button>
              </form>
            </div>
      </PreferenceGroup>}
    </div>
  )
}

export function TitleField({ w, setTitle }: { w: AnyWidget; setTitle: (t: string | undefined) => void }): JSX.Element {
  const d = useData((x) => x)
  return (
    <div className="form-grid">
      <Field label="Title">
        <input className="input input-sm grow" aria-label="Panel title" placeholder={widgetTitle({ ...w, title: undefined }, d) || 'No title'} value={w.title ?? ''} onChange={(e) => setTitle(e.target.value || undefined)} />
      </Field>
    </div>
  )
}

const SWATCHES = [
  ['White', '#ffffff'], ['Mist', '#f2f2f7'], ['Slate', '#65728b'], ['Charcoal', '#1c1c1e'], ['Black', '#000000'],
  ['Blue', '#0a84ff'], ['Indigo', '#5e5ce6'], ['Violet', '#bf5af2'], ['Pink', '#ff375f'], ['Amber', '#ff9f0a'],
  ['Green', '#30d158'], ['Cyan', '#40c8e0']
] as const

export function ColorField({ value, onChange, auto = 'Auto' }: { value: string; onChange: (v: string) => void; auto?: string }): JSX.Element {
  const inputId = useId()
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null)
  const [hex, setHex] = useState(value)
  const [invalid, setInvalid] = useState(false)
  const normalized = '#' + hex.trim().replace(/^#/, '')
  const apply = (color: string): void => {
    onChange(color)
    const button = anchor
    setAnchor(null)
    button?.focus({ preventScroll: true })
  }
  return (
    <>
      <button type="button" className="panel-color-trigger input" aria-expanded={!!anchor} aria-label="Choose color"
        onClick={e => { setHex(value); setInvalid(false); setAnchor(anchor ? null : e.currentTarget) }}>
        <span className="panel-color-chip" data-auto={!value || undefined} style={value ? { background: value } : undefined} />
        <span>{SWATCHES.find(([, color]) => color === value)?.[0] ?? (value ? value.toUpperCase() : auto)}</span>
        <Icon name="chevron-down" size={14} />
      </button>
      {anchor && <Popover anchor={anchor} width={270} className="panel-color-popover" onClose={reason => {
        setAnchor(null)
        if (reason === 'escape') anchor.focus({ preventScroll: true })
      }}>
        <button type="button" className="panel-color-default input" onClick={() => apply('')}>
          <span className="panel-color-chip" data-auto="true" />{auto}
          {!value && <Icon name="check" size={14} />}
        </button>
        <div className="panel-swatches" role="group" aria-label="Color palette">
          {SWATCHES.map(([name, color]) => <button type="button" key={color} aria-label={name} aria-pressed={value === color}
            title={name} style={{ background: color }} onClick={() => apply(color)} />)}
        </div>
        <form onSubmit={event => {
          event.preventDefault()
          event.stopPropagation()
          if (/^#(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(normalized)) {
            const color = normalized.toLowerCase()
            apply(color.length === 4 ? '#' + [...color.slice(1)].map(digit => digit.repeat(2)).join('') : color)
          } else setInvalid(true)
        }}>
          <label htmlFor={inputId}>Custom hex</label>
          <div className="row gap-xs">
            <input className="input" id={inputId} placeholder="#65728B" value={hex} aria-invalid={invalid || undefined}
              onChange={event => { setHex(event.target.value); setInvalid(false) }} />
            <input type="color" aria-label="Custom color picker" value={/^#[a-f0-9]{6}$/i.test(normalized) ? normalized : '#65728b'}
              onChange={event => { setHex(event.target.value); setInvalid(false) }} />
            <Button type="submit" small>Apply</Button>
          </div>
          {invalid && <small className="danger-text" role="status">Enter a three- or six-digit hex color.</small>}
        </form>
      </Popover>}
    </>
  )
}

const MATERIALS: { value: DeskMaterial; label: string; icon: string }[] = [
  { value: 'auto', label: 'Match shared style', icon: 'layers' },
  { value: 'blur', label: 'Clear', icon: 'droplet' },
  { value: 'acrylic', label: 'Glass', icon: 'layers' },
  { value: 'tint', label: 'Solid', icon: 'square' },
  { value: 'clear', label: 'No background', icon: 'circle' }
]

const CLOCK_STYLES = [
  { value:'orbit',label:'Orbit' }, { value:'timeline',label:'Timeline' }, { value: 'arc', label: 'Day arc' },
  { value: 'ring', label: 'Ring' }, { value: 'digital', label: 'Digital' }, { value: 'big', label: 'Stacked' }, { value: 'minimal', label: 'Minimal' },
  { value: 'analog', label: 'Analog' }, { value: 'flip', label: 'Flip' }, { value: 'bars', label: 'Bars' }, { value: 'word', label: 'Words' }, { value: 'sun', label: 'Sun dial' }
]
const FACES = [{ value: 'classic', label: 'Classic' }, { value: 'minimal', label: 'Minimal' }, { value: 'numerals', label: 'Numbers' }, { value: 'dots', label: 'Dots' }]
const LAUNCH_ICONS = ['globe', 'mail', 'calendar', 'folder', 'music', 'video', 'code', 'terminal', 'message-circle', 'book-open', 'gamepad-2', 'shopping-cart', 'file-text', 'search', 'rocket', 'star', 'heart']

/** A toggle chip for showing or hiding one part of a panel. */
export function Chip({ on, label, onChange }: { on: boolean; label: string; onChange: (v: boolean) => void }): JSX.Element {
  return <button type="button" className={`part-chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => onChange(!on)}>{on && <Icon name="check" size={12} />}{label}</button>
}

/** Pick one option; a row of buttons that wraps. */
function Choice<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }): JSX.Element {
  return <div className="choice-wrap">{options.map((o) => <button key={o.value} type="button" className={`choice ${value === o.value ? 'active' : ''}`} onClick={() => onChange(o.value)}>{o.label}</button>)}</div>
}

/** Time zone search: type a city or region. */
function ZonePicker({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }): JSX.Element {
  const id = 'zones-list'
  return (
    <>
      <input className="input input-sm grow" list={id} placeholder={placeholder ?? 'Local time'} defaultValue={value} key={value}
        onChange={(e) => { const v = e.target.value.trim(); if (!v) { if (!placeholder) onChange('') } else if (allZones().includes(v)) { onChange(v); if (placeholder) e.target.value = '' } }} />
      <datalist id={id}>{allZones().map((z) => <option key={z} value={z}>{zoneCity(z)}</option>)}</datalist>
    </>
  )
}

function DbChartFields({ c, set }: { c: Record<string, any>; set: (k: string, v: any) => void }): JSX.Element {
  const pages = useData((d) => d.pages)
  const dbs = Object.values(pages).filter((p) => p.type === 'database' && !p.deletedAt)
  const db = c.dbId ? pages[c.dbId]?.db : undefined
  const nums = (db?.props ?? []).filter((p) => p.type === 'number' || p.type === 'progress' || p.type === 'formula' || p.type === 'rollup')
  return <>
    <Field label="Database">
      <PagePicker label="Database" pages={dbs} value={c.dbId ?? ''} onChange={id => { set('dbId',id); set('by',null); set('viewId',null) }}/>
    </Field>
    {db && <>
      <Field label="Rows"><select className="input input-sm grow" value={c.viewId ?? ''} onChange={(e) => set('viewId', e.target.value || null)}>
        <option value="">All rows</option>
        {db.views.map((v) => <option key={v.id} value={v.id}>As in {v.name}</option>)}
      </select></Field>
      <Field label="Split by"><select className="input input-sm grow" value={c.by ?? ''} onChange={(e) => set('by', e.target.value || null)}>
        <option value="">Nothing (one total)</option>
        {chartGroupable(db).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select></Field>
      <Field label="Show"><select className="input input-sm grow" value={(c.fn ?? 'count') === 'count' ? 'count' : `${c.fn}:${c.value ?? ''}`} onChange={(e) => { const v = e.target.value; if (v === 'count') { set('fn', 'count'); set('value', null) } else { const [fn, id] = v.split(':'); set('fn', fn); set('value', id) } }}>
        <option value="count">Number of rows</option>
        {nums.flatMap((p) => [<option key={'s' + p.id} value={`sum:${p.id}`}>Total {p.name}</option>, <option key={'a' + p.id} value={`avg:${p.id}`}>Average {p.name}</option>])}
      </select></Field>
    </>}
    <Field layout label="Chart"><Segmented small value={c.kind ?? 'donut'} onChange={(v) => set('kind', v)} options={[{ value: 'donut', label: 'Donut' }, { value: 'bar', label: 'Bars' }, { value: 'hbar', label: 'Rows' }, { value: 'line', label: 'Line' }]} /></Field>
    <Field label="Caption"><Toggle checked={c.caption !== false} onChange={(v) => set('caption', v)} /></Field>
  </>
}

export const BORDER_WIDTHS = [{ value: 0, label: 'None' }, { value: 1, label: 'Thin' }, { value: 1.5, label: 'Medium' }, { value: 2.5, label: 'Thick' }]
export const TITLE_STYLES: { value: WidgetStyle['titleStyle']; label: string }[] = [{ value: 'caps', label: 'Small caps' }, { value: 'plain', label: 'Plain' }, { value: 'large', label: 'Large' }]

/** Ready-made looks for every desktop panel (they set the shared panel style). */
export const DESK_LOOKS: { id: string; name: string; style: Partial<WidgetStyle> }[] = [
  { id: 'match', name: 'Default surface', style: { material: 'auto', tint: '', opacity: 50, border: 60, borderWidth: 1, borderColor: '', radius: 18, text: '', titleStyle: 'caps', header: true } },
  { id: 'glass', name: 'Clear glass', style: { material: 'glass', tint: '', opacity: 42, border: 70, borderWidth: 1, borderColor: '', radius: 18, text: '', titleStyle: 'caps', header: true } },
  { id: 'blur', name: 'Blur', style: { material: 'blur', tint: '', opacity: 30, border: 50, borderWidth: 1, borderColor: '', radius: 18, text: '', titleStyle: 'caps', header: true } },
  { id: 'frosted', name: 'Frosted', style: { material: 'acrylic', tint: '', opacity: 55, border: 40, borderWidth: 1, borderColor: '', radius: 20, text: '', titleStyle: 'plain', header: true } },
  { id: 'outline', name: 'Outline', style: { material: 'glass', tint: '', opacity: 0, border: 85, borderWidth: 1.5, borderColor: '', radius: 16, text: '', titleStyle: 'caps', header: true } },
  { id: 'metallic', name: 'Metallic', style: { material: 'tint', tint: '', opacity: 100, lighting: 'metallic', lightStrength: 26, texture: 'none', border: 65, borderWidth: 1, borderColor: '', radius: 12, text: '', titleStyle: 'caps', header: true } },
  { id: 'smooth', name: 'Smooth', style: { material: 'tint', tint: '', opacity: 100, lighting: 'smooth', lightStrength: 20, texture: 'none', border: 45, borderWidth: 1, borderColor: '', radius: 20, text: '', titleStyle: 'plain', header: true } },
  { id: 'ceramic', name: 'Ceramic', style: { material:'tint', tint:'', opacity:100, lighting:'ceramic', lightStrength:24, texture:'none', border:60, borderWidth:1, borderColor:'', radius:16, text:'', titleStyle:'plain', header:true } },
  { id: 'satin', name: 'Satin', style: { material:'tint', tint:'', opacity:100, lighting:'satin', lightStrength:30, texture:'none', border:50, borderWidth:1, borderColor:'', radius:16, text:'', titleStyle:'plain', header:true } },
  { id: 'smoked', name: 'Smoked glass', style: { material:'blur', tint:'', opacity:48, lighting:'smoked', lightStrength:24, texture:'none', border:65, borderWidth:1, borderColor:'', radius:16, text:'', titleStyle:'plain', header:true } },
  { id: 'solid', name: 'Solid', style: { material: 'tint', tint: '', opacity: 100, border: 30, borderWidth: 1, borderColor: '', radius: 16, text: '', titleStyle: 'plain', header: true } },
  { id: 'midnight', name: 'Midnight', style: { material: 'tint', tint: '#0d1224', opacity: 80, border: 35, borderWidth: 1, borderColor: '#7c8cff', radius: 22, text: '#e9ecff', titleStyle: 'large', header: true } },
  { id: 'paper', name: 'Paper', style: { material: 'tint', tint: '#fbf8f1', opacity: 95, border: 45, borderWidth: 1, borderColor: '#d9cfbd', radius: 10, text: '#2b2620', titleStyle: 'plain', header: true } },
  { id: 'minimal', name: 'Minimal', style: { material: 'clear', tint: '', opacity: 0, border: 0, borderWidth: 0, borderColor: '', radius: 18, text: '', titleStyle: 'caps', header: false } }
]

/** Preset cards for the desktop look; `style` is the current shared panel style. */
export function DeskLookPicker({ style, onPick, compact }: { style: WidgetStyle; onPick: (p: Partial<WidgetStyle>) => void; compact?:boolean }): JSX.Element {
  const active = DESK_LOOKS.find((l) => Object.entries(l.style).every(([k, v]) => (style as any)[k] === v))?.id
  const apply=(preset:(typeof DESK_LOOKS)[number]):void=>onPick({
    lighting:'none', texture:'none', ...preset.style
  })
  if(compact)return <>
    <div className="desktop-surface-options" role="group" aria-label="Surface preset">
      {DESK_LOOKS.map(item=>{
        const sample=fullStyle(style,{lighting:'none',texture:'none',...item.style},'acrylic')
        return <button type="button" className="desktop-surface-option" key={item.id} aria-pressed={active===item.id} onClick={()=>apply(item)}>
          <span className="surface-finish-swatch" aria-hidden="true">
            <span className={`dw ${widgetClass(sample)}`} data-theme={sample.theme==='auto'?undefined:sample.theme} style={widgetVars(sample)}/>
          </span>
          <strong>{item.name}</strong>
        </button>
      })}
    </div>
    <div className="panel-palette" role="group" aria-label="Color presets">
      {palettes.map(palette=>{
        const [name,tint,text,accent]=palette
        return <button type="button" key={name} aria-pressed={style.tint===tint && style.accent===accent}
          style={{backgroundColor:tint,color:text}} onClick={()=>onPick(paletteStyle(palette))}>
          <i style={{backgroundColor:accent}}/>{name}</button>
      })}
    </div>
  </>
  return (
    <div className="desk-looks">
      {DESK_LOOKS.map((l) => {
        const st = fullStyle(style, l.style, 'glass')
        return (
          <button key={l.id} className={`desk-look ${active === l.id ? 'active' : ''}`} onClick={() => apply(l)}>
            <span className="desk-look-scene">
              <span className={`dw ${widgetClass(st)}`} style={widgetVars(st)}>
                {st.header && <span className="dw-head"><span className="widget-title">Today</span></span>}
                <span className="desk-look-lines"><i /><i /><i /></span>
              </span>
            </span>
            <span className="desk-look-name">{l.name}</span>
          </button>
        )
      })}
    </div>
  )
}

/** Look of a widget. `inherit` shows which values come from the shared default style. */
export type StylePart = 'background' | 'edges' | 'text' | 'spacing'

export function DesktopFinishFields({ style, set }: { style: WidgetStyle; set: (patch: Partial<WidgetStyle>) => void }): JSX.Element {
  return <PreferenceGroup label="Surface details" description="Finish, texture and accent stripe">
    <div className="form-grid style-fields desktop-finish">
      <Field label="Texture">
        <div className="texture-options" role="group" aria-label="Texture">
          {(['none','dots','grid','lines','weave','pinstripe'] as const).map(texture =>
            <button type="button" key={texture} aria-pressed={(style.texture ?? 'none') === texture} onClick={() => set({ texture })}>
              <i className={'dw-texture-' + texture} aria-hidden="true" />
              {{ none: 'Plain', dots: 'Dots', grid: 'Grid', lines: 'Diagonal', weave:'Crosshatch', pinstripe:'Pinstripe' }[texture]}
            </button>)}
        </div>
      </Field>
      {style.texture && style.texture !== 'none' && <>
        <Field dependent label="Texture opacity"><PanelRange label="Texture opacity" min={1} max={30} value={style.textureStrength ?? 8} unit="%" change={textureStrength => set({ textureStrength })}/></Field>
        <Field dependent label="Pattern spacing"><PanelRange label="Pattern spacing" min={6} max={32} value={style.textureSize ?? 14} unit="px" change={textureSize => set({ textureSize })}/></Field>
      </>}
      <Field label="Finish">
        <select className="input input-sm" value={style.lighting ?? 'none'} onChange={e => set({ lighting: e.target.value as WidgetStyle['lighting'] })}>
          <option value="none">Flat</option><option value="metallic">Metallic</option><option value="smooth">Smooth</option><option value="ceramic">Ceramic</option><option value="satin">Satin</option><option value="smoked">Smoked</option><option value="top">Top light</option><option value="side">Side light</option><option value="spot">Soft spotlight</option>
        </select>
      </Field>
      {style.lighting && style.lighting !== 'none' &&
        <Field dependent label="Light intensity"><PanelRange label="Light intensity" min={1} max={45} value={style.lightStrength ?? 18} unit="%" change={lightStrength => set({ lightStrength })}/></Field>}
      <Field label="Accent stripe" sub="Uses the panel accent color">
        <select className="input input-sm" value={style.accentEdge ?? 'none'} onChange={e => set({ accentEdge: e.target.value as WidgetStyle['accentEdge'] })}>
          <option value="none">Off</option><option value="left">Left</option><option value="top">Top</option><option value="right">Right</option><option value="bottom">Bottom</option>
        </select>
      </Field>
      {style.accentEdge && style.accentEdge !== 'none' &&
        <Field dependent label="Stripe width"><PanelRange label="Stripe width" min={1} max={6} value={style.accentWidth ?? 3} unit="px" change={accentWidth => set({ accentWidth })}/></Field>}
    </div>
  </PreferenceGroup>
}

export function PanelAppearanceFields(props: { style: WidgetStyle; set: (patch: Partial<WidgetStyle>) => void; desktop?: boolean; inherit?: Partial<WidgetStyle> }): JSX.Element {
  return <section className="panel-appearance">
    <StyleFields {...props} part="background" showTint />
    {props.desktop && <DesktopFinishFields style={props.style} set={props.set} />}
    <PreferenceGroup label="Borders and corners"><StyleFields {...props} part="edges" /></PreferenceGroup>
    <PreferenceGroup label="Text and theme"><StyleFields {...props} part="text" /></PreferenceGroup>
    <PreferenceGroup label="Spacing"><StyleFields {...props} part="spacing" /></PreferenceGroup>
  </section>
}

/** Look of a widget, or one part of it. `inherit` shows which values come from the shared default style. */
export function StyleFields({ style, set, desktop, inherit, part, hideMaterial, showTint = !desktop }: { style: WidgetStyle; set: (patch: Partial<WidgetStyle>) => void; desktop?: boolean; inherit?: Partial<WidgetStyle>; part?: StylePart; hideMaterial?: boolean; showTint?: boolean }): JSX.Element {
  const own = (k: keyof WidgetStyle): string => (inherit && inherit[k] !== undefined ? 'own' : '')
  const show = (p: StylePart): boolean => !part || part === p
  const frost = style.material === 'blur' || style.material === 'acrylic'
  return (
    <div className="form-grid style-fields">
      {show('background') && <>{!hideMaterial && <Field label="Background">
        <div className="material-pick">
          {MATERIALS.filter(m => desktop || m.value !== 'clear').map((m) => (
            <button key={m.value} type="button" aria-pressed={style.material === m.value || style.material === 'glass' && m.value === 'blur'} className={`material-opt ${(style.material === m.value || style.material === 'glass' && m.value === 'blur') ? 'active' : ''} ${own('material')}`} onClick={() => set({ material: m.value })}>
              <span className={`material-swatch mat-${m.value}`}><Icon name={m.icon} size={14} /></span>
              {m.label}
            </button>
          ))}
        </div>
      </Field>}
      {style.material !== 'clear' && <>
        {showTint && <Field dependent label="Tint"><ColorField value={style.tint} onChange={(v) => set({ tint: v })} auto="Theme" /></Field>}
        <Field dependent label="Background opacity"><PanelRange label="Background opacity" min={0} max={100} value={style.opacity} unit="%" change={n => set({ opacity: n })}/></Field>
        {(style.material==='acrylic' || style.material==='auto') && <Field dependent label="Glass highlight"><PanelRange label="Glass highlight" min={0} max={100} value={style.sheen??55} unit="%" change={sheen=>set({sheen})}/></Field>}
      </>}
      {desktop && (frost || style.material==='auto') && <PreferenceGroup label="Wallpaper behind glass">
        <Field label="Brightness"><PanelRange label="Wallpaper brightness" min={25} max={175} unit="%" value={style.wallpaperBrightness ?? 100} change={wallpaperBrightness=>set({wallpaperBrightness})}/></Field>
        <Field label="Contrast"><PanelRange label="Wallpaper contrast" min={25} max={175} unit="%" value={style.wallpaperContrast ?? 100} change={wallpaperContrast=>set({wallpaperContrast})}/></Field>
        <Field label="Saturation"><PanelRange label="Wallpaper saturation" min={0} max={250} unit="%" value={style.wallpaperColor ?? 100} change={wallpaperColor=>set({wallpaperColor})}/></Field>
      </PreferenceGroup>}
      {desktop && (frost || style.material==='auto') && <Field dependent label="Blur amount"><PanelRange label="Blur amount" min={0} max={80} value={style.blur} unit="px" change={n => set({ blur: n })}/></Field>}
      </>}
      {show('edges') && <>
      {style.material !== 'clear' && <>
        <Field dependent label="Border"><PanelRange label="Border" min={0} max={100} value={style.border} unit="%" change={n => set({ border: n })}/></Field>
        {desktop && <Field dependent label="Border width"><Segmented small value={style.borderWidth} onChange={(v) => set({ borderWidth: v })} options={BORDER_WIDTHS} /></Field>}
        <Field dependent label="Border color"><ColorField value={style.borderColor} onChange={(v) => set({ borderColor: v })} auto="Auto" /></Field>
      </>}
      {desktop && !style.squareUI && <Field dependent label="Corner shape"><Segmented small value={style.cornerShape ?? 'round'} onChange={cornerShape => set({cornerShape})}
        options={[{value:'round',label:'Rounded'},{value:'squircle',label:'Squircle'}]} /></Field>}
      {!style.squareUI && <Field dependent label="Corner radius"><PanelRange label="Corner radius" min={0} max={40} value={style.radius} unit="px" change={n => set({ radius: n })}/></Field>}
      {desktop && <>
        <Field label="Shadow"><Toggle checked={style.shadow} onChange={shadow=>set({shadow})}/></Field>
        {style.shadow && <div className="dependent-fields">
          <Field label="Placement" sub={style.shadowKind==='outer' ? 'Uses space inside the window. Joined edges stay flush.' : undefined}>
            <Segmented small value={style.shadowKind ?? 'inner'} onChange={shadowKind=>set({shadowKind})}
              options={[{value:'inner',label:'Inner'},{value:'outer',label:'Outer'}]}/>
          </Field>
          <Field label="Strength"><PanelRange label="Shadow strength" min={0} max={90} unit="%" value={style.shadowDepth ?? 25} change={shadowDepth=>set({shadowDepth})}/></Field>
          <Field label="Softness"><PanelRange label="Shadow softness" min={1} max={50} unit="px" value={style.shadowSpread ?? 12} change={shadowSpread=>set({shadowSpread})}/></Field>
          <Field label="Vertical offset"><PanelRange label="Shadow offset" min={-16} max={16} unit="px" value={style.shadowOffset ?? 3} change={shadowOffset=>set({shadowOffset})}/></Field>
        </div>}
      </>}
      {!desktop && style.material === 'tint' && <Field label="Shadow"><Toggle checked={style.shadow} onChange={(v) => set({ shadow: v })} /></Field>}
      </>}
      {show('spacing') && <Field label="Padding"><PanelRange label="Padding" min={0} max={40} value={style.padding} unit="px" change={n => set({ padding: n })}/></Field>}
      {show('text') && <>
      <Field label="Size"><PanelRange label="Size" min={60} max={200} step={5} value={style.scale} unit="%" change={n => set({ scale: n })}/></Field>
      <Field label="Content weight"><Segmented small value={style.contentWeight??400} onChange={contentWeight=>set({contentWeight})}
        options={[{value:400,label:'Regular'},{value:500,label:'Medium'},{value:650,label:'Bold'}]}/></Field>
      <Field label="Line spacing"><PanelRange label="Line spacing" min={100} max={200} value={style.lineSpacing??140} step={5} unit="%" change={lineSpacing=>set({lineSpacing})}/></Field>
      <Field label="Text color"><ColorField value={style.text} onChange={(v) => set({ text: v })} auto="Theme" /></Field>
      <Field label="Accent"><ColorField value={style.accent} onChange={(v) => set({ accent: v })} auto="App accent" /></Field>
      <Field label="Font">
        <select className="input input-sm grow" value={style.font} onChange={(e) => set({ font: e.target.value })}>
          <option value="">App font</option>
          {FONT_CHOICES.map((f) => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
          {style.font && !FONT_CHOICES.includes(style.font) && <option value={style.font}>{style.font}</option>}
        </select>
      </Field>
      <Field label="Theme"><Segmented small value={style.theme} onChange={(v) => set({ theme: v })} options={[{ value: 'auto', label: 'Auto' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} /></Field>
      <Field label="Title bar"><Toggle checked={style.header} onChange={(v) => set({ header: v })} /></Field>
      {style.header && <Field dependent label="Title style"><Segmented small value={style.titleStyle} onChange={(v) => set({ titleStyle: v })} options={TITLE_STYLES} /></Field>}
      {style.header && <>
        <Field dependent label="Title size"><PanelRange label="Title size" min={10} max={32} value={style.titleSize??13} unit="px" automatic={!style.titleSize}
          reset={style.titleSize?()=>set({titleSize:undefined}):undefined} change={titleSize=>set({titleSize})}/></Field>
        <Field dependent label="Title weight"><Segmented small value={style.titleWeight??600} onChange={titleWeight=>set({titleWeight})}
          options={[{value:400,label:'Regular'},{value:600,label:'Medium'},{value:750,label:'Bold'}]}/></Field>
        <Field dependent label="Title divider"><Toggle checked={!!style.titleDivider} onChange={titleDivider=>set({titleDivider})}/></Field>
      </>}
      <Field label="Align"><Segmented small value={style.align} onChange={(v) => set({ align: v })} options={[{ value: 'start', label: 'Left' }, { value: 'center', label: 'Center' }]} /></Field>
      </>}
    </div>
  )
}

export function ConnFields({ type, c, set, bound }: { type: ServiceId | 'events' | 'feed' | 'github' | 'mail' | 'todoist'; c: Record<string, any>; set: (k: string, v: any) => void; bound?: string }): JSX.Element {
  const kind = type === 'events' ? 'calendar' : type === 'feed' ? 'rss' : type
  const conns = useData((d) => d.connections.filter((x) => x.kind === kind))
  const name = (x: { name: string; url: string; repos: string[]; account?: { user: string } }): string => x.name || x.account?.user || x.repos.join(', ') || x.url.replace(/^https?:\/\//, '').slice(0, 40) || 'Untitled'
  return <>
    {!conns.length && <div className="field-note"><Icon name="plug" size={13} /> <button className="link-btn" onClick={() => openView('@connections')}>Add a connection</button></div>}
    {type === 'events' && conns.length > 1 && (
      <Field label="Calendars">
        {conns.map((x) => { const on = !c.conns?.length || c.conns.includes(x.id); return <Chip key={x.id} on={on} label={name(x)} onChange={(v) => { const all = c.conns?.length ? c.conns : conns.map((y) => y.id); const next = v ? [...all, x.id] : all.filter((id: string) => id !== x.id); set('conns', next.length === conns.length ? [] : next) }} /> })}
      </Field>
    )}
    {!bound && type !== 'events' && conns.length > 1 && (
      <Field label={type === 'feed' ? 'Feed' : type === 'mail' ? 'Inbox' : 'Account'}>
        <SourceSelect label="Connection" value={c.conn === 'first' ? '' : c.conn ?? ''} onChange={id => set('conn',id || undefined)}
          options={[{value:'',label:'First available' },...conns.map(x => ({value:x.id,label:name(x)}))]}/>
      </Field>
    )}
    {type === 'events' && <Field label="Looking ahead"><Segmented small value={String(c.days ?? 14)} onChange={(v) => set('days', Number(v))} options={[{ value: '1', label: 'Today' }, { value: '7', label: 'Week' }, { value: '14', label: '2 weeks' }, { value: '31', label: 'Month' }]} /></Field>}
    {type === 'events' && <Field label="Event type"><Segmented small value={c.eventKind ?? 'both'} onChange={v => set('eventKind', v)}
      options={[{value:'both',label:'All'},{value:'timed',label:'Timed'},{value:'all',label:'All-day only'}]}/></Field>}
    {type === 'events' && <Field label="Event details" layout>
      <Chip label="Calendar name" on={!!c.eventSource} onChange={v => set('eventSource', v)}/>
      <Chip label="Day headings" on={c.eventDayHeaders !== false} onChange={value => set('eventDayHeaders', value)} />
      <Chip label="Times" on={c.eventTimes !== false} onChange={value => set('eventTimes', value)} />
      <Chip label="Locations" on={c.eventLocations !== false} onChange={value => set('eventLocations', value)} />
    </Field>}
    {type !== 'events' && <Field label="Item details" layout>
      <Chip label={type === 'mail' ? 'Senders and dates' : type === 'github' ? 'Repository and activity' : type === 'todoist' ? 'Due dates and projects' : 'Attribution and dates'}
        on={c.feedDetails !== false} onChange={value => set('feedDetails', value)} />
      {type === 'mail' && <Chip label="Unread total" on={c.mailUnreadHeader !== false} onChange={value => set('mailUnreadHeader', value)} />}
    </Field>}
    {type==='youtube' && <>
      <Field label="YouTube source"><select className="input input-sm" value={c.mediaMode || 'feed'} onChange={e=>set('mediaMode',e.target.value)}>
        <option value="feed">Uploads or public playlist</option><option value="channels">Saved channels</option><option value="queue">Hand-picked queue</option>
      </select></Field>
      {c.mediaMode==='queue' && <Field dependent label="Saved media queue"><QueuePicker value={c.queuePage || ''} set={v=>set('queuePage',v)}/></Field>}
      {c.mediaMode==='channels' && <Field dependent label="Channel selection">
        {conns.map(conn=><label key={conn.id}><input type="checkbox" checked={!c.conns || c.conns.includes(conn.id)} onChange={e=>{
          const ids=c.conns || conns.map(x=>x.id)
          set('conns',e.target.checked?[...ids,conn.id]:ids.filter((id:string)=>id!==conn.id))
        }}/> {name(conn)}</label>)}<input className="input input-sm" aria-label="Channel group name" placeholder="Topic name" value={c.topic || ''} onChange={e=>set('topic',e.target.value)}/>
      </Field>}
      <Field label="Sort"><select className="input input-sm" value={c.mediaSort || 'newest'} onChange={e=>set('mediaSort',e.target.value)}>
        <option value="newest">Newest</option><option value="oldest">Oldest</option><option value="title">Title</option><option value="rotation">Rotate among sources</option>
      </select></Field>
      <Field label="Only unwatched"><Toggle checked={!!c.unwatched} onChange={v=>set('unwatched',v)}/></Field>
      <Field label="Permissions"><small className="muted">Public feeds are read-only. Private playlists require account authorization through YouTube.</small></Field>
    </>}
    {type==='feed' && conns.length>1 && <Field label="Combine feeds">
      {conns.map(conn=><label key={conn.id}><input type="checkbox" checked={Array.isArray(c.conns)&&c.conns.includes(conn.id)} onChange={e=>{
        const ids=c.conns || []
        set('conns',e.target.checked?[...ids,conn.id]:ids.filter((id:string)=>id!==conn.id))
      }}/> {name(conn)}</label>)}
    </Field>}
    {type==='trello' && <>
      <Field label="Member filter"><input className="input input-sm" value={c.memberFilter || ''} onChange={e=>set('memberFilter',e.target.value)} /></Field>
      <Field label="Label filter"><input className="input input-sm" value={c.labelFilter || ''} onChange={e=>set('labelFilter',e.target.value)} /></Field>
      <Field label="Due by"><input type="date" className="input input-sm" value={c.dueBy || ''} onChange={e=>set('dueBy',e.target.value)} /></Field>
    </>}
    {type==='github' && <Field label="Review filter"><input className="input input-sm" aria-label="Repository filter" placeholder="owner/repository" value={c.repoFilter || ''} onChange={e=>set('repoFilter',e.target.value)}/>
      <select className="input input-sm" aria-label="Review state" value={c.reviewState || ''} onChange={e=>set('reviewState',e.target.value)}>
        <option value="">All states</option>{['open','draft','closed','merged'].map(state=><option key={state}>{state}</option>)}
      </select>
    </Field>}
    {type === 'github' && <Field label="Show"><Segmented small value={c.show ?? 'all'} onChange={(v) => set('show', v)} options={[{ value: 'all', label: 'Both' }, { value: 'issues', label: 'Issues' }, { value: 'prs', label: 'Pull requests' }]} /></Field>}
    {type==='mail' && <Field label="Mailbox folder" sub="Use the exact IMAP path, such as INBOX or [Gmail]/Sent Mail.">
      <input className="input input-sm" aria-label="Mailbox folder" defaultValue={c.folder || ''} placeholder="INBOX"
        onBlur={e=>set('folder',e.target.value.trim() || undefined)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/>
    </Field>}
    {type === 'mail' && <Field label="Only unread"><Toggle checked={!!c.unreadOnly} onChange={(v) => set('unreadOnly', v)} /></Field>}
    {type === 'todoist' && <Field label="Show"><Segmented small value={c.show ?? 'today'} onChange={(v) => set('show', v)} options={[{ value: 'today', label: 'Today and late' }, { value: 'week', label: 'Next 7 days' }, { value: 'all', label: 'Everything' }]} /></Field>}
    {type !== 'events' && !(type === 'youtube' && c.mediaMode === 'queue') && <>
      <Field label="Filter items"><input className="input" placeholder="Only show items containing…" value={c.textFilter ?? ''} onChange={e => set('textFilter', e.target.value)} /></Field>
      <Field label="Exclude words" sub="Separate terms with commas."><input className="input" placeholder="e.g. sponsored, digest" value={c.excludeWords ?? ''} onChange={e=>set('excludeWords',e.target.value)}/></Field>
      <Field label="Hide duplicate titles"><Toggle checked={!!c.uniqueTitles} onChange={v=>set('uniqueTitles',v)}/></Field>
      <Field label="Recent items" sub="Items without dates stay visible."><Segmented small value={c.feedAge ?? 0} onChange={v=>set('feedAge',v)}
        options={[{value:0,label:'All'},{value:24,label:'24 hours'},{value:168,label:'7 days'},{value:720,label:'30 days'}]}/></Field>
      {type !== 'youtube' && <Field label="Sort items"><select className="input" value={c.mediaSort ?? (type==='feed' && c.conns?.length ? 'newest' : 'source')} onChange={e => set('mediaSort',e.target.value)}>
        <option value="source">Source order</option><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="title">Title</option>
      </select></Field>}
      <Field label="Search in panel" sub="Search loaded items without changing your filter."><Toggle checked={!!c.feedSearch} onChange={v => set('feedSearch',v)}/></Field>
      <Field label="Title length" layout><Segmented small value={c.feedTitles ?? 'auto'} onChange={v => set('feedTitles',v)}
        options={[{value:'auto',label:'Auto'},{value:'one',label:'1 line'},{value:'two',label:'2 lines'},{value:'full',label:'Full'}]}/></Field>
      <Field label="Row dividers" layout><Toggle checked={!!c.feedDividers} onChange={v => set('feedDividers',v)}/></Field>
      {(type === 'feed' || isService(type)) && <>
        <Field label="Summaries"><Toggle checked={c.summary !== false} onChange={v => set('summary',v)} /></Field>
        {c.summary !== false && <Field dependent label="Summary lines"><Segmented small value={c.summaryLines ?? 2} onChange={v => set('summaryLines',v)}
          options={[1,2,3,5].map(value => ({value,label:String(value)}))}/></Field>}
      </>}
    </>}
    {!(type === 'youtube' && c.mediaMode === 'queue') && <Field label={type === 'events' ? 'Event limit' : 'Items before expanding'}><Segmented small value={String(c.count ?? (type === 'feed' ? 6 : 8))} onChange={(v) => set('count', Number(v))} options={['4', '6', '8', '12'].map((n) => ({ value: n, label: n }))} /></Field>}
  </>
}

function QueuePicker({value,set}:{value:string;set:(value:string)=>void}) {
  const pages=useData(d=>d.pages)
  return <PagePicker label="Saved media queue" pages={Object.values(pages).filter(p=>p.type==='mediaqueue'&&!p.deletedAt)}
    value={value} empty="First queue" onChange={id=>set(id || '')}/>
}
