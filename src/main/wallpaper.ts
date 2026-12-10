// What is behind the panels, so Blur and Frosted panels can blur it themselves inside their rounded
// shape. Windows 11 draws its own blur over a window's whole rectangle, which left square corners.
// The desktop window (wallpaper, live wallpapers, desktop overlays) is drawn into a bitmap with
// PrintWindow; the panels are not part of it, so nothing has to be hidden and screenshots still
// show them.
import { nativeImage, screen } from 'electron'

export interface Backdrop { stamp: string; displays: { id: number; url: string }[] }

interface Gdi {
  windows: () => bigint[]
  rect: (h: bigint) => { x: number; y: number; w: number; h: number }
  capture: (h: bigint, w: number, hgt: number) => Promise<boolean>
  sample: (crop: Crop) => Sample | null
  releaseLargeCapture: () => void
  release: () => void
}

type Crop = { x: number; y: number; width: number; height: number }
type Sample = { width: number; height: number; bytes: Buffer }
type Bitmap = { dc: bigint; bmp: bigint; original: bigint; bits: unknown; w: number; h: number }

let gdi: Gdi | null | undefined

function load(): Gdi | null {
  if (gdi !== undefined) return gdi
  gdi = null
  if (process.platform !== 'win32') return null
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const koffi = require('koffi')
    const user32 = koffi.load('user32.dll')
    const g32 = koffi.load('gdi32.dll')
    koffi.struct('BdRect', { l: 'int', t: 'int', r: 'int', b: 'int' })
    koffi.struct('BdBih', {
      biSize: 'uint32', biWidth: 'int32', biHeight: 'int32', biPlanes: 'uint16', biBitCount: 'uint16', biCompression: 'uint32',
      biSizeImage: 'uint32', biXPelsPerMeter: 'int32', biYPelsPerMeter: 'int32', biClrUsed: 'uint32', biClrImportant: 'uint32'
    })
    const findWindow = user32.func('intptr_t __stdcall FindWindowW(str16 cls, str16 title)')
    const findChild = user32.func('intptr_t __stdcall FindWindowExW(intptr_t parent, intptr_t after, str16 cls, str16 title)')
    const getRect = user32.func('bool __stdcall GetWindowRect(intptr_t h, _Out_ BdRect *r)')
    const printWindow = user32.func('bool __stdcall PrintWindow(intptr_t h, intptr_t dc, uint32_t flags)')
    const createDC = g32.func('intptr_t __stdcall CreateCompatibleDC(intptr_t dc)')
    const createDib = g32.func('intptr_t __stdcall CreateDIBSection(intptr_t dc, BdBih *info, uint32_t usage, _Out_ void **bits, intptr_t section, uint32_t offset)')
    const select = g32.func('intptr_t __stdcall SelectObject(intptr_t dc, intptr_t obj)')
    const del = g32.func('bool __stdcall DeleteObject(intptr_t obj)')
    const delDC = g32.func('bool __stdcall DeleteDC(intptr_t dc)')
    const stretch = g32.func('bool __stdcall StretchBlt(intptr_t dest, int dx, int dy, int dw, int dh, intptr_t src, int sx, int sy, int sw, int sh, uint32_t op)')
    // Retain small capture surfaces. Larger desktops only need the full bitmap while sampling.
    let dib: Bitmap | null = null
    let thumbnail: Bitmap | null = null
    const release = (bitmap: Bitmap | null): void => {
      if (!bitmap) return
      select(bitmap.dc, bitmap.original)
      del(bitmap.bmp)
      delDC(bitmap.dc)
    }
    const bitmap = (w: number, hgt: number): Bitmap | null => {
      const dc = createDC(0)
      if (!dc) return null
      const out = [null]
      // Negative height: rows top to bottom; 32 bits per pixel, BGRA.
      const bmp = createDib(dc, { biSize: 40, biWidth: w, biHeight: -hgt, biPlanes: 1, biBitCount: 32, biCompression: 0, biSizeImage: 0, biXPelsPerMeter: 0, biYPelsPerMeter: 0, biClrUsed: 0, biClrImportant: 0 }, 0, out, 0, 0)
      if (!bmp || !out[0]) { if (bmp) del(bmp); delDC(dc); return null }
      return { dc, bmp, original: select(dc, bmp), bits: out[0], w, h: hgt }
    }
    gdi = {
      releaseLargeCapture: () => {
        if (dib && dib.w * dib.h * 4 > 4 * 1024 * 1024) { release(dib); dib = null }
      },
      release: () => { release(dib); release(thumbnail); dib = thumbnail = null },
      windows: () => {
        const manager = findWindow('Progman', null)
        const child = manager ? findChild(manager, 0, 'WorkerW', null) : 0
        let behind: bigint | 0 = 0
        let worker = findChild(0, 0, 'WorkerW', null)
        for (let i = 0; worker && i < 32; i++) {
          if (findChild(worker, 0, 'SHELLDLL_DefView', null)) {
            behind = findChild(0, worker, 'WorkerW', null)
            break
          }
          worker = findChild(0, worker, 'WorkerW', null)
        }
        return [...new Set<bigint>([child, behind, manager].filter(Boolean))]
      },
      rect: (h) => { const r: any = {}; getRect(h, r); return { x: r.l, y: r.t, w: r.r - r.l, h: r.b - r.t } },
      capture: async (h, w, hgt) => {
        if (!dib || dib.w !== w || dib.h !== hgt) {
          release(dib)
          dib = bitmap(w, hgt)
        }
        if (!dib) return false
        // 2 = PW_RENDERFULLCONTENT: includes content drawn with DirectX (live wallpapers).
        const frame = dib
        return new Promise<boolean>(resolve => printWindow.async(h, frame.dc, 2,
          (error: Error | null, result: boolean) => resolve(!error && result)))
      },
      sample: crop => {
        if (!dib) return null
        const factor = Math.min(0.25, 480 / Math.max(crop.width, crop.height))
        const width = Math.max(1, Math.round(crop.width * factor))
        const height = Math.max(1, Math.round(crop.height * factor))
        if (!thumbnail || thumbnail.w !== width || thumbnail.h !== height) {
          release(thumbnail)
          thumbnail = bitmap(width, height)
        }
        // SRCCOPY scales into a thumbnail without allocating a full-size JavaScript image.
        if (!thumbnail || !stretch(thumbnail.dc, 0, 0, width, height, dib.dc, crop.x, crop.y, crop.width, crop.height, 0x00cc0020)) return null
        const pixels: Uint8Array = koffi.decode(thumbnail.bits, koffi.array('uint8', width * height * 4, 'Typed'))
        const bytes = Buffer.from(pixels.buffer, pixels.byteOffset, pixels.byteLength)
        for (let i = 3; i < bytes.length; i += 4) bytes[i] = 255
        return { width, height, bytes }
      }
    }
  } catch {
    gdi = null
  }
  return gdi
}

