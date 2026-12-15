export interface ScrollbarStyle { layout:'rounded'|'square'|'hidden'; width:number; length:number; opacity:number }
export const defaultScrollbar:ScrollbarStyle={layout:'rounded',width:8,length:26,opacity:42}

export function scrollbarStyle(input:unknown):ScrollbarStyle {
  const raw=(input??{}) as Partial<ScrollbarStyle>
  const bound=(value:unknown,min:number,max:number,fallback:number):number=>
    typeof value==='number'&&Number.isFinite(value)?Math.round(Math.max(min,Math.min(max,value))):fallback
  return {layout:raw.layout==='square'||raw.layout==='hidden'?raw.layout:'rounded',
    width:bound(raw.width,3,20,8),length:bound(raw.length,12,100,26),opacity:bound(raw.opacity,0,100,42)}
}

export function scrollbarVars(input:unknown):Record<string,string> {
  const style=scrollbarStyle(input)
  return {'--scroll-size':style.layout==='hidden'?'0px':style.width+'px','--scroll-handle-length':style.length+'px',
    '--scroll-handle-round':style.layout==='square'?'0':'999px','--scroll-handle-opacity':style.opacity+'%'}
}
