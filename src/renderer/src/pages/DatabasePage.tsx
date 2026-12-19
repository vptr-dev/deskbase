import { parseCsv } from '../../../shared/markdown'
import { moveBefore } from '../lib/util'
import { ExcelLinkControls } from '../components/ExcelLinkControls'
import { useContext } from 'react'
import { LayoutViewContext } from '../components/ModeSwitch'
import { useDropHighlight } from '../components/ui'
import { confirmAction } from '../lib/confirmation'
import { useMemo, useRef, useState } from 'react'
import { act, getData, openPage, setOverlay, useApp, useData } from '../store'
import { databaseDisplay } from '../../../shared/database-display'
import type { DbFilter, DbProp, DbSchema, DbView, Page, PropType } from '../types'
import {
  TITLE, PROP_TYPES, ROLLUP_FNS, VIEW_TYPES, addOption, addProp, addRow, addRowFrom, addTemplate, cellValue, deleteProp, deleteRows, filterOps, formatNumber, formulaResult, hasOptions,
  isComputed, linkedRows, newView, optionOf, propText, propTypeInfo, rowsOf, setRowProp, setupProp, templatesOf, updateDb, updateView, viewRows
} from '../lib/db'
import { FORMULA_FUNCTIONS, formulaText } from '../lib/formula'
import { ChartSvg, chartData, chartGroupable, chartTitleOf } from '../components/DbChart'
import { COLORS, coverStyle } from '../lib/defaults'
import { DAYS_SHORT, MONTHS_LONG, addDays, friendlyDay, parseDay, today, uid, weekStartOf } from '../lib/util'
import { SourceSelect, Button, ColorDots, Empty, Menu, type MenuItem, Modal, Popover, Progress, Segmented } from '../components/ui'
import { Glyph, Icon } from '../components/Icon'
import { selectRoutineItem, useRoutineSelection } from '../lib/routines'
import { api } from '../lib/api'
import { openPageTab } from '../lib/tabs'

// ---------- option chips & picker ----------
export function Chip({ name, color }: { name: string; color: string }): JSX.Element {
  return <span className="db-chip" style={{ ['--c' as any]: color }}>{name}</span>
}

function OptionPicker({ dbId, prop, value, onChange, onClose, anchor }: {
  dbId: string; prop: DbProp; value: any; onChange: (v: any) => void; onClose: () => void; anchor: HTMLElement
}): JSX.Element {
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const multi = prop.type === 'multi'
  const sel: string[] = multi ? (Array.isArray(value) ? value : []) : value ? [value] : []
  const opts = (prop.options ?? []).filter((o) => o.name.toLowerCase().includes(q.trim().toLowerCase()))
  const exact = (prop.options ?? []).some((o) => o.name.toLowerCase() === q.trim().toLowerCase())
  const pick = (id: string): void => {
    if (multi) onChange(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id])
    else { onChange(sel[0] === id ? null : id); onClose() }
  }
  const create = (): void => {
    const name = q.trim()
    if (!name) return
    const id = addOption(dbId, prop.id, name)
    pick(id)
    setQ('')
  }
  const editOpt = editing ? prop.options?.find((o) => o.id === editing) : undefined
  return (
    <Popover anchor={anchor} onClose={onClose} width={240}>
      <div className="db-picker" onClick={(e) => e.stopPropagation()}>
        {editOpt ? (
          <div className="db-opt-edit">
            <input className="input input-sm" autoFocus value={editOpt.name} onChange={(e) => updateDb(dbId, (db) => { const o = db.props.find((p) => p.id === prop.id)?.options?.find((x) => x.id === editOpt.id); if (o) o.name = e.target.value }, 'opt:' + editOpt.id)} onKeyDown={(e) => { if (e.key === 'Enter') setEditing(null) }} />
            <ColorDots value={editOpt.color} colors={COLORS} onChange={(c) => updateDb(dbId, (db) => { const o = db.props.find((p) => p.id === prop.id)?.options?.find((x) => x.id === editOpt.id); if (o) o.color = c })} />
            <div className="row between">
              <Button small kind="ghost" icon="trash" onClick={() => { updateDb(dbId, (db) => { const p = db.props.find((x) => x.id === prop.id); if (p) p.options = (p.options ?? []).filter((o) => o.id !== editOpt.id) }); setEditing(null) }}>Delete</Button>
              <Button small onClick={() => setEditing(null)}>Done</Button>
            </div>
          </div>
        ) : <>
          <input className="input input-sm" autoFocus placeholder={multi ? 'Search or add tags' : 'Search or add an option'} value={q} onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { if (opts[0] && (exact || !q.trim())) pick(opts[0].id); else create() } }} />
          <div className="db-opts">
            {opts.map((o) => (
              <div key={o.id} className={`db-opt ${sel.includes(o.id) ? 'on' : ''}`} onClick={() => pick(o.id)}>
                <Chip name={o.name} color={o.color} />
                <span className="spacer" />
                {sel.includes(o.id) && <Icon name="check" size={13} />}
                <button className="icon-btn db-opt-more" title="Edit option" onClick={(e) => { e.stopPropagation(); setEditing(o.id) }}><Icon name="more" size={13} /></button>
              </div>
            ))}
            {q.trim() && !exact && <div className="db-opt" onClick={create}><span className="muted small">Create</span><Chip name={q.trim()} color={COLORS[(prop.options?.length ?? 0) % COLORS.length]} /></div>}
            {!opts.length && !q.trim() && <div className="muted small pad">Type to add an option</div>}
          </div>
        </>}
      </div>
    </Popover>
  )
}

function RelationPicker({ prop, value, onChange, onClose, anchor }: { prop: DbProp; value: any; onChange: (v: string[]) => void; onClose: () => void; anchor: HTMLElement }): JSX.Element {
  const all = useData((d) => d.pages)
  const target = prop.relation ? all[prop.relation] : undefined
  const [q, setQ] = useState('')
  const sel: string[] = Array.isArray(value) ? value : []
  const rows = target ? Object.values(all).filter((r) => r.rowOf === target.id && !r.deletedAt && !r.template) : []
  const ql = q.trim().toLowerCase()
  const list = rows.filter((r) => (r.title || 'Untitled').toLowerCase().includes(ql)).sort((a, b) => Number(sel.includes(b.id)) - Number(sel.includes(a.id))).slice(0, 80)
  const toggle = (id: string): void => onChange(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id])
  const create = (): void => { if (!target || !q.trim()) return; const id = addRow(target.id, {}, q.trim()); onChange([...sel, id]); setQ('') }
  return (
    <Popover anchor={anchor} onClose={onClose} width={280}>
      <div className="db-picker" onClick={(e) => e.stopPropagation()}>
        {!target ? <div className="muted small pad">Pick the database to link to from this property's menu.</div> : <>
          <input className="input input-sm" autoFocus placeholder={`Link to ${target.title || 'a row'}`} value={q} onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { if (list[0] && (!ql || list[0].title.toLowerCase() === ql)) toggle(list[0].id); else create() } }} />
          <div className="db-opts">
            {list.map((r) => (
              <div key={r.id} className={`db-opt ${sel.includes(r.id) ? 'on' : ''}`} onClick={() => toggle(r.id)}>
                <span className="db-rel-chip"><Glyph value={r.icon} fallback="file-text" size={12} />{r.title || 'Untitled'}</span>
                <span className="spacer" />
                {sel.includes(r.id) && <Icon name="check" size={13} />}
              </div>
            ))}
            {ql && !rows.some((r) => r.title.toLowerCase() === ql) && <div className="db-opt" onClick={create}><span className="muted small">New row</span><span className="db-rel-chip">{q.trim()}</span></div>}
            {!list.length && !ql && <div className="muted small pad">{target.title || 'That database'} has no rows yet</div>}
          </div>
        </>}
      </div>
    </Popover>
  )
}

/** Value of a rollup or formula, read-only. */
function ComputedView({ prop, v }: { prop: DbProp; v: any }): JSX.Element | null {
  if (v === undefined || v === null || v === '') return null
  if (typeof v === 'boolean') return <Icon name={v ? 'square-check-big' : 'square'} size={14} className={v ? 'accent-ink' : 'muted'} />
  if (prop.type === 'rollup' && prop.rollup?.fn === 'checked') return <span className="db-cell-progress"><Progress value={Number(v) / 100} height={4} /><span className="small muted">{v}%</span></span>
  return <span className={`ellipsis ${typeof v === 'number' ? 'num' : ''}`}>{propText(prop, v)}</span>
}

