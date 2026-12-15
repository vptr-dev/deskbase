import { scrollbarStyle, type ScrollbarStyle } from '../../../shared/scrollbar'
import { AccentPicker } from '../components/AccentPicker'
import { sidebarHeadingTaken } from '../lib/sidebarSections'
import { confirmAction } from '../lib/confirmation'
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { act, openView, setAppearance, setSettings, toast, useData } from '../store'
import type { Look, Settings, Surface } from '../types'
import { BACKDROPS, DEFAULT_LOOK, DEFAULT_DESKTOP_STYLE, DEFAULT_WIDGET_STYLE, normalizeStyle, normalizeLook } from '../lib/defaults'
import { FONT_CHOICES, PRESETS, TEXT_TONES, exportTheme, parseTheme, type ThemePreset } from '../lib/look'
import { api } from '../lib/api'
import { pickImageData } from '../lib/image'
import { Button, OptionalColor, PreferenceGroup, Segmented, SideIndex, Toggle, useSectionIndex } from '../components/ui'
import { Icon } from '../components/Icon'
import { DeskLookPicker, DesktopFinishFields, Field, StyleFields } from '../components/WidgetConfig'
import { fullStyle, surfaceMaterial } from '../lib/widgetStyle'
import type { WidgetStyle } from '../types'

function Section({ id, title, icon, children, aside }: { id: string; title: string; icon: string; children: ReactNode; aside?: ReactNode }): JSX.Element {
  return (
    <details open className="look-section glass settings-disclosure" data-section={id}>
      <summary><h3>{title}</h3></summary>
      {aside && <div className="row wrap gap-sm">{aside}</div>}
      <div className="look-rows">{children}</div>
    </details>
  )
}

function Row({ label, sub, children }: { label: string; sub?: string; children: ReactNode }): JSX.Element {
  return (
    <div className="look-row">
      <div className="look-label"><div>{label}</div>{sub && <div className="muted small" data-help>{sub}</div>}</div>
      <div className="look-control">{children}</div>
    </div>
  )
}

function Slider({ value, min, max, step = 1, onChange, unit = '' }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void; unit?: string }): JSX.Element {
  return (
    <div className="slider">
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="slider-val">{Number.isInteger(step) ? value : value.toFixed(2)}{unit}</span>
    </div>
  )
}

const setLook = (patch: Partial<Look>, key?: string): void => setAppearance(s => { Object.assign(s.look, patch) }, key)

function applyPreset(p: ThemePreset): void {
  setSettings((s) => {
    delete s.activeTheme
    s.themeDirty = false
    s.theme = p.theme
    s.accent = p.accent
    s.backdrop = p.backdrop
    s.glassStrength = p.glassStrength
    s.font = p.font
    s.look = { ...DEFAULT_LOOK, surface: p.id === 'clear' ? 'clear' : 'glass', squareUI: s.look.squareUI, panelSurface: s.look.panelSurface, backdropImage: s.look.backdropImage, customCss: s.look.customCss, fontFamily: '', headingFamily: '', ...p.look, preset: p.id }
  })
}

function PresetCard({ p, active, select }: { p: ThemePreset; active: boolean; select: () => void }): JSX.Element {
  const [a, b, c] = p.swatch
  return (
    <button className={`preset-card ${active ? 'active' : ''}`} onClick={select}>
      <span className="preset-swatch" style={{ background: `radial-gradient(80% 90% at 0% 0%, ${a}, transparent), radial-gradient(80% 90% at 100% 100%, ${b}, transparent), ${p.theme === 'dark' ? '#14161f' : '#f4f5f8'}`, borderRadius: Math.min(14, (p.look.radius ?? 16) * 0.8) }}>
        <span className="preset-panel" style={{ borderRadius: Math.min(10, (p.look.radius ?? 16) * 0.55), background: p.theme === 'dark' ? 'rgba(30,32,44,.62)' : 'rgba(255,255,255,.66)' }}>
          <span className="preset-dot" style={{ background: c }} />
          <span className="preset-line" />
          <span className="preset-line short" />
        </span>
      </span>
      <span className="preset-name">{p.name}</span>
    </button>
  )
}

function FontInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }): JSX.Element {
  const [local, setLocal] = useState<string[]>([])
  const listId = 'fonts-' + placeholder.replace(/\W/g, '')
  const load = async (): Promise<void> => {
    try {
      const q = (window as any).queryLocalFonts
      if (!q) { toast('This version can only use the fonts in the list, or one you type.'); return }
      const fonts: { family: string }[] = await q()
      const fam = [...new Set(fonts.map((f) => f.family))].sort()
      setLocal(fam)
      toast(`Found ${fam.length} installed fonts`)
    } catch { toast('Could not read the installed fonts', { kind: 'error' }) }
  }
  return (
    <div className="row gap-sm grow">
      <input className="input input-sm grow" list={listId} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} style={value ? { fontFamily: `"${value}"` } : undefined} />
      <datalist id={listId}>{[...new Set([...FONT_CHOICES, ...local])].map((f) => <option key={f} value={f} />)}</datalist>
      <Button small kind="ghost" icon="search" title="Find installed fonts" onClick={load} />
      {value && <Button small kind="ghost" icon="x" title="Use the default" onClick={() => onChange('')} />}
    </div>
  )
}

