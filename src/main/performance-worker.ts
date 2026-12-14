import { parentPort } from 'node:worker_threads'
import { cpus } from 'node:os'
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { blankPerformance, parseCards, type GraphicsCard, type PerformanceReading } from '../shared/performance'

// This short-lived worker owns the counters. Only numeric readings and process names leave it.
const ffi = require('koffi')
const pdh = ffi.load('pdh.dll')
const open = pdh.func('uint32_t __stdcall PdhOpenQueryW(void *, uintptr_t, _Out_ void **)')
const add = pdh.func('uint32_t __stdcall PdhAddEnglishCounterW(void *, const char16_t *, uintptr_t, _Out_ void **)')
const collect = pdh.func('uint32_t __stdcall PdhCollectQueryData(void *)')
const read = pdh.func('uint32_t __stdcall PdhGetFormattedCounterArrayW(void *, uint32_t, _Inout_ uint32_t *, _Out_ uint32_t *, void *)')
const close = pdh.func('uint32_t __stdcall PdhCloseQuery(void *)')
const item = ffi.struct({ name:'str16', value:ffi.struct({ status:'uint32_t', number:'double' }) })
const cores = Math.max(1,cpus().length)
const mib = 1024*1024
const handles = new Map<string,unknown>()
const query = [null]
if (open(null,0,query)) throw Error('Performance counters unavailable')
for (const [key,path] of Object.entries({
  pid:'Process(*)\\ID Process', cpu:'Process(*)\\% Processor Time', ram:'Process(*)\\Working Set - Private',
  gpu:'GPU Engine(*)\\Utilization Percentage', vram:'GPU Process Memory(*)\\Dedicated Usage',
  dedicated:'GPU Adapter Memory(*)\\Dedicated Usage', shared:'GPU Adapter Memory(*)\\Shared Usage'
})) {
  const handle=[null]
  if (!add(query[0],'\\'+path,0,handle)) handles.set(key,handle[0])
}

function values(key:string):Map<string,number> {
  const result = new Map<string,number>()
  const h=handles.get(key)
  if (!h) return result
  const bytes=[0], count=[0]
  // PDH_FMT_DOUBLE | PDH_FMT_NOCAP100 lets a process use multiple cores.
  read(h,0x8200,bytes,count,null)
  if (!bytes[0] || bytes[0]>32*1024*1024) return result
  const buffer=Buffer.alloc(bytes[0])
  if (read(h,0x8200,bytes,count,buffer) || !count[0] || count[0]*ffi.sizeof(item)>buffer.length) return result
  // PDH repeats the instance name for sibling processes. The counters in this
  // query use the same instance order. Count invalid samples too to keep PID,
  // memory and CPU aligned while a new process waits for its second sample.
  const instances = new Map<string,number>()
  for (const row of ffi.decode(buffer,item,count[0])) {
    const index=instances.get(row.name) ?? 0
    instances.set(row.name,index+1)
    const id=index ? row.name+'#'+index : row.name
    if (row.value.status<=1 && Number.isFinite(row.value.number)) result.set(id,Math.max(0,row.value.number))
  }
  return result
}

let cards:GraphicsCard[]=[]
let nextRead=0
async function nvidia():Promise<GraphicsCard[]> {
  if (Date.now()<nextRead) return cards
  const exe=join(process.env.SystemRoot || 'C:\\Windows','System32','nvidia-smi.exe')
  cards=await new Promise(resolve=>execFile(exe,[
    '--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu,power.draw,fan.speed',
    '--format=csv,noheader,nounits'
  ],{windowsHide:true,timeout:3000,encoding:'utf8'},(error,stdout)=>resolve(error ? [] : parseCards(stdout))))
  nextRead=Date.now()+(cards.length ? 4500 : 60000)
  return cards
}
const sum = (rows:Map<string,number>) => rows.size ? [...rows.values()].reduce((a,b)=>a+b,0)/mib : null
async function sample(includeCards:boolean):Promise<PerformanceReading> {
  const data=blankPerformance()
  if (collect(query[0])) return data
  const gpu=values('gpu'),vram=values('vram')
  const load = new Map<number,Record<string,number>>(), memory = new Map<number,number>()
  const engines=new Map<string,number>()
  for (const [id,value] of gpu) {
    const match=/^pid_(\d+)_(.+_eng_\d+)_engtype_(.+)$/i.exec(id)
    if (!match) continue
    const pid=Number(match[1])
    const engine=match[2]+'|'+match[3]
    if (value>0) {
      const active=load.get(pid) ?? {}
      active[engine]=(active[engine] ?? 0)+value
      load.set(pid,active)
    }
    engines.set(engine,(engines.get(engine) ?? 0)+value)
  }
  for (const [key,value] of engines) {
    const name=key.split('|')[1]
    data.engines[name]=Math.min(100,Math.max(data.engines[name] ?? 0,value))
  }
  for (const [key,value] of vram) {
    const pid=Number(key.split('_')[1])
    memory.set(pid,(memory.get(pid) ?? 0)+value/mib)
  }
  data.dedicated=sum(values('dedicated'))
  data.shared=sum(values('shared'))
  const cpu=values('cpu'),ram=values('ram')
  for (const [key,pid] of values('pid')) {
    if (!pid || key==='_Total' || !ram.has(key)) continue
    data.apps.push({pid,name:key.replace(/#\d+$/,''),ram:ram.get(key)!/mib,
      cpu:cpu.has(key) ? Math.min(100,cpu.get(key)!/cores) : null,
      gpu:gpu.size ? Math.min(100,Math.max(0,...Object.values(load.get(pid) ?? {}))) : null,engines:load.get(pid),
      vram:vram.size ? memory.get(pid) ?? 0 : null})
  }
  if (includeCards) data.cards=await nvidia()
  return data
}
parentPort?.on('message',async (request:'gpu'|'apps'|'close')=>{
  if (request==='close') { close(query[0]); parentPort?.close(); return }
  parentPort?.postMessage(await sample(request==='gpu'))
})
