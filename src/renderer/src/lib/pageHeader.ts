import type { Page } from '../types'

export type PageHeaderPart = 'icon' | 'cover' | 'properties'
const parts: PageHeaderPart[] = ['icon', 'cover', 'properties']

export function showPageHeaderPart(page: Page, part: PageHeaderPart): boolean {
  return page.view?.pageHeader?.[part] !== false
}

export function setPageHeaderPart(page: Page, part: PageHeaderPart, visible: boolean): void {
  const view = page.view ??= {}
  const header = view.pageHeader ??= {}
  if (visible) {
    delete header[part]
    if (!Object.keys(header).length) delete view.pageHeader
  } else header[part] = false
}

export function normalizePageHeader(page: Page): void {
  if (!page.view || page.view.pageHeader === undefined) return
  const raw = page.view.pageHeader
  delete page.view.pageHeader
  for (const part of parts) if (raw?.[part] === false) setPageHeaderPart(page, part, false)
}
