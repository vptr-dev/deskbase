import type { WidgetType } from '../types'

// Use the same source check for grouping and adding in all three pickers.
export function connectionGroup(type: WidgetType, eligible: (type:WidgetType)=>boolean): string {
  return eligible(type) ? 'Connected' : 'Not connected'
}