// ---------- cells ----------
export function PropCell({ row, prop, dbId, inline }: { row: Page; prop: DbProp; dbId: string; inline?: boolean }): JSX.Element {
  const v = row.props?.[prop.id]
  const [el, setEl] = useState<HTMLElement | null>(null)
  const set = (val: any, key?: string): void => setRowProp(row.id, prop.id, val, key)
  if (isComputed(prop.type)) return <div className="db-cell db-computed"><ComputedView prop={prop} v={cellValue(getData(), row, prop)} />{!inline ? null : cellValue(getData(), row, prop) === null ? <span className="db-empty">Empty</span> : null}</div>
  switch (prop.type) {
    case 'relation': {
      const linked = linkedRows(getData(), row, prop)
      return (
        <div className="db-cell db-cell-btn" onClick={(e) => { e.stopPropagation(); setEl(e.currentTarget) }}>
          {linked.map((r) => <span key={r.id} className="db-rel-chip link" onClick={(e) => { e.stopPropagation(); openPageTab(r.id, e.altKey) }}><Glyph value={r.icon} fallback="file-text" size={12} />{r.title || 'Untitled'}</span>)}
          {!linked.length && inline && <span className="db-empty">Empty</span>}
          {el && <RelationPicker prop={prop} value={v} anchor={el} onChange={(x) => set(x)} onClose={() => setEl(null)} />}
        </div>
      )
    }
    case 'checkbox':
      return <label className="db-cell db-check" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={!!v} onChange={(e) => set(e.target.checked || null)} /></label>
    case 'select': case 'status': case 'multi': {
      const ids: string[] = prop.type === 'multi' ? (Array.isArray(v) ? v : []) : v ? [v] : []
      return (
        <div className="db-cell db-cell-btn" onClick={(e) => { e.stopPropagation(); setEl(e.currentTarget) }}>
          {ids.map((id) => { const o = optionOf(prop, id); return o ? <Chip key={id} name={o.name} color={o.color} /> : null })}
          {!ids.length && inline && <span className="db-empty">Empty</span>}
          {el && <OptionPicker dbId={dbId} prop={prop} value={v} anchor={el} onChange={(x) => set(x)} onClose={() => setEl(null)} />}
        </div>
      )
    }
    case 'date':
      return <input className="db-cell db-input" type="date" value={v ?? ''} onClick={(e) => e.stopPropagation()} onChange={(e) => set(e.target.value || null)} />
    case 'number':
      return <input className="db-cell db-input num" type="number" step="any" value={v ?? ''} placeholder={inline ? 'Empty' : ''} onClick={(e) => e.stopPropagation()} onChange={(e) => set(e.target.value === '' ? null : Number(e.target.value), 'cell:' + row.id + prop.id)} />
    case 'progress': {
      const max = prop.max || 100
      return (
        <div className="db-cell db-progress" onClick={(e) => e.stopPropagation()}>
          <Progress value={(Number(v) || 0) / max} height={5} />
          <input className="db-input num" type="number" min={0} max={max} value={v ?? ''} onChange={(e) => set(e.target.value === '' ? null : Math.max(0, Math.min(max, Number(e.target.value))), 'cell:' + row.id + prop.id)} />
        </div>
      )
    }
    case 'url':
      return (
        <div className="db-cell db-url" onClick={(e) => e.stopPropagation()}>
          <input className="db-input" value={v ?? ''} placeholder={inline ? 'Empty' : ''} onChange={(e) => set(e.target.value, 'cell:' + row.id + prop.id)} />
          {v && /^https?:\/\//i.test(v) && <button className="icon-btn" title="Open link" onClick={() => api.openExternal(v)}><Icon name="external" size={12} /></button>}
        </div>
      )
    default:
      return <input className="db-cell db-input" value={v ?? ''} placeholder={inline ? 'Empty' : ''} onClick={(e) => e.stopPropagation()} onChange={(e) => set(e.target.value, 'cell:' + row.id + prop.id)} />
  }
}

/** Read-only property for cards. */
function PropView({ prop, v }: { prop: DbProp; v: any }): JSX.Element | null {
  if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return null
  if (hasOptions(prop.type)) {
    const ids: string[] = Array.isArray(v) ? v : [v]
    return <div className="row gap-xs wrap">{ids.map((id) => { const o = optionOf(prop, id); return o ? <Chip key={id} name={o.name} color={o.color} /> : null })}</div>
  }
  if (prop.type === 'checkbox') return <span className="small row gap-xs"><Icon name={v ? 'square-check-big' : 'square'} size={13} /> {prop.name}</span>
  if (isComputed(prop.type)) return <span className="small muted row gap-xs">{typeof v === 'boolean' ? <><Icon name={v ? 'square-check-big' : 'square'} size={13} /> {prop.name}</> : propText(prop, v)}</span>
  if (prop.type === 'relation') return <div className="row gap-xs wrap">{(Array.isArray(v) ? v : []).map((id: string) => getData().pages[id]).filter((r): r is Page => !!r && !r.deletedAt).map((r) => <span key={r.id} className="db-rel-chip"><Glyph value={r.icon} fallback="file-text" size={11} />{r.title || 'Untitled'}</span>)}</div>
  if (prop.type === 'progress') return <Progress value={(Number(v) || 0) / (prop.max || 100)} height={4} />
  return <span className="small muted ellipsis">{prop.type === 'number' ? formatNumber(prop, Number(v)) : propText(prop, v)}</span>
}

// ---------- property header menu ----------
/** Write a formula with the result for the first row shown as you type. */
function FormulaEditor({ dbId, prop, anchor, onClose }: { dbId: string; prop: DbProp; anchor: HTMLElement | { x: number; y: number }; onClose: () => void }): JSX.Element {
  const db = useData((d) => d.pages[dbId]?.db)
  const sample = useData((d) => rowsOf(d, dbId)[0])
  const [src, setSrc] = useState(prop.formula ?? '')
  const ref = useRef<HTMLTextAreaElement>(null)
  const res = sample ? formulaResult(getData(), sample, prop, src) : { value: null }
  const insert = (t: string): void => {
    const el = ref.current
    const a = el?.selectionStart ?? src.length
    const b = el?.selectionEnd ?? src.length
    const next = src.slice(0, a) + t + src.slice(b)
    setSrc(next)
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(a + t.length, a + t.length) })
  }
  const save = (): void => { updateDb(dbId, (s) => { const p = s.props.find((x) => x.id === prop.id); if (p) p.formula = src }); onClose() }
  return (
    <Popover anchor={anchor} onClose={save} width={460}>
      <div className="formula-edit" onClick={(e) => e.stopPropagation()}>
        <textarea ref={ref} className="input formula-input" autoFocus spellCheck={false} rows={3} value={src} placeholder={'prop("Price") * prop("Amount")'}
          onChange={(e) => setSrc(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save() }} />
        <div className={`formula-result ${res.error ? 'error' : ''}`}>
          {res.error ? res.error : sample ? <>{sample.title || 'Untitled'}: <strong>{formulaText(res.value) || '—'}</strong></> : 'Add a row to see the result'}
        </div>
        <div className="section-label">Properties</div>
        <div className="formula-chips">
          <button onClick={() => insert('prop("Name")')}>Name</button>
          {(db?.props ?? []).filter((p) => p.id !== prop.id).map((p) => <button key={p.id} onClick={() => insert(`prop("${p.name}")`)}>{p.name}</button>)}
        </div>
        <div className="section-label">Functions</div>
        <div className="formula-chips fn">
          {FORMULA_FUNCTIONS.filter((f) => f !== 'prop').map((f) => <button key={f} onClick={() => insert(f + '(')}>{f}</button>)}
        </div>
        <div className="row gap-sm"><div className="spacer" /><Button small kind="primary" onClick={save}>Done</Button></div>
      </div>
    </Popover>
  )
}

