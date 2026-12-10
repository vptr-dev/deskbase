import { useEffect } from 'react'
import { create } from 'zustand'
import { brightnessMethods, type BrightnessMethod, type MonitorBrightness } from '../../../shared/brightness'
import { api } from './api'

interface BrightnessModel {
  monitors: MonitorBrightness[]
  pending: Record<string, { percent: number; request: number }>
  loaded: boolean
  error?: string
}

type Request = { percent: number; request: number }
function createMethod() {
  return {
    store:create<BrightnessModel>(()=>({monitors:[],pending:{},loaded:false})),
    refresh:undefined as Promise<void> | undefined,
    timer:undefined as ReturnType<typeof setTimeout> | undefined,
    interval:undefined as ReturnType<typeof setInterval> | undefined,
    queued:new Map<string,Request>(), subscribers:0, nextRequest:0
  }
}
const methods = Object.fromEntries(brightnessMethods.map(method=>[method,createMethod()])) as Record<BrightnessMethod,ReturnType<typeof createMethod>>

export function refreshBrightness(method: BrightnessMethod, force = false): Promise<void> {
  const runtime = methods[method]
  return runtime.refresh ??= api.brightness.read(force,method).then(reading => {
    runtime.store.setState(state => ({ loaded: true, monitors: reading.error ? state.monitors : reading.monitors, error: reading.error }))
  }).catch(() => {
    runtime.store.setState({ loaded: true, error: 'Could not read the connected displays.' })
  }).finally(() => { runtime.refresh = undefined })
}

export function useBrightnessMonitors(method: BrightnessMethod, enabled = true): BrightnessModel {
  const runtime = methods[method]
  const useBrightness = runtime.store
  useEffect(() => {
    if (!enabled) return
    if (runtime.subscribers++===0) {
      void refreshBrightness(method)
      runtime.interval = setInterval(() => {
        if (!Object.keys(useBrightness.getState().pending).length) void refreshBrightness(method)
      },15_000)
    }
    return () => { if (--runtime.subscribers===0) clearInterval(runtime.interval) }
  }, [enabled,method,runtime,useBrightness])
  return useBrightness()
}

export function changeBrightness(method: BrightnessMethod, ids: string[], percent: number): void {
  const runtime = methods[method]
  const request = ++runtime.nextRequest
  const update = { percent, request }
  runtime.store.setState(state => ({ error: undefined, pending: { ...state.pending, ...Object.fromEntries(ids.map(id => [id, update])) } }))
  for (const id of ids) runtime.queued.set(id, update)
  clearTimeout(runtime.timer)
  runtime.timer = setTimeout(() => {
    const batches = new Map<number, Map<string, number>>()
    for (const [id, update] of runtime.queued) {
      const batch = batches.get(update.percent) ?? new Map()
      batch.set(id, update.request)
      batches.set(update.percent, batch)
    }
    runtime.queued.clear()
    for (const [value, batch] of batches) void applyBrightness(method,value,batch)
  }, method==='software' ? 45 : 170)
}

async function applyBrightness(method: BrightnessMethod, value: number, batch: Map<string, number>): Promise<void> {
  const reading = await api.brightness.set([...batch.keys()],value,method).catch(() => ({ monitors: [], error: 'Could not change the brightness.' }))
  const updates = new Map(reading.monitors.map(monitor => [monitor.id, monitor]))
  methods[method].store.setState(state => {
    const pending = { ...state.pending }
    for (const [id, request] of batch) if (pending[id]?.request === request) delete pending[id]
    return { pending, monitors: state.monitors.map(monitor => updates.get(monitor.id) ?? monitor), error: reading.error ?? state.error }
  })
}

export async function clearDimming(): Promise<void> {
  const runtime = methods.software
  clearTimeout(runtime.timer)
  runtime.queued.clear()
  runtime.store.setState({ pending:{}, error:undefined })
  const reading = await api.brightness.resetSoftware().catch(()=>({monitors:[],error:'Could not clear software dimming.'}))
  runtime.store.setState(state=>({loaded:true,monitors:reading.error ? state.monitors : reading.monitors,error:reading.error}))
}
