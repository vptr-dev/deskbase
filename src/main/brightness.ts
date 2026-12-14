import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'
import { brightnessMethod, brightnessRequest, type BrightnessReading, type HardwareBrightnessMethod, type MonitorBrightness } from '../shared/brightness'
import { brightnessScript } from './brightness-script'
import { clearSoftwareBrightness, readSoftwareBrightness, setSoftwareBrightness } from './software-brightness'

let worker: ChildProcessWithoutNullStreams | undefined
let idle: ReturnType<typeof setTimeout> | undefined
let serial: Promise<unknown> = Promise.resolve()
const cache = new Map<HardwareBrightnessMethod,{ monitors: MonitorBrightness[]; time: number }>()
let softwareSerial: Promise<unknown> = Promise.resolve()

export function stopBrightness(): void {
  clearTimeout(idle)
  worker?.kill()
  worker = undefined
}

function run(method: HardwareBrightnessMethod, ids: string[] = [], percent = -1): Promise<BrightnessReading> {
  if (process.platform !== 'win32') return Promise.resolve({ monitors: [], error: 'Brightness control requires Windows.' })
  clearTimeout(idle)
  if (!worker) {
    worker = spawn('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(brightnessScript, 'utf16le').toString('base64')
    ], { windowsHide: true })
    worker.on('error', ignoreWorkerError)
    worker.stdin.on('error', ignoreWorkerError)
    worker.stderr.resume()
    const started = worker
    started.once('exit', () => { if (worker === started) worker = undefined })
  }
  const proc = worker
  return new Promise(resolve => {
    const lines = createInterface({ input: proc.stdout })
    let done = false
    const failure = (): void => {
      if (done) return
      if (worker === proc) stopBrightness()
      finish({ monitors: [], error: 'Windows brightness did not respond.' })
    }
    const timeout = setTimeout(failure, 24_000)
    const finish = (reading: BrightnessReading): void => {
      if (done) return
      done = true
      clearTimeout(timeout)
      lines.close()
      proc.removeListener('exit', failure)
      if (worker === proc) idle = setTimeout(stopBrightness, 45_000)
      resolve(reading)
    }
    proc.once('exit', failure)
    lines.once('line', raw => {
      try {
        const reading = JSON.parse(raw) as BrightnessReading
        if (Array.isArray(reading.monitors)) { finish(reading); return }
      } catch { /* invalid response */ }
      failure()
    })
    proc.stdin.write(JSON.stringify({ ids, percent, method }) + '\n', error => { if (error) failure() })
  })
}

function ignoreWorkerError(): void { /* the write callback or request deadline handles recovery */ }

function queued(task: () => Promise<BrightnessReading>): Promise<BrightnessReading> {
  const next = serial.then(task, task)
  serial = next
  return next
}

export function readBrightness(force = false, value?: unknown): Promise<BrightnessReading> {
  const method = brightnessMethod(value)
  if (method==='software') return Promise.resolve(readSoftwareBrightness())
  return queued(async () => {
    const entry = cache.get(method)
    if (entry && !force && Date.now() - entry.time < 4000) return { monitors: entry.monitors }
    const reading = await run(method)
    if (!reading.error) cache.set(method,{ monitors:reading.monitors,time:Date.now() })
    return reading
  })
}

export function setBrightness(ids: unknown, percent: unknown, value?: unknown): Promise<BrightnessReading> {
  const method = brightnessMethod(value)
  const request = brightnessRequest(ids, percent, method)
  if (!request) return Promise.resolve({ monitors: [], error: 'Choose a monitor and a valid brightness level.' })
  if (method==='software') return queueSoftware(()=>setSoftwareBrightness(request.ids,request.percent))
  return queued(async () => {
    const reading = await run(method,request.ids,request.percent)
    const resulting = reading.monitors.filter(monitor => monitor.percent !== null)
    const previous = cache.get(method)
    if (resulting.length) {
      // Hardware methods can address the same monitor. Refresh other methods on next read.
      cache.clear()
      if (previous) {
        const updated = new Map(resulting.map(monitor => [monitor.id, monitor]))
        cache.set(method,{ time:previous.time,monitors:previous.monitors.map(monitor=>updated.get(monitor.id) ?? monitor) })
      }
    }
    if (reading.error) return reading
    return {
      monitors: resulting,
      error: resulting.length < request.ids.length ? (method==='windows' ? 'Windows brightness could not adjust every selected display.' : 'Could not adjust every selected display. Check the connection and the monitor’s DDC/CI setting.') : undefined
    }
  })
}

function queueSoftware(task: () => BrightnessReading | Promise<BrightnessReading>): Promise<BrightnessReading> {
  const next = softwareSerial.then(task,task)
  softwareSerial = next
  return next
}

export const resetSoftwareBrightness = (): Promise<BrightnessReading> => queueSoftware(clearSoftwareBrightness)
