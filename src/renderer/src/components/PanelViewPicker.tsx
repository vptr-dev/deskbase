import { activePanelMode, changePanelMode, panelFamily } from '../../../shared/panel-families'
import type { WidgetType } from '../types'
import { widgetDef } from './Widgets'

export function PanelViewPicker({ type, config, desktop = false, patch, done }: {
  type: WidgetType; config: Record<string, any>; desktop?: boolean
  patch: (edit: (config: Record<string, any>)=>void)=>void; done?: ()=>void
}): JSX.Element | null {
  const family = panelFamily(type,desktop)
  if (!family) return null
  return <label className="panel-view-control">Panel view
    <select aria-label="Panel view" className="input input-sm" value={activePanelMode(type,config,desktop)} onChange={event=>{
      const next=event.target.value as WidgetType
      const defaults=structuredClone(widgetDef(next).config ?? {})
      patch(current=>changePanelMode(type,current,next,desktop,defaults))
      done?.()
    }}>
      {family.modes.map(mode=><option key={mode} value={mode}>{widgetDef(mode).name}</option>)}
    </select>
  </label>
}
