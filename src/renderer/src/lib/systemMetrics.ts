export const systemSources = {
  cpu: { label:'Processor', readings:['cpu'] },
  ram: { label:'Memory', readings:['ram','memory-free'] },
  disk: { label:'Storage', readings:['disk','disk-free','disk-secondary'] },
  network: { label:'Network', readings:['network','upload'] },
  gpu: { label:'Graphics', readings:['gpu','gpu-memory','gpu-shared','gpu-dedicated','gpu-temperature','gpu-power','gpu-fan'] },
  battery: { label:'Power', readings:['battery'] },
  wifi: { label:'Wi-Fi', readings:['wifi'] }
} as const

export type MetricSource = keyof typeof systemSources
export type MetricId = (typeof systemSources)[MetricSource]['readings'][number]
export type MetricPanel = MetricSource | 'system' | 'app-usage'
export const metricNames: Record<MetricId,string> = {
  cpu:'CPU', ram:'Memory', 'memory-free':'Available memory', disk:'Storage', 'disk-free':'Free storage',
  'disk-secondary':'Second drive', network:'Download', upload:'Upload', gpu:'GPU', 'gpu-memory':'VRAM',
  'gpu-shared':'Shared GPU memory', 'gpu-dedicated':'Dedicated GPU memory', 'gpu-temperature':'GPU temperature', 'gpu-power':'GPU power', 'gpu-fan':'GPU fan', battery:'Battery', wifi:'Wi-Fi'
}
const colors: Record<MetricId,string> = {
  cpu:'#5898df', ram:'#a57de0', 'memory-free':'#9d9de8', disk:'#d7905d', 'disk-free':'#dbb160',
  'disk-secondary':'#e4a695', network:'#54bca2', upload:'#77a9d4', gpu:'#d576a9', 'gpu-memory':'#bf87d4',
  'gpu-shared':'#997ac4', 'gpu-dedicated':'#d79ac6', 'gpu-temperature':'#e88a71', 'gpu-power':'#b9b960', 'gpu-fan':'#60b9b9', battery:'#83bd70', wifi:'#6ea7ed'
}
export const metricViews = [
  { value:'graph', label:'Graph' }, { value:'text', label:'Text' }, { value:'bars', label:'Bars' },
  { value:'gauge', label:'Dial' }, { value:'matrix', label:'Tiles' }, { value:'disk', label:'Disk' },
  { value:'ridge', label:'Equalizer' }, { value:'column', label:'Column' }, { value:'capsule', label:'Capsule' },
  { value:'segment-ring', label:'Segment ring' }
] as const
export type MetricView = (typeof metricViews)[number]['value']
export interface MetricOption {
  id:MetricId
  label?:string
  color?:string
  view?:MetricView
  detail?:boolean
  ceiling?:number
  warning?:number
}
type Config = Record<string,any>
export const isMetricPanel = (type:string):type is MetricPanel =>
  type==='system'||type==='app-usage'||Object.hasOwn(systemSources,type)
export const usesCombinedMetrics = (type:MetricPanel,cfg:Config):boolean =>
  ['cpu','ram','disk'].includes(type)||metricViews.some(view=>view.value===cfg.metricView)
export const defaultMetricColor = (id:MetricId):string => colors[id]
export const metricView = (value:unknown):MetricView => metricViews.find(item=>item.value===value)?.value ?? 'graph'
export const usesCustomCeiling = (id:MetricId):boolean => ['network','upload','wifi','gpu-power','gpu-temperature'].includes(id)
export const rangeChoices = [15,30,60,120] as const

function option(id:MetricId,raw:Partial<MetricOption>):MetricOption {
  const positive=(value:unknown,max:number):number|undefined=>
    typeof value==='number'&&Number.isFinite(value)&&value>0 ? Math.min(value,max) : undefined
  return {id,label:typeof raw.label==='string'?raw.label.slice(0,45)||undefined:undefined,
    color:typeof raw.color==='string'&&/^#[0-9a-f]{6}$/i.test(raw.color)?raw.color:undefined,
    view:metricViews.find(item=>item.value===raw.view)?.value,
    detail:typeof raw.detail==='boolean'?raw.detail:undefined,
    ceiling:usesCustomCeiling(id)?positive(raw.ceiling,100_000):undefined,
    warning:positive(raw.warning,100)}
}

export function normalizeSystemConfig(type:string,cfg:Config):Config {
  if(isMetricPanel(type)&&Array.isArray(cfg.systemReadings))cfg.systemReadings=metricOptions(cfg,type)
  return cfg
}

export function metricOptions(cfg:Config,primary:MetricPanel):MetricOption[] {
  const seen=new Set<MetricId>()
  if(Array.isArray(cfg.systemReadings))return cfg.systemReadings.flatMap((raw:MetricOption)=>{
    if(!raw||!Object.hasOwn(metricNames,raw.id)||seen.has(raw.id))return []
    seen.add(raw.id)
    return [option(raw.id,raw)]
  })
  const ids:MetricId[]=primary==='system'
    ? [...(cfg.cpu!==false?['cpu' as const]:[]),...(cfg.ram!==false?['ram' as const]:[]),
      ...(cfg.disk!==false?['disk' as const]:[]),...(cfg.net!==false?['network' as const,'upload' as const]:[])]
    : primary==='app-usage'?['cpu','ram','gpu']: [primary]
  if(primary==='network'&&cfg.netDirection==='up')ids[0]='upload'
  else if(primary==='network'&&(cfg.netDirection==='both'||cfg.netDirection!=='down'&&cfg.metricUpload!==false))ids.push('upload')
  if(Array.isArray(cfg.extraMetrics))for(const id of cfg.extraMetrics){
    if(typeof id==='string'&&Object.hasOwn(metricNames,id)&&!ids.includes(id as MetricId))ids.push(id as MetricId)
  }
  return ids.map(id=>option(id,{color:cfg.metricColors?.[id==='upload'?'network':id],label:id==='disk'?cfg.diskLabel:undefined}))
}
