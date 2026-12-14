import type { Page, StudyReview } from '../types'
import { addDays, uid } from './util'

export function dueStudyCards(page:Page, date:string) {
  const due = (page.cards ?? []).filter(card => !card.due || card.due<=date)
    .sort((a,b)=>(a.due || '').localeCompare(b.due || ''))
  const limit = page.study?.queueLimit ?? 0
  const paused = limit>0 && due.filter(card=>card.interval>0).length>=limit
  return { due, paused, card:due.find(card=>!paused || card.interval>0) }
}

export function gradeStudyCard(page:Page, id:string, review:Omit<StudyReview,'id'|'card'>):void {
  const card=page.cards?.find(value=>value.id===id)
  if (!card) return
  if (!review.practice) {
    card.interval=review.remembered ? Math.min(365,Math.max(2,2*card.interval)) : 1
    card.due=addDays(review.date,card.interval)
  }
  const study = page.study ??= {}
  study.reviews = [...study.reviews ?? [], { id:uid(),card:id,...review }].slice(-300)
}
