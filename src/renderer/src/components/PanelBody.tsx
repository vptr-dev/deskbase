import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { panelLayout } from '../../../shared/panel-layout'
import { useData } from '../store'

/** Measure in the panel's document so detached desktop windows use their own viewport. */
export function PanelBody({ desktop, fitToBounds = true, children, config }: { desktop?: boolean; fitToBounds?: boolean; children: ReactNode; config?: Record<string, any> }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const layout = panelLayout(config?.panelLayout)
  const efficient = useData(data=>!!data.settings.efficientPanels)
  const fit = layout.overflow ? layout.overflow === 'fit' : fitToBounds && !efficient
  useLayoutEffect(() => {
    const body = ref.current
    const panel = body?.parentElement
    const win = body?.ownerDocument.defaultView
    if (!fit || !body || !panel || !win) return
    let frame = 0
    const measure = (): void => {
      frame = 0
      if (!body.isConnected || !panel.clientHeight || !panel.clientWidth) return
      const oldTop = body.scrollTop
      const oldLeft = body.scrollLeft
      const parents = [body, ...Array.from(body.children).filter((el): el is HTMLElement => 'offsetHeight' in el)]
      // Respect the chosen text size when it fits. Lists with their own scroll area
      // keep that area; other controls can shrink together down to the readable floor.
      const minimum = (layout.minScale ?? (layout.overflow === 'fit' ? 70 : 90)) / 100
      for (const scale of [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2].filter(scale => scale > minimum).concat(minimum)) {
        body.style.setProperty('--panel-fit', String(scale))
        if (parents.every(el => {
          const style = win.getComputedStyle(el)
          return (style.overflowY === 'auto' && el !== body || el.scrollHeight <= el.clientHeight + 2) &&
            (style.overflowX === 'auto' && el !== body || el.scrollWidth <= el.clientWidth + 2)
        })) break
      }
      body.scrollTop = oldTop
      body.scrollLeft = oldLeft
    }
    const schedule = (): void => { if (!frame) frame = win.requestAnimationFrame(measure) }
    const resize = new ResizeObserver(schedule)
    resize.observe(panel)
    const mutations = new MutationObserver(records => {
      if (records.some(record => record.target !== body || record.type !== 'attributes')) schedule()
    })
    if (!efficient) {
      mutations.observe(body, { attributes: true, attributeFilter: ['class', 'open'], characterData: true, childList: true, subtree: true })
      mutations.observe(panel, { attributes: true, attributeFilter: ['class', 'style'] })
      body.addEventListener('load', schedule, true)
      body.ownerDocument.fonts.addEventListener('loadingdone', schedule)
    }
    measure()
    return () => {
      resize.disconnect(); mutations.disconnect(); win.cancelAnimationFrame(frame)
      body.style.removeProperty('--panel-fit')
      body.removeEventListener('load', schedule, true)
      body.ownerDocument.fonts.removeEventListener('loadingdone', schedule)
    }
  }, [efficient, fit, layout.overflow, layout.scale, layout.padding, layout.width, layout.align, layout.vertical, layout.gap, layout.minScale])
  const style = {
    '--meter-text-scale':Math.max(.7,Math.min(1.25,(Number(config?.meterTextScale)||100)/100)),
    '--meter-text-offset':config?.meterTextPosition==='higher'?'-5px':config?.meterTextPosition==='lower'?'5px':'0px',
    '--panel-content-width': layout.width === undefined ? undefined : `${layout.width}%`,
    '--panel-content-padding': layout.padding === undefined ? undefined : `${layout.padding}px`,
    '--panel-content-scale': layout.scale === undefined ? undefined : layout.scale / 100,
    '--panel-item-gap': layout.gap === undefined ? undefined : `${layout.gap}px`
  } as CSSProperties
  return <div ref={ref} className={desktop ? 'dw-body fit-panel' : 'widget-body fit-panel'} style={style}
    data-meter-value={config?.meterShowValue!==false} data-meter-label={config?.meterShowLabel!==false} data-meter-detail={config?.meterShowDetail!==false}
    data-content-align={layout.align} data-content-vertical={layout.vertical}
    data-content-padding={layout.padding !== undefined || undefined}
    data-content-overflow={layout.overflow}
    data-content-gap={layout.gap !== undefined || undefined}
    data-content-width={layout.width !== undefined && layout.width < 100 ? 'limited' : undefined}>
    {children}
    {layout.caption?.trim() && <div className="panel-caption" data-position={layout.captionPosition ?? 'bottom'}>{layout.caption}</div>}
  </div>
}