const SURFACES: { value: Surface | 'none'; name: string; sub: string }[] = [
  { value: 'clear', name: 'Clear', sub: 'Light tint and soft blur' },
  { value: 'glass', name: 'Glass', sub: 'Rich tint and stronger blur' },
  { value: 'solid', name: 'Solid', sub: 'Opaque surface' },
  { value: 'none', name: 'No background', sub: 'Show the content alone' }
]

const TONE_NAMES: [Look['textTone'], string][] = [['auto', 'Default'], ['soft', 'Soft'], ['ink', 'Ink'], ['warm', 'Warm'], ['cool', 'Cool'], ['custom', 'Your own']]

function SurfacePick({ value, onChange, desktop = false }: { value: Surface | 'none'; onChange: (v: Surface | 'none') => void; desktop?: boolean }): JSX.Element {
  return (
    <div className="surface-pick">
      {SURFACES.filter(o => desktop || o.value !== 'none').map((o) => (
        <button key={o.value} className={`surface-opt ${value === o.value ? 'active' : ''}`} aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          <span className="surface-demo"><span className={`surface-demo-card s-${o.value}`}><i /><i /></span></span>
          <span className="surface-name">{o.name}</span>
          <span className="surface-sub">{o.sub}</span>
        </button>
      ))}
    </div>
  )
}

/** Which half of Appearance is open, and a section to jump to (the Desktop page links here). */
export const useLookPlace = create<{ place: 'app' | 'desktop'; section?: string }>(() => ({ place: 'app' }))
export function openLook(place: 'app' | 'desktop', section?: string): void {
  useLookPlace.setState({ place, section })
  openView('@appearance')
}

const APP_INDEX = [
  {id:'scrollbars',label:'Scrollbars',icon:'move'},
  { id: 'themes', label: 'Themes', icon: 'palette' }, { id: 'color', label: 'Color', icon: 'droplet' }, { id: 'surface', label: 'Surface', icon: 'layers' },
  { id: 'background', label: 'Background', icon: 'image' }, { id: 'shape', label: 'Shape', icon: 'shapes' },
  { id: 'text', label: 'Text', icon: 'type' }, { id: 'motion', label: 'Motion', icon: 'activity' }, { id: 'advanced', label: 'Advanced', icon: 'sliders-horizontal' }
]
const DESK_INDEX = [
  {id:'d-scrollbars',label:'Scrollbars',icon:'move'},
  { id: 'themes', label: 'Themes', icon: 'palette' }, { id: 'd-presets', label: 'Presets', icon: 'palette' }, { id: 'd-background', label: 'Surface', icon: 'layers' }, { id: 'd-edges', label: 'Edges', icon: 'shapes' },
  { id: 'd-text', label: 'Text and titles', icon: 'type' }, { id: 'd-spacing', label: 'Spacing', icon: 'move' }, { id: 'd-reset', label: 'Reset', icon: 'restore' }
]

function ScrollbarFields({value,onChange}: {value?:ScrollbarStyle;onChange:(next:ScrollbarStyle)=>void}):JSX.Element {
  const style=scrollbarStyle(value)
  return <>
    <Row label="Style"><Segmented small value={style.layout} options={[
      {value:'rounded',label:'Rounded'},{value:'square',label:'Square'},{value:'hidden',label:'Hidden'}
    ]} onChange={layout=>onChange({...style,layout})}/></Row>
    {style.layout!=='hidden'&&<>
      <Row label="Width"><Slider min={3} max={20} value={style.width} unit=" px" onChange={width=>onChange({...style,width})}/></Row>
      <Row label="Minimum handle length"><Slider min={12} max={100} value={style.length} unit=" px" onChange={length=>onChange({...style,length})}/></Row>
      <Row label="Handle transparency"><Slider min={0} max={100} value={100-style.opacity} unit="%" onChange={value=>onChange({...style,opacity:100-value})}/></Row>
    </>}
  </>
}

type DesktopStyleProps = {
  style: WidgetStyle
  own?: Partial<WidgetStyle>
  set: (changes: Partial<WidgetStyle>) => void
  scoped?: boolean
}

