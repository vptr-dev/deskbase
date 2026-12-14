export interface AppLoad {
  name: string
  pid: number
  ram: number
  cpu: number | null
  gpu: number | null
  engines?: Record<string,number>
  vram: number | null
}
export interface GraphicsCard {
  name: string
  load: number | null
  used: number | null
  total: number | null
  temperature: number | null
  watts: number | null
  fan: number | null
}
export interface PerformanceReading {
  apps: AppLoad[]
  cards: GraphicsCard[]
  engines: Record<string, number>
  dedicated: number | null
  shared: number | null
}
export const blankPerformance = (): PerformanceReading => ({apps:[],cards:[],engines:{},dedicated:null,shared:null})

export function parseCards(csv: string): GraphicsCard[] {
  const reading = (v: string) => v && Number.isFinite(Number(v)) ? Number(v) : null
  return csv.trim().split(/\r?\n/).flatMap(line => {
    const row = line.split(',').map(s=>s.trim())
    if (row.length !== 7) return []
    const [name,load,used,total,temperature,watts,fan] = row
    return [{name,load:reading(load),used:reading(used),total:reading(total),temperature:reading(temperature),watts:reading(watts),fan:reading(fan)}]
  })
}

export type RankKey = 'cpu'|'ram'|'gpu'|'vram'
export function rankedApps(apps:AppLoad[], metric:RankKey, grouped:boolean, search:string, excluded:string):AppLoad[] {
  const skip = new Set(excluded.toLowerCase().split(',').map(x=>x.trim()).filter(Boolean))
  const query = search.trim().toLowerCase()
  const groups = new Map<string,AppLoad>()
  for (const app of apps) {
    const name=app.name.toLowerCase()
    if (skip.has(name) || !name.includes(query) || app[metric] == null) continue
    const key=grouped ? name : String(app.pid)
    const prior=groups.get(key)
    if (!prior) groups.set(key,{...app,engines:app.engines && {...app.engines}})
    else {
      prior.ram+=app.ram
      // Busy times for two different engines can overlap. Only add times for the
      // same engine, then take the largest total for the group.
      if (app.engines) {
        const engines = prior.engines ??= {}
        for (const [engine,value] of Object.entries(app.engines)) engines[engine]=(engines[engine] ?? 0)+value
        prior.gpu=Math.min(100,Math.max(0,...Object.values(engines)))
      }
      for (const field of ['cpu','vram'] as const) {
        if (app[field] != null) prior[field]=(prior[field] ?? 0)+app[field]
      }
    }
  }
  return Array.from(groups.values()).sort((a,b)=>Number(b[metric])-Number(a[metric]) || a.name.localeCompare(b.name))
}
