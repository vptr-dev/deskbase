import { useEffect, useState } from 'react'
import { photoOrder, screenTimePeriod, screenTimePeriods, type PhotoFile, type PhotoFolder, type ScreenTimeReading } from '../../../shared/desktop-media'
import { api } from '../lib/api'
import { Button } from './ui'
import { Icon } from './Icon'
import type { SetConfig } from './Widgets'

type Config = Record<string, any>

export function photoFoldersOf(config: Config): PhotoFolder[] {
  if (!Array.isArray(config.photoFolders)) return []
  return config.photoFolders.filter(item => item && typeof item.id === 'string' && typeof item.name === 'string')
}

export function PhotoSlideshow({ config }: { config: Config }): JSX.Element {
  const folderIds = photoFoldersOf(config).map(folder => folder.id).join(',')
  const shuffle = config.shuffle !== false
  const [files, setFiles] = useState<PhotoFile[]>([])
  const [ready, setReady] = useState(false)
  const [deck, setDeck] = useState<{ order: PhotoFile[]; index: number }>({ order: [], index: 0 })
  const [image, setImage] = useState<{ file: PhotoFile; src: string | null }>()
  useEffect(() => {
    let active = true
    setReady(false)
    setFiles([])
    const update = async (): Promise<void> => {
      const ids = folderIds.split(',').filter(Boolean)
      const next = (await Promise.all(ids.map(id => api.photoFolders.list(id).catch(() => [])))).flat()
      if (!active) return
      setFiles(old => old.length === next.length && old.every((file, index) => file.folder === next[index].folder && file.name === next[index].name) ? old : next)
      setReady(true)
    }
    void update()
    const timer = setInterval(update, 60000)
    return () => { active = false; clearInterval(timer) }
  }, [folderIds])
  useEffect(() => { setDeck({ order: photoOrder(files, shuffle), index: 0 }) }, [files, shuffle])
  const current = deck.order[deck.index]
  useEffect(() => {
    if (!current) return
    let active = true
    api.photoFolders.read(current.folder, current.name).catch(() => null).then(src => {
      if (active) setImage({ file: current, src })
    })
    return () => { active = false }
  }, [current])
  const step = (dir: number): void => setDeck(last => {
    if (last.order.length < 2) return last
    const index = last.index + dir
    if (index === last.order.length) return { order: photoOrder(files, shuffle, last.order[last.index]), index: 0 }
    return { ...last, index: (index + last.order.length) % last.order.length }
  })
  const interval = Number(config.photoInterval ?? 30)
  useEffect(() => {
    if (!Number.isFinite(interval) || interval <= 0 || files.length < 2) return
    const timer = setInterval(() => step(1), Math.max(5, Math.min(interval, 3600)) * 1000)
    return () => clearInterval(timer)
  }, [files, shuffle, interval, current])
  return <div className="photo-slideshow">
    {!!current && image?.file === current && image.src ? <img src={image.src} alt="" style={{
      objectFit: config.fit === 'contain' ? 'contain' : 'cover',
      objectPosition: config.photoPosition === 'top' ? 'center top' : config.photoPosition === 'bottom' ? 'center bottom' : 'center'
    }} />
      : <div className="w-missing">{!ready ? 'Loading photos…' : !current ? 'No photos found in the selected folders.' : image?.file === current ? 'Photo unavailable.' : 'Loading photo…'}</div>}
    {(files.length > 1 || (config.photoNames && current)) && <div className="photo-slideshow-controls">
      {files.length > 1 && <button type="button" className="icon-btn" title="Previous photo" aria-label="Previous photo" data-widget-action="Previous photo" onClick={() => step(-1)}><Icon name="chevron-left" size={15} /></button>}
      {config.photoNames && <span className="ellipsis" title={current?.name}>{current?.name}</span>}
      {files.length > 1 && <button type="button" className="icon-btn" title="Next photo" aria-label="Next photo" data-widget-action="Next photo" onClick={() => step(1)}><Icon name="chevron-right" size={15} /></button>}
    </div>}
  </div>
}

const vocabulary = [
  ['Quiescent','In a quiet or inactive state.'], ['Liminal','At the threshold between two places, states, or stages.'],
  ['Laconic','Using very few words to say what is needed.'], ['Solace','Comfort found during grief, trouble, or disappointment.'],
  ['Incisive','Clear and direct, with a sharp grasp of what matters.'], ['Peregrinate','To travel from place to place, often over a long distance.'],
  ['Halcyon','Calm, peaceful, and happy, especially when remembered.'], ['Diaphanous','So light and thin that light can pass through it.'],
  ['Pithy','Brief but full of meaning or force.'], ['Zeitgeist','The prevailing ideas and attitudes of a period.'],
  ['Palimpsest','Something that still shows traces of earlier layers beneath the present one.'], ['Mellifluous','Pleasant and smooth to listen to.'],
  ['Sanguine','Optimistic even in a difficult or uncertain situation.'], ['Ephemeral','Lasting for only a short time.'],
  ['Apotheosis','The highest or most developed form of a thing.'], ['Nuance','A small but meaningful difference in expression or meaning.'],
  ['Tacit','Understood through actions or context without being stated.'], ['Vestige','A small surviving trace of something that has mostly disappeared.']
]

