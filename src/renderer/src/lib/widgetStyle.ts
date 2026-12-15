import { scrollbarVars } from '../../../shared/scrollbar'
import type { CSSProperties } from 'react'
import type { DeskMaterial, Look, Surface, WidgetStyle } from '../types'
import { DEFAULT_LOOK, DEFAULT_WIDGET_STYLE } from './defaults'
import { accentInk, readableOn } from './look'

const quote = (f: string): string => (/^[\w-]+$/.test(f) ? f : `"${f.replace(/"/g, '')}"`)

/** CSS variables for a widget's look (dashboard cards and desktop widgets share them). */
export function widgetVars(st: WidgetStyle): CSSProperties {
  const v: Record<string, string> = {
    ...(st.scrollbar?scrollbarVars(st.scrollbar):{}),
    '--w-radius': st.radius + 'px',
    '--w-pad': st.padding + 'px',
    '--w-border': String(st.border / 100),
    '--w-bw': st.borderWidth + 'px',
    '--w-alpha': String(st.opacity / 100),
    '--w-zoom': String(st.scale / 100)
  }
  if (st.texture && st.texture !== 'none') {
    v['--texture-strength'] = (st.textureStrength ?? 8) + '%'
    v['--texture-size'] = (st.textureSize ?? 14) + 'px'
  }
  if (st.accentEdge && st.accentEdge !== 'none') v['--stripe-width'] = (st.accentWidth ?? 3) + 'px'
  if (st.lighting && st.lighting !== 'none') v['--light-strength'] = (st.lightStrength ?? 18) + '%'
  if (st.shadow) {
    v['--desk-depth'] = (st.shadowKind==='outer' ? '0 ' : 'inset 0 ') + (st.shadowOffset ?? 3) + 'px ' + (st.shadowSpread ?? 12) + 'px rgb(0 0 0 / ' + (st.shadowDepth ?? 25) + '%)'
  }
  if (st.titleSize) v['--panel-heading-size']=st.titleSize+'px'
  if (st.titleWeight) v['--panel-heading-weight']=String(st.titleWeight)
  if (st.contentWeight) v['--panel-copy-weight']=String(st.contentWeight)
  if (st.lineSpacing) v['--panel-leading']=String(st.lineSpacing/100)
  if (st.sheen!=null) v['--panel-sheen']=String(st.sheen/100)
  if (st.tint) v['--w-tint'] = st.tint
  if (st.borderColor) v['--w-bc'] = st.borderColor
  if (st.accent) {
    const dark = st.theme === 'dark' || (st.theme === 'auto' && document.documentElement.dataset.theme === 'dark')
    v['--accent'] = st.accent
    v['--on-accent'] = readableOn(st.accent)
    v['--accent-ink'] = accentInk(st.accent, dark)
  }
  if (st.text) {
    v['--fg'] = st.text
    v['--fg-2'] = `color-mix(in srgb, ${st.text} 86%, transparent)`
    v['--muted'] = `color-mix(in srgb, ${st.text} 62%, transparent)`
    v['--faint'] = `color-mix(in srgb, ${st.text} 32%, transparent)`
    v['--glass-text'] = `linear-gradient(180deg, ${st.text} 35%, color-mix(in srgb, ${st.text} 70%, transparent) 100%)`
  }
  if (st.font) { v['--font'] = `${quote(st.font)}, var(--font-base)`; v['--font-display'] = `${quote(st.font)}, var(--font-display-base)` }
  return v as CSSProperties
}

const SURFACE_MATERIAL: Record<Surface, DeskMaterial> = { clear: 'blur', glass: 'acrylic', solid: 'tint' }

/** The material that 'auto' stands for: the app's surface, or the desktop panels' own one when it is set. */
export function surfaceMaterial(look: Partial<Look> | undefined, panel: boolean): DeskMaterial {
  const l = { ...DEFAULT_LOOK, ...(look ?? {}) }
  const s = panel && l.panelSurface !== 'same' ? l.panelSurface : l.surface
  return SURFACE_MATERIAL[s] ?? 'glass'
}

/** A widget's whole style: defaults, then the shared style, then its own. 'auto' resolves to `auto` (pass 'auto' to keep it, as style editors do). */
export function fullStyle(base: Partial<WidgetStyle> | undefined, own: Partial<WidgetStyle> | undefined, auto: DeskMaterial = 'glass'): WidgetStyle {
  const st = { ...DEFAULT_WIDGET_STYLE, ...(base ?? {}), ...(own ?? {}) }
  if (st.material === 'auto' && auto !== 'auto') st.material = auto
  return st
}

function desktopFinish(st: WidgetStyle): string {
  return [
    st.texture && st.texture !== 'none' && 'dw-texture-' + st.texture,
    st.accentEdge && st.accentEdge !== 'none' && 'dw-stripe-' + st.accentEdge,
    st.lighting && st.lighting !== 'none' && 'dw-light-' + st.lighting
  ].filter(Boolean).join(' ')
}

/** Class names for a widget's look. */
export const widgetClass = (st: WidgetStyle): string => `mat-${st.material} ${desktopFinish(st)} ${st.titleDivider?'panel-divider':''} ${st.titleSize?'panel-heading-sized':''} ${st.titleWeight?'panel-heading-weighted':''} ${st.shadow ? (st.shadowKind==='outer' ? 'w-shadow w-drop' : 'w-shadow') : ''} ${st.align === 'center' ? 'w-center' : ''} ${st.header ? '' : 'w-nohead'} w-title-${st.titleStyle}${st.cornerShape === 'squircle' ? ' panel-squircle' : ''}`
