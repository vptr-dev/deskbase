import { createContext, type ReactNode, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Glyph, Icon } from './Icon'
import { readableOn } from '../lib/look'
import { ICON_GROUPS } from '../lib/icon-data'

/** The document UI renders into. Desktop widget windows provide their own. */
export const DocContext = createContext<Document>(document)
export const useDoc = (): Document => useContext(DocContext)
const parentPopover = createContext<readonly symbol[]>([])
const popoverOwners = new WeakMap<Element,readonly symbol[]>()

export function Button({ children, onClick, kind = 'default', icon, title, disabled, small, className = '', type = 'button', expanded }: {
  children?: ReactNode; onClick?: (e: React.MouseEvent) => void; kind?: 'default' | 'primary' | 'ghost' | 'danger'; icon?: string; title?: string; disabled?: boolean; small?: boolean; className?: string; type?: 'button' | 'submit'; expanded?: boolean
}): JSX.Element {
  return (
    <button type={type} className={`btn btn-${kind} ${small ? 'btn-sm' : ''} ${!children ? 'btn-icon' : ''} ${className}`} onClick={onClick} title={title} aria-label={title} aria-expanded={expanded} disabled={disabled}>
      {icon && <Icon name={icon} size={small ? 14 : 16} />}
      {children}
    </button>
  )
}

/** Floating popover anchored to an element or a point. Closes on outside click / Esc. */
export function Popover({ anchor, onClose, children, align = 'start', width, className, style, theme, stayBelow = false, stablePoint = false, side, dismissOnBlur = true }: {
  anchor: Element | { x: number; y: number } | null; onClose: (reason:'outside'|'escape') => void; children: ReactNode; align?: 'start' | 'end'; width?: number; className?: string; style?: React.CSSProperties; theme?: string; stayBelow?: boolean; stablePoint?: boolean; side?: 'right' | 'left'; dismissOnBlur?: boolean
}): JSX.Element | null {
  const ref = useRef<HTMLDivElement>(null)
  const parents=useContext(parentPopover)
  const identity=useRef(Symbol())
  const owners=useMemo(()=>[...parents,identity.current],[parents])
  const close=useRef(onClose)
  close.current=onClose
  const doc = useDoc()
  const view = doc.defaultView ?? window
  const [pos, setPos] = useState<{ left: number; top: number; origin: string; maxHeight?: number }>({ left: -9999, top: -9999, origin: 'top left' })
  useLayoutEffect(() => {
    if (!anchor || !ref.current) return
    const element = ref.current
    const place = (): void => {
      const r = 'getBoundingClientRect' in anchor ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y }
      const menuWidth = element.offsetWidth
      const menuHeight = Math.min(element.scrollHeight, view.innerHeight - 16)
      if (side) {
        const right = r.right + 6
        const left = r.left - menuWidth - 6
        const canRight = right + menuWidth <= view.innerWidth - 8
        const canLeft = left >= 8
        if (canRight || canLeft) {
          const useRight = side === 'right' ? canRight : !canLeft
          const maxHeight = Math.max(24, view.innerHeight - 16)
          const top = Math.max(8, Math.min(r.top, view.innerHeight - Math.min(menuHeight, maxHeight) - 8))
          setPos({ left: useRight ? right : left, top, maxHeight, origin: useRight ? 'top left' : 'top right' })
          return
        }
      }
      let left = align === 'end' ? r.right - menuWidth : r.left
      let top = r.bottom + 6
      let below = true
      const spaceBelow = view.innerHeight - top - 8
      const spaceAbove = r.top - 14
      if (!stayBelow && menuHeight > spaceBelow && spaceAbove > spaceBelow) {
        top = Math.max(8, r.top - Math.min(menuHeight, spaceAbove) - 6)
        below = false
      }
      left = Math.max(8, Math.min(left, view.innerWidth - menuWidth - 8))
      top = Math.max(8, stayBelow ? top : Math.min(top, view.innerHeight - menuHeight - 8))
      setPos({ left, top, maxHeight: Math.max(24, Math.min(view.innerHeight * 0.7, view.innerHeight - top - 8)), origin: `${below ? 'top' : 'bottom'} ${align === 'end' ? 'right' : 'left'}` })
    }
    place()
    const resize = new ResizeObserver(place)
    if (!stablePoint) resize.observe(element)
    view.addEventListener('resize', place)
    if (!stablePoint) doc.addEventListener('scroll', place, true)
    return () => {
      resize.disconnect()
      view.removeEventListener('resize', place)
      doc.removeEventListener('scroll', place, true)
    }
  }, [anchor, align, view, doc, stayBelow, stablePoint, side])
  useEffect(() => {
    if (!anchor || !ref.current) return
    const element=ref.current
    popoverOwners.set(element,owners)
    const down = (event: PointerEvent): void => {
      const path=event.composedPath()
      if (path.includes(element) || ('contains' in anchor && path.includes(anchor)) ||
        path.some(node=>popoverOwners.get(node as Element)?.includes(identity.current))) return
      close.current('outside')
    }
    const key = (event: KeyboardEvent): void => {
      if (event.key!=='Escape' || event.defaultPrevented) return
      const menus=doc.querySelectorAll('.popover')
      if (menus[menus.length-1]!==element) return
      event.preventDefault()
      event.stopPropagation()
      close.current('escape')
    }
    const blur=():void=>close.current('outside')
    doc.addEventListener('pointerdown', down, true)
    doc.addEventListener('keydown', key, true)
    if (dismissOnBlur) view.addEventListener('blur',blur)
    return () => {
      popoverOwners.delete(element)
      doc.removeEventListener('pointerdown',down,true)
      doc.removeEventListener('keydown',key,true)
      view.removeEventListener('blur',blur)
    }
  }, [doc, view, anchor, owners, dismissOnBlur])
  if (!anchor) return null
  return createPortal(
    <div ref={ref} className={["popover glass", className].filter(Boolean).join(" ")} data-theme={theme} style={{ ...style, left: pos.left, top: pos.top, width, maxHeight: stayBelow || stablePoint || side ? pos.maxHeight : style?.maxHeight, transformOrigin: pos.origin }} onMouseDown={(e) => e.stopPropagation()}>
      <parentPopover.Provider value={owners}>{children}</parentPopover.Provider>
    </div>,
    doc.body
  )
}

