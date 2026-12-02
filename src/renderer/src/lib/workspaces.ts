import type { DeskSpace, Desktop, DeskWidget } from '../types'
import { uid } from './util'

export function currentAppWorkspace(desk: Desktop) {
  const space = desk.spaces.find(s => s.id === desk.active)
  return desk.workspaces.find(w => w.id === space?.workspaceId) ?? desk.workspaces[0]
}

export function desktopSpaces(desk: Desktop, workspaceId = currentAppWorkspace(desk).id): DeskSpace[] {
  return desk.spaces.filter(s => s.workspaceId === workspaceId && !s.archived)
}

export function desktopSpaceName(desk: Desktop, space: DeskSpace): string {
  const owner = desk.workspaces.find(w => w.id === space.workspaceId)
  return desk.workspaces.length > 1 && owner ? `${owner.name} / ${space.name}` : space.name
}

export function panelInWorkspace(panel: DeskWidget, id: string): boolean {
  return panel.space === id || !!panel.config.pinnedEverywhere ||
    (Array.isArray(panel.config.visibleInSpaces) && panel.config.visibleInSpaces.includes(id))
}

/** Copy panel placement and settings while retaining links to page content. */
export function copyDesktopSpaces(desk: Desktop, originals: DeskSpace[], workspaceId: string, name?: string): Map<string, string> {
  const spaces = new Map(originals.map(s => [s.id, uid()]))
  const panelIds = new Map<string, string>()
  const groupIds = new Map<string, string>()
  const copies: DeskWidget[] = []
  for (const panel of desk.widgets) {
    if (panel.config.pinnedEverywhere) continue
    const shown = originals.filter(space => panelInWorkspace(panel, space.id)).map(space => spaces.get(space.id)!)
    if (shown.length === 0) continue
    const copy = { ...panel, config: { ...panel.config }, style: { ...panel.style } }
    copy.id = uid()
    panelIds.set(panel.id, copy.id)
    copy.space = spaces.get(panel.space) ?? shown[0]
    copy.config.visibleInSpaces = shown.filter(id => id !== copy.space)
    copy.createdAt = Date.now()
    if (panel.group) {
      if (!groupIds.has(panel.group)) groupIds.set(panel.group, uid())
      copy.group = groupIds.get(panel.group)
    }
    copies.push(copy)
  }
  // Copies can contain links shared by panels from several layouts.
  const copied = JSON.parse(JSON.stringify(copies)) as DeskWidget[]
  for (const original of originals) {
    const arrangements = original.arrangements?.map(a => ({ id: uid(), name: a.name,
      positions: Object.fromEntries(Object.entries(a.positions).flatMap(([id, position]) => {
        const next = panelIds.get(id)
        return next ? [[next, { ...position }]] : []
      }))
    }))
    desk.spaces.push({
      id: spaces.get(original.id)!, workspaceId, name: name ?? original.name, icon: original.icon,
      iconColor: original.iconColor, landingPage: original.landingPage,
      quietFrom: original.quietFrom, quietUntil: original.quietUntil, arrangements
    })
  }
  desk.widgets.push(...copied)
  return spaces
}
