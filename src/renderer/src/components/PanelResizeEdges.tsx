import { resizeEdges, type ResizeEdge } from '../../../shared/desktop-grid'

export function PanelResizeEdges({ onDrag }: {
  onDrag: (event: React.PointerEvent<HTMLSpanElement>, edge: ResizeEdge) => void
}): JSX.Element {
  return <>{resizeEdges.map(edge => <span key={edge} aria-hidden="true" title="Resize panel"
    className="panel-resize-edge" data-edge={edge} onPointerDown={event => onDrag(event, edge)} />)}</>
}