export interface MenuItem { label: string; icon?: string; onClick?: () => void; danger?: boolean; hint?: string; heading?: boolean; divider?: boolean; checked?: boolean; disabled?: boolean }

/** Clear a hover target when a drag ends anywhere in this window. */
export function useDropHighlight<T extends string>(): [T | null, React.Dispatch<React.SetStateAction<T | null>>] {
  const [target, setTarget] = useState<T | null>(null)
  const doc = useDoc()
  useEffect(() => {
    const clear = (): void => setTarget(null)
    doc.addEventListener('dragend', clear, true)
    doc.addEventListener('drop', clear, true)
    doc.defaultView?.addEventListener('blur', clear)
    return () => {
      doc.removeEventListener('dragend', clear, true)
      doc.removeEventListener('drop', clear, true)
      doc.defaultView?.removeEventListener('blur', clear)
    }
  }, [doc])
  return [target, setTarget]
}

export function Menu({ items, onClose, autoFocus = false }: { items: MenuItem[]; onClose: () => void; autoFocus?: boolean }): JSX.Element {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (autoFocus) root.current?.querySelector<HTMLButtonElement>('button:not([aria-disabled="true"])')?.focus({ preventScroll: true })
  }, [autoFocus, items.length])
  const search=useRef({prefix:'',at:0})
  return (
    <div ref={root} className="menu" role="menu" onKeyDown={e=>{
      if(e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing)return
      const rows=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button'))
      if(!rows.length)return
      const selected=rows.indexOf(e.target as HTMLButtonElement)
      const last=rows.length-1
      if(e.key==='ArrowDown' || e.key==='ArrowUp' || e.key==='Home' || e.key==='End'){
        e.preventDefault()
        const index=e.key==='Home'?0:e.key==='End'?last:(selected+(e.key==='ArrowDown'?1:last)+rows.length)%rows.length
        rows[index].focus()
      }else if(e.key.length===1 && e.key.trim()){
        const now=Date.now()
        const prefix=(now-search.current.at<750?search.current.prefix:'')+e.key.toLowerCase()
        search.current={prefix,at:now}
        const match=rows.find(row=>row.querySelector('.menu-label')?.textContent?.trim().toLowerCase().startsWith(prefix))
        if(match){e.preventDefault();match.focus()}
      }
    }}>
      {items.map((it, i) =>
        it.divider ? <div key={i} className="menu-divider" /> : it.heading ? <div key={i} className="menu-section-heading" aria-hidden="true">{it.label}</div> : (
          <button key={i} role={it.checked===undefined?"menuitem":"menuitemcheckbox"} aria-checked={it.checked} className={`menu-item ${it.danger ? 'danger' : ''}`} aria-disabled={it.disabled || undefined} title={it.disabled ? it.hint || "Unavailable here" : undefined} onClick={() => { if(it.disabled)return; onClose(); it.onClick?.() }}>
            <span className="menu-icon">{it.checked !== undefined ? (it.checked ? <Icon name="check" size={14} /> : null) : it.icon ? <Icon name={it.icon} size={15} /> : null}</span>
            <span className="menu-label">{it.label}</span>
            {it.disabled ? <small className="menu-unavailable">{it.hint || "Unavailable here"}</small> : it.hint && <span className="menu-hint">{it.hint}</span>}
          </button>
        )
      )}
    </div>
  )
}

