import { create } from 'zustand'
import type { AppData, ButtonAction } from '../types'
import { valueNow } from './values'
import { today } from './util'

export function routineCondition(step:ButtonAction,data:AppData):boolean {
  if(!step.when)return true
  const day=today()
  const weekday=new Date().getDay()
  if(step.when==='weekend')return weekday===6 || weekday===0
  if(step.when==='weekday')return weekday>0 && weekday<6
  if(step.when==='travel')return Object.values(data.pages).some(page=>!page.deletedAt && page.outings?.trips.some(trip=>{
    const days=trip.legs.flatMap(leg=>[leg.depart?.slice(0,10),leg.arrive?.slice(0,10)]).filter(Boolean).sort()
    return !!days.length && days[0]<=day && days.at(-1)!>=day
  }))
  return false
}

export interface SelectedRoutineItem {pageId:string;kind:'list'|'row';id:string}
export const useRoutineSelection=create<{item:SelectedRoutineItem|null}>(()=>({item:null}))
export const selectRoutineItem=(item:SelectedRoutineItem|null):void=>useRoutineSelection.setState({item})

export function previewRoutine(action:ButtonAction,data:AppData,sample=false):string[] {
  const values=new Map<string,number>()
  let purchase:number|null=0
  return [action,...action.then ?? []].map((step,i)=>{
    const prefix='Step '+(i+1)+' · '
    if(!routineCondition(step,data))return prefix+'Condition would skip this step'
    const page=data.pages[step.pageId || (step.kind==='page'?step.target:'')]
    if(step.kind==='addValue'||step.kind==='setValue') {
      const value=data.values[step.target]
      if(!value)return prefix+'Choose a value'
      const before=values.get(value.id) ?? (sample?10:valueNow(value,data.settings.weekStart))
      const amount=step.usePurchasePrice?(purchase==null?0:-purchase):step.amount ?? (step.kind==='addValue'?1:0)
      if(step.prompt)return prefix+value.name+' · '+before+' → requested '+step.prompt
      const after=step.kind==='addValue'?before+amount:amount
      values.set(value.id,after)
      return prefix+value.name+' · '+before+' → '+after+(value.unit?' '+value.unit:'')
    }
    if(step.kind==='purchase'){
      const item=page?.wishlist?.items.find(item=>item.id===step.target)
      purchase=item?.cost ?? null
      return prefix+(item?'Mark '+item.name+' purchased':'Choose a wishlist item')
    }
    if(step.kind==='selectedItem') {
      const selected=useRoutineSelection.getState().item
      return prefix+(selected?'Mark selected '+(selected.kind==='list'?'entry':'row')+' complete':'Select a collection item or database row')
    }
    if(step.kind==='task')return prefix+'Create '+(step.title || 'a task')+' on '+(page?.title || 'selected planner')
    if(step.kind==='toggle')return prefix+'Toggle section on '+(page?.title || 'selected page')
    if(step.kind==='page')return prefix+'Open '+(page?.title || 'selected page')
    if(step.kind==='link')return prefix+'Open '+(step.target || 'chosen address')
    if(step.kind==='expense')return prefix+'Record purchase on '+(page?.title || 'selected page')
    return prefix+'Insert '+(step.target?step.target.split('\n').filter(Boolean).length:1)+' to-do items'
  })
}
