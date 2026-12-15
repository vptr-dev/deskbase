import { scrollbarVars } from '../../../shared/scrollbar'
import type { Look, Settings } from '../types'
import { DEFAULT_LOOK } from './defaults'

export const blockTextColor = (c?: string): string | undefined => !c ? undefined : c.startsWith('#') ? c : `var(--tc-${c})`

/** A starting point for the whole look. Picking one overwrites these settings; everything stays editable. */
export interface ThemePreset {
  id: string
  name: string
  theme: Settings['theme']
  accent: string
  backdrop: string
  glassStrength: number
  font: Settings['font']
  look: Partial<Look>
  /** colors for the preview swatch */
  swatch: [string, string, string]
}

export const PRESETS: ThemePreset[] = [
  { id: 'glass', name: 'Glass', theme: 'system', accent: '#0a84ff', backdrop: 'sky', glassStrength: 55, font: 'system', look: { radius: 16, blur: 28, shine: 70, shadow: 45, saturation: 160, motion: 'normal', headingWeight: 650 }, swatch: ['#bcdcff', '#e2d6ff', '#0a84ff'] },
  { id: 'clear', name: 'Clear', theme: 'system', accent: '#0a84ff', backdrop: 'mica', glassStrength: 30, font: 'system', look: { radius: 14, blur: 36, shine: 85, shadow: 25, saturation: 180 }, swatch: ['#d9dee7', '#f1f3f7', '#0a84ff'] },
  { id: 'ocean', name: 'Ocean', theme: 'light', accent: '#0a7cff', backdrop: 'ocean', glassStrength: 50, font: 'system', look: { radius: 18, blur: 30, shine: 75, shadow: 50, saturation: 170 }, swatch: ['#9fd8ff', '#7ce7ef', '#0a7cff'] },
  { id: 'sunset', name: 'Sunset', theme: 'light', accent: '#ff6b3d', backdrop: 'sunset', glassStrength: 52, font: 'system', look: { radius: 20, blur: 30, shine: 70, shadow: 45, saturation: 170 }, swatch: ['#ffc6a5', '#ffb3c7', '#ff6b3d'] },
  { id: 'rose', name: 'Rose', theme: 'light', accent: '#e84a8a', backdrop: 'rose', glassStrength: 55, font: 'system', look: { radius: 22, blur: 28, shine: 80, shadow: 40, headingWeight: 600 }, swatch: ['#ffd0e2', '#e9d4ff', '#e84a8a'] },
  { id: 'forest', name: 'Forest', theme: 'dark', accent: '#3ddc84', backdrop: 'forest', glassStrength: 50, font: 'system', look: { radius: 14, blur: 30, shine: 45, shadow: 60 }, swatch: ['#123a2c', '#1d5a44', '#3ddc84'] },
  { id: 'midnight', name: 'Midnight', theme: 'dark', accent: '#7a7cff', backdrop: 'midnight', glassStrength: 55, font: 'system', look: { radius: 16, blur: 32, shine: 40, shadow: 70, saturation: 150 }, swatch: ['#1d2a52', '#34204a', '#7a7cff'] },
  { id: 'aurora', name: 'Aurora', theme: 'dark', accent: '#30d1a0', backdrop: 'aurora', glassStrength: 50, font: 'system', look: { radius: 18, blur: 34, shine: 50, shadow: 60, saturation: 190 }, swatch: ['#0f5248', '#2c2470', '#30d1a0'] },
  { id: 'graphite', name: 'Graphite', theme: 'dark', accent: '#a1a1aa', backdrop: 'graphite', glassStrength: 60, font: 'system', look: { radius: 10, blur: 20, shine: 30, shadow: 55, saturation: 100, headingWeight: 600 }, swatch: ['#26272b', '#3a3b40', '#a1a1aa'] },
  { id: 'paper', name: 'Paper', theme: 'light', accent: '#c2410c', backdrop: 'paper', glassStrength: 90, font: 'serif', look: { surface: 'solid', radius: 8, blur: 0, shine: 20, shadow: 20, saturation: 100, headingWeight: 700, lineHeight: 1.6 }, swatch: ['#f6f1e7', '#ebe3d3', '#c2410c'] },
  { id: 'mono', name: 'Mono', theme: 'light', accent: '#111111', backdrop: 'paper', glassStrength: 95, font: 'mono', look: { surface: 'solid', radius: 4, blur: 0, shine: 0, shadow: 10, saturation: 100, headingWeight: 700, motion: 'subtle' }, swatch: ['#ffffff', '#e5e5e5', '#111111'] },
  { id: 'neon', name: 'Neon', theme: 'dark', accent: '#ff2fd6', backdrop: 'custom', glassStrength: 45, font: 'system', look: { radius: 18, blur: 40, shine: 60, shadow: 80, saturation: 220, motion: 'lively', gradient: { a: '#2b0a3d', b: '#0b1e4f', c: '#ff2fd6', angle: 140 } }, swatch: ['#2b0a3d', '#0b1e4f', '#ff2fd6'] }
]