export function SourceSelect({label, value, options, onChange, placeholder = 'Choose a source'}: {
  label: string; value: string; options: {value:string;label:string;detail?:string;group?:string}[]; onChange: (value:string)=>void; placeholder?:string
}): JSX.Element {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null)
  const [query, setQuery] = useState('')
  const body = useRef<HTMLDivElement>(null)
  const chosen = options.find(option => option.value === value)
  const supportsSearch = options.length > 7
  const matches = options.filter(option => [option.label,option.detail,option.group].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const groups = [...new Set(matches.map(option => option.group))]
  useEffect(() => {
    if (anchor) body.current?.querySelector<HTMLElement>(supportsSearch ? 'input' : '[role^="menuitem"]')?.focus({ preventScroll: true })
  }, [anchor, supportsSearch])
  const hide = (restore: boolean):void => {
    if (restore) anchor?.focus({ preventScroll: true })
    setAnchor(null)
  }
  return <>
    <button type="button" className="source-select input input-sm" aria-label={label} aria-haspopup="menu" aria-expanded={!!anchor}
      onClick={event => { if (anchor) hide(false); else { setQuery(''); setAnchor(event.currentTarget) } }}>
      <span className="ellipsis">{chosen?.label || placeholder}</span><Icon name="down" size={13}/>
    </button>
    {anchor && <Popover anchor={anchor} onClose={reason => hide(reason === 'escape')} width={Math.max(205, anchor.offsetWidth)} className="source-popover">
      <div ref={body} className="source-options">
        {supportsSearch && <input className="input input-sm" type="search" placeholder="Find a source" aria-label={'Find ' + label.toLowerCase()} value={query}
          onChange={event => setQuery(event.target.value)} onKeyDown={event => {
            if (event.key === 'ArrowDown') { event.preventDefault(); body.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus() }
          }}/>}
        <Menu onClose={() => hide(true)} items={groups.flatMap(group => [
          ...(group ? [{label:group,heading:true}] : []),
          ...matches.filter(option=>option.group===group).map(option=>({
            label:option.label,hint:option.detail,checked:option.value===value,onClick:()=>onChange(option.value)
          }))
        ])}/>
        {!matches.length && <div className="small muted pad">No matching sources</div>}
      </div>
    </Popover>}
  </>
}

/** Button that opens a menu. */
export function MenuButton({ items, icon = 'more', title = 'More', label, small = true, align = 'end', popoverClass, side }: { items: MenuItem[]; icon?: string; title?: string; label?: ReactNode; small?: boolean; align?: 'start' | 'end'; popoverClass?: string; side?: 'right' | 'left' }): JSX.Element {
  const [el, setEl] = useState<HTMLElement | null>(null)
  return (
    <>
      <Button kind="ghost" small={small} icon={icon} title={title} expanded={!!el} onClick={(e) => setEl(el ? null : e.currentTarget as HTMLElement)}>{label}</Button>
      {el && <Popover anchor={el} align={align} side={side} className={popoverClass} onClose={reason => {setEl(null);if(reason==="escape")el.focus({preventScroll:true})}}><Menu items={items} onClose={() => {setEl(null);el.focus({preventScroll:true})}} /></Popover>}
    </>
  )
}

