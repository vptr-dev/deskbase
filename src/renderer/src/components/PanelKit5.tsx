import { FeedResults } from './PanelResults'
import { MediaQueuePage } from '../pages/MediaQueuePage'
import { canonicalMedia, saveMedia } from '../lib/mediaQueue'
import { isService, type ServiceId } from '../../../shared/services'
// Panels from connections: calendar events, a news feed and GitHub issues and pull requests.
import { getData, openView, toast, updatePage, useData } from '../store'
import type { ConnectionKind } from '../types'
import type { FeedItem } from '../../../shared/feeds'
import { api } from '../lib/api'
import { type CalEvent, CONN_INFO, specOf, loadFeed, closeTodoist, useCalendarEvents, useFeed, useFeeds, useNowPlaying } from '../lib/connections'
import { mailPreset } from '../../../shared/feeds'
import { useEffect, useState } from 'react'
import { MONTHS_LONG, addDays, friendlyDay, parseDay, timeAgo, today } from '../lib/util'
import { Icon } from './Icon'

type Cfg = Record<string, any>

const open = (url?: string): void => { if (url) void api.openExternal(url) }

function NoConnection({ kind }: { kind: ConnectionKind }): JSX.Element {
  return (
    <div className="conn-empty">
      <Icon name={CONN_INFO[kind].icon} size={18} className="muted" />
      <button className="link-btn small" onClick={() => { openView('@connections'); void api.showMain() }}>Add a {CONN_INFO[kind].name.toLowerCase()} connection</button>
    </div>
  )
}

// ---------- events ----------
export function EventRow({ e, showDay, showTime = true, showLocation = true, showSource }: {
  e: CalEvent; showDay?: boolean; showTime?: boolean; showLocation?: boolean; showSource?: boolean
}): JSX.Element {
  const d = parseDay(e.start)
  const subtitle = [showDay && `${d.getDate()} ${MONTHS_LONG[d.getMonth()].slice(0, 3)}`, showSource && e.connName, showLocation && e.location].filter(Boolean).join(' · ')
  return (
    <button data-widget-item={e.title} data-item-url={e.url} data-item-summary={[e.start,e.time,e.location].filter(Boolean).join(" ")} className="event-row" onClick={() => open(e.url)} aria-disabled={!e.url} title={[e.title, e.location].filter(Boolean).join(' · ')}>
      <span className="event-bar" style={{ background: e.color }} />
      {showTime && <span className="event-time">{e.allDay ? 'All day' : e.time}{!e.allDay && e.endTime ? <span className="muted"> – {e.endTime}</span> : null}</span>}
      <span className="min0 grow">
        <span className="ellipsis d-block">{e.title}</span>
        {subtitle && <span className="muted small ellipsis d-block">{subtitle}</span>}
      </span>
    </button>
  )
}

export function EventsWidget({ cfg }: { cfg: Cfg }): JSX.Element {
  const has = useData((d) => d.connections.some((c) => c.kind === 'calendar' && !c.off))
  const events = useCalendarEvents(cfg.conns?.length ? cfg.conns : undefined)
  if (!has) return <NoConnection kind="calendar" />
  const t = today()
  const range = Math.max(1, Math.min(90, Number(cfg.days) || 14))
  const until = addDays(t, range - 1)
  const now = Date.now()
  const list = events.filter((e) =>
    (cfg.eventKind === 'timed' ? !e.allDay : cfg.eventKind === 'all' ? e.allDay : true) &&
    (e.end ?? e.start) >= t && e.start <= until && (e.allDay || e.at + 3600000 > now || (e.end ?? e.start) > t)).slice(0, Number(cfg.count) || 8)
  if (!list.length) return <div className="muted small pad">{range === 1 ? 'No events today.' : `No events in the next ${range} days.`}</div>
  const days: [string, CalEvent[]][] = []
  for (const e of list) {
    const k = e.start < t ? t : e.start
    const last = days[days.length - 1]
    if (last && last[0] === k) last[1].push(e)
    else days.push([k, [e]])
  }
  return (
    <div className="events-panel">
      {days.map(([k, es]) => (
        <div key={k} className="events-day">
          {cfg.eventDayHeaders !== false && <div className={`events-day-head ${k === t ? 'accent' : ''}`}>{friendlyDay(k)}</div>}
          {es.map((e) => <EventRow key={e.id + e.conn} e={e} showDay={cfg.eventDayHeaders === false}
            showSource={!!cfg.eventSource} showTime={cfg.eventTimes !== false} showLocation={cfg.eventLocations !== false} />)}
        </div>
      ))}
    </div>
  )
}

