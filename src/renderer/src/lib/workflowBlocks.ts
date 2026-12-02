import type { CustomRepeat } from '../types'
import { normalizeRepeat, occurrence, validDay } from './recurrence'
import { addDays, uid } from './util'

/** Small, editable tools shared by documents, dashboards and desktop widgets. */
export type FieldKind = 'text' | 'note' | 'date' | 'time' | 'number' | 'checklist' | 'checkbox' | 'select' | 'url' | 'heading'
export type WorkflowField = { id: string; label: string; kind: FieldKind; help?: string; wide?: boolean; options?: string[]; nextRun?: 'keep' | 'reset' | 'clear' }
export type ChecklistEntry = { id: string; text: string; checked: boolean }
export type WorkflowValues = Record<string, string | ChecklistEntry[]>
export type WorkflowRun = { date: string; values: WorkflowValues; history: {id:string; date:string; fields:WorkflowField[]; values:WorkflowValues}[] }
export type WorkflowConfig = {
  fields?: WorkflowField[]; values?: WorkflowValues; hideCompleted?: boolean; compact?: boolean
  introduction?: string; layout?: 'auto' | 'stacked'; repeat?: CustomRepeat; run?: WorkflowRun
}

export function workflowLayout(config: WorkflowConfig & { reduceMotion?: boolean }) {
  return { compact:config.compact, layout:config.layout, hideCompleted:config.hideCompleted, reduceMotion:config.reduceMotion }
}

type Definition = { name: string; description: string; icon: string; group: string; fields: readonly (readonly [string, FieldKind])[] }

export const WORKFLOW_BLOCKS = {
  'meeting-brief': { name: 'Meeting brief', description: 'Plan the agenda and capture decisions and follow-ups.', icon: 'users', group: 'Work', fields: [['Meeting date', 'date'], ['Agenda', 'checklist'], ['Decisions', 'note'], ['Follow-ups', 'checklist']] },
  'daily-priorities': { name: 'Daily priorities', description: 'Choose what matters today and clear the rest from view.', icon: 'target', group: 'Work', fields: [['Date', 'date'], ['Must do', 'checklist'], ['If there’s time', 'checklist']] },
  'decision-brief': { name: 'Decision brief', description: 'Compare options and record what you chose and why.', icon: 'list', group: 'Work', fields: [['Question', 'text'], ['Options and trade-offs', 'note'], ['Decision', 'note'], ['Review on', 'date']] },
  'handover-notes': { name: 'Handover', description: 'Tell the next person what changed and what needs attention.', icon: 'arrowRight', group: 'Work', fields: [['Handing over to', 'text'], ['Status', 'note'], ['Outstanding work', 'checklist']] },
  'issue-triage': { name: 'Issue triage', description: 'Capture symptoms and track what you tried.', icon: 'alert', group: 'Work', fields: [['Problem', 'text'], ['How to reproduce', 'note'], ['Checks to run', 'checklist'], ['Resolution', 'note']] },
  'client-call': { name: 'Client call prep', description: 'Keep questions, commitments and the follow-up date together.', icon: 'user', group: 'Work', fields: [['Client', 'text'], ['Questions', 'checklist'], ['Commitments', 'note'], ['Follow up on', 'date']] },
  'packing-list': { name: 'Packing list', description: 'Split everyday essentials from things specific to this trip.', icon: 'box', group: 'Life', fields: [['Leave on', 'date'], ['Essentials', 'checklist'], ['Trip-specific items', 'checklist']] },
  'meal-prep': { name: 'Meal prep', description: 'Plan a dish, make a shopping list and tick off prep.', icon: 'listChecks', group: 'Life', fields: [['Meal', 'text'], ['Servings', 'number'], ['Ingredients to buy', 'checklist'], ['Prep steps', 'checklist']] },
  'week-reset': { name: 'Weekly reset', description: 'Collect loose ends and get ready for the next week.', icon: 'refresh', group: 'Life', fields: [['Week starting', 'date'], ['Close out', 'checklist'], ['Prepare', 'checklist'], ['Carry forward', 'note']] },
  'home-upkeep': { name: 'Home upkeep', description: 'Plan one repair or upkeep session with supplies and steps.', icon: 'home', group: 'Life', fields: [['Area or repair', 'text'], ['Target date', 'date'], ['Supplies', 'checklist'], ['Work to do', 'checklist']] },
  'gift-plan': { name: 'Gift plan', description: 'Track ideas, a spending limit and what still needs arranging.', icon: 'heart', group: 'Life', fields: [['For whom', 'text'], ['Needed by', 'date'], ['Spending limit', 'number'], ['Ideas and errands', 'checklist']] },
  'outing-plan': { name: 'Outing planner', description: 'Keep the time, transport and accessibility details to hand.', icon: 'place', group: 'Life', fields: [['Destination', 'text'], ['Date', 'date'], ['Meet at', 'time'], ['Access and transport', 'note'], ['Bring', 'checklist']] },
  'study-session': { name: 'Study session', description: 'Choose a topic, practise recall and plan what to revisit.', icon: 'study', group: 'Learning and creative', fields: [['Topic', 'text'], ['Minutes planned', 'number'], ['Recall questions', 'checklist'], ['Revisit', 'note']] },
  'practice-notes': { name: 'Practice notes', description: 'Record a technique, drills and what to try next time.', icon: 'book', group: 'Learning and creative', fields: [['Skill or piece', 'text'], ['Practice date', 'date'], ['Drills', 'checklist'], ['What improved', 'note']] },
  'writing-brief': { name: 'Writing brief', description: 'Set the audience, outline and target length of a draft.', icon: 'edit', group: 'Learning and creative', fields: [['Audience', 'text'], ['Target words', 'number'], ['Key points', 'checklist'], ['Working angle', 'note']] },
  'creative-sprint': { name: 'Creative sprint', description: 'Define the deliverable and give yourself a short next-action list.', icon: 'palette', group: 'Learning and creative', fields: [['Deliverable', 'text'], ['Time budget in minutes', 'number'], ['Next actions', 'checklist'], ['What to keep', 'note']] },
  'event-run-sheet': { name: 'Event run sheet', description: 'Capture a start time, key contacts and setup, live and wrap-up steps.', icon: 'calendarClock', group: 'Community', fields: [['Event date', 'date'], ['Start time', 'time'], ['Key contacts', 'note'], ['Run of show', 'checklist']] },
  'care-handover': { name: 'Care handover', description: 'Share a clear list of routines, handover notes and supplies.', icon: 'heart', group: 'Community', fields: [['Handover date', 'date'], ['Things to know', 'note'], ['Routines', 'checklist'], ['Supplies to replenish', 'checklist']] },
  'volunteer-shift': { name: 'Volunteer shift', description: 'Plan your arrival, role, supplies and follow-up.', icon: 'users', group: 'Community', fields: [['Role or location', 'text'], ['Shift date', 'date'], ['Arrive at', 'time'], ['Before the shift', 'checklist'], ['Follow-up notes', 'note']] },
  'custom-tracker': { name: 'Custom tracker', description: 'Choose your own fields, dates, numbers and checklists.', icon: 'activity', group: 'Tracking', fields: [['Name', 'text'], ['Date', 'date'], ['Notes', 'note'], ['Next steps', 'checklist']] },
} as const satisfies Record<string, Definition>