const modalLocks = new WeakMap<HTMLElement, { count: number; wasInert: boolean }>()

export function Modal({ onClose, children, width = 560, className = '', title, label }: { onClose: () => void; children: ReactNode; width?: number; className?: string; title?: string; label?: string }): JSX.Element {
  const doc = useDoc()
  const dialog = useRef<HTMLDivElement>(null)
  const opener = useRef(doc.activeElement as HTMLElement | null)
  useLayoutEffect(() => {
    const root = doc.getElementById('root')
    if (root) {
      const lock = modalLocks.get(root) ?? { count: 0, wasInert: root.inert }
      lock.count++
      modalLocks.set(root, lock)
      root.inert = true
    }
    if (!dialog.current?.contains(doc.activeElement)) dialog.current?.focus({ preventScroll: true })
    return () => {
      const lock = root && modalLocks.get(root)
      if (root && lock && --lock.count === 0) {
        root.inert = lock.wasInert
        modalLocks.delete(root)
      }
      opener.current?.focus({ preventScroll: true })
    }
  }, [doc])
  useEffect(() => {
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape' && !e.defaultPrevented && Array.from(doc.querySelectorAll('[aria-modal="true"]')).at(-1) === dialog.current) {
        e.preventDefault()
        onClose()
      } }
    doc.addEventListener('keydown', key)
    return () => doc.removeEventListener('keydown', key)
  }, [onClose, doc])
  return createPortal(
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div ref={dialog} className={`modal glass-strong ${className}`} style={{ width }} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label={title ?? label} aria-modal="true" tabIndex={-1}>
        {title && <header className="dialog-titlebar">
          <h2>{title}</h2>
          <button className="icon-btn" aria-label={`Close ${title.toLowerCase()}`} title="Close (Esc)" onClick={onClose}><Icon name="x" size={17} /></button>
        </header>}
        {children}
      </div>
    </div>,
    doc.body
  )
}

/** Inline two-step confirm (the app never uses window.confirm). */
export function ConfirmButton({ onConfirm, label = 'Delete', confirmLabel = 'Confirm', icon = 'trash', small = true }: { onConfirm: () => void; label?: string; confirmLabel?: string; icon?: string; small?: boolean }): JSX.Element {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 3000)
    return () => clearTimeout(t)
  }, [armed])
  return (
    <Button kind={armed ? 'danger' : 'ghost'} small={small} icon={icon} onClick={() => (armed ? onConfirm() : setArmed(true))}>
      {armed ? confirmLabel : label}
    </Button>
  )
}

export function Progress({ value, color, height = 6, className = '' }: { value: number; color?: string; height?: number; className?: string }): JSX.Element {
  return (
    <div className={`progress ${className}`} style={{ height }}>
      <div className="progress-fill" style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, background: color }} />
    </div>
  )
}

export function Ring({ value, size = 44, stroke = 5, color, children }: { value: number; size?: number; stroke?: number; color?: string; children?: ReactNode }): JSX.Element {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color ?? 'var(--accent)'} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(1, value)))} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: 'stroke-dashoffset .4s ease' }} />
      </svg>
      <div className="ring-label">{children}</div>
    </div>
  )
}

const useControlLayoutEffect = typeof document === 'undefined' || !document.createElement ? useEffect : useLayoutEffect

