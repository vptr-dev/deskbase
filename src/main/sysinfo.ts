import { net } from 'electron'
import { execFile } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'

/** Live numbers for the System panel: CPU, memory and disk use in percent. */
export interface SysStats { cpu: number; ram: number; ramUsed: number; ramTotal: number; disk: number; diskFree: number; diskTotal: number; uptime: number; cpuModel?:string; logicalCores?:number; architecture?:string; diskRoot?:string }

const startupCpus=os.cpus()
const cpuModel=startupCpus[0]?.model?.trim()
const logicalCores=startupCpus.length

let lastCpu: { idle: number; total: number } | null = null
function cpuTimes(): { idle: number; total: number } {
  let idle = 0
  let total = 0
  for (const c of os.cpus()) {
    const t = c.times
    idle += t.idle
    total += t.user + t.nice + t.sys + t.idle + t.irq
  }
  return { idle, total }
}

// Panels can request different disks at the same instant. Reuse one CPU interval.
let lastReading = 0
let cpuPercent = 0
function cpuUsage(): number {
  const stamp = Date.now()
  if (lastCpu && stamp - lastReading < 500) return cpuPercent
  const now = cpuTimes()
  if (lastCpu) {
    const di = now.idle - lastCpu.idle
    const dt = now.total - lastCpu.total
    if (dt > 0) cpuPercent = Math.max(0, Math.min(100, Math.round((1 - di / dt) * 100)))
  }
  lastCpu = now
  lastReading = stamp
  return cpuPercent
}

export async function sysStats(drive?: string): Promise<SysStats> {
  const cpu = cpuUsage()
  const total = os.totalmem()
  const free = os.freemem()
  let disk = 0
  let diskFree = 0
  let diskTotal = 0
  const diskRoot = drive && /^[a-z]:?\\?$/i.test(drive) ? drive.slice(0, 1).toUpperCase() + ':\\' : path.parse(os.homedir()).root
  try {
    const s = await fs.promises.statfs(diskRoot)
    diskTotal = s.blocks * s.bsize
    diskFree = s.bavail * s.bsize
    disk = diskTotal ? Math.round((1 - diskFree / diskTotal) * 100) : 0
  } catch { /* no disk info */ }
  return { cpu, ram: Math.round((1 - free / total) * 100), ramUsed: total - free, ramTotal: total, disk, diskFree, diskTotal, uptime: os.uptime(),cpuModel,logicalCores,architecture:os.arch(),diskRoot }
}

// ---------- network speed ----------
export interface NetStats { supported: boolean; down: number; up: number; rx: number; tx: number; ip: string; online: boolean }

let lastNet: { rx: number; tx: number; at: number } | null = null

/** Bytes received and sent since start-up, across all network adapters. */
function netBytes(): Promise<{ rx: number; tx: number } | null> {
  if (process.platform === 'linux') {
    return fs.promises.readFile('/proc/net/dev', 'utf8').then((t) => {
      let rx = 0
      let tx = 0
      for (const line of t.split('\n').slice(2)) {
        const [name, rest] = line.split(':')
        if (!rest || name.trim() === 'lo') continue
        const f = rest.trim().split(/\s+/).map(Number)
        rx += f[0] || 0
        tx += f[8] || 0
      }
      return { rx, tx }
    }).catch(() => null)
  }
  if (process.platform !== 'win32') return Promise.resolve(null)
  // "netstat -e": the first row with two numbers is bytes received and sent (in any language).
  return new Promise((resolve) => {
    execFile('netstat', ['-e'], { windowsHide: true, timeout: 4000 }, (err, out) => {
      if (err) { resolve(null); return }
      const row = String(out).split(/\r?\n/).map((l) => /^\s*\D[^\d]*?\s+(\d+)\s+(\d+)\s*$/.exec(l)).find(Boolean)
      resolve(row ? { rx: Number(row[1]), tx: Number(row[2]) } : null)
    })
  })
}

let recentNet: { at:number; value:NetStats } | undefined
let pendingNet: Promise<NetStats> | undefined

export function netStats(): Promise<NetStats> {
  if(pendingNet)return pendingNet
  if(recentNet && Date.now()-recentNet.at<1200)return Promise.resolve(recentNet.value)
  pendingNet=readNetStats().then(value=>{recentNet={at:Date.now(),value};return value}).finally(()=>{pendingNet=undefined})
  return pendingNet
}

async function readNetStats(): Promise<NetStats> {
  const b = await netBytes()
  const ifs = Object.values(os.networkInterfaces()).flat().filter((x): x is os.NetworkInterfaceInfo => Boolean(x && !x.internal))
  const ip = ifs.find((x) => x.family === 'IPv4')?.address ?? ''
  if (!b) return { supported: false, down: 0, up: 0, rx: 0, tx: 0, ip, online: ifs.length > 0 }
  const at = Date.now()
  let down = 0
  let up = 0
  if (lastNet && at > lastNet.at) {
    const s = (at - lastNet.at) / 1000
    down = Math.max(0, (b.rx - lastNet.rx) / s)
    up = Math.max(0, (b.tx - lastNet.tx) / s)
  }
  lastNet = { ...b, at }
  return { supported: true, down, up, rx: b.rx, tx: b.tx, ip, online: ifs.length > 0 }
}

// ---------- weather (Open-Meteo, no account or key) ----------
export interface Place { name: string; region: string; country: string; lat: number; lon: number }

async function getJson(url: string): Promise<any> {
  const r = await net.fetch(url, { headers: { 'User-Agent': 'Deskbase' } })
  if (!r.ok) throw new Error('HTTP ' + r.status)
  return r.json()
}

export async function findPlace(query: string): Promise<Place[]> {
  const q = query.trim().slice(0, 80)
  if (!q) return []
  const j = await getJson(`https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&format=json&name=${encodeURIComponent(q)}`)
  return (j.results ?? []).map((p: any) => ({ name: String(p.name), region: String(p.admin1 ?? ''), country: String(p.country ?? ''), lat: Number(p.latitude), lon: Number(p.longitude) }))
}

export async function weather(lat: number, lon: number, fahrenheit: boolean): Promise<unknown> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error('bad location')
  const unit = fahrenheit ? '&temperature_unit=fahrenheit&wind_speed_unit=mph' : ''
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&timezone=auto&forecast_days=7${unit}` +
    '&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,relative_humidity_2m' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max' +
    '&hourly=temperature_2m,weather_code,precipitation_probability,is_day&forecast_hours=24'
  return getJson(url)
}
