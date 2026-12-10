import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { pagePanel } from '../../../shared/page-panel-sources'
import { duplicatePage, createSidebarPage, setOverlay, trashPage, updatePage } from '../store'
import type { Page } from '../types'
import { isDesktop } from '../lib/api'
import { coverStyle, typeInfo } from '../lib/defaults'
import { showPageOnDesktop } from '../lib/desktop'
import { exportPageMarkdown } from '../lib/exporters'
import { refreshFromNotion } from '../lib/importer'
import { setPageHeaderPart, showPageHeaderPart, type PageHeaderPart } from '../lib/pageHeader'
import { Glyph, Icon } from './Icon'
import { ModeSwitch } from './ModeSwitch'
import { Button, OptionalColor, Toggle } from './ui'

type SettingSection = 'Display' | 'Page' | 'History & export'
const sections: SettingSection[] = ['Display','Page','History & export']

function SettingSwitch({label,checked,change}: {label:string;checked:boolean;change:(checked:boolean)=>void}):JSX.Element {
  const id = useId()
  return <div className="page-setting-row"><label htmlFor={id}>{label}</label><Toggle id={id} checked={checked} onChange={change}/></div>
}

function SettingsGroup({title,children}: {title:string;children:ReactNode}):JSX.Element {
  return <section className="page-settings-group"><h3>{title}</h3>{children}</section>
}

