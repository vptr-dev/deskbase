import { useEffect } from 'react'
import { create } from 'zustand'
import type { MonitorBrightness } from '../../../shared/brightness'
import { api } from './api'

interface BrightnessModel {
  monitors: MonitorBrightness[]
  pending: Record<string, { percent: number; request: number }>
  loaded: boolean
  error?: string
}

const useBrightness = create<BrightnessModel>(() => ({ monitors: [], pending: {}, loaded: false }))
let refresh: Promise<void> | undefined
let nextRequest = 0
let timer: ReturnType<typeof setTimeout> | undefined
const queued = new Map<string, { percent: number; request: number }>()

export function refreshBrightness(force = false): Promise<void> {
  return refresh ??= api.brightness.read(force).then(reading => {
    useBrightness.setState(state => ({ loaded: true, monitors: reading.error ? state.monitors : reading.monitors, error: reading.error }))
  }).catch(() => {
    useBrightness.setState({ loaded: true, error: 'Could not read the connected displays.' })
  }).finally(() => { refresh = undefined })
}

export function useBrightnessMonitors(enabled = true): BrightnessModel {
  useEffect(() => {
    if (!enabled) return
    void refreshBrightness()
    const interval = setInterval(() => {
      if (!Object.keys(useBrightness.getState().pending).length) void refreshBrightness()
    }, 15_000)
    return () => clearInterval(interval)
  }, [enabled])
  return useBrightness()
}

export function changeBrightness(ids: string[], percent: number): void {
  const request = ++nextRequest
  const update = { percent, request }
  useBrightness.setState(state => ({ error: undefined, pending: { ...state.pending, ...Object.fromEntries(ids.map(id => [id, update])) } }))
  for (const id of ids) queued.set(id, update)
  clearTimeout(timer)
  timer = setTimeout(() => {
    const batches = new Map<number, Map<string, number>>()
    for (const [id, update] of queued) {
      const batch = batches.get(update.percent) ?? new Map()
      batch.set(id, update.request)
      batches.set(update.percent, batch)
    }
    queued.clear()
    for (const [value, batch] of batches) void applyBrightness(value, batch)
  }, 170)
}

async function applyBrightness(value: number, batch: Map<string, number>): Promise<void> {
  const reading = await api.brightness.set([...batch.keys()], value).catch(() => ({ monitors: [], error: 'Could not change the brightness.' }))
  const updates = new Map(reading.monitors.map(monitor => [monitor.id, monitor]))
  useBrightness.setState(state => {
    const pending = { ...state.pending }
    for (const [id, request] of batch) if (pending[id]?.request === request) delete pending[id]
    return { pending, monitors: state.monitors.map(monitor => updates.get(monitor.id) ?? monitor), error: reading.error ?? state.error }
  })
}
