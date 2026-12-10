import { useState } from 'react'
import type { WidgetStyle } from '../types'
import { PanelAppearanceFields } from './WidgetConfig'
import { Button, MenuButton, Modal, type MenuItem } from './ui'

export function PanelBulkTools({selecting,count,canPaste,onToggle,onAll,onClear,onCopy,onPaste,actions}: {
  selecting:boolean;count:number;canPaste:boolean;onToggle:()=>void;onAll:()=>void;onClear:()=>void;
  onCopy:()=>void;onPaste:()=>void;actions:MenuItem[]
}):JSX.Element {
  return <div className="panel-bulk-tools row wrap gap-xs">
    <Button small kind="ghost" icon={selecting ? 'check' : 'layers'} onClick={onToggle}>{selecting ? 'Done selecting' : 'Select panels'}</Button>
    {selecting && <>
      <span className="small muted" role="status">{count} selected</span>
      <Button small kind="ghost" onClick={onAll}>Select all</Button>
      {count>0 && <Button small kind="ghost" onClick={onClear}>Clear selection</Button>}
      {count>0 && <Button small icon="copy" onClick={onCopy}>Copy {count===1 ? 'panel' : 'panels'}</Button>}
      {count>1 && <MenuButton title="Bulk edit panels" label="Bulk edit" icon="sliders-horizontal" items={actions} />}
    </>}
    {canPaste && <Button small icon="clipboard" onClick={onPaste}>Paste panels</Button>}
  </div>
}

export function BulkPanelAppearance({count,style,desktop,onClose,onApply}: {
  count:number;style:WidgetStyle;desktop?:boolean;onClose:()=>void;onApply:(patch:Partial<WidgetStyle>)=>void
}):JSX.Element {
  const [draft,setDraft] = useState<Partial<WidgetStyle>>({})
  return <Modal title={`Appearance for ${count} panels`} className="panel-settings" width={760} onClose={onClose}>
    <div className="modal-body"><PanelAppearanceFields desktop={desktop} style={{...style,...draft}} set={patch=>setDraft(current=>({...current,...patch}))}/></div>
    <div className="modal-foot"><Button onClick={onClose}>Cancel</Button><Button kind="primary" disabled={!Object.keys(draft).length} onClick={()=>onApply(draft)}>Apply to selected panels</Button></div>
  </Modal>
}
