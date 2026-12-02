type Rect = { x:number; y:number; w:number; h:number }
type Panel = Rect & { id:string; group?:string|null; hidden?:boolean }
type Edge = 'top'|'right'|'bottom'|'left'
type Contact = { edge:Edge; from:number; to:number; span:number; gap:number }

function contacts(a:Rect,b:Rect):Contact[] {
  const x=Math.max(a.x,b.x)-a.x, xEnd=Math.min(a.x+a.w,b.x+b.w)-a.x
  const y=Math.max(a.y,b.y)-a.y, yEnd=Math.min(a.y+a.h,b.y+b.h)-a.y
  return [
    ...(xEnd>x ? [
      {edge:'top' as const,from:x,to:xEnd,span:a.w,gap:a.y-b.y-b.h},
      {edge:'bottom' as const,from:x,to:xEnd,span:a.w,gap:b.y-a.y-a.h}
    ] : []),
    ...(yEnd>y ? [
      {edge:'left' as const,from:y,to:yEnd,span:a.h,gap:a.x-b.x-b.w},
      {edge:'right' as const,from:y,to:yEnd,span:a.h,gap:b.x-a.x-a.w}
    ] : [])
  ]
}

export function panelDock(anchor: Rect, incoming: Rect, maxGap=Infinity): {dx:number;dy:number}|undefined {
  const target=contacts(anchor,incoming).filter(edge=>Math.abs(edge.gap)<=maxGap)
    .sort((a,b)=>Math.abs(a.gap)-Math.abs(b.gap))[0]
  if (!target) {
    if (!Number.isFinite(maxGap)) return {dx:anchor.x+anchor.w-incoming.x,dy:anchor.y-incoming.y}
    return
  }
  switch(target.edge){
    case 'top': return {dx:0,dy:target.gap}
    case 'bottom': return {dx:0,dy:-target.gap}
    case 'left': return {dx:target.gap,dy:0}
    case 'right': return {dx:-target.gap,dy:0}
  }
}

export function joinedPanelEdges(panel:Panel, peers:Panel[]) {
  const byEdge:Record<Edge,Contact[]>={top:[],right:[],bottom:[],left:[]}
  if(panel.group)for(const other of peers){
    if(other.id===panel.id || other.group!==panel.group || other.hidden)continue
    for(const edge of contacts(panel,other))if(Math.abs(edge.gap)<=1)byEdge[edge.edge].push(edge)
  }
  const start=(edge:Edge):boolean=>byEdge[edge].some(c=>c.from<=1)
  const end=(edge:Edge):boolean=>byEdge[edge].some(c=>c.to>=c.span-1)
  const full=(edge:Edge):boolean=>{
    const range=byEdge[edge].slice().sort((a,b)=>a.from-b.from)
    let covered=0
    for(const segment of range){
      if(segment.from>covered+1) return false
      covered=Math.max(covered,segment.to)
    }
    return range.length>0 && covered>=range[0].span-1
  }
  return {top:full('top'),right:full('right'),bottom:full('bottom'),left:full('left'),
    corners:[start('top')||start('left'),end('top')||start('right'),end('bottom')||end('right'),start('bottom')||end('left')]}
}
