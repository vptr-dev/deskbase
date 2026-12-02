import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'
import { brightnessRequest, type BrightnessReading, type MonitorBrightness } from '../shared/brightness'
import { brightnessScript } from './brightness-script'

let worker: ChildProcessWithoutNullStreams | undefined
let idle: ReturnType<typeof setTimeout> | undefined
let serial: Promise<unknown> = Promise.resolve()
let cache: { monitors: MonitorBrightness[]; time: number } | undefined

export function stopBrightness(): void {
  clearTimeout(idle)
  worker?.kill()
  worker = undefined
}

function run(ids: string[] = [], percent = -1): Promise<BrightnessReading> {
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
    proc.stdin.write(JSON.stringify({ ids, percent }) + '\n', error => { if (error) failure() })
  })
}

function ignoreWorkerError(): void { /* the write callback or request deadline handles recovery */ }

function queued(task: () => Promise<BrightnessReading>): Promise<BrightnessReading> {
  const next = serial.then(task, task)
  serial = next
  return next
}

export function readBrightness(force = false): Promise<BrightnessReading> {
  return queued(async () => {
    if (cache && !force && Date.now() - cache.time < 4000) return { monitors: cache.monitors }
    const reading = await run()
    if (!reading.error) cache = { monitors: reading.monitors, time: Date.now() }
    return reading
  })
}

export function setBrightness(ids: unknown, percent: unknown): Promise<BrightnessReading> {
  const request = brightnessRequest(ids, percent)
  if (!request) return Promise.resolve({ monitors: [], error: 'Choose a monitor and a valid brightness level.' })
  return queued(async () => {
    const reading = await run(request.ids, request.percent)
    const resulting = reading.monitors.filter(monitor => monitor.percent !== null)
    if (cache) {
      const updated = new Map(resulting.map(monitor => [monitor.id, monitor]))
      cache = { time: cache.time, monitors: cache.monitors.map(monitor => updated.get(monitor.id) ?? monitor) }
    }
    if (reading.error) return reading
    return {
      monitors: resulting,
      error: resulting.length < request.ids.length ? 'Some selected displays could not be adjusted. Check their connection and DDC/CI setting.' : undefined
    }
  })
}
