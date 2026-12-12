import { useRef, useState } from 'react'
import { Icon } from './Icon'
import { Popover } from './ui'

type Match = { title: string; group: string; target: HTMLElement }

// Read the rendered controls once when the finder opens. Conditional fields and
// collapsed groups then match the actual editor, even for provider-specific forms.
function settingsIn(nav: HTMLElement): Match[] {
  const items: Match[] = []
  for (let el = nav.nextElementSibling; el; el = el.nextElementSibling) {
    const selector = '.panel-field > .field-label, details > summary, .look-row > :first-child, .panel-view-control, label:has(> input[type=checkbox])'
    const labels = el.matches(selector) ? [el] : Array.from(el.querySelectorAll(selector))
    for (const label of labels) {
      if (label.closest('[hidden], [inert]')) continue
      const target = (label.matches('summary') ? label : label.closest('.panel-field,.look-row') || label) as HTMLElement
      const title = (label.matches('summary') ? label.querySelector('span')?.firstChild?.textContent :
        label.firstChild?.nodeType === 3 ? label.firstChild.textContent : label.textContent)?.trim()
      const group = target.closest('details')?.querySelector('summary span')?.firstChild?.textContent || ''
      if (title) items.push({ title, target, group: title === group ? '' : group })
    }
  }
  return items
}

export function SettingFinder({ section }: { section: string }): JSX.Element {
  const trigger = useRef<HTMLButtonElement>(null)
  const [items, show] = useState<Match[] | null>(null)
  const [query, search] = useState('')
  const matches = (items ?? []).filter(x => (x.title + ' ' + x.group).toLowerCase().includes(query.trim().toLowerCase()))
  function reveal({ target }: Match): void {
    show(null)
    for (let p = target.closest('details'); p; p = p.parentElement?.closest('details') ?? null) p.open = true
    const control = target.matches('summary') ? target : target.querySelector<HTMLElement>(
      'input:not([type=hidden],:disabled),select:not(:disabled),textarea,button:not(:disabled,[tabindex="-1"])')
    control?.focus({ preventScroll: true })
    const destination = control || target
    destination.scrollIntoView({ block: 'center', inline: 'nearest' })
  }
  const name = 'Find a setting in ' + section
  return <>
    <button type="button" className="icon-btn setting-finder" ref={trigger} title={name} aria-label={name}
      aria-expanded={!!items} onClick={e => { search(''); show(items ? null : settingsIn(e.currentTarget.parentElement!)) }}>
      <Icon name="search" size={16}/>
    </button>
    {items && <Popover anchor={trigger.current} align="end" width={310} onClose={reason => {
      show(null)
      if (reason === 'escape') trigger.current?.focus()
    }}>
      <div className="setting-results" onKeyDown={e => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
        e.preventDefault()
        e.stopPropagation()
        const all = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('input,button'))
        const i = all.indexOf(e.target as HTMLElement)
        all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus()
      }}>
        <input autoFocus className="input" aria-label={name} placeholder={'Search ' + section.toLowerCase() + ' settings'}
          value={query} onChange={e => search(e.target.value)} onKeyDown={e => {
            if (e.key === 'Enter' && matches.length) { e.preventDefault(); reveal(matches[0]) }
          }}/>
        <div>{matches.map((item, i) => <button key={i} type="button" onClick={() => reveal(item)}>
          <span>{item.title}</span>{item.group && <small className="muted">{item.group}</small>}
        </button>)}
        {!matches.length && <p className="muted small">No matching settings in {section}. Try another tab.</p>}</div>
      </div>
    </Popover>}
  </>
}

export function PanelRange({ label, value, min, max, step = 1, unit, change, automatic, reset }: {
  label: string; value: number; min: number; max: number; step?: number; unit: string
  change: (n: number) => void; automatic?: boolean; reset?: () => void
}): JSX.Element {
  const [draft, setDraft] = useState<string | null>(null)
  const cancel = useRef(false)
  return <div className="panel-range">
    <input type="range" aria-label={label} min={min} max={max} step={step} value={value}
      aria-valuetext={automatic ? 'Default' : value + unit} onChange={e => change(e.target.valueAsNumber)} />
    <label className="range-amount">
      <input type="number" aria-label={label + ' value'} value={draft ?? (automatic ? '' : value)}
        min={min} max={max} step={step} placeholder="Auto" onFocus={e => e.target.select()}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => {
          if (e.key !== 'Enter' && e.key !== 'Escape') return
          e.preventDefault()
          e.stopPropagation()
          cancel.current = e.key === 'Escape'
          e.currentTarget.blur()
        }}
        onBlur={e => {
          const n = e.target.valueAsNumber
          if (!cancel.current && draft !== null && Number.isFinite(n)) {
            change(Math.max(min, Math.min(max, min + Math.round((n - min) / step) * step)))
          }
          setDraft(null)
          cancel.current = false
        }}/>
      {(!automatic || draft) && <span>{unit.trim()}</span>}
    </label>
    {reset && <button type="button" className="icon-btn" title={'Reset ' + label.toLowerCase()}
      aria-label={'Reset ' + label.toLowerCase()} disabled={automatic} onClick={reset}><Icon name="undo" size={14}/></button>}
  </div>
}