let last: Backdrop | null = null
let busy = false
const blankSince = new Map<number, number>()
const samples = new Map<number, Sample>()
let idle: ReturnType<typeof setTimeout> | undefined
let stopping = false
let drained: (()=>void) | undefined

export function stopBackdrop(): Promise<void> | undefined {
  stopping = true
  clearTimeout(idle)
  if (busy) return new Promise(resolve=>{drained=resolve})
  gdi?.release()
}

function releaseWhenIdle(): void {
  clearTimeout(idle)
  idle = setTimeout(() => {
    if (busy) { releaseWhenIdle(); return }
    gdi?.release()
    last = null
    samples.clear()
    blankSince.clear()
  }, 8000)
  idle.unref()
}

function blankFrame({ bytes, width, height }: Sample): boolean {
  let black = true
  let white = true
  for (let y = 0; y < height; y += Math.max(1, Math.floor(height / 32))) {
    for (let x = 0; x < width; x += Math.max(1, Math.floor(width / 48))) {
      const i = (y * width + x) * 4
      black &&= bytes[i] <= 3 && bytes[i + 1] <= 3 && bytes[i + 2] <= 3
      white &&= bytes[i] >= 252 && bytes[i + 1] >= 252 && bytes[i + 2] >= 252
      if (!black && !white) return false
    }
  }
  return black || white
}

/** A small picture of what is behind each screen's panels; `same` when nothing new was taken. */
export async function backdrop(stamp?: string): Promise<Backdrop | { same: true } | null> {
  if (stopping) return null
  const g = load()
  if (!g) return null
  releaseWhenIdle()
  if (busy) return last && last.stamp !== stamp ? last : { same: true }
  busy = true
  try {
    const screens = screen.getAllDisplays()
    const needed = new Set(screens.map(display => display.id))
    for (const id of samples.keys()) if (!needed.has(id)) { samples.delete(id); blankSince.delete(id) }
    const displays: Backdrop['displays'] = []
    const windows = g.windows()
    const now = Date.now()
    for (const [index, handle] of windows.entries()) {
      const r = g.rect(handle)
      if (!Number.isSafeInteger(r.w) || !Number.isSafeInteger(r.h) || r.w <= 0 || r.h <= 0 || r.w * r.h > 67_108_864) continue
      const captured = await g.capture(handle,r.w,r.h)
      if (stopping) return null
      if (!captured) continue
      for (const display of screens) {
        if (!needed.has(display.id)) continue
        const p = screen.dipToScreenRect(null, display.bounds)
        const crop = { x: p.x - r.x, y: p.y - r.y, width: p.width, height: p.height }
        if (crop.x < 0 || crop.y < 0 || crop.x + crop.width > r.w || crop.y + crop.height > r.h) continue
        const small = g.sample(crop)
        if (!small) continue
        if (blankFrame(small)) {
          const since = blankSince.get(display.id) ?? now
          blankSince.set(display.id, since)
          if (index < windows.length - 1 || now - since < 9000) continue
        } else blankSince.delete(display.id)
        const old = samples.get(display.id)
        const previous = last?.displays.find(item => item.id === display.id)
        if (old && previous && old.width === small.width && old.height === small.height && old.bytes.equals(small.bytes)) {
          displays.push(previous)
        } else {
          const image = nativeImage.createFromBitmap(small.bytes, { width: small.width, height: small.height })
          displays.push({ id: display.id, url: 'data:image/jpeg;base64,' + image.toJPEG(75).toString('base64') })
          samples.set(display.id, small)
        }
        needed.delete(display.id)
      }
      if (!needed.size) break
    }
    for (const previous of last?.displays ?? []) {
      if (needed.has(previous.id)) displays.push(previous)
    }
    displays.sort((a, b) => a.id - b.id)
    if (!displays.length) return { same: true }
    if (last && last.displays.length === displays.length && displays.every((d, i) => last!.displays[i].id === d.id && last!.displays[i].url === d.url)) {
      return stamp === last.stamp ? { same: true } : last
    }
    last = { stamp: String(Date.now()), displays }
    return last
  } catch {
    return null
  } finally {
    if (stopping) g.release()
    else g.releaseLargeCapture()
    busy = false
    drained?.()
    drained = undefined
  }
}