export function Segmented<T extends string | number>({ value, options, onChange, small, className = '' }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; small?: boolean; className?: string }): JSX.Element {
  const group = useRef<HTMLDivElement>(null)
  const from = useRef<DOMRect | null>(null)
  const selected = Math.max(0, options.findIndex(o => o.value === value))
  useControlLayoutEffect(() => {
    const start = from.current
    from.current = null
    if (!start) return
    const button = group.current?.querySelector<HTMLButtonElement>('button.active')
    if (!button) return
    const end = button.getBoundingClientRect()
    if (!end.width || !start.width || Math.abs(end.top - start.top) > 3) return
    const x = (start.left - end.left) * button.offsetWidth / end.width
    const css = getComputedStyle(button)
    button.animate([{ transform: `translateX(${x}px) scaleX(${start.width / end.width})` }, { transform: 'none' }],
      { pseudoElement: '::before', duration: parseFloat(css.getPropertyValue('--dur')) * 1000, easing: css.getPropertyValue('--ease').trim() })
  }, [value])
  function choose(next: T): void {
    const root = group.current
    if (root && next !== value && !root.closest('.reduce-motion, [data-control-motion="false"], [data-panel-quiet="true"]')
        && !root.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      from.current = root.querySelector('.active')?.getBoundingClientRect() ?? null
    }
    onChange(next)
  }
  return (
    <div ref={group} className={`segmented ${small ? 'segmented-sm' : ''} ${className}`} role="tablist"
      onKeyDown={e => {
        if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
        const n = options.length
        const index = ['ArrowRight','ArrowDown'].includes(e.key) ? (selected + 1) % n
          : ['ArrowLeft','ArrowUp'].includes(e.key) ? (selected + n - 1) % n
          : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1
        if (!options[index]) return
        e.preventDefault()
        e.stopPropagation()
        e.currentTarget.querySelectorAll('button')[index]?.focus()
        choose(options[index].value)
      }}>
      {options.map((o, i) => (
        <button type="button" key={String(o.value)} role="tab" tabIndex={i === selected ? 0 : -1} aria-selected={o.value === value} className={o.value === value ? 'active' : ''} onClick={() => choose(o.value)}>{o.label}</button>
      ))}
    </div>
  )
}

export function Toggle({ checked, onChange, id }: { checked: boolean; onChange: (v: boolean) => void; id?: string }): JSX.Element {
  return (
    <button type="button" id={id} role="switch" aria-checked={checked} className={`toggle ${checked ? 'on' : ''}`} onClick={() => onChange(!checked)}>
      <span className="toggle-knob" />
    </button>
  )
}

export function Checkbox({ checked, onChange, color, size = 18, round }: { checked: boolean; onChange: (v: boolean) => void; color?: string; size?: number; round?: boolean }): JSX.Element {
  return (
    <button role="checkbox" aria-checked={checked} className={`check ${color ? 'tinted' : ''} ${checked ? 'on' : ''} ${round ? 'round' : ''}`} style={{ width: size, height: size, ['--c' as string]: color, ['--check-ink' as string]: color?.startsWith('#') ? readableOn(color) : undefined }} onClick={(e) => { e.stopPropagation(); onChange(!checked) }}>
      {checked && <Icon name="check" size={size - 6} stroke={3} />}
    </button>
  )
}

export const ICON_COLORS = ['', '#0a84ff', '#5e5ce6', '#bf5af2', '#ff375f', '#ff453a', '#ff9f0a', '#e5b000', '#30d158', '#00c7be', '#40c8e0', '#8e8e93']

/** Searchable grid of line icons. */
export function IconPicker({ onPick, onRemove, color, onColor }: { onPick: (name: string) => void; onRemove?: () => void; color?: string; onColor?: (c: string) => void }): JSX.Element {
  const groups = Object.keys(ICON_GROUPS)
  const [tab, setTab] = useState(groups[0])
  const [q, setQ] = useState('')
  const all = useMemo(() => [...new Set(Object.values(ICON_GROUPS).flat())], [])
  const shown = q.trim() ? all.filter((n) => n.includes(q.trim().toLowerCase().replace(/\s+/g, '-'))) : ICON_GROUPS[tab]
  return (
    <div className="icon-picker">
      <div className="icon-picker-top">
        <input className="input input-sm grow" autoFocus placeholder="Search icons" value={q} onChange={(e) => setQ(e.target.value)} />
        {onRemove && <Button small kind="ghost" onClick={onRemove}>Remove</Button>}
      </div>
      {!q.trim() && (
        <div className="icon-tabs">
          {groups.map((k) => <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{k}</button>)}
        </div>
      )}
      <div className="icon-grid">
        {shown.map((n) => <button key={n} title={n.replace(/-/g, ' ')} onClick={() => onPick(n)} style={color ? { color } : undefined}><Icon name={n} size={18} /></button>)}
        {shown.length === 0 && <div className="muted small pad">No icons match.</div>}
      </div>
      {onColor && (
        <div className="icon-colors">
          {ICON_COLORS.map((c) => (
            <button key={c || 'auto'} className={`color-dot ${(color ?? '') === c ? 'active' : ''} ${c ? '' : 'auto'}`} style={c ? { background: c } : undefined} title={c ? c : 'Default color'} onClick={() => onColor(c)} />
          ))}
        </div>
      )}
    </div>
  )
}

