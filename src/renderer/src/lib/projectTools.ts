import type { Page } from '../types'

export const PROJECT_TOOLS = [
  { value: 'tasks', label: 'Tasks', icon: 'list-checks' },
  { value: 'lab', label: 'Project lab', icon: 'flask-conical' },
  { value: 'trello', label: 'Trello board', icon: 'layout-dashboard' }
] as const

export type ProjectTool = typeof PROJECT_TOOLS[number]['value']

export function projectTools(page: Page, hasTasks: boolean): ProjectTool[] {
  const configured: unknown = page.view?.projectTools
  if (Array.isArray(configured)) {
    return [...new Set(configured.filter((tool): tool is ProjectTool => PROJECT_TOOLS.some(item => item.value === tool)))]
  }
  const tools: ProjectTool[] = []
  const tab = page.view?.projectTab
  if (hasTasks || tab === 'tasks' || page.view?.taskViews?.length) tools.push('tasks')
  if (page.lab || tab === 'lab') tools.push('lab')
  if (page.trelloBoard || tab === 'trello') tools.push('trello')
  return tools
}