function PropHeader({ dbId, view, prop }: { dbId: string; view: DbView; prop: DbProp }): JSX.Element {
  const [el, setEl] = useState<HTMLElement | { x: number; y: number } | null>(null)
  const [rename, setRename] = useState(false)
  const [formulaEl, setFormulaEl] = useState<HTMLElement | { x: number; y: number } | null>(null)
  const pages = useData((d) => d.pages)
  const db = pages[dbId]?.db
  const dbs = Object.values(pages).filter((x) => x.type === 'database' && !x.deletedAt)
  const rels = (db?.props ?? []).filter((x) => x.type === 'relation')
  const rel = prop.rollup ? rels.find((x) => x.id === prop.rollup!.rel) : undefined
  const relDb = rel?.relation ? pages[rel.relation]?.db : undefined
  const setP = (fn: (p: DbProp) => void): void => updateDb(dbId, (s) => { const p = s.props.find((x) => x.id === prop.id); if (p) fn(p) })
  const special: MenuItem[] = prop.type === 'relation' ? [
    { divider: true, label: '' },
    ...dbs.map((x) => ({ label: `Links to: ${x.title || 'Untitled'}${x.id === dbId ? ' (this one)' : ''}`, checked: prop.relation === x.id, onClick: () => setP((p) => { p.relation = x.id }) }))
  ] : prop.type === 'rollup' ? [
    { divider: true, label: '' },
    ...(rels.length ? rels.map((r) => ({ label: `Through: ${r.name}`, checked: prop.rollup?.rel === r.id, onClick: () => setP((p) => { p.rollup = { rel: r.id, prop: TITLE, fn: p.rollup?.fn ?? 'count' } }) })) : [{ label: 'Add a Relation property first', disabled: true }]),
    ...(relDb ? [{ divider: true, label: '' }, { label: 'Of: Name', checked: prop.rollup?.prop === TITLE, onClick: () => setP((p) => { if (p.rollup) p.rollup.prop = TITLE }) },
      ...relDb.props.filter((x) => x.type !== 'rollup').map((x) => ({ label: `Of: ${x.name}`, checked: prop.rollup?.prop === x.id, onClick: () => setP((p) => { if (p.rollup) p.rollup.prop = x.id }) }))] : []),
    ...(prop.rollup ? [{ divider: true, label: '' }, ...ROLLUP_FNS.map((f) => ({ label: `Show: ${f.name}`, checked: prop.rollup?.fn === f.fn, onClick: () => setP((p) => { if (p.rollup) p.rollup.fn = f.fn }) }))] : [])
  ] : prop.type === 'formula' ? [
    { divider: true, label: '' },
    { label: 'Edit formula…', icon: 'sigma', onClick: () => setFormulaEl(el) }
  ] : []
  const [insert, setInsert] = useState<'before' | 'after' | null>(null)
  const items: MenuItem[] = [
    { label: 'Insert column to the left', icon: 'plus', onClick: () => { setEl(el); setInsert('before') } },
    { label: 'Insert column to the right', icon: 'plus', onClick: () => { setEl(el); setInsert('after') } },
    { divider: true, label: '' },
    { label: 'Rename', icon: 'edit', onClick: () => setRename(true) },
    ...([-1, 1] as const).map(direction => ({
      label: direction < 0 ? 'Move property left' : 'Move property right',
      disabled: db ? !db.props[db.props.findIndex(item => item.id === prop.id) + direction] : true,
      onClick: () => updateDb(dbId, schema => {
        const index = schema.props.findIndex(item => item.id === prop.id)
        const other = index + direction
        if (index >= 0 && schema.props[other]) [schema.props[index], schema.props[other]] = [schema.props[other], schema.props[index]]
      })
    })),
    ...PROP_TYPES.map((t) => ({ label: `Type: ${t.name}`, checked: prop.type === t.type, onClick: () => updateDb(dbId, (db) => {
      const p = db.props.find((x) => x.id === prop.id)
      if (!p || p.type === t.type) return
      p.type = t.type
      if (hasOptions(t.type) && !p.options) p.options = []
      if (t.type === 'progress' && !p.max) p.max = 100
      setupProp(getData(), dbId, db, p)
    }) })),
    ...special,
    ...(prop.type === 'number' ? [{ divider: true, label: '' }, ...(['plain', 'decimal', 'percent', 'currency'] as const).map((f) => ({ label: `Format: ${f}`, checked: (prop.format ?? 'plain') === f, onClick: () => updateDb(dbId, (db) => { const p = db.props.find((x) => x.id === prop.id); if (p) p.format = f }) }))] : []),
    { divider: true, label: '' },
    { label: 'Sort ascending', icon: 'sort', onClick: () => updateView(dbId, view.id, (v) => { v.sort = { prop: prop.id, dir: 'asc' } }) },
    { label: 'Sort descending', icon: 'sort', onClick: () => updateView(dbId, view.id, (v) => { v.sort = { prop: prop.id, dir: 'desc' } }) },
    { label: 'Hide in this view', icon: 'eye', onClick: () => updateView(dbId, view.id, (v) => { v.hidden = [...(v.hidden ?? []), prop.id] }) },
    { divider: true, label: '' },
    { label: 'Delete column', icon: 'trash', danger: true, onClick: () => deleteProp(dbId, prop.id) }
  ]
  return (
    <div className="db-th" style={{ width: view.widths?.[prop.id] ?? 170 }}
      onDragOver={event=>{if(event.dataTransfer.types.includes('application/x-deskbase-column'))event.preventDefault()}}
      onDrop={event=>{const key=event.dataTransfer.getData('application/x-deskbase-column');if(!key.startsWith(dbId+':'))return;event.preventDefault();updateDb(dbId,schema=>{moveBefore(schema.props,key.slice(dbId.length+1),prop.id)})}} onContextMenu={e => {
      e.preventDefault(); e.stopPropagation()
      setEl({ x: e.clientX, y: e.clientY })
    }} onKeyDown={e => {
      if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return
      e.preventDefault(); e.stopPropagation()
      setEl(e.currentTarget)
    }}>
      {rename ? (
        <input className="db-input strong" autoFocus defaultValue={prop.name} onBlur={(e) => { const n = e.target.value.trim(); if (n) updateDb(dbId, (db) => { const p = db.props.find((x) => x.id === prop.id); if (p) p.name = n }); setRename(false) }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur() }} />
      ) : (
        <button className="db-th-btn" draggable onDragStart={event=>event.dataTransfer.setData('application/x-deskbase-column',dbId+':'+prop.id)} onClick={(e) => setEl(e.currentTarget)}><Icon name={propTypeInfo(prop.type).icon} size={13} /><span className="ellipsis">{prop.name}</span></button>
      )}
      <ColResizer dbId={dbId} view={view} colId={prop.id} />
      {el && !formulaEl && <Popover anchor={el} onClose={() => { setEl(null); setInsert(null) }}>
        <Menu autoFocus items={insert ? PROP_TYPES.map(t => ({ label: t.name, icon: t.icon, onClick: () => addProp(dbId, t.type, undefined, { id: prop.id, after: insert === 'after' }) })) : items}
          onClose={() => { setEl(null); setInsert(null) }} />
      </Popover>}
      {formulaEl && <FormulaEditor dbId={dbId} prop={prop} anchor={formulaEl} onClose={() => { setFormulaEl(null); setEl(null) }} />}
    </div>
  )
}

function ColResizer({ dbId, view, colId }: { dbId: string; view: DbView; colId: string }): JSX.Element {
  const start = (e: React.MouseEvent): void => {
    e.preventDefault()
    e.stopPropagation()
    const th = (e.currentTarget as HTMLElement).parentElement as HTMLElement
    const x0 = e.clientX
    const w0 = th.getBoundingClientRect().width
    const move = (ev: MouseEvent): void => { th.style.width = Math.max(80, w0 + ev.clientX - x0) + 'px' }
    const up = (ev: MouseEvent): void => {
      document.removeEventListener('mousemove', move)
      document.removeEventListener('mouseup', up)
      const w = Math.max(80, Math.round(w0 + ev.clientX - x0))
      updateView(dbId, view.id, (v) => { v.widths = { ...(v.widths ?? {}), [colId]: w } })
    }
    document.addEventListener('mousemove', move)
    document.addEventListener('mouseup', up)
  }
  return <span className="db-resizer" onMouseDown={start} />
}

// ---------- views ----------
function RowProperties({row,onClose}:{row:Page;onClose:()=>void}):JSX.Element {
  return <Modal title="Entry properties" onClose={onClose}><div className="modal-body"><dl><dt>Name</dt><dd>{row.title||'Untitled'}</dd><dt>Added</dt><dd>{new Date(row.createdAt).toLocaleString()}</dd><dt>Last edited</dt><dd>{new Date(row.updatedAt).toLocaleString()}</dd></dl></div></Modal>
}

function TableView({ dbId, db, view, rows, viewing }: { dbId: string; db: DbSchema; view: DbView; rows: Page[]; viewing: boolean }): JSX.Element {
  const props = db.props.filter((p) => !(view.hidden ?? []).includes(p.id))
  const [sel, setSel] = useState<string[]>([])
  const [properties,setProperties]=useState<Page|null>(null)
  const [menu, setMenu] = useState<{ anchor: HTMLElement | { x: number; y: number }; row?: Page } | null>(null)
  const [addingProp, setAddingProp] = useState<false | 'end' | 'first'>(false)
  const openMenu = (anchor: HTMLElement | { x: number; y: number }, row?: Page): void => { setAddingProp(false); setMenu({ anchor, row }) }
  const context = (e: React.MouseEvent, row?: Page): void => {
    if (e.defaultPrevented) return
    e.preventDefault(); e.stopPropagation()
    openMenu({ x: e.clientX, y: e.clientY }, row)
  }
  const live = sel.filter((id) => rows.some((r) => r.id === id))
  return (
    <div className="db-table-wrap">
      <div className="db-table">
        <div className="db-tr db-head" onContextMenu={e => context(e)}>
          <div className="db-th db-title-col" style={{ width: view.widths?.[TITLE] ?? 260 }}>
            <button type="button" className="db-th-btn" title="Table options" onClick={e => openMenu(e.currentTarget)}><Icon name="note" size={13} />Name</button>
            {!viewing && <ColResizer dbId={dbId} view={view} colId={TITLE} />}
          </div>
          {props.map(prop => viewing ?
            <div key={prop.id} className="db-th" style={{ width: view.widths?.[prop.id] ?? 170 }}>
              <span className="db-th-btn"><Icon name={propTypeInfo(prop.type).icon} size={13} />{prop.name}</span>
            </div> : <PropHeader key={prop.id} dbId={dbId} view={view} prop={prop} />)}
        </div>
        {rows.map((r) => (
          <div key={r.id} tabIndex={0} className={`db-tr ${live.includes(r.id) ? 'selected' : ''}`} onDragOver={event=>{if(!viewing&&!view.sort&&event.dataTransfer.types.includes('application/x-deskbase-row'))event.preventDefault()}}
            onDrop={event=>{if(viewing||view.sort)return;const key=event.dataTransfer.getData('application/x-deskbase-row');if(!key.startsWith(dbId+':'))return;event.preventDefault();act(data=>{const ordered=rowsOf(data,dbId);if(moveBefore(ordered,key.slice(dbId.length+1),r.id))ordered.forEach((row,index)=>{row.rowOrder=index})})}} onContextMenu={e => context(e, r)} onKeyDown={e => {
            if (!viewing && e.key === 'Delete' && (e.target === e.currentTarget || (e.target as Element).matches('.db-row-check'))) {
              e.preventDefault()
              e.stopPropagation()
              deleteRows(live.includes(r.id) ? live : [r.id])
              setSel([])
              return
            }
            if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return
            e.preventDefault(); e.stopPropagation()
            openMenu(e.target as HTMLElement, r)
          }}>
            <div className="db-td db-title-col" style={{ width: view.widths?.[TITLE] ?? 260 }}>
              <input type="checkbox" className="db-row-check" aria-label={'Select '+(r.title || 'row')} checked={live.includes(r.id)} onChange={(e) => {
                const next=e.target.checked ? [...live,r.id] : live.filter(x=>x!==r.id)
                setSel(next)
                selectRoutineItem(next.length===1?{pageId:dbId,kind:'row',id:next[0]}:null)
              }} />
              {!viewing&&!view.sort&&<span className="drag-grip" title="Drag to reorder" draggable onDragStart={event=>event.dataTransfer.setData('application/x-deskbase-row',dbId+':'+r.id)}><Icon name="grip" size={14}/></span>}
              {r.icon && <Glyph value={r.icon} size={14} />}
              <input className="db-input strong" value={r.title} placeholder="Untitled" onChange={(e) => setRowProp(r.id, TITLE, e.target.value, 'title:' + r.id)} />
              <button className="db-open" onClick={e => openPageTab(r.id, e.altKey)} title="Open in a tab (Alt-click to open beside)"><Icon name="expand" size={12} /> Open</button>
            </div>
            {props.map((p) => <div key={p.id} className="db-td" style={{ width: view.widths?.[p.id] ?? 170 }}><PropCell row={r} prop={p} dbId={dbId} /></div>)}
          </div>
        ))}
      </div>
      {properties&&<RowProperties row={properties} onClose={()=>setProperties(null)}/>}
      {menu && <Popover anchor={menu.anchor} onClose={() => setMenu(null)} width={215}>
        <Menu autoFocus onClose={() => { if (addingProp) setMenu(null) }} items={addingProp && !viewing ?
          PROP_TYPES.map(t => ({ label: t.name, icon: t.icon, onClick: () => addProp(dbId, t.type, undefined, addingProp === 'first' ? { id: TITLE, after: true } : undefined) })) : [
            ...(menu.row ? [
              { label:'Properties', icon:'info', onClick:()=>{setProperties(menu.row!);setMenu(null)} },
              { label: 'Open row in a tab', icon: 'expand', onClick: () => { openPageTab(menu.row!.id); setMenu(null) } },
              { label: 'Open beside current tab', icon: 'columns', onClick: () => { openPageTab(menu.row!.id, true); setMenu(null) } },
              ...([false, true] as const).map(after => ({
                label: after ? 'Insert row below' : 'Insert row above', icon: 'plus', disabled: !!view.sort,
                hint: view.sort ? 'The view is sorted' : undefined,
                onClick: () => { addRow(dbId, defaultsFromFilters(view), '', { id: menu.row!.id, after }); setMenu(null) }
              })),
              { label: 'Delete row', icon: 'trash', danger: true, onClick: () => { deleteRows([menu.row!.id]); setMenu(null) } }
            ] : []),
            { label: 'Add row', icon: 'plus', onClick: () => { addRow(dbId, defaultsFromFilters(view)); setMenu(null) } },
            ...(viewing || menu.row ? [] : [
              { label: 'Insert column after Name', icon: 'plus', onClick: () => setAddingProp('first') },
              { label: 'Add column at end', icon: 'plus', onClick: () => setAddingProp('end') }
            ])
          ]} />
      </Popover>}
      {live.length > 0 && (
        <div className="bulk-bar glass-strong">
          <span className="bulk-count">{live.length} selected</span>
          <Button small icon="trash" onClick={() => { deleteRows(live, () => {
          setSel([])
          if (useRoutineSelection.getState().item?.pageId === dbId) selectRoutineItem(null)
        }) }}>Delete</Button>
          <button className="icon-btn" title="Clear selection" onClick={() => {setSel([]); if(useRoutineSelection.getState().item?.pageId===dbId)selectRoutineItem(null)}}><Icon name="x" size={14} /></button>
        </div>
      )}
    </div>
  )
}

