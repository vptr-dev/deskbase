import { useRef, useState, type ReactNode } from 'react'
import { MIN_COLUMN_WIDTH, resizeColumns } from '../lib/columnLayout'
import { Icon } from './Icon'

interface ResizeSession { divider: number; pointer: number; x: number; widths: number[]; next: number[] }

export function ResizableColumns({ widths, count, locked, onResize, onMerge, renderColumn }: {
  widths?: number[]; count: number; locked?: boolean
  onResize: (widths: number[]) => void; onMerge: (index: number) => void; renderColumn: (index: number) => ReactNode
}): JSX.Element {
  const grid = useRef<HTMLDivElement>(null)
  const active = useRef<ResizeSession | null>(null)
  const [preview, setPreview] = useState<number[]>()
  const values = (!locked ? preview : undefined) ?? (widths?.length === count ? widths : undefined)
  const columns = values ?? Array.from({ length: count }, () => 1)
  const measure = (): number[] => Array.from(grid.current?.children ?? [], col => col.getBoundingClientRect().width)
  const finish = (pointer: number, commit: boolean): void => {
    const drag = active.current
    if (!drag || drag.pointer !== pointer) return
    active.current = null
    setPreview(undefined)
    if (commit && !locked && drag.next !== drag.widths) onResize(drag.next)
  }
  return <div className="cols" ref={grid} style={{ gridTemplateColumns: columns.map(width => `minmax(${MIN_COLUMN_WIDTH}px, ${width}fr)`).join(' ') }}>
    {columns.map((width, index) => <div key={index} className="col">
      {!locked && count > 1 && <button type="button" className="column-merge icon-btn"
        aria-label={`Merge column ${index + 1}`} title="Merge column and keep its blocks"
        onClick={() => onMerge(index)} onKeyDown={e => {
          if (e.key === 'Delete') { e.preventDefault(); e.stopPropagation(); onMerge(index) }
        }}><Icon name="x" size={13} /></button>}
      {renderColumn(index)}
      {!locked && index < count - 1 && <button type="button" className="column-divider" role="separator" tabIndex={0}
        aria-label={`Resize columns ${index + 1} and ${index + 2}`} aria-orientation="vertical" aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={Math.round(100 * width / (width + columns[index + 1]))}
        onPointerDown={event => {
          if (event.button !== 0 || active.current) return
          const measured = measure()
          active.current = { divider: index, pointer: event.pointerId, x: event.clientX, widths: measured, next: measured }
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={event => {
          const drag = active.current
          if (!drag || drag.pointer !== event.pointerId) return
          drag.next = resizeColumns(drag.widths, drag.divider, event.clientX - drag.x)
          setPreview(drag.next)
        }}
        onPointerUp={event => finish(event.pointerId, true)} onPointerCancel={event => finish(event.pointerId, false)}
        onLostPointerCapture={event => finish(event.pointerId, false)}
        onKeyDown={event => {
          if (event.key === 'Escape' && active.current) { finish(active.current.pointer, false); return }
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
          event.preventDefault()
          event.stopPropagation()
          const measured = measure()
          const resized = resizeColumns(measured, index, (event.shiftKey ? 40 : 12) * (event.key === 'ArrowLeft' ? -1 : 1))
          if (resized !== measured) onResize(resized)
        }} />}
    </div>)}
  </div>
}