export function IconPickerButton({ value, onChange, size = 'md', placeholder = 'file-text', color, onColor, background, onBackground }: {
  value: string; onChange: (v: string) => void; size?: 'sm' | 'md' | 'lg'; placeholder?: string
  color?: string; onColor?: (c: string) => void
  background?: string; onBackground?: (color?: string) => void
}): JSX.Element {
  const [el, setEl] = useState<HTMLElement | null>(null)
  const px = size === 'lg' ? 34 : size === 'sm' ? 15 : 20
  return (
    <>
      <button type="button" className={`icon-pick icon-pick-${size} ${value ? '' : 'empty'}`} onClick={(e) => setEl(e.currentTarget)}
        title="Change icon" aria-expanded={!!el} style={{ backgroundColor: background }}>
        <Glyph value={value || placeholder} size={px} color={color || undefined} />
      </button>
      {el && (
        <Popover anchor={el} onClose={() => setEl(null)} width={340}>
          {onBackground && <div className="workspace-icon-colors">
            {onColor && <div><span>Icon colour</span><OptionalColor label="Workspace icon colour" value={color} onChange={value => onColor(value ?? '')} /></div>}
            <div><span>Background</span><OptionalColor label="Workspace icon background" value={background} onChange={onBackground} /></div>
          </div>}
          <IconPicker color={color} onColor={onBackground ? undefined : onColor} onPick={(n) => { onChange(n); setEl(null) }} onRemove={() => { onChange(''); setEl(null) }} />
        </Popover>
      )}
    </>
  )
}

export function OptionalColor({ label, value, onChange }: { label: string; value?: string; onChange: (color?: string) => void }): JSX.Element {
  return <div className="optional-color">
    <label className="color-choice">
      <input type="color" aria-label={label} value={value || '#808080'} onChange={e => onChange(e.target.value)} />
      <span>{value ? value.toUpperCase() : 'Choose color'}</span>
    </label>
    {value && <button className="link small" aria-label={'Reset ' + label.toLowerCase()} onClick={() => onChange(undefined)}>Reset</button>}
  </div>
}

export function ColorDots({ value, colors, onChange }: { value: string; colors: string[]; onChange: (c: string) => void }): JSX.Element {
  return (
    <div className="color-dots">
      {colors.map((c) => <button key={c} className={`color-dot ${value === c ? 'active' : ''}`} style={{ background: c }} onClick={() => onChange(c)} aria-label={c} />)}
    </div>
  )
}

export function Empty({ icon, title, children }: { icon: string; title: string; children?: ReactNode }): JSX.Element {
  return (
    <div className="empty">
      <div className="empty-icon"><Icon name={icon} size={26} /></div>
      <div className="empty-title">{title}</div>
      {children}
    </div>
  )
}

/** Auto-growing textarea. */
const FIELD_SIZING = typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content')

export interface AutoTextProps {
  readOnly?: boolean
  value: string; onChange: (v: string) => void; className?: string; placeholder?: string; onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void; autoFocus?: boolean; id?: string; inputRef?: (el: HTMLTextAreaElement | null) => void; onFocus?: () => void; onBlur?: () => void; spellCheck?: boolean; onPaste?: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void
}

export function AutoText({ readOnly, value, onChange, className = '', placeholder, onKeyDown, autoFocus, id, inputRef, onFocus, onBlur, spellCheck, onPaste }: AutoTextProps): JSX.Element {
  const ref = useRef<HTMLTextAreaElement | null>(null)
  // The height follows the text through CSS (field-sizing: content). Measuring each field in JS
  // forced a layout per block and made big pages take seconds to open.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || FIELD_SIZING) return
    el.style.height = '0px'
    el.style.height = el.scrollHeight + 'px'
  }, [value])
  return (
    <textarea readOnly={readOnly}
      id={id}
      ref={(el) => { ref.current = el; inputRef?.(el) }}
      className={`autotext ${className}`}
      rows={1}
      value={value}
      placeholder={placeholder}
      autoFocus={autoFocus}
      spellCheck={spellCheck}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      onBlur={onBlur}
      onPaste={onPaste}
    />
  )
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }): JSX.Element {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  )
}