export type WorkflowType = keyof typeof WORKFLOW_BLOCKS

export function isWorkflowType(type: string): type is WorkflowType {
  return Object.hasOwn(WORKFLOW_BLOCKS, type)
}

export function workflowFields(type: WorkflowType, custom?: WorkflowField[]): WorkflowField[] {
  return custom ?? WORKFLOW_BLOCKS[type].fields.map(([label, kind], index) => ({ id: 'field-' + index, label, kind }))
}

export const workflowValues = (config: WorkflowConfig): WorkflowValues => config.run?.values ?? config.values ?? {}

export function nextWorkflowDate(config: WorkflowConfig): string | null {
  const rule=normalizeRepeat(config.repeat)
  if (typeof rule!=='object') return null
  return occurrence(rule,validDay(config.run?.date)?addDays(config.run.date,1):rule.start)
}

export function startWorkflowRun(type:WorkflowType,config:WorkflowConfig,date:string): WorkflowRun {
  const values=workflowValues(config)
  const fields=workflowFields(type,config.fields)
  const next:WorkflowValues={}
  for (const field of fields) {
    const value=values[field.id]
    if (value===undefined || field.kind==='heading') continue
    const behavior=field.nextRun ?? (field.kind==='checklist'||field.kind==='checkbox'?'reset':'keep')
    if (behavior==='clear') continue
    next[field.id]=Array.isArray(value)?value.map(item=>({...item,checked:behavior==='reset'?false:item.checked})):
      behavior==='reset' && field.kind==='checkbox'?'':value
  }
  const filled = Object.values(values).some(value=>value.length>0)
  return {
    date,values:next,
    history:[...(Array.isArray(config.run?.history)?config.run.history:[]),...(filled?[{id:uid(),date:config.run?.date ?? '',fields,values}]:[])]
  }
}

export function workflowBlockText(type: string, title: string, config?: WorkflowConfig): string | undefined {
  if (!isWorkflowType(type)) return
  const fields = workflowFields(type, config?.fields)
  const values = workflowValues(config ?? {})
  const sections = [`### ${title.trim() || WORKFLOW_BLOCKS[type].name}`]
  for (const { id, label, kind } of fields) {
    const value = values[id]
    if (kind === 'checklist' && Array.isArray(value) && value.length) {
      const entries = value.map(entry => `- [${entry.checked ? 'x' : ' '}] ${entry.text}`)
      sections.push([`**${label}**`, ...entries].join('\n'))
    } else if (typeof value === 'string' && value.trim()) {
      sections.push(`**${label}**\n\n${value.trim()}`)
    }
  }
  return sections.join('\n\n')
}