function DesktopAppearanceSections({ style, own, set, scoped }: DesktopStyleProps): JSX.Element {
  const effective = style.material === 'auto' ? 'acrylic' : style.material
  const surface = effective === 'clear' ? 'none' : effective === 'tint' ? 'solid' : effective === 'acrylic' ? 'glass' : 'clear'
  return <>
    <Section id="d-background" title="Surface" icon="layers">
      <SurfacePick desktop value={surface} onChange={value=>{
        set({
          material: { clear:'blur', glass:'acrylic', solid:'tint', none:'clear' }[value] as WidgetStyle['material'],
          opacity: { clear:25, glass:56, solid:100, none:0 }[value]
        })
      }}/>
      <DesktopFinishFields style={style} set={set}/>
      <PreferenceGroup label="Tint and transparency">
        <StyleFields desktop part="background" hideMaterial showTint style={style} inherit={own} set={set}/>
      </PreferenceGroup>
    </Section>
    <Section id="d-edges" title="Borders and corners" icon="shapes">
      <Row label="Square corners" sub={scoped ? undefined : 'Use sharp corners as the default for desktop panels.'}>
        <Toggle checked={!!style.squareUI} onChange={squareUI=>set({squareUI})}/>
      </Row>
      <StyleFields desktop part="edges" style={style} inherit={own} set={set}/>
    </Section>
    <Section id="d-text" title="Text and titles" icon="type">
      <StyleFields desktop part="text" style={style} inherit={own} set={set}/>
    </Section>
    <Section id="d-scrollbars" title="Scrollbars" icon="move">
      <ScrollbarFields value={style.scrollbar} onChange={scrollbar=>set({scrollbar})}/>
    </Section>
    <Section id="d-spacing" title="Spacing" icon="move">
      <StyleFields desktop part="spacing" style={style} inherit={own} set={set}/>
    </Section>
  </>
}

function SurfacePresets({ style, set }: DesktopStyleProps): JSX.Element {
  return <Section id="d-presets" title="Surface presets" icon="palette">
    <DeskLookPicker compact style={style} onPick={set}/>
  </Section>
}

function DesktopThemeLibrary(): JSX.Element {
  const desktop=useData(d=>d.desktop)
  const [name,setName]=useState('')
  const title=name.trim()
  const themes=desktop.themes ?? []
  const matching=themes.find(theme=>theme.name.toLowerCase()===title.toLowerCase())
  const save = ():void => {
    if (!title) return
    act(d=>{
      const list=d.desktop.themes ??= []
      const at=list.findIndex(theme=>theme.name.toLowerCase()===title.toLowerCase())
      const theme={name:matching?.name ?? title,style:{...d.desktop.style}}
      if (at>=0) list[at]=theme
      else list.push(theme)
      d.desktop.activeTheme=theme.name
    })
  }
  return <Section id="themes" title="Desktop panel themes" icon="palette">
    <Row label="Color mode"><Segmented small value={desktop.style.theme==='light'?'light':'dark'}
      options={[{value:'light',label:'Light'},{value:'dark',label:'Dark'}]}
      onChange={theme=>act(d=>{d.desktop.style.theme=theme;delete d.desktop.activeTheme})}/></Row>
    {themes.map(theme=><div className="theme-library-row" key={theme.name}>
      <button className="btn btn-sm" aria-pressed={desktop.activeTheme===theme.name} onClick={()=>{
        act(d=>{d.desktop.style=normalizeStyle(theme.style);d.desktop.activeTheme=theme.name})
        setName(theme.name)
      }}>{theme.name}</button>
      <Button small kind="ghost" icon="trash" title={'Delete '+theme.name} onClick={()=>confirmAction({
        title:'Delete this saved desktop theme?',message:theme.name,action:'Delete saved theme',
        confirm:()=>act(d=>{d.desktop.themes=d.desktop.themes?.filter(item=>item.name!==theme.name);if(d.desktop.activeTheme===theme.name)delete d.desktop.activeTheme})
      })}/>
    </div>)}
    <form className="theme-save" onSubmit={event=>{
      event.preventDefault()
      if (matching) confirmAction({title:'Update the saved desktop theme?',message:matching.name,action:'Update theme',danger:false,confirm:save})
      else save()
    }}>
      <input className="input" maxLength={80} value={name} onChange={event=>setName(event.target.value)} aria-label="Desktop theme name" placeholder="Desktop theme name"/>
      <Button small kind="primary" type="submit" disabled={!title}>{matching?'Update theme':'Save theme'}</Button>
    </form>
  </Section>
}

function DesktopPlace(): JSX.Element {
  const desk = useData(d=>d.desktop)
  const style = fullStyle(undefined, desk.style, 'auto')
  const own = desk.widgets.filter(w=>Object.keys(w.style ?? {}).length>0).length
  const set = (changes: Partial<WidgetStyle>): void => act(d=>{Object.assign(d.desktop.style, changes);delete d.desktop.activeTheme}, {key:'deskstyle'})
  return <>
    <DesktopThemeLibrary />
    <SurfacePresets style={style} set={set}/>
    <DesktopAppearanceSections style={style} set={set}/>
    <Section id="d-reset" title="Reset" icon="restore">
      <Row label="Panel style" sub="Restore the shared desktop style">
        <Button small kind="ghost" icon="restore" onClick={()=>confirmAction({title:'Reset the desktop panel style?',message:'This restores the default shared look for your panels.',action:'Reset style',
          confirm:()=>act(d=>{d.desktop.style={...DEFAULT_DESKTOP_STYLE};delete d.desktop.activeTheme})})}>Reset</Button>
      </Row>
      <Row label="Panels with their own style" sub={own ? `${own} panel${own === 1 ? '' : 's'} look different from the rest` : 'None'}>
        <Button small kind="ghost" icon="layers" disabled={!own} onClick={()=>confirmAction({title:'Use the shared style for all panels?',message:'This clears individual appearance overrides on all desktop panels.',action:'Clear overrides',
          confirm:()=>act(d=>{for (const w of d.desktop.widgets) w.style={}})})}>Use this style for all</Button>
      </Row>
    </Section>
  </>
}