export function PageSettings({page,close,editArt,embed}: {
  page:Page;close:()=>void;editArt:(kind:'cover'|'icon')=>void;embed:()=>void
}):JSX.Element {
  const [section,setSection] = useState<SettingSection>('Display')
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(()=>{
    heading.current?.focus({preventScroll:true})
  },[])
  useEffect(()=>{
    const dismiss = (event:KeyboardEvent):void=>{
      if (event.key==='Escape' && !event.defaultPrevented && !document.querySelector('[aria-modal="true"], .popover')) {
        event.preventDefault()
        close()
      }
    }
    window.addEventListener('keydown',dismiss)
    return ()=>window.removeEventListener('keydown',dismiss)
  },[close])
  const update = (recipe:(page:Page)=>void):void=>updatePage(page.id,recipe)
  const action = (fn:()=>void):void=>{close();fn()}
  const info = typeInfo(page.type)
  const headerParts: PageHeaderPart[] = page.rowOf ? ['icon','cover','properties'] : ['icon','cover']
  return <aside className="page-settings-inspector glass-strong no-drag" aria-label="Page settings">
    <header className="page-settings-titlebar">
      <h2 tabIndex={-1} ref={heading}>Page settings</h2>
      <Button small kind="ghost" icon="x" title="Close page settings" onClick={close}/>
    </header>
    <div className="page-settings-page">
      <Glyph value={page.icon || info.icon} color={page.iconColor} size={23}/>
      <div className="page-settings-name"><strong title={page.title}>{page.title || 'Untitled'}</strong><span className="small muted">{info.name}</span></div>
      <ModeSwitch scope="Page" editing={!page.locked} onChange={editing=>update(draft=>{draft.locked=!editing})}/>
      <button type="button" className="icon-btn" aria-label="Pin page" aria-pressed={!!page.favorite} title={page.favorite ? 'Unpin page' : 'Pin page'} onClick={()=>update(draft=>{draft.favorite=!draft.favorite})}>
        <Icon name="star" size={17} fill={!!page.favorite}/>
      </button>
    </div>
    <nav className="page-settings-navigation" aria-label="Page settings sections">{sections.map(item=><button type="button" key={item}
      aria-pressed={section===item} onClick={()=>setSection(item)}>{item}</button>)}</nav>
    <div className="page-settings-scroll" key={section}>
      {page.locked && section!=='History & export' && <p className="page-settings-note small muted">Switch to Edit to change these settings.</p>}
      {section==='Display' && <fieldset disabled={page.locked} className="page-settings-fields" aria-label="Display">
        <SettingsGroup title="Appearance">
          {page.cover && <div className="page-settings-cover" style={coverStyle(page.cover) ?? undefined} aria-label="Current cover" role="img"/>}
          <div className="page-settings-actions">
            <Button small icon="image" onClick={()=>action(()=>editArt('cover'))}>{page.cover ? 'Change cover' : 'Add cover'}</Button>
            <Button small icon="smile" onClick={()=>action(()=>editArt('icon'))}>{page.icon ? 'Change icon' : 'Add icon'}</Button>
            {page.cover && <Button small kind="ghost" onClick={()=>update(draft=>{draft.cover=null})}>Remove cover</Button>}
          </div>
          <div className="page-setting-row"><span>Page accent</span><OptionalColor label="Page accent" value={page.accent}
            onChange={accent=>update(draft=>{if(accent)draft.accent=accent;else delete draft.accent})}/></div>
        </SettingsGroup>
        <SettingsGroup title="Layout">
          {headerParts.map(part=><SettingSwitch key={part} label={`Show ${part}`} checked={showPageHeaderPart(page,part)}
            change={show=>update(draft=>setPageHeaderPart(draft,part,show))}/>)}
          <SettingSwitch label="Full width" checked={!!page.fullWidth} change={fullWidth=>update(draft=>{draft.fullWidth=fullWidth})}/>
          <SettingSwitch label="Table of contents" checked={!!page.view?.outline} change={outline=>update(draft=>{(draft.view ??= {}).outline=outline})}/>
          {page.type==='doc' && <SettingSwitch label="Show word count" checked={page.view?.wordCount!==false}
            change={wordCount=>update(draft=>{(draft.view ??= {}).wordCount=wordCount})}/>}
        </SettingsGroup>
      </fieldset>}
      {section==='Page' && <fieldset disabled={page.locked} className="page-settings-fields" aria-label="Page options">
        <SettingsGroup title="Options">
          <SettingSwitch label={page.rowOf ? 'Template for new rows' : 'Use as a template'} checked={!!page.template}
            change={enabled=>update(draft=>{draft.template=enabled || undefined})}/>
          {page.type!=='doc' && <SettingSwitch label="Show notes area" checked={!!page.view?.notes} change={notes=>update(draft=>{(draft.view ??= {}).notes=notes})}/>}
        </SettingsGroup>
        <SettingsGroup title="Organize page"><div className="page-settings-actions">
          <Button small icon="plus" onClick={()=>action(()=>createSidebarPage(page.id))}>Add subpage</Button>
          <Button small icon="copy" onClick={()=>action(()=>duplicatePage(page.id))}>Duplicate page</Button>
          <Button small icon="folder" onClick={()=>action(()=>setOverlay('movePage',{pageId:page.id}))}>Move to…</Button>
          {page.type!=='doc' && <Button small icon="pageLink" onClick={()=>action(embed)}>Add to a normal page…</Button>}
        </div></SettingsGroup>
        <div className="page-settings-destructive"><Button small kind="danger" icon="trash" onClick={()=>action(()=>trashPage(page.id))}>Move to trash</Button></div>
      </fieldset>}
      {section==='History & export' && <div className="page-settings-fields">
        <SettingsGroup title="History">
          <div className="page-setting-row"><span>Last edited</span><span className="small muted">{new Date(page.updatedAt).toLocaleString()}</span></div>
          <div className="page-setting-row"><span>Last reviewed</span><span className="small muted">{page.view?.reviewedAt ? new Date(page.view.reviewedAt).toLocaleDateString() : 'Never'}</span></div>
          <div className="page-settings-actions">
            <Button small icon="history" onClick={()=>action(()=>setOverlay('history',{pageId:page.id}))}>Page history</Button>
            <Button small icon="check" onClick={()=>update(draft=>{(draft.view ??= {}).reviewedAt=Date.now()})}>Mark reviewed today</Button>
            {page.view?.reviewedAt && <Button small kind="ghost" onClick={()=>update(draft=>{delete draft.view?.reviewedAt})}>Clear review date</Button>}
          </div>
        </SettingsGroup>
        <SettingsGroup title="Export and share"><div className="page-settings-actions">
          <Button small icon="download" onClick={()=>action(()=>window.print())}>Print or save PDF</Button>
          <Button small icon="file" onClick={()=>action(()=>{void exportPageMarkdown(page.id)})}>Export as Markdown</Button>
          {page.source?.kind==='notion' && <Button small icon="refresh" onClick={()=>action(()=>{void refreshFromNotion([page.id])})}>Refresh from Notion</Button>}
          {isDesktop && pagePanel(page) && <Button small icon="monitor" onClick={()=>action(()=>showPageOnDesktop(page.id))}>Show on desktop</Button>}
        </div></SettingsGroup>
      </div>}
    </div>
  </aside>
}
