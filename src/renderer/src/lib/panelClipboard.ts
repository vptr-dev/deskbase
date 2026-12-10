import { create } from 'zustand'
import { toast } from '../store'
import type { Widget, WidgetStyle } from '../types'

export type PanelCopy = Pick<Widget,'type'|'title'|'config'|'w'|'h'> & { style:WidgetStyle; desktop:boolean }
export const usePanelClipboard = create<{ panels:PanelCopy[] }>(()=>({panels:[]}))

export function copyPanels(panels: PanelCopy[]): void {
  if (!panels.length) return
  usePanelClipboard.setState({panels:structuredClone(panels)})
  toast(panels.length===1 ? 'Panel copied' : `${panels.length} panels copied`)
}

export function copiedPanelConfig(copy:PanelCopy, desktop:boolean):Widget['config'] {
  const {deskLink,panelLink,stackId,stackOrder,stackFront,stackControls,stackWheel,pinnedEverywhere,visibleInSpaces,...config} = structuredClone(copy.config)
  const link = deskLink ?? panelLink
  return link ? {...config,[desktop ? 'deskLink' : 'panelLink']:link} : config
}
