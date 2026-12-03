import { createContext, useEffect, useRef } from 'react'
import { Icon } from './Icon'

export const LayoutViewContext = createContext(false)

type Props = {
  scope: 'Page' | 'Desktop'
  editing: boolean
  onChange: (editing: boolean) => void
  compact?: boolean
  wheelSwitch?: boolean
}

/** A mode changes layout controls. The existing content stays interactive. */
export function ModeSwitch({ scope, editing, onChange, compact, wheelSwitch = false }: Props): JSX.Element {
  const control = useRef<HTMLSelectElement>(null)
  const current = useRef({ editing, onChange })
  current.current = { editing, onChange }
  useEffect(() => {
    const select = control.current
    if (!select || !wheelSwitch) return
    let distance = 0
    let last = 0
    const scroll = (event: WheelEvent): void => {
      if (event.ctrlKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
      event.preventDefault()
      const now = Date.now()
      if (now - last > 250 || Math.sign(distance) !== Math.sign(event.deltaY)) distance = 0
      last = now
      distance += event.deltaY * (event.deltaMode ? 24 : 1)
      if (Math.abs(distance) < 24) return
      const next = distance > 0
      distance = 0
      if (next !== current.current.editing) current.current.onChange(next)
    }
    select.addEventListener('wheel', scroll, { passive: false })
    return () => select.removeEventListener('wheel', scroll)
  }, [wheelSwitch])
  const mode = editing ? 'edit' : 'view'
  return <label className="mode-switch no-drag" data-mode={mode} data-compact={compact || undefined}>
    <Icon name={editing ? 'edit' : 'eye'} size={15} />
    {!compact && <span>{editing ? 'Edit' : 'View'}</span>}
    <Icon name="down" size={12} />
    <select ref={control} aria-label={scope + ' mode'} title={scope + ' mode'} value={mode}
      onChange={event => onChange(event.target.value === 'edit')}>
      <option value="view">View</option>
      <option value="edit">Edit</option>
    </select>
  </label>
}
