import { net } from 'electron'
import type { FeedEvent, FeedResult } from '../shared/feeds'

function localDate(at: number): { day: string; time: string } {
  const d = new Date(at)
  const pad = (n: number): string => String(n).padStart(2, '0')
  return { day: d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()), time: pad(d.getHours()) + ':' + pad(d.getMinutes()) }
}

export async function googleCalendar(token: string): Promise<FeedResult> {
  const at = Date.now()
  const params = new URLSearchParams({
    timeMin: new Date(at - 62 * 86400000).toISOString(), timeMax: new Date(at + 400 * 86400000).toISOString(),
    singleEvents: 'true', orderBy: 'startTime', maxResults: '2500'
  })
  const events: FeedEvent[] = []
  let title = 'Google Calendar'
  for (let page = 0; page < 6; page++) {
    const response = await net.fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events?' + params, {
      headers: { Authorization: 'Bearer ' + token }
    })
    if (!response.ok) throw Error(response.status === 401 || response.status === 403 ? 'Google Calendar denied access. Please sign in again.' : 'Google Calendar could not load events.')
    const data = await response.json()
    if (typeof data.summary === 'string') title = data.summary
    for (const event of data.items ?? []) {
      if (typeof event.id !== 'string' || event.status === 'cancelled' || !event.start) continue
      const allDay = typeof event.start.date === 'string'
      const startAt = new Date(allDay ? event.start.date + 'T00:00:00' : event.start.dateTime).getTime()
      if (!Number.isFinite(startAt)) continue
      const start = localDate(startAt)
      const last = new Date(allDay ? (event.end?.date ?? '') + 'T00:00:00' : event.end?.dateTime).getTime()
      const end = Number.isFinite(last) ? localDate(allDay ? last - 1 : last) : undefined
      events.push({
        id: event.id, title: typeof event.summary === 'string' ? event.summary : '(No title)', at: startAt,
        start: start.day, allDay, time: allDay ? undefined : start.time, end: end?.day, endTime: allDay ? undefined : end?.time,
        notes: typeof event.description === 'string' ? event.description : undefined,
        location: typeof event.location === 'string' ? event.location : undefined,
        url: typeof event.htmlLink === 'string' ? event.htmlLink : undefined
      })
    }
    if (!data.nextPageToken) break
    params.set('pageToken', data.nextPageToken)
  }
  return { ok: true, at, title, events }
}
