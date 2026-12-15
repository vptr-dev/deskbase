// Panels: network speed and recent pages.
import { useSyncExternalStore } from 'react'
import { useData } from '../store'
import { openPanelSource } from '../lib/widgetSources'
import { api, type NetStats } from '../lib/api'
import { typeInfo } from '../lib/defaults'
import { Glyph, Icon } from './Icon'

type Cfg = Record<string, any>

// ---------- network ----------
export const networkPollMs = 1500
const HISTORY = 40
let netLast: NetStats | null = null
let netHist: { down: number; up: number; at:number }[] = []
let netTimer: ReturnType<typeof setInterval> | null = null
const netSubs = new Set<() => void>()

async function pollNet(): Promise<void> {
  try {
    const s = await api.netStats()
    netLast = s
    netHist = [...netHist, { down: s.down, up: s.up, at:Date.now() }].slice(-81)
    netSubs.forEach((f) => f())
  } catch { /* try again next time */ }
}

function subscribeNet(cb: () => void): () => void {
  netSubs.add(cb)
  if (!netTimer) { void pollNet(); netTimer = setInterval(() => { void pollNet() }, networkPollMs) }
  return () => {
    netSubs.delete(cb)
    if (!netSubs.size && netTimer) { clearInterval(netTimer); netTimer = null }
  }
}

const noNetwork=()=>()=>{}
const emptyHistory:typeof netHist=[]
export const useNet = (enabled=true): NetStats | null => useSyncExternalStore(enabled?subscribeNet:noNetwork, () => enabled?netLast:null,()=>null)
export const useNetHistory=(enabled=true):typeof netHist=>useSyncExternalStore(enabled?subscribeNet:noNetwork,()=>enabled?netHist:emptyHistory,()=>emptyHistory)

/** 1234567 bytes per second → "1.2 MB/s"; bits when asked. */
export function rate(bytes: number, bits = false): string {
  let v = bits ? bytes * 8 : bytes
  const units = bits ? ['b/s', 'Kb/s', 'Mb/s', 'Gb/s'] : ['B/s', 'KB/s', 'MB/s', 'GB/s']
  let i = 0
  while (v >= 1000 && i < units.length - 1) { v /= 1000; i++ }
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`
}

const size = (bytes: number): string => {
  let v = bytes
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  while (v >= 1000 && i < units.length - 1) { v /= 1000; i++ }
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`
}

function NetGraph({ hist, showDown, showUp }: { hist: { down: number; up: number }[]; showDown: boolean; showUp: boolean }): JSX.Element {
  const w = 200
  const h = 60
  const max = Math.max(1024, ...hist.map((x) => Math.max(showDown ? x.down : 0, showUp ? x.up : 0)))
  const line = (key: 'down' | 'up'): string => {
    const pts = Array.from({ length: HISTORY }, (_, i) => {
      const s = hist[i - (HISTORY - hist.length)]
      const v = s ? s[key] : 0
      return `${((i / (HISTORY - 1)) * w).toFixed(1)},${(h - 2 - (v / max) * (h - 6)).toFixed(1)}`
    })
    return 'M' + pts.join(' L')
  }
  return (
    <svg className="pk-net-graph" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden>
      {showDown && <><path d={`${line('down')} L${w},${h} L0,${h} Z`} className="area down" />
        <path d={line('down')} className="line down" /></>}
      {showUp && <path d={line('up')} className="line up" />}
    </svg>
  )
}

/** Download and upload speed in one line, for other panels (System). */
export function NetSpeed({ bits, big }: { bits?: boolean; big?: boolean }): JSX.Element | null {
  const s = useNet()
  if (s && !s.supported) return null
  if (big) return <>
    <div className="pk-sys-num net"><span className="pk-sys-big sm">{s ? rate(s.down, bits) : '—'}</span><span className="pk-sys-k">Down</span></div>
    <div className="pk-sys-num net"><span className="pk-sys-big sm">{s ? rate(s.up, bits) : '—'}</span><span className="pk-sys-k">Up</span></div>
  </>
  return (
    <span className="pk-net-inline">
      <span><Icon name="down" size={12} stroke={2.4} />{s ? rate(s.down, bits) : '—'}</span>
      <span><Icon name="up" size={12} stroke={2.4} />{s ? rate(s.up, bits) : '—'}</span>
    </span>
  )
}

export function NetworkWidget({ cfg }: { cfg: Cfg }): JSX.Element {
  const s = useNet()
  const hist = useSyncExternalStore(subscribeNet, () => netHist)
  const bits = cfg.unit === 'bits'
  const showDown = cfg.netDirection !== 'up'
  const showUp = cfg.netDirection !== 'down'
  if (s && !s.supported) return <div className="pk pk-empty"><span className="muted small">Network speed isn't available on this computer.</span></div>
  return (
    <div className={`pk pk-net ${cfg.graph === false ? 'no-graph' : ''}`}>
      <div className="pk-net-rows">
        {showDown && <div className="pk-net-row down"><Icon name="down" size={14} stroke={2.4} /><b>{s ? rate(s.down, bits) : '—'}</b></div>}
        {showUp && <div className="pk-net-row up"><Icon name="up" size={14} stroke={2.4} /><b>{s ? rate(s.up, bits) : '—'}</b></div>}
      </div>
      {cfg.graph !== false && <NetGraph hist={hist} showDown={showDown} showUp={showUp} />}
      {cfg.details && s && (
        <div className="pk-net-details">
          <span>{s.online ? s.ip || 'Connected' : 'Offline'}</span>
          <span>{[showDown && size(s.rx) + ' in', showUp && size(s.tx) + ' out'].filter(Boolean).join(' · ')}</span>
        </div>
      )}
    </div>
  )
}

// ---------- recent pages ----------
export function RecentWidget({ cfg }: { cfg: Cfg }): JSX.Element {
  const pages = useData((d) => d.pages)
  const recent = useData((d) => d.recent)
  const n = Math.max(3, Math.min(20, Number(cfg.count) || 8))
  const favs = cfg.favorites !== false ? Object.values(pages).filter((p) => p.favorite && !p.deletedAt) : []
  const list = recent.map((id) => pages[id]).filter((p) => p && !p.deletedAt && !favs.includes(p)).slice(0, n)
  const row = (p: (typeof list)[number], star = false): JSX.Element => (
    <button data-widget-item={p.title} data-item-action="Go to page" key={p.id} className="pk-recent-row" onClick={() => openPanelSource({page:p.id,id:p.id,pageView:true},true)}>
      {cfg.recentIcons !== false && <Glyph value={p.icon || typeInfo(p.type).icon} size={15} color={p.iconColor || undefined} />}
      <span className="ellipsis">{p.title || 'Untitled'}</span>
      {cfg.recentLayout==='groups' && cfg.recentKind!==false && <small className="muted ellipsis">{typeInfo(p.type).name}</small>}
      {star && cfg.recentStars !== false && <Icon name="star" size={12} className="pk-recent-star" />}
    </button>
  )
  if (!favs.length && !list.length) return <div className="pk pk-empty"><span className="muted small">Pages you open show up here.</span></div>
  return (
    <div className="pk pk-recent w-scroll" data-recent-layout={cfg.recentLayout}>
      {cfg.recentLayout==='groups' && favs.length>0 && <strong className="recent-group-label">Favourites</strong>}
      {favs.map((p) => row(p, true))}
      {favs.length > 0 && list.length > 0 && <div className="pk-recent-sep" />}
      {cfg.recentLayout==='groups' && list.length>0 && <strong className="recent-group-label">Recently opened</strong>}
      {list.map((p) => row(p))}
    </div>
  )
}