export function WordPanel({ config, set }: { config: Config; set: SetConfig }): JSX.Element {
  const [now, setNow] = useState(Date.now)
  const [revealed, setRevealed] = useState('')
  useEffect(() => {
    if (config.wordEvery === 'manual') return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 60000)
    return () => clearInterval(timer)
  }, [config.wordEvery])
  const custom = String(config.words ?? '').split('\n').flatMap(line => {
    const at = line.indexOf('|')
    const word = at < 0 ? '' : line.slice(0, at).trim()
    const definition = line.slice(at + 1).trim()
    return word && definition ? [[word, definition]] : []
  })
  const words = custom.length ? custom : vocabulary
  const day = now - new Date(now).getTimezoneOffset() * 60000
  const step = config.wordEvery === 'manual' ? 0 : config.wordEvery === 'hour' ? Math.floor(now / 3600000) : Math.floor(day / 86400000)
  const offset = Number(config.wordOffset) || 0
  const [word, definition] = words[((step + Math.trunc(offset)) % words.length + words.length) % words.length] ?? words[0]
  const key = `${step}:${offset}:${word}`
  const masked = config.wordReveal && revealed !== key
  const action = masked ? 'Reveal definition' : 'Next word'
  return <button type="button" className="word-panel" title={action} data-widget-action={action}
    onClick={() => masked ? setRevealed(key) : set('wordOffset', (Number.isFinite(offset) ? offset : 0) + 1)}>
    <strong>{word}</strong><span>{masked ? 'Reveal definition' : definition}</span>
  </button>
}

const formatUsage = (seconds: number): string => {
  const minutes = Math.floor(seconds / 60)
  if (!minutes) return seconds ? '<1 min' : '0 min'
  return minutes >= 60 ? `${Math.floor(minutes / 60)} hr ${minutes % 60} min` : `${minutes} min`
}

export function ScreenTimePanel({ config, preview, set }: { config: Config; preview?: boolean; set?: SetConfig }): JSX.Element {
  const period=screenTimePeriod(config.screenPeriod)
  const [result,setResult]=useState<{range:string;reading:ScreenTimeReading}>()
  const [enabled,setTracking]=useState<boolean>()
  const [error,setError]=useState(false)
  const range=period.value
  useEffect(()=>{
    if (preview) return
    let active=true
    let busy=false
    const read=async ():Promise<void>=>{
      if(busy)return
      busy=true
      const reading=await api.screenTime.read(range).catch(()=>({available:false,enabled:false,total:0,apps:[],days:[]}))
      if(active){setResult({range,reading});setTracking(reading.enabled)}
      busy=false
    }
    void read()
    const timer=setInterval(()=>void read(),range==='all'||range==='year'?30000:8000)
    return ()=>{active=false;clearInterval(timer)}
  },[range,preview])
  const reading=preview
    ? { available:true, enabled:true, total:5400, apps:[{name:'Browser',seconds:3300},{name:'Editor',seconds:2100}], days:[] }
    : result?.range===range?result.reading:undefined
  const tracking=enabled??reading?.enabled??false
  const setEnabled=async (value:boolean):Promise<void>=>{
    const changed=await api.screenTime.enable(value).catch(()=>false)
    setError(!changed)
    if(changed)setTracking(value)
  }
  return <div className="screen-time-panel">
    <div className="row gap-xs between wrap">
      {set && !preview ? <select className="input input-sm" aria-label="Screen time range" value={range}
        onChange={event=>set('screenPeriod',screenTimePeriod(event.target.value).value)}>
        {screenTimePeriods.map(item=><option value={item.value} key={item.value}>{item.label}</option>)}
      </select> : <small className="muted">{period.label}</small>}
      {!preview && reading?.available && <Button small kind="ghost" icon={tracking?'pause':'play'}
        title={tracking?'Pause screen time':'Start screen time'} onClick={()=>void setEnabled(!tracking)}>
        {tracking?'Pause':'Start'}
      </Button>}
    </div>
    {!reading?.available ? <div className="w-missing">{reading?'Screen time is unavailable.':'Loading screen time…'}</div> : <>
      <div className="screen-time-total"><strong>{formatUsage(reading.total)}</strong></div>
      {error && <small role="status">Couldn’t change tracking.</small>}
      {!tracking && <small className="muted">Tracking is paused.</small>}
      {config.screenLook!=='total' && reading.apps.slice(0,Math.max(1,Math.min(12,Number(config.screenApps)||8))).map(app=>
        <div className="screen-app" key={app.name}>
          <span className="ellipsis" title={app.name}>{app.name}</span>
          <span>{formatUsage(app.seconds)}</span>
          {config.screenBars!==false && <progress max={reading.total||1} value={app.seconds} aria-label={app.name}/>}
        </div>)}
    </>}
  </div>
}