/** Common Windows fonts offered in the font picker (any installed font name can be typed too). */
export const FONT_CHOICES = [
  'Segoe UI Variable Text', 'Segoe UI', 'Aptos', 'Inter', 'Bahnschrift', 'Calibri', 'Candara', 'Corbel', 'Trebuchet MS', 'Verdana',
  'Georgia', 'Cambria', 'Palatino Linotype', 'Book Antiqua', 'Constantia', 'Sitka Text', 'Cascadia Code', 'Consolas', 'Lucida Console'
]

const MOTION_SPEED: Record<Look['motion'], number> = { off: 0, subtle: 0.65, normal: 1, lively: 1.25 }

function luminance(hex: string): number | null {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(hex || '')
  if (!m) return null
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1]
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** The accent as text or icon color: deepened when it is too pale for a light background, lifted when too dark for a dark one. */
export function accentInk(hex: string, dark: boolean): string {
  const l = luminance(hex)
  if (l === null) return hex
  const mix = (target: string, share: number): string => {
    const raw = hex.replace('#', '')
    const full = raw.length === 3 ? raw.replace(/./g, digit => digit + digit) : raw
    return '#' + [0, 2, 4].map(i => {
      const source = parseInt(full.slice(i, i + 2), 16)
      const end = parseInt(target.slice(i, i + 2), 16)
      return Math.round(source * (1 - share) + end * share).toString(16).padStart(2, '0')
    }).join('')
  }
  if (!dark && l > 0.4) return mix('10213f', (l - 0.4) * 1.1)
  if (dark && l < 0.06) return mix('ffffff', 0.4)
  return hex
}

/** Black or white, whichever reads better on a color. */
export function readableOn(hex: string): string {
  const l = luminance(hex)
  return l !== null && l > 0.179 ? '#000000' : '#ffffff'
}

const quote = (f: string): string => (/^[\w-]+$/.test(f) ? f : `"${f.replace(/"/g, '')}"`)

/** CSS variables and data attributes for a look. Applied to the main document and every widget window. */
export function applyLook(root: HTMLElement, s: Settings, dark: boolean, windowsAccent: string | null = null): void {
  const l: Look = { ...DEFAULT_LOOK, ...(s.look ?? {}) }
  const set = (k: string, v: string): void => { if(root.style.getPropertyValue(k)!==v)root.style.setProperty(k,v) }
  for(const [key,value] of Object.entries(scrollbarVars(l.scrollbar)))set(key,value)
  root.dataset.appSquare = String(!!l.squareUI)
  root.dataset.theme = dark ? 'dark' : 'light'
  root.dataset.density = s.density
  root.dataset.font = s.font
  root.dataset.backdrop = s.backdrop || 'sky'
  root.dataset.motion = s.reduceMotion ? 'off' : l.motion
  root.dataset.controlMotion = String(l.controlMotion)
  root.dataset.drawerMotion = String(l.drawerMotion)
  root.dataset.panelMotion = s.efficientPanels ? 'none' : l.panelMotion
  root.dataset.transition = l.pageTransition
  root.dataset.controls = l.controlStyle ?? 'simple'
  root.classList.toggle('reduce-motion', s.reduceMotion || l.motion === 'off')
  const accent = s.accent === 'windows' ? windowsAccent ?? '#0a84ff' : s.accent
  set('--windows-accent', windowsAccent ?? '#0a84ff')
  set('--accent', accent)
  set('--on-accent', readableOn(accent))
  set('--accent-ink', accentInk(accent, dark))
  set('--on-accent-ink', readableOn(accentInk(accent, dark)))
  set('--fs', s.fontSize + 'px')
  set('--sidebar-w', s.sidebarWidth + 'px')
  set('--glass', String(s.glassStrength / 100))
  set('--radius', l.radius + 'px')
  set('--radius-sm', Math.round(l.radius * 0.62) + 'px')
  set('--radius-panel', Math.round(l.radius + 4) + 'px')
  const surface = l.surface || 'glass'
  const strength = surface === 'clear' ? Math.min(l.blur, 12) : surface === 'glass' ? Math.max(l.blur, 20) : 0
  root.dataset.surface = surface
  set('--solid', surface === 'solid' ? '1' : '0')
  set('--blur-base', l.blur + 'px')
  set('--sat-base', (l.saturation / 100).toFixed(2))
  set('--blur', Math.round(strength) + 'px')
  set('--blur-strong', Math.round(strength * 1.4) + 'px')
  set('--sat', surface === 'glass' ? (l.saturation / 100).toFixed(2) : '1')
  set('--shine', (l.shine / 100).toFixed(2))
  set('--edge', ((l.border ?? 60) / 100).toFixed(2))
  set('--edge-n', ((l.border ?? 60) / 60).toFixed(3))
  set('--border-w', (l.borderWidth ?? 1) + 'px')
  set('--depth', (l.shadow / 100).toFixed(2))
  set('--h-weight', String(l.headingWeight))
  set('--lh', String(l.lineHeight))
  set('--ls', (l.letterSpacing / 100).toFixed(3) + 'em')
  set('--icon-stroke', String(l.iconStroke))
  set('--speed', String(MOTION_SPEED[s.reduceMotion ? 'off' : l.motion] || 0.001))
  if (l.fontFamily) set('--font-custom', `${quote(l.fontFamily)}, `)
  else root.style.removeProperty('--font-custom')
  if (l.headingFamily) set('--font-heading', `${quote(l.headingFamily)}, `)
  else root.style.removeProperty('--font-heading')
  const g = l.gradient
  set('--backdrop-custom', `radial-gradient(1100px 800px at 0% 0%, ${g.a} 0%, transparent 62%), radial-gradient(900px 800px at 100% 100%, ${g.c} 0%, transparent 60%), linear-gradient(${g.angle}deg, ${g.a}, ${g.b} 55%, ${g.c})`)
  if (l.backdropImage) set('--backdrop-image', `url("${l.backdropImage}")`)
  else root.style.removeProperty('--backdrop-image')
  set('--wall-contrast', (l.backdropContrast ?? 100) + '%')
  set('--wall-color', (l.backdropColor ?? 100) + '%')
  set('--backdrop-blur', l.backdropBlur + 'px')
  set('--backdrop-dim', String(l.backdropDim / 100))
  // Text: a tone (or your own color) and softened letter edges.
  const fg = l.textTone === 'custom' ? (dark ? l.textDark : l.textLight) : (TEXT_TONES[l.textTone] ?? TEXT_TONES.auto)[dark ? 1 : 0]
  set('--sidebar-icon', l.sidebarIconColor || fg)
  set('--sidebar-subtitle', l.sidebarSubtitleColor || fg)
  set('--fg', fg)
  set('--fg-2', fg)
  set('--muted', fg)
  set('--faint', fg)
  set('--glass-text', 'linear-gradient(' + fg + ', ' + fg + ')')
  const soft = (l.textSoft ?? 0) / 100 * (dark ? 0.6 : 1)
  if (soft > 0) set('--text-halo', `0 0 ${(0.5 + soft * 1.5).toFixed(2)}px color-mix(in srgb, ${fg} ${Math.round(8 + soft * 32)}%, transparent)`)
  else set('--text-halo', 'none')
}