// ---------- news feed ----------
export function FeedRow({ item, summary, kind, connId, folder, details = true }: {
  item: FeedItem; summary?: boolean; kind: ConnectionKind; connId?: string; folder?: string; details?: boolean
}): JSX.Element {
  const meta = { 'data-widget-item': item.title, 'data-item-url': item.url, 'data-item-summary': item.summary }
  if (isService(kind) && item.resumeCommand) return <button {...meta} data-item-action="Copy resume command" className="feed-row" title={'Copy ' + item.resumeCommand} onClick={() => {
    void navigator.clipboard.writeText(item.resumeCommand!).then(() => toast('Resume command copied')).catch(() => toast('Clipboard unavailable', { kind: 'error' }))
  }}><span className="feed-title ellipsis grow">{item.title}</span><Icon name="copy" size={13} /></button>
  if (kind === 'mail') {
    const label=item.unread?'Mark as read':'Mark as unread'
    return (<div className="row gap-xs" {...meta}>
      <button {...meta} className={`feed-row mail ${item.unread ? 'unread' : ''}`} onClick={() => open(item.url)} title={item.title}>
        <span className="mail-dot" />
        <span className="min0 grow">
          {details && <span className="row gap-sm"><span className="ellipsis grow mail-from">{item.author ?? ''}</span><span className="muted small nowrap">{item.date ? timeAgo(item.date) : ''}</span></span>}
          <span className="feed-title ellipsis d-block mail-subject">{item.title}</span>
        </span>
      </button>
      {item.mailboxRevision&&connId&&<button className="icon-btn" title={label} aria-label={label} data-item-action={label} onClick={async()=>{
        const c=getData().connections.find(c=>c.id===connId)
        if(!c)return
        try{await api.conn.mailSeen(specOf(c,folder),item.id,item.mailboxRevision!,!!item.unread);await loadFeed(c,true,folder)}
        catch(e){toast(e instanceof Error?e.message:'Could not update message',{kind:'error'})}
      }}><Icon name={item.unread?'check':'mail'} size={14}/></button>}</div>
    )
  }
  if (kind === 'todoist') {
    const late = item.due && item.due < today()
    return (
      <div {...meta} className={`feed-row task p${item.priority ?? 1}`}>
        <button data-item-action="Complete in Todoist" className="todo-ring" title="Complete" disabled={!connId} onClick={() => { if (connId) void closeTodoist(connId, item.id) }}><Icon name="check" size={11} /></button>
        <button className="min0 grow text-left" onClick={() => open(item.url)} title={item.title}>
          <span className="feed-title ellipsis d-block">{item.title}</span>
          {details && (item.due || item.project) && <span className={`small ellipsis d-block ${late ? 'danger' : 'muted'}`}>{item.due ? friendlyDay(item.due) + (item.dueTime ? ' ' + item.dueTime : '') : ''}{item.due && item.project ? ' · ' : ''}{item.project ?? ''}</span>}
        </button>
      </div>
    )
  }
  if (kind === 'github') {
    const icon = item.kind === 'pr' ? (item.state === 'merged' ? 'merged' : item.state === 'draft' ? 'prDraft' : 'pr') : 'issue'
    return (
      <button {...meta} className="feed-row gh" onClick={() => open(item.url)} title={item.title}>
        <Icon name={icon} size={14} className={`gh-state ${item.state ?? 'open'}`} />
        <span className="min0 grow">
          <span className="feed-title ellipsis d-block">{item.title}</span>
          {details && <span className="muted small ellipsis d-block">{item.repo}#{item.number}{item.author ? ` · ${item.author}` : ''}{item.date ? ` · ${timeAgo(item.date)}` : ''}</span>}
        </span>
        {details && !!item.comments && <span className="muted small gh-comments"><Icon name="comment" size={12} /> {item.comments}</span>}
      </button>
    )
  }
  return (
    <button {...meta} className="feed-row" onClick={() => open(item.url)} title={item.title}>
      <span className="min0 grow">
        <span className={`feed-title d-block ${summary ? 'strong-ish' : 'ellipsis'}`}>{item.title}</span>
        {summary && item.summary && <span className="muted small feed-summary">{item.summary}</span>}
        {details && (item.author || !!item.date) && <span className="muted small ellipsis d-block">{[item.author, item.date ? timeAgo(item.date) : ''].filter(Boolean).join(' · ')}</span>}
      </span>
    </button>
  )
}

function MatchedFeedList({cfg,kind}: {cfg:Cfg;kind:'youtube'|'rss'}) {
  const connections=useData(d=>d.connections)
  const pages=useData(d=>d.pages)
  const results=useFeeds(s=>s.results)
  const queue=(cfg.queuePage && pages[cfg.queuePage]?.type==='mediaqueue' && !pages[cfg.queuePage].deletedAt ? pages[cfg.queuePage] : undefined)
    || Object.values(pages).find(p=>p.type==='mediaqueue' && !p.deletedAt)
  const sources=connections.filter(c=>{
    if(c.kind!==kind || c.off)return false
    if(kind==='rss')return cfg.conns?.includes(c.id)
    if(cfg.mediaMode!=='channels')return c.id===(cfg.conn && cfg.conn!=='first'?cfg.conn:connections.find(x=>x.kind==='youtube'&&!x.off)?.id)
    return !cfg.conns || cfg.conns.includes(c.id)
  })
  const key=sources.map(s=>s.id+':'+s.url).join('|')
  useEffect(()=>{
    if(cfg.mediaMode==='queue')return
    for(const source of sources){
      const entry=useFeeds.getState().results[source.id]
      if(!entry || Date.now()-entry.at>300000)void loadFeed(source)
    }
  },[key,cfg.mediaMode])
  if(kind==='youtube' && cfg.mediaMode==='queue')return queue?<MediaQueuePage page={queue} compact/>:<div className="small muted pad">Choose a media queue in panel settings.</div>
  const bySource=sources.map(c=>({source:c,items:(results[c.id] || Object.values(c.offline || {}).find(x=>x.signature===JSON.stringify(specOf(c)))?.result)?.items || []}))
  const rows=cfg.mediaSort==='rotation' ? Array.from({length:Math.max(0,...bySource.map(s=>s.items.length))},(_,i)=>bySource.flatMap(s=>s.items[i]?[{source:s.source,item:s.items[i]}]:[])).flat()
    : bySource.flatMap(s=>s.items.map(item=>({source:s.source,item})))
  if(!cfg.mediaSort) rows.sort((a,b) => (b.item.date || 0) - (a.item.date || 0))
  const matches=new Set<string>()
  const watched=new Set((queue?.mediaQueue?.entries || []).filter(e=>e.watched).map(e=>canonicalMedia(e.url)))
  const hide=typeof queue?.mediaQueue?.spoilerUntil==='string' && queue.mediaQueue.spoilerUntil>=today()
  const spoilers=hide?(queue!.mediaQueue!.spoilerWords || '').toLowerCase().split(/[,\n]/).map(w=>w.trim()).filter(Boolean):[]
  const list=rows.filter(({item})=>{
    const id=item.url?canonicalMedia(item.url):item.id
    if(matches.has(id) || (cfg.unwatched&&watched.has(id)))return false
    if(spoilers.some(word=>item.title.toLowerCase().includes(word)))return false
    matches.add(id);return true
  })
  return <div className="feed-panel">
    {cfg.topic && <strong className="small">{cfg.topic}</strong>}
    {sources.filter(c=>results[c.id] && !results[c.id].ok).map(c=><div key={c.id} className="row wrap gap-xs small muted">
      {c.name || 'Feed'} · {results[c.id].error || 'Refresh failed'}<button className="link" onClick={()=>void loadFeed(c,true)}>Retry</button>
    </div>)}
    <FeedResults cfg={cfg} items={list} extract={row => row.item} fallback={kind === 'rss' ? 6 : 8}
      loading={sources.some(s => !results[s.id])} render={({source,item})=><div key={item.url?canonicalMedia(item.url):source.id+':'+item.id} className="row gap-xs media-feed-row">
      <FeedRow item={item} summary={cfg.summary!==false} kind={kind} connId={source.id} details={cfg.feedDetails !== false}/>
      <button className="icon-btn" aria-label={'Save '+item.title} onClick={()=>{
        if(saveMedia({url:item.url,title:item.title,source:source.name||item.author||'',topic:cfg.topic||''},queue?.id))toast('Saved to media queue',{undo:true})
      }}><Icon name="bookmark" size={14}/></button>
      {kind==='youtube' && <button className="icon-btn" aria-label={'Mark '+item.title+(watched.has(canonicalMedia(item.url))?' unwatched':' watched')} onClick={()=>{
        const target=saveMedia({url:item.url,title:item.title,source:source.name||item.author||'',topic:cfg.topic||''},queue?.id)
        if(target)updatePage(target,p=>{const saved=p.mediaQueue?.entries.find(e=>canonicalMedia(e.url)===canonicalMedia(item.url));if(saved)saved.watched=!saved.watched})
      }}><Icon name={watched.has(canonicalMedia(item.url))?'check':'eye'} size={14}/></button>}
    </div>}/>
  </div>
}

function SingleFeedList({ cfg, kind }: { cfg: Cfg; kind: ServiceId | 'rss' | 'github' | 'mail' | 'todoist' }): JSX.Element {
  const first = useData((d) => d.connections.find((c) => c.kind === kind && !c.off)?.id)
  const id = cfg.conn && cfg.conn !== 'first' ? cfg.conn : first
  const folder=kind==='mail' && typeof cfg.folder==='string'?cfg.folder.trim() || undefined:undefined
  const { conn, result, busy } = useFeed(id,folder)
  if (!conn || conn.kind !== kind) return <NoConnection kind={kind} />
  if (conn.off) return <div className="muted small pad">Paused</div>
  if (!result) return <div className="muted small pad">{busy ? 'Loading…' : ''}</div>
  if (!result.ok && !result.items?.length) return <div className="danger small pad">{result.error} <button className="link" onClick={()=>void loadFeed(conn,true,folder)}>Retry</button></div>
  let items = result.items ?? []
  if (kind==='trello') {
    const member=String(cfg.memberFilter || '').trim().toLowerCase()
    const label=String(cfg.labelFilter || '').trim().toLowerCase()
    items=items.filter(i=>(!member || i.members?.some(m=>m.toLowerCase().includes(member))) &&
      (!label || i.labels?.some(l=>l.name.toLowerCase().includes(label))) &&
      (!cfg.dueBy || (i.due && i.due<=cfg.dueBy && i.state!=='closed')))
  }
  if (kind==='github' && cfg.repoFilter) items=items.filter(i=>i.repo?.toLowerCase()===String(cfg.repoFilter).trim().toLowerCase())
  if (kind==='github' && cfg.reviewState) items=items.filter(i=>i.state===cfg.reviewState)
  if (kind === 'github' && cfg.show === 'issues') items = items.filter((i) => i.kind === 'issue')
  if (kind === 'github' && cfg.show === 'prs') items = items.filter((i) => i.kind === 'pr')
  if (kind === 'mail' && cfg.unreadOnly) items = items.filter((i) => i.unread)
  if (kind === 'todoist' && (cfg.show ?? 'today') === 'today') { const t = today(); items = items.filter((i) => i.due && i.due <= t) }
  if (kind === 'todoist' && cfg.show === 'week') { const w = addDays(today(), 7); items = items.filter((i) => i.due && i.due <= w) }
  const head = kind === 'mail' && cfg.count !== 0 && cfg.mailUnreadHeader !== false ? (
    <button className="mail-head" onClick={() => open(mailPreset(conn.account?.preset).web || items[0]?.url)}>
      <strong>{result.unread ?? 0}</strong><span className="muted small">unread</span>
      {!result.ok && <Icon name="alert" size={13} className="danger" />}
    </button>
  ) : null
  return <div className={`feed-panel ${kind}`}>{head}{!result.ok && <div className="row gap-xs wrap small muted">
    {result.error}{result.offlineAt ? ' · Last successful refresh '+timeAgo(result.offlineAt) : ''}
    <button className="link" onClick={()=>void loadFeed(conn,true,folder)}>Retry</button>
  </div>}<FeedResults key={conn.id + (folder || '')} cfg={cfg} items={items} fallback={kind === 'rss' ? 6 : 8}
    extract={item => item} render={i => <FeedRow key={i.id} item={i} kind={kind} connId={conn.id} folder={folder}
    details={cfg.feedDetails !== false} summary={(kind === 'rss' || isService(kind)) && cfg.summary !== false} />}/></div>
}

export function ListPanel({cfg,kind}:{cfg:Cfg;kind:ServiceId|'rss'|'github'|'mail'|'todoist'}):JSX.Element {
  if(kind==='youtube')return <MatchedFeedList cfg={cfg} kind={kind}/>
  if(kind==='rss' && cfg.conns?.length)return <MatchedFeedList cfg={cfg} kind={kind}/>
  return <SingleFeedList cfg={cfg} kind={kind}/>
}
export const FeedWidget = ({ cfg }: { cfg: Cfg }): JSX.Element => <ListPanel cfg={cfg} kind="rss" />
export const GitHubWidget = ({ cfg }: { cfg: Cfg }): JSX.Element => <ListPanel cfg={cfg} kind="github" />
export const MailWidget = ({ cfg }: { cfg: Cfg }): JSX.Element => <ListPanel cfg={cfg} kind="mail" />
export const TodoistWidget = ({ cfg }: { cfg: Cfg }): JSX.Element => <ListPanel cfg={cfg} kind="todoist" />

// ---------- now playing ----------
const APP_NAMES: [RegExp, string][] = [[/spotify/i, 'Spotify'], [/chrome/i, 'Chrome'], [/msedge|edge/i, 'Edge'], [/firefox|308046B0AF4A39CB/i, 'Firefox'], [/zunemusic|mediaplayer/i, 'Media Player'], [/vlc/i, 'VLC'], [/itunes|applemusic/i, 'Apple Music'], [/brave/i, 'Brave'], [/opera/i, 'Opera'], [/foobar/i, 'foobar2000'], [/tidal/i, 'TIDAL'], [/deezer/i, 'Deezer'], [/youtube/i, 'YouTube Music']]
export const appName = (id?: string): string => (id ? APP_NAMES.find(([re]) => re.test(id))?.[1] ?? id.replace(/\.exe$/i, '').replace(/_.*$/, '').split(/[!.]/).pop() ?? '' : '')
const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export function MediaWidget({ cfg }: { cfg: Cfg }): JSX.Element {
  const m = useNowPlaying()
  const [, tick] = useState(0)
  useEffect(() => { if (!m.playing) return; const id = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(id) }, [m.playing])
  if (m.none || !m.title) return <div className="media-panel empty"><Icon name="music" size={20} className="muted" /><span className="muted small">Nothing playing</span></div>
  const pos = Math.min(m.dur ?? 0, (m.pos ?? 0) + (m.playing && m.at ? (Date.now() - m.at) / 1000 : 0))
  const look = cfg.look ?? 'card'
  return (
    <div className={`media-panel look-${look}`} data-controls-position={cfg.mediaPosition} data-cover-position={cfg.mediaArtPosition}>
      {look !== 'line' && look !== 'transport' && (m.thumb ? <img className="media-art" src={m.thumb} alt="" /> : <span className="media-art none"><Icon name="music" size={22} /></span>)}
      <div className="media-info min0">
        <div className="media-title ellipsis" title={m.title}>{m.title}</div>
        {(cfg.mediaArtist !== false || cfg.app !== false) && <div className="media-artist muted ellipsis">{[cfg.mediaArtist !== false ? m.artist : '', cfg.app !== false ? appName(m.app) : ''].filter(Boolean).join(' · ')}</div>}
        {cfg.progress !== false && !!m.dur && <div className="media-bar"><span style={{ width: `${(pos / m.dur) * 100}%` }} /><em>{mmss(pos)}</em><em>{mmss(m.dur)}</em></div>}
        {cfg.mediaControls !== false && <div className="media-ctl">
          <button data-widget-action="Previous track" title="Previous" disabled={m.canPrev === false} onClick={() => api.media.control('prev')}><Icon name="skipBack" size={16} /></button>
          <button data-widget-action={m.playing ? 'Pause playback' : 'Play'} className="main" title={m.playing ? 'Pause' : 'Play'} onClick={() => api.media.control('toggle')}><Icon name={m.playing ? 'pause' : 'play'} size={18} /></button>
          <button data-widget-action="Next track" title="Next" disabled={m.canNext === false} onClick={() => api.media.control('next')}><Icon name="skip" size={16} /></button>
        </div>}
      </div>
    </div>
  )
}
