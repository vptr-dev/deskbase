import { useState, type PointerEvent } from 'react'

function toHsl(input: string): [number, number, number] {
  const hex = input.length === 4 ? input.slice(1).split('').map(c => c + c).join('') : input.slice(1, 7)
  const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
  const high = Math.max(r, g, b), low = Math.min(r, g, b), range = high - low
  const light = (high + low) / 2
  if (!range) return [0, 0, Math.round(light * 100)]
  const sector = high === r ? (g - b) / range : high === g ? 2 + (b - r) / range : 4 + (r - g) / range
  return [Math.round((sector * 60 + 360) % 360) % 360, Math.round(range / (1 - Math.abs(2 * light - 1)) * 100), Math.round(light * 100)]
}

function toHex(hue: number, saturation: number, lightness: number): string {
  const light = lightness / 100
  const spread = saturation / 100 * Math.min(light, 1 - light)
  return '#' + [0, 8, 4].map(n => {
    const k = (n + hue / 30) % 12
    const channel = light - spread * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return Math.round(channel * 255).toString(16).padStart(2, '0')
  }).join('')
}

export function AccentPicker({ value, onChange }: { value: string; onChange: (value: string) => void }): JSX.Element {
  const [draftHex, setDraftHex] = useState<string | null>(null)
  const windows = value === 'windows'
  const system = getComputedStyle(document.documentElement).getPropertyValue('--windows-accent').trim()
  const hex = windows ? system || '#0a84ff' : value
  const [hue, sat, light] = toHsl(hex)
  const chooseHue = (angle: number): void => onChange(toHex(angle, sat || 82, light > 5 && light < 95 ? light : 50))
  const point = (event: PointerEvent<HTMLDivElement>): void => {
    const box = event.currentTarget.getBoundingClientRect()
    const x = event.clientX - box.left - box.width / 2
    const y = event.clientY - box.top - box.height / 2
    if (Math.hypot(x, y) < 4) return
    chooseHue(Math.round((Math.atan2(x, -y) * 180 / Math.PI + 360) % 360) % 360)
  }
  return <div className="accent-picker">
    <div className="accent-wheel" aria-hidden="true" onPointerDown={event => {
      if (event.button !== 0) return
      try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* Clicks still select a hue. */ }
      point(event)
    }} onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) point(event) }}>
      <span style={{ transform: 'rotate(' + hue + 'deg)' }}><i /></span>
    </div>
    <div className="accent-fields">
      <label>Hue<input type="range" min={0} max={359} value={hue} onChange={event => chooseHue(Number(event.target.value))} /></label>
      <label>Saturation<input type="range" min={0} max={100} value={sat} onChange={event => onChange(toHex(hue, Number(event.target.value), light))} /></label>
      <label>Lightness<input type="range" min={0} max={100} value={light} onChange={event => onChange(toHex(hue, sat, Number(event.target.value)))} /></label>
      <label>Hex<div className="accent-hex"><span aria-hidden style={{ background: hex }} />
        <input className="input input-sm" value={draftHex ?? hex} maxLength={7} spellCheck={false} onChange={event => setDraftHex(event.target.value)} onBlur={() => {
          if (draftHex && /^#?[0-9a-f]{6}$/i.test(draftHex.trim())) onChange('#' + draftHex.trim().replace(/^#/, '').toLowerCase())
          setDraftHex(null)
        }} onKeyDown={event => {
          if (event.key === 'Enter') event.currentTarget.blur()
          if (event.key === 'Escape') setDraftHex(null)
        }} />
      </div></label>
      <button type="button" className={'btn btn-sm windows-accent' + (windows ? ' active' : '')} aria-pressed={windows} onClick={() => onChange('windows')}>
        <span className="windows-accent-swatch" />Windows accent
      </button>
    </div>
  </div>
}
