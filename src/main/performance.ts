/// <reference types="electron-vite/node" />
import createWorker from './performance-worker?nodeWorker'
import { blankPerformance, type PerformanceReading } from '../shared/performance'

let worker: ReturnType<typeof createWorker> | undefined
let idle: ReturnType<typeof setTimeout> | undefined
let pending: Promise<PerformanceReading> | undefined
let latest: PerformanceReading | undefined
let lastRead = 0
let gpuUntil = 0

// Share one sample across app tabs and native desktop windows. Drop all process
// data and close the query after the last active panel stops requesting readings.
export async function performanceReading(gpu: boolean): Promise<PerformanceReading> {
  if (process.platform !== 'win32') return blankPerformance()
  const now = Date.now()
  if (gpu) gpuUntil = now + 12500
  clearTimeout(idle)
  idle = setTimeout(() => {
    worker?.postMessage('close')
    worker = undefined
    latest = undefined
    gpuUntil = 0
  }, 14000)
  if (pending) return pending
  if (latest && now-lastRead<950 && (!gpu || latest.cards.length)) return latest
  pending = new Promise<PerformanceReading>(resolve => {
    const w = worker ??= createWorker({})
    const fail = ():void => {
      if (worker === w) worker = undefined
      finish(blankPerformance())
      void w.terminate()
    }
    const finish = (reading:PerformanceReading):void => {
      clearTimeout(timer)
      w.off('error',fail)
      w.off('exit',fail)
      w.off('message',finish)
      lastRead = Date.now()
      latest = reading
      resolve(reading)
    }
    const timer = setTimeout(fail,8000)
    w.once('error',fail)
    w.once('exit',fail)
    w.once('message',finish)
    w.postMessage(now<gpuUntil?'gpu':'apps')
  }).catch(()=>blankPerformance()).finally(()=>{ pending=undefined })
  return pending
}