const PANEL_STYLE_INDEX = DESK_INDEX.filter(item=>item.id!=='themes' && item.id!=='d-reset')

export function DesktopPanelAppearancePage({name, style, own, set, onBack, onReset, preview, draft, canReset}: DesktopStyleProps & {
  name: string
  onBack: () => void
  onReset: () => void
  canReset: boolean
  preview: ReactNode
  draft?: boolean
}): JSX.Element {
  const {body,active,go} = useSectionIndex(PANEL_STYLE_INDEX.map(item=>item.id))
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(()=>{
    heading.current?.focus({preventScroll:true})
  },[])
  return <section className={`page page-appearance preferences-page scoped-panel-appearance${draft?' draft-panel-appearance':''}`}>
    <header className="scoped-appearance-header">
      <Button small kind="ghost" icon="left" title={draft?'Back to add panel':'Back to panel settings'} onClick={onBack}/>
      <div className="scoped-appearance-title">
        <h1 ref={heading} tabIndex={-1}>Appearance <span>· {name}</span></h1>
        <p className="muted small">{draft?'Applies to this new panel.':'Applies to this desktop panel only.'}</p>
      </div>
      <Button small kind="ghost" icon="restore" disabled={!canReset} onClick={onReset}>Reset to shared appearance</Button>
    </header>
    <div className="look-layout scoped-appearance-layout">
      <SideIndex items={PANEL_STYLE_INDEX} active={active} go={go} className="look-index"/>
      <div className="look-main" ref={body}>
        <SurfacePresets style={style} set={set}/>
        <DesktopAppearanceSections style={style} own={own} set={set} scoped/>
      </div>
      <aside className="scoped-appearance-preview">
        <strong>Preview</strong>
        {preview}
      </aside>
    </div>
  </section>
}

