import { isWorkflowType } from '../lib/workflowBlocks'
import { useState } from 'react'
import { create } from 'zustand'
import { act, getData, openPage, toast, useData } from '../store'
import { api } from '../lib/api'
import { addDesktopWidget } from '../lib/desktop'
import { desktopSpaceName, panelInWorkspace } from '../lib/workspaces'
import { canonicalPanelSource, linkedPanel, openPanelSource, panelSourceKey, type WidgetSource } from '../lib/widgetSources'
import { uid } from '../lib/util'
import { addDashboardPanel } from '../pages/DashboardPage'
import { widgetDef, widgetTitle } from './Widgets'
import { Button, Modal, Segmented, SourceSelect } from './ui'

const useLinkDialog = create<{source:WidgetSource|null}>(()=>({source:null}))

export function openPanelLinks(source: WidgetSource, fromDesktop = false): void {
  if (!linkedPanel(getData(),source)) return
  useLinkDialog.setState({source})
  if (fromDesktop) void api.showMain()
}

export function PanelLinksDialog(): JSX.Element | null {
  const source = useLinkDialog(state=>state.source)
  return source && <PanelLinks key={panelSourceKey(source)} source={source} close={()=>useLinkDialog.setState({source:null})}/>
}

function PanelLinks({ source, close }: { source:WidgetSource; close:()=>void }): JSX.Element {
  const data = useData(d=>d)
  const panel = linkedPanel(data,source)
  const origin = canonicalPanelSource(data,source)
  const [kind,setKind] = useState<'page'|'dashboard'|'desktop'>('page')
  const [destination,setDestination] = useState('')
  const [pending,setPending] = useState(false)
  const pages = Object.values(data.pages).filter(page=>!page.deletedAt && !page.template && !page.rowOf && !page.inlineTool &&
    !page.view?.folder && !page.view?.desktopPanelSources && !page.locked && page.type!=='list' && page.type!=='reading')
  const targets = kind==='desktop' ? data.desktop.spaces.filter(space=>!space.archived).map(space=>({value:space.id,label:desktopSpaceName(data.desktop,space)}))
    : pages.filter(page=>(kind==='dashboard' ? page.type==='dashboard' : true) && !(origin?.pageView && page.id===origin.page))
      .map(page=>({value:page.id,label:page.title || 'Untitled'})).sort((a,b)=>a.label.localeCompare(b.label))
  const chosen = targets.some(target=>target.value===destination) ? destination : kind==='desktop' ? data.desktop.active : ''
  const sameSource = (other:WidgetSource):boolean => {
    const resolved = canonicalPanelSource(data,other)
    return !!origin && !!resolved && panelSourceKey(resolved)===panelSourceKey(origin)
  }
  const desktopCopies = data.desktop.widgets.filter(item=>sameSource({page:null,id:item.id}))
  const dashboardCopies = pages.flatMap(page=>(page.widgets ?? []).filter(item=>item.config.panelLink &&
    sameSource({page:page.id,id:item.id})).map(item=>({page,id:item.id})))
  const duplicate = kind==='desktop' ? desktopCopies.some(item=>panelInWorkspace(item,chosen))
    : kind==='dashboard' && dashboardCopies.some(item=>item.page.id===chosen)
  const add = async ():Promise<void> => {
    if (!chosen || !panel || !origin || pending || duplicate) return
    setPending(true)
    try {
      const title = widgetTitle(panel,data) || widgetDef(panel.type).name
      if (kind==='desktop') {
        await addDesktopWidget(panel.type,{space:chosen,config:{deskLink:origin}})
      } else if (kind==='dashboard') {
        if (!addDashboardPanel(chosen,origin)) return
        openPage(chosen)
        toast('Linked on dashboard',{undo:true})
      } else {
        let added = false
        act(d=>{
          const page=d.pages[chosen]
          if (!page || page.deletedAt || page.locked || !linkedPanel(d,origin)) return
          page.blocks.push({id:uid(),type:'widget',text:title,widgetSource:origin})
          page.updatedAt=Date.now()
          added=true
        })
        if (!added) return
        openPage(chosen)
        toast('Linked on page',{undo:true})
      }
      close()
    } catch {
      toast('Could not link this panel.',{kind:'error'})
    } finally {
      setPending(false)
    }
  }
  const title = panel ? widgetTitle(panel,data) || widgetDef(panel.type).name : 'Panel'
  return <Modal title={`Link ${title}`} width={560} onClose={close}>
    <div className="modal-body panel-link-dialog">
      <p className="muted small">Linked panels share content. Each placement has its own size, layout and appearance.</p>
      <Segmented value={kind} options={[{value:'page',label:'Page block'},{value:'dashboard',label:'Dashboard card'},...(panel && isWorkflowType(panel.type)?[]:[{value:'desktop' as const,label:'Desktop panel'}])]}
        onChange={value=>{setKind(value);setDestination('')}}/>
      <SourceSelect label="Destination" value={chosen} onChange={setDestination}
        options={[{value:'',label:'Choose a destination'},...targets]} />
      {duplicate && <p className="muted small">This panel already has a placement here.</p>}
      {!targets.length && <p className="muted small">There are no editable destinations for this placement.</p>}
      {(desktopCopies.length>0 || dashboardCopies.length>0) && <details>
        <summary>Existing placements</summary>
        <div className="panel-link-locations">
          {desktopCopies.map(item=><Button key={item.id} small kind="ghost" icon="monitor" onClick={()=>{close();openPanelSource({page:null,id:item.id})}}>
            {data.desktop.spaces.find(space=>space.id===item.space)?.name || 'Desktop'}
          </Button>)}
          {dashboardCopies.map(item=><Button key={item.id} small kind="ghost" icon="layout" onClick={()=>{close();openPanelSource({page:item.page.id,id:item.id})}}>
            {item.page.title}
          </Button>)}
        </div>
      </details>}
    </div>
    <div className="modal-foot"><Button onClick={close}>Cancel</Button><div className="spacer"/>
      <Button kind="primary" disabled={!chosen || !panel || pending || duplicate} onClick={()=>void add()}>Add linked panel</Button>
    </div>
  </Modal>
}