/** New rows created inside a filtered view get values that make them show up in it. */
function defaultsFromFilters(view: DbView): Record<string, any> {
  const out: Record<string, any> = {}
  for (const f of view.filters ?? []) {
    if (f.prop === TITLE) continue
    if (f.op === 'is' && f.value !== undefined && f.value !== '') out[f.prop] = f.value
    if (f.op === 'checked') out[f.prop] = true
    if (f.op === 'contains' && f.value) out[f.prop] = [f.value]
  }
  return out
}

function Card({ row, db, view, dbId, draggable }: { row: Page; db: DbSchema; view: DbView; dbId: string; draggable?: boolean }): JSX.Element {
  const shown = db.props.filter((p) => (view.cardProps ?? db.props.map((x) => x.id)).includes(p.id) && p.id !== view.groupBy)
  return (
    <div className="db-card glass" data-db-row={row.id} draggable={draggable} onDragStart={(e) => e.dataTransfer.setData('text/row', row.id)} onClick={e => openPageTab(row.id, e.altKey)}>
      {coverStyle(row.cover) && <div className="db-card-cover" style={coverStyle(row.cover)!} />}
      <div className="db-card-title">{row.icon && <><Glyph value={row.icon} size={14} /> </>}{row.title || <span className="muted">Untitled</span>}</div>
      {shown.map((p) => <PropView key={p.id} prop={p} v={cellValue(getData(), row, p)} />)}
      <span hidden>{dbId}</span>
    </div>
  )
}

function BoardView({ dbId, db, view, rows }: { dbId: string; db: DbSchema; view: DbView; rows: Page[] }): JSX.Element {
  const group = db.props.find((p) => p.id === view.groupBy && (p.type === 'select' || p.type === 'status'))
  const [over, setOver] = useDropHighlight<string>()
  if (!group) return <div className="muted pad">Pick a Select or Status property to group by.</div>
  const cols = [...(group.options ?? []).map((o) => ({ id: o.id, name: o.name, color: o.color })), { id: '', name: 'No ' + group.name, color: '#8e8e93' }]
  return (
    <div className="db-board">
      {cols.map((c) => {
        const items = rows.filter((r) => (r.props?.[group.id] ?? '') === c.id)
        if (!c.id && !items.length) return null
        return (
          <div key={c.id || 'none'} className={`db-col ${over === c.id ? 'over' : ''}`}
            onDragOver={(e) => { if (!e.dataTransfer.types.includes('text/row')) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOver(c.id) }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null) }}
            onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData('text/row'); if (id) setRowProp(id, group.id, c.id || null) }}>
            <div className="db-col-head"><Chip name={c.name} color={c.color} /><span className="muted small">{items.length}</span></div>
            {items.map((r) => <Card key={r.id} row={r} db={db} view={view} dbId={dbId} draggable />)}
            <button className="db-new-row" onClick={() => addRow(dbId, { ...defaultsFromFilters(view), ...(c.id ? { [group.id]: c.id } : {}) })}><Icon name="plus" size={14} /> New</button>
          </div>
        )
      })}
    </div>
  )
}

function GalleryView({ dbId, db, view, rows }: { dbId: string; db: DbSchema; view: DbView; rows: Page[] }): JSX.Element {
  return (
    <div className="db-gallery">
      {rows.map((r) => <Card key={r.id} row={r} db={db} view={view} dbId={dbId} />)}
      <button className="db-card db-card-new" onClick={() => addRow(dbId, defaultsFromFilters(view))}><Icon name="plus" size={16} /> New</button>
    </div>
  )
}

function listFields(db: DbSchema, view: DbView, except?: string): DbProp[] {
  return db.props.filter(p => p.id !== except && (view.cardProps ?? []).includes(p.id))
}

function DatabaseListRow({ row, fields }: { row: Page; fields: DbProp[] }): JSX.Element {
  return <button type="button" className="db-list-row" data-db-row={row.id} onClick={e => openPageTab(row.id, e.altKey)}>
    <span className="db-list-title">{row.icon ? <Glyph value={row.icon} size={14} /> : <Icon name="note" size={14} />} <span className="ellipsis">{row.title || 'Untitled'}</span></span>
    <span className="spacer" />
    {fields.map(p => <PropView key={p.id} prop={p} v={cellValue(getData(), row, p)} />)}
  </button>
}

function ListView({ dbId, db, view, rows }: { dbId: string; db: DbSchema; view: DbView; rows: Page[] }): JSX.Element {
  const fields = listFields(db, view)
  return (
    <div className="db-list glass">
      {rows.map(row => <DatabaseListRow key={row.id} row={row} fields={fields} />)}
      <button className="db-new-row" onClick={() => addRow(dbId, defaultsFromFilters(view))}><Icon name="plus" size={14} /> New</button>
    </div>
  )
}

function checkboxOf(db: DbSchema, view: DbView): DbProp | undefined {
  const boxes = db.props.filter(prop => prop.type === 'checkbox')
  return boxes.find(prop => prop.id === view.checkProp) ?? boxes[0]
}

function ChecklistView({ dbId, db, view, rows, viewing }: { dbId: string; db: DbSchema; view: DbView; rows: Page[]; viewing: boolean }): JSX.Element {
  const check = checkboxOf(db, view)
  const fields = listFields(db, view, check?.id)
  return <div className="db-list glass db-checklist">
    {!check && <div className="row wrap gap-sm pad"><span className="muted small">Add a checkbox property to mark records complete.</span>
      {!viewing && <Button small icon="plus" onClick={() => addProp(dbId, 'checkbox', 'Done')}>Add checkbox</Button>}
    </div>}
    {rows.map(row => <div key={row.id} className="db-checklist-row">
      {check && <input type="checkbox" aria-label={`${check.name} for ${row.title || 'Untitled'}`} checked={!!row.props?.[check.id]} onChange={e => setRowProp(row.id, check.id, e.target.checked)} />}
      <DatabaseListRow row={row} fields={fields} />
    </div>)}
    <button type="button" className="db-new-row" onClick={() => addRow(dbId, defaultsFromFilters(view))}><Icon name="plus" size={14} /> New</button>
  </div>
}

function SectionsView({ dbId, db, view, rows }: { dbId: string; db: DbSchema; view: DbView; rows: Page[] }): JSX.Element {
  const group = db.props.find(p => p.id === view.groupBy && (p.type === 'status' || p.type === 'select'))
  if (!group) return <ListView dbId={dbId} db={db} view={view} rows={rows} />
  const fields = listFields(db, view, group.id)
  const options = group.options ?? []
  const buckets = new Map<string, Page[]>(options.map(option => [option.id, []]))
  const uncategorized: Page[] = []
  for (const row of rows) {
    const items = buckets.get(row.props?.[group.id]) ?? uncategorized
    items.push(row)
  }
  return <div className="db-sections">
    {[...options, { id: '', name: 'Uncategorized' }].map(option => {
      const items = buckets.get(option.id) ?? uncategorized
      if (!items.length && !option.id) return null
      return <details className="db-section" key={option.id} open>
        <summary><Icon name="chevron-right" size={14} /><strong>{option.name}</strong><span className="muted small">{items.length}</span></summary>
        <div className="db-list">
          {items.map(row => <DatabaseListRow key={row.id} row={row} fields={fields} />)}
          <button type="button" className="db-new-row" onClick={() => addRow(dbId, { ...defaultsFromFilters(view), [group.id]: option.id || null })}><Icon name="plus" size={14} /> New</button>
        </div>
      </details>
    })}
  </div>
}

const dayDiff = (a: string, b: string): number => Math.round((parseDay(a).getTime() - parseDay(b).getTime()) / 86400000)