export function Sparkline({ values, width = 120, height = 32, color = 'var(--accent)' }: { values: number[]; width?: number; height?: number; color?: string }): JSX.Element {
  if (values.length < 2) return <svg width={width} height={height} />
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const pts = values.map((v, i) => [(i / (values.length - 1)) * (width - 4) + 2, height - 3 - ((v - min) / span) * (height - 6)])
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
  const last = pts[pts.length - 1]
  return (
    <svg width={width} height={height} className="spark">
      <path d={`${d} L${last[0]},${height} L2,${height} Z`} fill={color} opacity={0.12} />
      <path d={d} fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r={2.6} fill={color} />
    </svg>
  )
}

export function BarChart({ data, height = 120, color = 'var(--accent)', format = (v: number) => String(v) }: { data: { label: string; value: number }[]; height?: number; color?: string; format?: (v: number) => string }): JSX.Element {
  const max = Math.max(1, ...data.map((d) => d.value))
  return (
    <div className="bars" style={{ height }}>
      {data.map((d, i) => (
        <div key={i} className="bar-col" title={`${d.label}: ${format(d.value)}`}>
          <div className="bar-track"><div className="bar" style={{ height: `${(d.value / max) * 100}%`, background: color }} /></div>
          <div className="bar-label">{d.label}</div>
        </div>
      ))}
    </div>
  )
}

/** A long page of settings with an index beside it: click a heading to go there; the one in view is marked. */
export function useSectionIndex(ids: string[], initial?: string): { body: React.RefObject<HTMLDivElement>; active: string; go: (id: string) => void } {
  const body = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(initial && ids.includes(initial) ? initial : ids[0])
  const key = ids.join(',')
  const scroller = (): HTMLElement | null => {
    let el: HTMLElement | null = body.current
    while (el && !/^(auto|scroll)$/.test(getComputedStyle(el).overflowY)) el = el.parentElement
    return el ?? body.current
  }
  const find = (id: string): HTMLElement | null => body.current?.querySelector<HTMLElement>(`[data-section="${id}"]`) ?? null
  const go = (id: string): void => {
    const sc = scroller()
    const el = find(id)
    if (!sc || !el) return
    if (el instanceof HTMLDetailsElement) el.open = true
    setActive(id)
    sc.scrollTop += el.getBoundingClientRect().top - sc.getBoundingClientRect().top - 8
  }
  useEffect(() => {
    const spy = (): void => {
      const sc = scroller()
      if (!sc) return
      const top = sc.getBoundingClientRect().top
      let cur = ids[0]
      for (const id of ids) { const el = find(id); if (el && el.getBoundingClientRect().top - top <= 80) cur = id }
      if (sc.scrollTop > 0 && sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2) cur = ids[ids.length - 1]
      setActive(cur)
    }
    document.addEventListener('scroll', spy, true)
    return () => document.removeEventListener('scroll', spy, true)
  }, [key])
  useLayoutEffect(() => { if (initial && ids.includes(initial)) go(initial) }, [])
  useEffect(() => { if (!ids.includes(active)) setActive(ids[0]) }, [key])
  return { body, active, go }
}

export function PreferenceGroup({ label, description, children, initiallyOpen }: { label: string; description?: string; children: ReactNode; initiallyOpen?: boolean }): JSX.Element {
  return <details className="preferences-group" open={initiallyOpen}>
    <summary><span>{label}{description && <small>{description}</small>}</span><Icon name="down" size={14} /></summary>
    <div className="preferences-group-body">{children}</div>
  </details>
}

export function SideIndex({ items, active, go, className = '' }: { items: { id: string; label: string; icon?: string }[]; active: string; go: (id: string) => void; className?: string }): JSX.Element {
  return (
    <nav className={`side-index ${className}`}>
      {items.map((it) => (
        <button key={it.id} aria-current={active === it.id ? 'location' : undefined} className={active === it.id ? 'active' : ''} onClick={() => go(it.id)}>
          {it.icon && <Icon name={it.icon} size={14} />}<span>{it.label}</span>
        </button>
      ))}
    </nav>
  )
}