export function AppearancePage(): JSX.Element {
  const s = useData((d) => d.settings)
  const l = s.look
  const isDark = document.documentElement.dataset.theme === 'dark'
  const blurs = l.surface !== 'solid'
  const set = setAppearance
  const [subtitleDraft, setSubtitleDraft] = useState<string | null>(null)
  const [themeName,setThemeName]=useState('')
  const [selectedTheme, selectTheme] = useState<string | undefined>(s.activeTheme)
  const named = s.savedThemes ?? []
  const hidden = s.hiddenThemePresets ?? []
  const name = themeName.trim()
  const match = named.find(theme => theme.name.toLowerCase() === name.toLowerCase())
  const activeName = s.activeTheme ?? PRESETS.find(p => p.id === s.look.preset)?.name ?? 'Custom theme'
  const switchTheme = (apply: () => void): void => {
    if (place === 'desktop' || (!s.themeDirty && cssDraft === null)) { apply(); return }
    confirmAction({
      title: 'Switch appearance?',
      message: 'The current appearance has edits you have not saved as a theme.',
      action: 'Switch appearance',
      danger: false,
      confirm: apply
    })
  }
  const saveTheme = (nameToSave: string): void => {
    const snapshot = { name: nameToSave, json: exportTheme(s) }
    setSettings(x => {
      x.savedThemes = [...(x.savedThemes ?? []).filter(theme => theme.name !== nameToSave), snapshot]
      if (place === 'app') { x.look.preset = 'custom'; x.activeTheme = nameToSave; x.themeDirty = false }
    })
    selectTheme(nameToSave)
    setThemeName(nameToSave)
    toast('Theme saved')
  }
  const renameTheme = (): void => {
    if (!selectedTheme || !name || match) return
    setSettings(x => {
      const theme = x.savedThemes?.find(item => item.name === selectedTheme)
      if (!theme) return
      theme.name = name
      if (x.activeTheme === selectedTheme) x.activeTheme = name
    })
    selectTheme(name)
  }
  const [cssDraft, setCssDraft] = useState<string | null>(null)
  const place = useLookPlace((x) => x.place)
  const applyTheme = (p:ThemePreset):void => { applyPreset(p); setCssDraft(null) }
  const items = place === 'app' ? APP_INDEX : DESK_INDEX
  const { body, active, go } = useSectionIndex(items.map((x) => x.id), useLookPlace.getState().section)
  useEffect(() => { const sec = useLookPlace.getState().section; if (sec) requestAnimationFrame(() => go(sec)) }, [place])

  const importTheme = async (): Promise<void> => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json'
    input.onchange = async () => {
      const f = input.files?.[0]
      if (!f) return
      const t = parseTheme(await f.text())
      if (!t) { toast('That file is not a theme', { kind: 'error' }); return }
      switchTheme(() => {
        set(x => { Object.assign(x, t); x.look = normalizeLook({ ...x.look, ...(t.look ?? {}) }) })
        setCssDraft(null)
        toast('Theme applied')
      })
    }
    input.click()
  }

  return (
    <div className="page page-appearance preferences-page">
      <div className="page-header row between">
        <h1 className="page-title static">Appearance</h1>
        <Segmented value={place} onChange={(v) => useLookPlace.setState({ place: v, section: undefined })} options={[{ value: 'app', label: 'App' }, { value: 'desktop', label: 'Desktop panels' }]} />
      </div>
      <div className="look-layout">
        <SideIndex className="look-index" items={items} active={active} go={go} />
        <div className="look-main" ref={body} key={place}>
          {place === 'app' && <Section id="themes" title="Themes" icon="palette" aside={<>
            <Button small kind="ghost" icon="upload" onClick={importTheme}>Import</Button>
            <Button small kind="ghost" icon="download" onClick={() => api.exportFile(exportTheme(s), 'theme.json')}>Export</Button>
          </>}>
            <div className="theme-current"><Icon name="palette" size={16} /> <strong>{activeName}</strong>{s.themeDirty && <span className="muted small">Unsaved theme edits</span>}</div>
            <div className="preset-grid">
              {PRESETS.filter(p => !hidden.includes(p.id)).map(p => <div className="theme-preset" key={p.id}>
                <PresetCard p={p} active={l.preset === p.id} select={() => switchTheme(() => applyTheme(p))} />
                <Button small kind="ghost" icon="x" title={'Remove ' + p.name + ' preset'} onClick={() => confirmAction({
                  title: 'Remove preset from the picker?',
                  message: 'Hide "' + p.name + '" from Appearance. You can restore it later.',
                  action: 'Remove preset',
                  confirm: () => setSettings(x => {
                    x.hiddenThemePresets = [...new Set([...(x.hiddenThemePresets ?? []), p.id])]
                    if (x.look.preset === p.id) x.look.preset = 'custom'
                  })
                })} />
              </div>)}
            </div>
            {hidden.length > 0 && <PreferenceGroup label="Hidden presets">
              <div className="row gap-sm wrap">{PRESETS.filter(p => hidden.includes(p.id)).map(p =>
                <Button key={p.id} small icon="restore" onClick={() => setSettings(x => { x.hiddenThemePresets = hidden.filter(id => id !== p.id) })}>Restore {p.name}</Button>
              )}</div>
            </PreferenceGroup>}
            <div className="theme-library">
              <div className="section-label">Saved themes</div>
              {named.map(t => <div className="theme-library-row" key={t.name}>
                <button className="btn btn-sm" aria-pressed={s.activeTheme === t.name} onClick={() => switchTheme(() => {
                  const settings = parseTheme(t.json)
                  if (!settings) { toast('Could not open this theme', { kind: 'error' }); return }
                  selectTheme(t.name)
                  setThemeName(t.name)
                  setCssDraft(null)
                  act(d => {
                    Object.assign(d.settings, settings)
                    d.settings.look = normalizeLook({ ...d.settings.look, ...settings.look, preset: 'custom' })
                    d.settings.activeTheme = t.name
                    d.settings.themeDirty = false
                  })
                })}>{t.name}</button>
                <Button small kind="ghost" icon="trash" title={'Delete ' + t.name + ' theme'} onClick={() => confirmAction({
                  title: 'Delete saved theme?',
                  message: 'Remove "' + t.name + '" from your themes? The current appearance stays applied.',
                  action: 'Delete theme',
                  confirm: () => {
                    setSettings(x => {
                      x.savedThemes = x.savedThemes?.filter(theme => theme.name !== t.name)
                      if (x.activeTheme === t.name) delete x.activeTheme
                    })
                    if (selectedTheme === t.name) { selectTheme(undefined); setThemeName('') }
                  }
                })} />
              </div>)}
              <form className="theme-save" onSubmit={e => { e.preventDefault(); if (name && !match) saveTheme(name) }}>
                <input className="input input-sm" aria-label="Custom theme name" placeholder="Theme name" maxLength={80} value={themeName} onChange={e => setThemeName(e.target.value)} />
                <Button type="submit" small kind="primary" disabled={!name || !!match}>Save as new</Button>
                {match && <Button small onClick={() => confirmAction({
                  title: 'Update saved theme?',
                  message: 'Replace the saved settings for "' + match.name + '" with the current appearance?',
                  action: 'Update theme',
                  confirm: () => saveTheme(match.name)
                })}>Update {match.name}</Button>}
                {selectedTheme && name && !match && <Button small kind="ghost" onClick={renameTheme}>Rename {selectedTheme}</Button>}
              </form>
            </div>
          </Section>}

          {place === 'desktop' ? <DesktopPlace /> : <>
          <Section id="color" title="Color" icon="droplet">
            <Row label="Mode"><Segmented small value={s.theme} onChange={(v) => set((x) => { x.theme = v })} options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} /></Row>
            <Row label="Accent color">
              <AccentPicker value={s.accent} onChange={accent => set(x => { x.accent = accent }, 'accent')} />
            </Row>
          </Section>

          <Section id="surface" title="Surface" icon="layers">
            <SurfacePick value={l.surface} onChange={v => { if (v !== 'none') setLook({ surface: v, ...(v !== 'solid' && !l.blur ? { blur: 28 } : {}) }) }} />
            <Row label="Menus and selection">
              <Segmented small value={l.controlStyle ?? 'simple'} onChange={controlStyle => setLook({ controlStyle })} options={[
                { value: 'simple', label: 'Simple' }, { value: 'soft', label: 'Soft glass' }
              ]} />
            </Row>
            <PreferenceGroup label="Borders">
            <Row label="Borders" sub="Edges of the app window and its cards"><Slider value={l.border} min={0} max={100} unit="%" onChange={(v) => setLook({ border: v }, 'border')} /></Row>
            <Row label="Border width"><Segmented small value={l.borderWidth} onChange={(v) => setLook({ borderWidth: v })} options={[{ value: 0, label: 'None' }, { value: 1, label: 'Thin' }, { value: 1.5, label: 'Medium' }, { value: 2, label: 'Thick' }]} /></Row>
            </PreferenceGroup>
            {blurs && <Row label="Background transparency"><Slider value={100-s.glassStrength} min={0} max={90} unit="%" onChange={v => set(x=>{x.glassStrength=100-v}, 'glass')} /></Row>}
          <PreferenceGroup label="Glass effects">
            {blurs && <>
              <Row label="Blur"><Slider value={l.blur} min={0} max={80} unit="px" onChange={(v) => setLook({ blur: v }, 'blur')} /></Row>
              <Row label="Color through glass"><Slider value={l.saturation} min={100} max={220} unit="%" onChange={(v) => setLook({ saturation: v }, 'sat')} /></Row>
            </>}
            <Row label="Top highlight"><Slider value={l.shine} min={0} max={100} unit="%" onChange={(v) => setLook({ shine: v }, 'shine')} /></Row>
            <Row label="Shadow depth"><Slider value={l.shadow} min={0} max={100} unit="%" onChange={(v) => setLook({ shadow: v }, 'shadow')} /></Row>
          </PreferenceGroup>
          </Section>

          <Section id="background" title="Background" icon="image">
            {l.surface === 'glass' ? <>
            <div className="backdrop-picker big">
              {BACKDROPS.map((b) => (
                <button key={b.id} title={b.name} className={`backdrop-swatch ${s.backdrop === b.id ? 'active' : ''}`} data-swatch={b.id}
                  style={b.id === 'image' && l.backdropImage ? { backgroundImage: `url("${l.backdropImage}")`, backgroundSize: 'cover' } : undefined}
                  onClick={async () => {
                    if (b.id === 'image' && !l.backdropImage) {
                      const src = await pickImageData(2560, 1600, 0.82)
                      if (!src) return
                      set(x => { x.look.backdropImage = src; x.backdrop = 'image' })
                      return
                    }
                    set((x) => { x.backdrop = b.id })
                  }}>
                  {b.id === 'mica' && <Icon name="monitor" size={14} />}
                  {b.id === 'image' && !l.backdropImage && <Icon name="image" size={14} />}
                  <span className="backdrop-name">{b.name}</span>
                </button>
              ))}
            </div>
            {s.backdrop === 'mica' && l.surface === 'glass' && <p className="muted small">Shows your desktop through the window (Windows 11).</p>}

            {s.backdrop === 'custom' && <div className="dependent-fields">
              <Row label="Colors">
                <div className="row gap-sm">
                  {(['a', 'b', 'c'] as const).map((k) => (
                    <label key={k} className="color-dot custom big" style={{ background: l.gradient[k] }}>
                      <input type="color" value={l.gradient[k]} onChange={(e) => { const v = e.target.value; setLook({ gradient: { ...l.gradient, [k]: v } }, 'grad' + k) }} />
                    </label>
                  ))}
                </div>
              </Row>
              <Row label="Angle"><Slider value={l.gradient.angle} min={0} max={360} unit="°" onChange={(v) => setLook({ gradient: { ...l.gradient, angle: v } }, 'gangle')} /></Row>
            </div>}
            {s.backdrop === 'image' && <div className="dependent-fields">
              <Row label="Picture">
                <Button small icon="image" onClick={async () => { const src = await pickImageData(2560, 1600, 0.82); if (src) setLook({ backdropImage: src }) }}>Replace…</Button>
                <Button small kind="ghost" onClick={() => set(x => { x.look.backdropImage = null; x.backdrop = 'sky' })}>Remove</Button>
              </Row>
              <Row label="Wallpaper contrast"><Slider value={l.backdropContrast ?? 100} min={25} max={175} unit="%" onChange={v=>setLook({backdropContrast:v},'wallContrast')}/></Row>
              <Row label="Wallpaper saturation"><Slider value={l.backdropColor ?? 100} min={0} max={250} unit="%" onChange={v=>setLook({backdropColor:v},'wallColor')}/></Row>
              <Row label="Blur"><Slider value={l.backdropBlur} min={0} max={60} unit="px" onChange={(v) => setLook({ backdropBlur: v }, 'bblur')} /></Row>
              <Row label="Dim" sub="Left lightens, right darkens"><Slider value={l.backdropDim} min={-60} max={60} onChange={(v) => setLook({ backdropDim: v }, 'bdim')} /></Row>
            </div>}
            </> : <p className="small">{l.surface === 'clear' ? 'Clear shows a softly blurred desktop where supported.' : 'Solid uses the system Mica background where supported.'} Choose Glass to use a color or picture backdrop.</p>}
          </Section>



          <Section id="shape" title="Shape" icon="shapes">
            <Row label="Square UI" sub="Use sharp corners and stepped edges across the app."><Toggle checked={!!l.squareUI} onChange={squareUI => setLook({ squareUI })} /></Row>
            {!l.squareUI && <Row label="Corner roundness"><Slider value={l.radius} min={0} max={32} unit="px" onChange={(v) => setLook({ radius: v }, 'radius')} /></Row>}
            <Row label="Density"><Segmented small value={s.density} onChange={(v) => set((x) => { x.density = v })} options={[{ value: 'comfortable', label: 'Comfortable' }, { value: 'compact', label: 'Compact' }]} /></Row>
            <Row label="Icon weight"><Slider value={l.iconStroke} min={1} max={2.75} step={0.25} onChange={(v) => setLook({ iconStroke: v }, 'stroke')} /></Row>
          </Section>

          <Section id="text" title="Text" icon="type">
            <Row label="Font"><Segmented small value={s.font} onChange={(v) => set((x) => { x.font = v })} options={[{ value: 'system', label: 'Default' }, { value: 'serif', label: 'Serif' }, { value: 'mono', label: 'Mono' }]} /></Row>
            <Row label="Text size"><Slider value={s.fontSize} min={12} max={18} unit="px" onChange={(v) => set((x) => { x.fontSize = v }, 'fs')} /></Row>
            <PreferenceGroup label="Typography">
            <Row label="Custom font" sub="Any font installed on this PC"><FontInput value={l.fontFamily} placeholder="Body font" onChange={(v) => setLook({ fontFamily: v }, 'ff')} /></Row>
            <Row label="Heading font"><FontInput value={l.headingFamily} placeholder="Heading font" onChange={(v) => setLook({ headingFamily: v }, 'hf')} /></Row>
            <Row label="Heading weight"><Slider value={l.headingWeight} min={400} max={900} step={50} onChange={(v) => setLook({ headingWeight: v }, 'hw')} /></Row>
            <Row label="Line height"><Slider value={l.lineHeight} min={1.2} max={2} step={0.05} onChange={(v) => setLook({ lineHeight: v }, 'lh')} /></Row>
            <Row label="Letter spacing"><Slider value={l.letterSpacing} min={-4} max={8} onChange={(v) => setLook({ letterSpacing: v }, 'ls')} /></Row>
            </PreferenceGroup>
            <Row label="Text color">
              <div className="tone-row">
                {TONE_NAMES.map(([id, name]) => {
                  const c = id === 'custom' ? (isDark ? l.textDark : l.textLight) : TEXT_TONES[id][isDark ? 1 : 0]
                  return (
                    <button key={id} className={`tone-chip ${l.textTone === id ? 'active' : ''}`} onClick={() => setLook({ textTone: id })} title={name}>
                      <span className="tone-sample" style={{ color: c }}>Aa</span>{name}
                    </button>
                  )
                })}
              </div>
            </Row>
            {l.textTone === 'custom' && (
              <Row label="Your colors" sub="One for light mode, one for dark mode">
                <div className="row gap-8">
                  <label className="tone-pick"><input type="color" value={l.textLight} onChange={(e) => setLook({ textLight: e.target.value }, 'tl')} /> Light</label>
                  <label className="tone-pick"><input type="color" value={l.textDark} onChange={(e) => setLook({ textDark: e.target.value }, 'td')} /> Dark</label>
                </div>
              </Row>
            )}
            <PreferenceGroup label="Sidebar colors and labels">
            <Row label="Sidebar icons"><OptionalColor label="Sidebar icon color" value={l.sidebarIconColor} onChange={sidebarIconColor => setLook({ sidebarIconColor }, 'sidebar-icons')} /></Row>
            <Row label="Pages subtitle"><input className="input input-sm" aria-label="Pages subtitle" maxLength={60}
              value={subtitleDraft ?? l.pagesSubtitle ?? ''} placeholder="Pages" onChange={e => setSubtitleDraft(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
              onBlur={e => {
                if (subtitleDraft === null) return
                const title = e.currentTarget.value.trim()
                if (sidebarHeadingTaken(s, title || 'Pages', null)) toast('A section with that name already exists.', { kind: 'error' })
                else setLook({ pagesSubtitle: title || undefined }, 'pages-subtitle')
                setSubtitleDraft(null)
              }} /></Row>
            <Row label="Sidebar subtitles" sub="Pages and Pinned"><OptionalColor label="Sidebar subtitle color" value={l.sidebarSubtitleColor} onChange={sidebarSubtitleColor => setLook({ sidebarSubtitleColor }, 'sidebar-subtitles')} /></Row>
            <Row label="Soft edges" sub="Softens the edges of letters"><Slider value={l.textSoft} min={0} max={100} unit="%" onChange={(v) => setLook({ textSoft: v }, 'tsoft')} /></Row>
            </PreferenceGroup>
          </Section>

          <Section id="motion" title="Motion" icon="activity">
            <Row label="Animations"><Segmented small value={l.motion} onChange={(v) => setLook({ motion: v })} options={[{ value: 'off', label: 'Off' }, { value: 'subtle', label: 'Subtle' }, { value: 'normal', label: 'Smooth' }, { value: 'lively', label: 'Lively' }]} /></Row>
            <Row label="Page change"><Segmented small value={l.pageTransition} onChange={(v) => setLook({ pageTransition: v })} options={[{ value: 'rise', label: 'Rise' }, { value: 'fade', label: 'Fade' }, { value: 'slide', label: 'Slide' }, { value: 'none', label: 'None' }]} /></Row>
            <Row label="Panel transitions" sub={s.efficientPanels ? "Paused while efficient panels are on" : "Previews, settings and expanded sections"}><Segmented small value={l.panelMotion} onChange={panelMotion => setLook({ panelMotion })} options={[{ value: 'slide', label: 'Slide' }, { value: 'fade', label: 'Fade' }, { value: 'none', label: 'None' }]} /></Row>
            <Row label="Control feedback" sub="Animate selections, switches and checkmarks"><Toggle checked={l.controlMotion} onChange={controlMotion => setLook({ controlMotion })} /></Row>
            <Row label="Slide in side panels" sub="Page settings and the assistant"><Toggle checked={l.drawerMotion} onChange={drawerMotion => setLook({ drawerMotion })} /></Row>
            <Row label="Reduce motion" sub="Overrides everything above"><Toggle checked={s.reduceMotion} onChange={(v) => set((x) => { x.reduceMotion = v })} /></Row>
          </Section>

          <Section id="scrollbars" title="Scrollbars" icon="move"><ScrollbarFields value={l.scrollbar} onChange={scrollbar=>setLook({scrollbar})}/></Section>
          <Section id="advanced" title="Advanced" icon="sliders-horizontal">
            <PreferenceGroup label="Custom CSS">
            <p className="muted small">For anything the settings don't cover. Applies to the app and the desktop panels (panels use the class <code>.dw</code>).</p>
            <textarea className="input input-area css-editor" spellCheck={false} rows={8} placeholder={'.sidebar { border-radius: 28px; }\n.dw .widget-title { letter-spacing: .1em; }'}
              value={cssDraft ?? l.customCss} onChange={(e) => setCssDraft(e.target.value)} />
            <div className="row gap-sm">
              <Button small kind="ghost" disabled={!l.customCss} onClick={() => confirmAction({
                title: 'Clear custom CSS?',
                message: 'This removes the saved style overrides for the app and desktop panels.',
                action: 'Clear CSS',
                confirm: () => { setLook({ customCss: '' }); setCssDraft(null) }
              })}>Clear</Button>
              <Button small kind="primary" disabled={cssDraft === null || cssDraft === l.customCss} onClick={() => { setLook({ customCss: cssDraft ?? '' }); setCssDraft(null) }}>Apply</Button>
              {cssDraft !== null && cssDraft !== l.customCss && <Button small kind="ghost" onClick={() => setCssDraft(null)}>Discard</Button>}
            </div>
            </PreferenceGroup>
          </Section>

          <div className="row gap-sm look-foot">
            <Button kind="ghost" icon="restore" onClick={() => confirmAction({ title: 'Reset app appearance?', message: 'This applies the default theme and replaces your current appearance settings.', action: 'Reset appearance', confirm: () => applyPreset(PRESETS[0]) })}>Reset the app to the default look</Button>
          </div>
          </>}
        </div>
      </div>
    </div>
  )
}
