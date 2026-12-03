export interface DatabaseDisplay {
  mode: 'inline' | 'collapsed' | 'on-click'
  viewId?: string
  compact: boolean
  hideToolbar: boolean
}

export function databaseDisplay(value: unknown): DatabaseDisplay {
  const input = value as Partial<DatabaseDisplay> | null | undefined
  return {
    mode: input?.mode === 'collapsed' || input?.mode === 'on-click' ? input.mode : 'inline',
    viewId: typeof input?.viewId === 'string' && input.viewId ? input.viewId : undefined,
    compact: input?.compact === true,
    hideToolbar: input?.hideToolbar === true
  }
}
