import { Button, Modal } from './ui'

export type OverviewView = { hidden?: string[]; layout?: 'columns' | 'stack'; compact?: boolean }

export function OverviewOptions({ title, options, sections, onChange, close, extra }: {
  title:string; options:OverviewView; sections:Record<string,string>; onChange:(options:OverviewView)=>void; close:()=>void; extra?:React.ReactNode
}): JSX.Element {
  const hidden = options.hidden ?? []
  return <Modal title={title} width={480} onClose={close}>
    <div className="modal-body doc-tool-dialog overview-options">
      <label>Layout<select className="input" value={options.layout ?? 'columns'}
        onChange={event=>onChange({...options,layout:event.target.value==='stack'?'stack':'columns'})}>
        <option value="columns">Two columns</option><option value="stack">One column</option>
      </select></label>
      <label className="list-option"><input type="checkbox" checked={!!options.compact}
        onChange={event=>onChange({...options,compact:event.target.checked})}/> Compact spacing</label>
      <fieldset><legend>Show sections</legend>{Object.entries(sections).map(([id,label])=><label className="list-option" key={id}>
        <input type="checkbox" checked={!hidden.includes(id)}
          onChange={event=>onChange({...options,hidden:event.target.checked?hidden.filter(key=>key!==id):[...hidden,id]})}/>{label}
      </label>)}</fieldset>
      {extra}
    </div>
    <div className="modal-foot"><Button onClick={()=>onChange({})}>Reset view</Button><div className="spacer"/><Button kind="primary" onClick={close}>Done</Button></div>
  </Modal>
}