/** Ready-made text tones: [light, dark]. */
export const TEXT_TONES: Record<string, [string, string]> = {
  auto: ['#2b2d33', '#f2f3f8'],
  soft: ['#4a4d57', '#d4d7e1'],
  ink: ['#0e1014', '#ffffff'],
  warm: ['#3d342a', '#efe5d6'],
  cool: ['#25334a', '#dfe8f6']
}

/** Keeps a <style> element with the user's own CSS in a document. */
export function applyCustomCss(doc: Document, css: string): void {
  let el = doc.getElementById('custom-css') as HTMLStyleElement | null
  if (!css.trim()) { el?.remove(); return }
  if (!el) {
    el = doc.createElement('style')
    el.id = 'custom-css'
    doc.head.appendChild(el)
  }
  if (el.textContent !== css) el.textContent = css
}

/** Look settings worth saving or sharing as a theme file. */
export function exportTheme(s: Settings): string {
  return JSON.stringify({ deskbase: 'theme', version: 1, material:s.material, reduceMotion:s.reduceMotion, theme: s.theme, accent: s.accent, backdrop: s.backdrop, glassStrength: s.glassStrength, font: s.font, fontSize: s.fontSize, density: s.density, look: s.look }, null, 2)
}

export function parseTheme(text: string): Partial<Settings> | null {
  try {
    const t = JSON.parse(text)
    if (!t || (t.deskbase !== 'theme' && t.planner !== 'theme')) return null
    const out: Partial<Settings> = {}
    if(['none','mica','acrylic'].includes(t.material))out.material=t.material
    if(typeof t.reduceMotion==='boolean')out.reduceMotion=t.reduceMotion
    if (['system', 'light', 'dark'].includes(t.theme)) out.theme = t.theme
    if (typeof t.accent === 'string' && (t.accent === 'windows' || /^#[0-9a-f]{3,8}$/i.test(t.accent))) out.accent = t.accent
    if (typeof t.backdrop === 'string') out.backdrop = t.backdrop
    if (typeof t.glassStrength === 'number') out.glassStrength = Math.max(10, Math.min(100, t.glassStrength))
    if (['system', 'serif', 'mono'].includes(t.font)) out.font = t.font
    if (typeof t.fontSize === 'number') out.fontSize = Math.max(12, Math.min(18, t.fontSize))
    if (t.density === 'compact' || t.density === 'comfortable') out.density = t.density
    if (t.look && typeof t.look === 'object') out.look = t.look
    return out
  } catch {
    return null
  }
}