function TimelineView({ dbId, db, view, rows }: { dbId: string; db: DbSchema; view: DbView; rows: Page[] }): JSX.Element {
  const startP = db.props.find((p) => p.id === view.dateProp && p.type === 'date')
  const endP = db.props.find((p) => p.id === view.endProp && p.type === 'date' && p.id !== view.dateProp)
  const [zoom, setZoom] = useState<'week' | 'month' | 'quarter'>('month')
  const t = today()
  const [from, setFrom] = useState(() => addDays(t, -7))
  const [drag, setDrag] = useState<{ id: string; dx: number; mode: 'move' | 'end' } | null>(null)
  if (!startP) return <div className="muted pad">Pick a Date property to place rows on the timeline.</div>
  const dw = zoom === 'week' ? 64 : zoom === 'month' ? 30 : 12
  const span = zoom === 'week' ? 21 : zoom === 'month' ? 56 : 120
  const days = Array.from({ length: span }, (_, i) => addDays(from, i))
  const dated = rows.filter((r) => typeof r.props?.[startP.id] === 'string')
  const undated = rows.filter((r) => typeof r.props?.[startP.id] !== 'string')
  const startDrag = (e: React.PointerEvent, r: Page, mode: 'move' | 'end'): void => {
    e.preventDefault()
    e.stopPropagation()
    const x0 = e.clientX
    let moved = 0
    const move = (ev: PointerEvent): void => { moved = ev.clientX - x0; setDrag({ id: r.id, dx: moved, mode }) }
    const up = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setDrag(null)
      const n = Math.round(moved / dw)
      if (Math.abs(moved) < 4) { if (mode === 'move') openPageTab(r.id, e.altKey); return }
      if (!n) return
      const s0 = r.props?.[startP.id] as string
      const e0 = (endP && (r.props?.[endP.id] as string)) || s0
      if (mode === 'move') {
        setRowProp(r.id, startP.id, addDays(s0, n))
        if (endP && r.props?.[endP.id]) setRowProp(r.id, endP.id, addDays(e0, n))
      } else if (endP) {
        const ne = addDays(e0, n)
        setRowProp(r.id, endP.id, ne < s0 ? s0 : ne)
      }
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  return (
    <div className="db-timeline glass">
      <div className="row gap-sm db-cal-nav">
        <button className="icon-btn" onClick={() => setFrom(addDays(from, -Math.round(span / 2)))}><Icon name="left" size={14} /></button>
        <button className="link small" onClick={() => setFrom(addDays(t, -7))}>Today</button>
        <button className="icon-btn" onClick={() => setFrom(addDays(from, Math.round(span / 2)))}><Icon name="right" size={14} /></button>
        <div className="spacer" />
        <Segmented small value={zoom} onChange={setZoom} options={[{ value: 'week', label: 'Weeks' }, { value: 'month', label: 'Months' }, { value: 'quarter', label: 'Quarters' }]} />
      </div>
      <div className="tl-scroll">
        <div className="tl-grid" style={{ width: 220 + span * dw }}>
          <div className="tl-head">
            <div className="tl-name-col" />
            {days.map((d) => {
              const dt = parseDay(d)
              const first = dt.getDate() === 1 || d === from
              return (
                <div key={d} className={`tl-day ${d === t ? 'today' : ''} ${dt.getDay() === 0 || dt.getDay() === 6 ? 'weekend' : ''}`} style={{ width: dw }}>
                  {first && <span className="tl-month">{MONTHS_LONG[dt.getMonth()].slice(0, 3)} {dt.getFullYear() !== parseDay(t).getFullYear() ? dt.getFullYear() : ''}</span>}
                  {(zoom !== 'quarter' || dt.getDay() === 1) && <span className="tl-num">{dt.getDate()}</span>}
                </div>
              )
            })}
          </div>
          {dated.map((r) => {
            const s0 = r.props?.[startP.id] as string
            const e0 = (endP && (r.props?.[endP.id] as string)) || s0
            let a = dayDiff(s0, from)
            let b = dayDiff(e0 < s0 ? s0 : e0, from)
            const dx = drag?.id === r.id ? drag.dx : 0
            const color = optionOf(db.props.find((p) => p.type === 'status') ?? db.props.find((p) => p.type === 'select') ?? ({} as DbProp), r.props?.[(db.props.find((p) => p.type === 'status') ?? db.props.find((p) => p.type === 'select'))?.id ?? ''])?.color
            const visible = b >= 0 && a < span
            const cutL = a < 0
            const cutR = b >= span
            a = Math.max(0, a)
            b = Math.min(span - 1, b)
            return (
              <div key={r.id} className="tl-row">
                <button className="tl-name-col ellipsis" onClick={e => openPageTab(r.id, e.altKey)}>{r.icon && <Glyph value={r.icon} size={13} />} {r.title || 'Untitled'}</button>
                <div className="tl-track" style={{ width: span * dw }}>
                  {days.map((d) => <span key={d} className={`tl-cell ${d === t ? 'today' : ''}`} style={{ width: dw }} />)}
                  {visible && (
                    <div className={`tl-bar ${drag?.id === r.id ? 'dragging' : ''} ${cutL ? 'cut-l' : ''} ${cutR ? 'cut-r' : ''}`} style={{ left: a * dw + 2 + (drag?.mode === 'move' ? dx : 0), width: Math.max(dw - 4, (b - a + 1) * dw - 4 + (drag?.mode === 'end' ? dx : 0)), ['--c' as any]: color ?? 'var(--accent)' }}
                      onPointerDown={(e) => startDrag(e, r, 'move')} title={`${friendlyDay(s0)}${e0 !== s0 ? ' – ' + friendlyDay(e0) : ''}`}>
                      <span className="ellipsis">{r.title || 'Untitled'}</span>
                      {endP && <span className="tl-handle" onPointerDown={(e) => startDrag(e, r, 'end')} />}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
      {undated.length > 0 && (
        <div className="tl-undated">
          <span className="section-label">No date</span>
          {undated.map((r) => <button key={r.id} className="db-rel-chip link" title="Put on today" onClick={() => setRowProp(r.id, startP.id, t)}><Icon name="plus" size={11} />{r.title || 'Untitled'}</button>)}
        </div>
      )}
      <button className="db-new-row" onClick={() => addRow(dbId, { ...defaultsFromFilters(view), [startP.id]: t })}><Icon name="plus" size={14} /> New</button>
    </div>
  )
}

function ChartView({ db, view, rows }: { db: DbSchema; view: DbView; rows: Page[] }): JSX.Element {
  const c = view.chart ?? { kind: 'bar', by: null, value: null, fn: 'count' }
  const data = chartData(getData(), db, rows, c)
  return (
    <div className="db-chart glass">
      <div className="db-chart-title">{chartTitleOf(db, c)}</div>
      <ChartSvg data={data} kind={c.kind} height={c.kind === 'donut' ? 220 : 260} />
    </div>
  )
}

function ChartSettings({ dbId, db, view }: { dbId: string; db: DbSchema; view: DbView }): JSX.Element {
  const c = view.chart ?? { kind: 'bar' as const, by: null, value: null, fn: 'count' as const }
  const set = (p: Partial<typeof c>): void => updateView(dbId, view.id, (v) => { v.chart = { ...c, ...p } })
  const nums = db.props.filter((p) => p.type === 'number' || p.type === 'progress' || isComputed(p.type))
  return (
    <div className="form-grid">
      <label>Chart</label><Segmented small value={c.kind} onChange={(v) => set({ kind: v })} options={[{ value: 'bar', label: 'Bars' }, { value: 'hbar', label: 'Rows' }, { value: 'line', label: 'Line' }, { value: 'donut', label: 'Donut' }]} />
      <label>Split by</label>
      <select className="input input-sm" value={c.by ?? ''} onChange={(e) => set({ by: e.target.value || null })}>
        <option value="">Nothing (one total)</option>
        {chartGroupable(db).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <label>Show</label>
      <select className="input input-sm" value={c.fn === 'count' ? 'count' : `${c.fn}:${c.value ?? ''}`} onChange={(e) => { const v = e.target.value; if (v === 'count') set({ fn: 'count', value: null }); else { const [fn, id] = v.split(':'); set({ fn: fn as 'sum' | 'avg', value: id }) } }}>
        <option value="count">Number of rows</option>
        {nums.flatMap((p) => [<option key={'s' + p.id} value={`sum:${p.id}`}>Total {p.name}</option>, <option key={'a' + p.id} value={`avg:${p.id}`}>Average {p.name}</option>])}
      </select>
    </div>
  )
}

function CalendarView({ dbId, db, view, rows }: { dbId: string; db: DbSchema; view: DbView; rows: Page[] }): JSX.Element {
  const weekStart = useData((d) => d.settings.weekStart)
  const dateProp = db.props.find((p) => p.id === view.dateProp && p.type === 'date')
  const [ym, setYm] = useState(today().slice(0, 7))
  if (!dateProp) return <div className="muted pad">Pick a Date property to show rows on a calendar.</div>
  const [y, m] = ym.split('-').map(Number)
  const first = `${ym}-01`
  const start = weekStartOf(first, weekStart)
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i))
  const shift = (n: number): void => { const d = new Date(y, m - 1 + n, 1); setYm(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`) }
  const t = today()
  return (
    <div className="db-cal glass">
      <div className="row gap-sm db-cal-nav">
        <button className="icon-btn" onClick={() => shift(-1)}><Icon name="left" size={14} /></button>
        <span className="strong">{MONTHS_LONG[m - 1]} {y}</span>
        <button className="icon-btn" onClick={() => shift(1)}><Icon name="right" size={14} /></button>
        <button className="link small" onClick={() => setYm(t.slice(0, 7))}>Today</button>
      </div>
      <div className="db-cal-grid">
        {Array.from({ length: 7 }, (_, i) => <div key={i} className="db-cal-dow">{DAYS_SHORT[(i + weekStart) % 7]}</div>)}
        {days.map((k) => (
          <div key={k} className={`db-cal-day ${k.slice(0, 7) !== ym ? 'other' : ''} ${k === t ? 'today' : ''}`}
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const id = e.dataTransfer.getData('text/row'); if (id) setRowProp(id, dateProp.id, k) }}
            onDoubleClick={() => addRow(dbId, { ...defaultsFromFilters(view), [dateProp.id]: k })}>
            <span className="db-cal-num">{parseDay(k).getDate()}</span>
            {rows.filter((r) => r.props?.[dateProp.id] === k).map((r) => (
              <button key={r.id} className="db-cal-item" data-db-row={r.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/row', r.id)} onClick={e => openPageTab(r.id, e.altKey)}>{r.title || 'Untitled'}</button>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

// ---------- toolbar popovers ----------
function FilterEditor({ dbId, db, view }: { dbId: string; db: DbSchema; view: DbView }): JSX.Element {
  const filters = view.filters ?? []
  const setF = (fn: (f: DbFilter[]) => void): void => updateView(dbId, view.id, (v) => { v.filters = v.filters ?? []; fn(v.filters) })
  const propsAll: { id: string; name: string; type: PropType | 'title' }[] = [{ id: TITLE, name: 'Name', type: 'title' }, ...db.props]
  return (
    <div className="db-filters">
      {filters.map((f, i) => {
        const p = propsAll.find((x) => x.id === f.prop) ?? propsAll[0]
        const real = db.props.find((x) => x.id === f.prop)
        const ops = filterOps(p.type)
        const needsValue = !['empty', 'notEmpty', 'checked', 'unchecked'].includes(f.op)
        return (
          <div key={f.id} className="row gap-xs">
            <select className="input input-sm" value={f.prop} onChange={(e) => setF((l) => { const np = propsAll.find((x) => x.id === e.target.value)!; l[i] = { ...l[i], prop: np.id, op: filterOps(np.type)[0].op, value: '' } })}>
              {propsAll.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
            <select className="input input-sm" value={f.op} onChange={(e) => setF((l) => { l[i].op = e.target.value as DbFilter['op'] })}>
              {ops.map((o) => <option key={o.op} value={o.op}>{o.label}</option>)}
            </select>
            {needsValue && (real && hasOptions(real.type) ? (
              <select className="input input-sm" value={f.value ?? ''} onChange={(e) => setF((l) => { l[i].value = e.target.value })}>
                <option value="">Choose…</option>
                {(real.options ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            ) : (
              <input className="input input-sm w-120" type={real?.type === 'date' ? 'date' : real && ['number', 'progress'].includes(real.type) ? 'number' : 'text'} value={f.value ?? ''} onChange={(e) => setF((l) => { l[i].value = e.target.value })} />
            ))}
            <button className="icon-btn" onClick={() => setF((l) => { l.splice(i, 1) })}><Icon name="x" size={13} /></button>
          </div>
        )
      })}
      <Button small kind="ghost" icon="plus" onClick={() => setF((l) => { l.push({ id: uid(), prop: TITLE, op: 'contains', value: '' }) })}>Add filter</Button>
    </div>
  )
}

function PropsEditor({ dbId, db, view }: { dbId: string; db: DbSchema; view: DbView }): JSX.Element {
  const cardish = view.type !== 'table' && view.type !== 'calendar'
  return (
    <div className="db-props-editor">
      <div className="section-label">{cardish ? 'Shown on cards' : 'Visible properties'}</div>
      {db.props.map((p) => {
        const on = cardish ? (view.cardProps ?? []).includes(p.id) : !(view.hidden ?? []).includes(p.id)
        return (
          <label key={p.id} className="db-prop-toggle">
            <Icon name={propTypeInfo(p.type).icon} size={13} />
            <span className="grow">{p.name}</span>
            <input type="checkbox" checked={on} onChange={(e) => updateView(dbId, view.id, (v) => {
              if (cardish) v.cardProps = e.target.checked ? [...(v.cardProps ?? []), p.id] : (v.cardProps ?? []).filter((x) => x !== p.id)
              else v.hidden = e.target.checked ? (v.hidden ?? []).filter((x) => x !== p.id) : [...(v.hidden ?? []), p.id]
            })} />
          </label>
        )
      })}
    </div>
  )
}

function ToolbarPop({ icon, label, active, children }: { icon: string; label: string; active?: boolean; children: React.ReactNode }): JSX.Element {
  const [el, setEl] = useState<HTMLElement | null>(null)
  return (
    <>
      <Button small kind={active ? 'default' : 'ghost'} icon={icon} onClick={(e) => setEl(e.currentTarget as HTMLElement)}>{label}</Button>
      {el && <Popover anchor={el} align="end" onClose={() => setEl(null)} width={440}><div className="pad">{children}</div></Popover>}
    </>
  )
}

function ImportDatabaseRows({dbId,onClose}:{dbId:string;onClose:()=>void}):JSX.Element {
  const [text,setText]=useState('')
  const [format,setFormat]=useState('csv')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const read=():string[][]=>{
    if(format==='csv')return parseCsv(text)
    if(format==='text')return [['Name'],...text.split(/\r?\n/).filter(line=>line.trim()).map(line=>[line.trim()])]
    const values:unknown=JSON.parse(text)
    if(!Array.isArray(values)||values.some(row=>!row||Array.isArray(row)||typeof row!=='object'))throw Error('Use a JSON array of objects.')
    const columns=[...new Set(values.flatMap(row=>Object.keys(row)))]
    return [columns,...values.map(row=>columns.map(key=>row[key]==null?'':typeof row[key]==='object'?JSON.stringify(row[key]):String(row[key])))]
  }
  const save=()=>{
    try{
      const [header,...rows]=read()
      if(!header?.length||!rows.length)throw Error('Add a header and at least one row.')
      if(rows.length>10000||header.length>100||rows.some(row=>row.length>header.length))throw Error('Use up to 10,000 rows and 100 columns with a header for each column.')
      act(data=>{
        const page=data.pages[dbId]
        if(!page?.db||page.locked||page.deletedAt)return
        const columns=header.slice(1).map((heading,index)=>{
          const name=heading.trim()||'Column '+(index+2)
          const existing=page.db!.props.find(prop=>prop.type==='text'&&prop.name===name)
          if(existing)return existing.id
          const id=uid()
          page.db!.props.push({id,name,type:'text'})
          return id
        })
        const last=rowsOf(data,dbId).at(-1)
        const offset=(last?.rowOrder??last?.createdAt??-1)+1
        const now=Date.now()
        rows.forEach(([title,...cells],index)=>{
          const id=uid()
          const props=Object.fromEntries(columns.map((key,i)=>[key,cells[i]??'']))
          data.pages[id]={id,title,icon:'',type:'doc',parentId:null,children:[],createdAt:now,updatedAt:now,deletedAt:null,
            blocks:[{id:uid(),type:'p',text:''}],expanded:false,view:{},rowOf:dbId,rowOrder:offset+index,props}
        })
        page.updatedAt=now
      })
      onClose()
    }catch(cause){setError(cause instanceof Error?cause.message:'Could not read the data.')}
  }
  return <Modal title="Import database rows" onClose={onClose}><div className="modal-body">
    <label>Format<select className="input" value={format} onChange={event=>setFormat(event.target.value)}><option value="csv">Spreadsheet or CSV</option><option value="json">JSON records</option><option value="text">Plain text, one entry per line</option></select></label>
    <label>Choose file<input type="file" accept=".xlsx,.csv,.json,.txt" disabled={busy} onChange={event=>{
      const file=event.currentTarget.files?.[0];if(!file)return
      if(file.size>5_000_000){setError('Choose a file smaller than 5 MB.');return}
      const extension=file.name.split('.').at(-1)?.toLowerCase()
      setError('')
      if(extension==='xlsx'){
        setBusy(true)
        void (async()=>{
          const {Workbook}=await import('exceljs')
          const book=new Workbook()
          await book.xlsx.load(await file.arrayBuffer())
          const sheet=book.worksheets[0]
          if(!sheet||sheet.rowCount>10001||sheet.columnCount>100)throw Error('Choose a workbook with up to 10,000 data rows and 100 columns.')
          const lines:string[]=[]
          sheet.eachRow({includeEmpty:false},row=>{
            lines.push(Array.from({length:sheet.columnCount},(_,index)=>'"'+row.getCell(index+1).text.replace(/"/g,'""')+'"').join(','))
          })
          setFormat('csv');setText(lines.join('\n'))
        })().catch(cause=>setError(cause instanceof Error?cause.message:'Could not read the workbook.')).finally(()=>setBusy(false))
        return
      }
      setFormat(extension==='json'?'json':extension==='txt'?'text':'csv')
      void file.text().then(setText).catch(()=>setError('Could not read the file.'))
    }}/></label>
    <label>Or paste the data<textarea className="input" rows={8} disabled={busy} value={text} onChange={event=>setText(event.target.value)}/></label>
    {error&&<p role="alert">{error}</p>}
  </div><div className="modal-foot"><Button onClick={onClose}>Cancel</Button><Button kind="primary" disabled={busy||!text.trim()} onClick={save}>Import rows</Button></div></Modal>
}

// ---------- the database ----------
/** A database with its views. Used as a page and inside dashboard widgets. */
export function DatabaseView({ dbId, viewId, embedded, layoutReadOnly, hideToolbar, compact }: {
  dbId: string; viewId?: string; embedded?: boolean; layoutReadOnly?: boolean; hideToolbar?: boolean; compact?: boolean
}): JSX.Element {
  const page = useData((d) => d.pages[dbId])
  const all = useData((d) => d.pages)
  const rows = useMemo(() => Object.values(all).filter((p) => p.rowOf === dbId && !p.deletedAt && !p.template).sort((a, b) => (a.rowOrder ?? a.createdAt) - (b.rowOrder ?? b.createdAt)), [all, dbId])
  const parentViewing = useContext(LayoutViewContext)
  const [q, setQ] = useState('')
  const [viewEl, setViewEl] = useState<{ el: HTMLElement; id: string } | null>(null)
  const [addEl, setAddEl] = useState<HTMLElement | null>(null)
  const [importing,setImporting]=useState(false)
  const [recordMenu,setRecordMenu]=useState<{point:{x:number;y:number};row:Page}|null>(null)
  const [record,setRecord]=useState<Page|null>(null)
  const [tplEl, setTplEl] = useState<HTMLElement | null>(null)
  const renaming = useRef<string | null>(null)
  const [, force] = useState(0)
  const db = page?.db
  if (!page || page.deletedAt || !db) return <div className="muted pad">This database no longer exists.</div>
  const activeId: string = viewId ?? page.view?.activeView ?? db.views[0]?.id
  const view = db.views.find((v) => v.id === activeId) ?? db.views[0]
  const shown = viewRows(rows, db, view, q)
  const setActive = (id: string): void => act((d) => { const p = d.pages[dbId]; p.view = { ...(p.view ?? {}), activeView: id } }, { history: false })
  const viewMenu = (v: DbView): MenuItem[] => [
    { label: 'Rename', icon: 'edit', onClick: () => { renaming.current = v.id; force((n) => n + 1) } },
    ...VIEW_TYPES.filter(t => t.type !== 'list').map((t) => ({ label: `Layout: ${t.name}`, checked: v.type === t.type, onClick: () => updateView(dbId, v.id, (x) => {
      x.type = t.type
      if ((t.type === 'board' || t.type === 'sections') && !x.groupBy) x.groupBy = (db.props.find((p) => p.type === 'status') ?? db.props.find((p) => p.type === 'select'))?.id ?? null
      if ((t.type === 'calendar' || t.type === 'timeline') && !x.dateProp) x.dateProp = db.props.find((p) => p.type === 'date')?.id ?? null
      if (t.type === 'chart' && !x.chart) x.chart = { kind: 'bar', by: (db.props.find((p) => p.type === 'status') ?? db.props.find((p) => p.type === 'select'))?.id ?? null, value: null, fn: 'count' }
      if (!x.cardProps) x.cardProps = db.props.slice(0, 3).map((p) => p.id)
    }) })),
    { divider: true, label: '' },
    { label: 'Duplicate view', icon: 'copy', onClick: () => updateDb(dbId, (s) => { const i = s.views.findIndex((x) => x.id === v.id); s.views.splice(i + 1, 0, { ...structuredClone(v), id: uid(), name: v.name + ' copy' }) }) },
    { label: 'Delete view', icon: 'trash', danger: true, disabled: db.views.length < 2, onClick: () => confirmAction({
        title: 'Delete database view?',
        message: 'This removes the view and its saved layout and filters. The database rows stay in place.',
        action: 'Delete view',
        confirm: () => updateDb(dbId, s => { if (s.views.length > 1) s.views = s.views.filter(x => x.id !== v.id) })
      }) }
  ]
  const compactTabs = db.views.length > 5
  const renameField = (v: DbView): JSX.Element => (
    <input key={v.id} className="input input-sm w-120" aria-label="View name" autoFocus defaultValue={v.name} onBlur={e => {
      const name = e.target.value.trim()
      if (name) updateView(dbId, v.id, x => { x.name = name })
      renaming.current = null
      force(k => k + 1)
    }} onKeyDown={e => {
      if (e.key === 'Escape') e.currentTarget.value = v.name
      if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
    }} />
  )
  const groupable = db.props.filter((p) => p.type === 'select' || p.type === 'status')
  const checkboxes = view.type === 'checklist' ? db.props.filter(p => p.type === 'checkbox') : []
  const dates = db.props.filter((p) => p.type === 'date')
  const viewing = parentViewing || layoutReadOnly || !!page.locked
  const appearance = view.appearance ?? {}
  const setAppearance = (patch: NonNullable<DbView['appearance']>): void => {
    if (!viewing) updateView(dbId, view.id, next => { next.appearance = { ...next.appearance, ...patch } })
  }
  return (
    <div className={'db' + (embedded ? ' embedded' : '') + (appearance.stripe ? ' db-striped' : '')}
      onContextMenu={event=>{
        if(event.defaultPrevented||!(event.target instanceof Element))return
        const id=event.target.closest<HTMLElement>('[data-db-row]')?.dataset.dbRow
        const row=shown.find(item=>item.id===id)
        if(!row)return
        event.preventDefault();event.stopPropagation();setRecordMenu({point:{x:event.clientX,y:event.clientY},row})
      }}
      data-db-border={appearance.border === false ? 'off' : 'on'} data-db-density={compact ? 'compact' : appearance.density ?? 'comfortable'}
      style={appearance.corners === undefined ? undefined : { '--db-rounding': appearance.corners + 'px' } as React.CSSProperties}>
      {!hideToolbar && <div className="db-toolbar">
        {!viewId && (
          <div className="db-tabs">
            {compactTabs ? <>
              {!viewing && renaming.current === view.id ? renameField(view) : <SourceSelect label="Database view" value={view.id}
                onChange={setActive} options={db.views.map(item => ({
                  value: item.id, label: item.name, detail: VIEW_TYPES.find(type => type.type === item.type)?.name
                }))} />}
              {!viewing && <button className="icon-btn" title="Current view options" aria-label="Current view options"
                onClick={e => setViewEl({ el: e.currentTarget, id: view.id })}><Icon name="more" size={14} /></button>}
            </> : db.views.map(v => !viewing && renaming.current === v.id ? renameField(v) :
              <button key={v.id} aria-pressed={v.id === view.id} className={'db-tab' + (v.id === view.id ? ' active' : '')}
                onClick={e => { if (v.id === view.id && !viewing) setViewEl({ el: e.currentTarget, id: v.id }); else setActive(v.id) }}>
                <Icon name={VIEW_TYPES.find(t => t.type === v.type)?.icon ?? 'table'} size={13} />{v.name}
              </button>
            )}
            {!viewing && <button className="icon-btn" title="Add a view" onClick={(e) => setAddEl(e.currentTarget)}><Icon name="plus" size={14} /></button>}
          </div>
        )}
        <div className="spacer" />
        {!embedded && <div className="search-mini"><Icon name="search" size={13} /><input placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} /></div>}
        {!viewing && <ToolbarPop icon="palette" label="Database appearance">
          <div className="db-appearance-fields">
            <label>Corner roundness <input type="range" min={0} max={32} value={appearance.corners ?? 16}
              onChange={e => setAppearance({ corners: Number(e.target.value) })} /></label>
            <label><input type="checkbox" checked={appearance.border !== false}
              onChange={e => setAppearance({ border: e.target.checked })} /> Show borders</label>
            {view.type === 'table' && <label><input type="checkbox" checked={!!appearance.stripe}
              onChange={e => setAppearance({ stripe: e.target.checked })} /> Alternate row shading</label>}
            <label>Row spacing <select className="input input-sm" value={appearance.density ?? 'comfortable'}
              onChange={e => setAppearance({ density: e.target.value === 'compact' ? 'compact' : 'comfortable' })}>
              <option value="comfortable">Comfortable</option><option value="compact">Compact</option>
            </select></label>
            <Button small disabled={!view.appearance} onClick={() => confirmAction({
              title: 'Reset this view’s appearance?', message: 'The shared appearance will replace your saved styling.',
              action: 'Reset style', confirm: () => updateView(dbId, view.id, next => { delete next.appearance })
            })}>Reset style</Button>
          </div>
        </ToolbarPop>}
        {!viewing && <>
        <ToolbarPop icon="filter" label={(view.filters ?? []).length ? `Filter ${(view.filters ?? []).length}` : 'Filter'} active={!!(view.filters ?? []).length}><FilterEditor dbId={dbId} db={db} view={view} /></ToolbarPop>
        <ToolbarPop icon="sort" label="Sort" active={!!view.sort}>
          <div className="row gap-xs">
            <select className="input input-sm" value={view.sort?.prop ?? ''} onChange={(e) => updateView(dbId, view.id, (v) => { v.sort = e.target.value ? { prop: e.target.value, dir: v.sort?.dir ?? 'asc' } : null })}>
              <option value="">Manual order</option>
              <option value={TITLE}>Name</option>
              {db.props.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            {view.sort && <select className="input input-sm" value={view.sort.dir} onChange={(e) => updateView(dbId, view.id, (v) => { if (v.sort) v.sort.dir = e.target.value as 'asc' | 'desc' })}><option value="asc">Ascending</option><option value="desc">Descending</option></select>}
          </div>
        </ToolbarPop>
        {(view.type === 'board' || view.type === 'sections') && (
          <select className="input input-sm db-select" title="Group by" value={view.groupBy ?? ''} onChange={(e) => updateView(dbId, view.id, (v) => { v.groupBy = e.target.value || null })}>
            <option value="">Group by…</option>
            {groupable.map((p) => <option key={p.id} value={p.id}>Group: {p.name}</option>)}
          </select>
        )}
        {checkboxes.length > 1 && <select className="input input-sm db-select" aria-label="Completion property" value={checkboxOf(db, view)?.id ?? ''} onChange={e => updateView(dbId, view.id, v => { v.checkProp = e.target.value })}>
          {checkboxes.map(p => <option key={p.id} value={p.id}>Complete with {p.name}</option>)}
        </select>}
        {view.type === 'calendar' && (
          <select className="input input-sm db-select" title="Date property" value={view.dateProp ?? ''} onChange={(e) => updateView(dbId, view.id, (v) => { v.dateProp = e.target.value || null })}>
            <option value="">Date property…</option>
            {dates.map((p) => <option key={p.id} value={p.id}>By {p.name}</option>)}
          </select>
        )}
        {view.type === 'timeline' && <>
          <select className="input input-sm db-select" title="Starts" value={view.dateProp ?? ''} onChange={(e) => updateView(dbId, view.id, (v) => { v.dateProp = e.target.value || null })}>
            <option value="">Starts on…</option>
            {dates.map((p) => <option key={p.id} value={p.id}>Starts: {p.name}</option>)}
          </select>
          <select className="input input-sm db-select" title="Ends" value={view.endProp ?? ''} onChange={(e) => updateView(dbId, view.id, (v) => { v.endProp = e.target.value || null })}>
            <option value="">Same day</option>
            {dates.filter((p) => p.id !== view.dateProp).map((p) => <option key={p.id} value={p.id}>Ends: {p.name}</option>)}
          </select>
        </>}
        {view.type === 'chart' && <ToolbarPop icon="chart-pie" label="Chart"><ChartSettings dbId={dbId} db={db} view={view} /></ToolbarPop>}
        <ToolbarPop icon="eye" label="Properties"><PropsEditor dbId={dbId} db={db} view={view} /></ToolbarPop>
        </>}
        {!viewing&&<Button small icon="upload" onClick={()=>setImporting(true)}>Import rows</Button>}
        {importing&&<ImportDatabaseRows dbId={dbId} onClose={()=>setImporting(false)}/>}
        <span className="split-btn">
          <Button small kind="primary" icon="plus" onClick={() => { const id = addRow(dbId, defaultsFromFilters(view)); if (view.type !== 'table') openPage(id) }}>New</Button>
          <Button small kind="primary" icon="down" title="Templates" onClick={(e) => setTplEl(e.currentTarget as HTMLElement)} />
        </span>
      </div>}
      {recordMenu&&<Popover anchor={recordMenu.point} onClose={()=>setRecordMenu(null)}><Menu autoFocus onClose={()=>setRecordMenu(null)} items={[{label:'Properties',icon:'info',onClick:()=>setRecord(recordMenu.row)}]}/></Popover>}
      {record&&<RowProperties row={record} onClose={()=>setRecord(null)}/>}
      <ExcelLinkControls dbId={dbId} link={page.view?.excelLink} enabled={!viewing&&!embedded}/>
      {view.type === 'table' && <TableView dbId={dbId} db={db} view={view} rows={shown} viewing={viewing} />}
      {view.type === 'board' && <BoardView dbId={dbId} db={db} view={view} rows={shown} />}
      {view.type === 'gallery' && <GalleryView dbId={dbId} db={db} view={view} rows={shown} />}
      {view.type === 'list' && <ListView dbId={dbId} db={db} view={view} rows={shown} />}
      {view.type === 'checklist' && <ChecklistView dbId={dbId} db={db} view={view} rows={shown} viewing={viewing} />}
      {view.type === 'sections' && <SectionsView dbId={dbId} db={db} view={view} rows={shown} />}
      {view.type === 'calendar' && <CalendarView dbId={dbId} db={db} view={view} rows={shown} />}
      {view.type === 'timeline' && <TimelineView dbId={dbId} db={db} view={view} rows={shown} />}
      {view.type==='form'&&<EntryForm key={dbId+view.id} dbId={dbId} db={db} view={view}/>}
      {view.type === 'chart' && <ChartView db={db} view={view} rows={shown} />}
      {tplEl && <Popover anchor={tplEl} align="end" onClose={() => setTplEl(null)}><Menu onClose={() => setTplEl(null)} items={[
        ...templatesOf(getData(), dbId).map((t) => ({ label: t.title || 'Untitled', icon: 'file-text', onClick: () => { const id = addRowFrom(dbId, t.id, defaultsFromFilters(view)); openPage(id) } })),
        ...(templatesOf(getData(), dbId).length ? [{ divider: true, label: '' }] : []),
        ...(viewing ? [] : [
          ...templatesOf(getData(), dbId).map(t => ({ label: 'Edit ' + (t.title || 'Untitled'), icon: 'edit', onClick: () => openPage(t.id) })),
          { label: 'New template', icon: 'plus', onClick: () => openPage(addTemplate(dbId)) }
        ])
      ]} /></Popover>}
      {viewEl && !viewing && <Popover anchor={viewEl.el} onClose={() => setViewEl(null)}><Menu items={viewMenu(db.views.find((v) => v.id === viewEl.id) ?? view)} onClose={() => setViewEl(null)} /></Popover>}
      {addEl && !viewing && <Popover anchor={addEl} onClose={() => setAddEl(null)}><Menu items={VIEW_TYPES.filter(t => t.type !== 'list').map((t) => ({ label: t.name, icon: t.icon, onClick: () => { const nv = newView(t.type, db); updateDb(dbId, (s) => { s.views.push(nv) }); setActive(nv.id) } }))} onClose={() => setAddEl(null)} /></Popover>}
    </div>
  )
}

export function DatabasePage({ pageId }: { pageId: string }): JSX.Element {
  return <DatabaseView dbId={pageId} />
}

export function DesktopDatabasePanel({ dbId, viewId, display, preview }: {
  dbId: string; viewId?: string; display?: unknown; preview?: boolean
}): JSX.Element {
  const [expanded, setExpanded] = useState(false)
  const page = useData(d => d.pages[dbId])
  if (!page?.db || page.deletedAt) return <div className="w-missing">Database unavailable.</div>
  const options = databaseDisplay(display)
  const selected = [options.viewId, viewId].find(id => page.db?.views.some(view => view.id === id))
  const title = page.title || 'Database'
  const external = options.mode === 'on-click' && !preview
  const visible = options.mode === 'inline' || (expanded && !external)
  const open = (): void => {
    if (!external) { setExpanded(value => !value); return }
    setOverlay('databasePreview', { dbId, display: { ...options, viewId: selected } })
    void api.showMain().catch(() => {})
  }
  return <div className="desktop-db-shell" data-expanded={visible}>
    {options.mode !== 'inline' && <button type="button" className="desktop-db-trigger"
      aria-expanded={external ? undefined : visible} aria-haspopup={external ? 'dialog' : undefined}
      data-widget-action={external ? 'Open database' : visible ? 'Collapse database' : 'Expand database'}
      onClick={open}>
      <Icon name="database" size={18} /><strong className="ellipsis">{title}</strong>
      <Icon name={external ? 'external-link' : visible ? 'chevron-up' : 'chevron-down'} size={15} />
    </button>}
    {visible && <div className="w-scroll"><DatabaseView dbId={dbId} viewId={selected} embedded compact={options.compact} hideToolbar={options.hideToolbar} /></div>}
  </div>
}

export function DatabasePreviewDialog(): JSX.Element | null {
  const args = useApp(s => s.overlayArg)
  const page = useData(d => d.pages[args?.dbId])
  if (!args?.dbId) return null
  const options = databaseDisplay(args.display)
  const viewId = page?.db?.views.some(view => view.id === options.viewId) ? options.viewId : undefined
  return <Modal title={page?.title || 'Database'} width={1000} className="database-preview" onClose={() => setOverlay(null)}>
    <div className="database-preview-body">
      <DatabaseView dbId={args.dbId} viewId={viewId} embedded layoutReadOnly compact={options.compact} hideToolbar={options.hideToolbar} />
    </div>
    {page && !page.deletedAt && <div className="modal-foot"><Button small icon="external-link" onClick={() => { setOverlay(null); openPageTab(page.id) }}>Open database page</Button></div>}
  </Modal>
}

/** Properties panel shown at the top of a row opened as a page. */
export function RowProps({ rowId }: { rowId: string }): JSX.Element | null {
  const row = useData((d) => d.pages[rowId])
  const db = useData((d) => (row?.rowOf ? d.pages[row.rowOf]?.db : undefined))
  if (!row?.rowOf || !db) return null
  return (
    <div className="row-props">
      {row.template && <div className="row-template-note"><Icon name="file-text" size={13} /> Template for new rows <button className="link small" onClick={() => act((d) => { d.pages[rowId].template = undefined })}>Make it a normal row</button></div>}
      {db.props.map((p) => (
        <div key={p.id} className="row-prop">
          <span className="row-prop-name"><Icon name={propTypeInfo(p.type).icon} size={13} />{p.name}</span>
          <div className="row-prop-val"><PropCell row={row} prop={p} dbId={row.rowOf!} inline /></div>
        </div>
      ))}
      <button className="row-prop-add" onClick={() => addProp(row.rowOf!, 'text')}><Icon name="plus" size={13} /> Add a property</button>
    </div>
  )
}

export const friendly = friendlyDay
export const rowsOfDb = rowsOf

function EntryForm({dbId,db,view}:{dbId:string;db:DbSchema;view:DbView}):JSX.Element {
 const [title,setTitle]=useState(''),[fields,setFields]=useState<Record<string,any>>({}),[sent,setSent]=useState(false)
 return <form className="form panel glass" onSubmit={e=>{e.preventDefault();if(!title.trim())return;addRow(dbId,{...defaultsFromFilters(view),...fields},title.trim());setTitle('');setFields({});setSent(true)}}>
 <label>Name<input className="input" required value={title} onChange={e=>{setTitle(e.target.value);setSent(false)}}/></label>
 {db.props.filter(p=>['text','number','checkbox','date','url'].includes(p.type)).map(p=><label key={p.id}>{p.name}<input className="input" type={p.type==='checkbox'?'checkbox':p.type==='number'?'number':p.type==='date'?'date':p.type==='url'?'url':'text'} step={p.type==='number'?'any':undefined} checked={p.type==='checkbox'?!!fields[p.id]:undefined} value={p.type==='checkbox'?undefined:fields[p.id]??''} onChange={e=>setFields({...fields,[p.id]:p.type==='checkbox'?e.target.checked:p.type==='number'&&e.target.value?e.target.valueAsNumber:e.target.value})}/></label>)}
 <button className="btn btn-primary">Submit entry</button>{sent&&<small role="status">Entry saved</small>}</form>
}
