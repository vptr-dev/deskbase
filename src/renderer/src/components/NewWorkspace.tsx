import { useState } from 'react'
import { useData } from '../store'
import { addSpace, switchSpace } from '../lib/desktop'
import { createFromPanelLayout } from '../lib/layoutTemplates'
import { desktopSpaceName } from '../lib/workspaces'
import { Modal } from './ui'

export function NewWorkspace({ app = false, close }: { app?: boolean; close: () => void }): JSX.Element {
  const desktop = useData(d => d.desktop)
  const [name, setName] = useState('')
  const [source, setSource] = useState('')
  const choices = app ? desktop.workspaces : desktop.spaces.filter(s => !s.archived).map(s => ({ ...s, name: desktopSpaceName(desktop, s) }))
  const templates = app ? [] : desktop.templates ?? []
  const title = app ? 'New app workspace' : 'New desktop workspace'
  return <Modal title={title} width={420} onClose={close}>
    <form onSubmit={e => {
      e.preventDefault()
      if (!name.trim()) return
      if (source.startsWith('saved:')) {
        const space = createFromPanelLayout(source.slice(6), name)
        if (space) switchSpace(space)
      } else addSpace(name, source.slice(5) || undefined, app)
      close()
    }}>
      <div className="modal-body form">
        <label>Name<input autoFocus required className="input" value={name} onChange={e => setName(e.target.value)} /></label>
        <label>Start from<select className="input" value={source} onChange={e => setSource(e.target.value)}>
          <option value="">Blank workspace</option>
          <optgroup label="Copy an existing workspace">
            {choices.map(choice => <option key={choice.id} value={'copy:' + choice.id}>{choice.name}</option>)}
          </optgroup>
          {!!templates.length && <optgroup label="Saved layouts">{templates.map(t => <option key={t.id} value={'saved:' + t.id}>{t.name}</option>)}</optgroup>}
        </select></label>
        {source && <small className="muted">{app ? 'Copies desktop layouts and keeps their links to pages.' : 'Copies the layout and keeps its links to pages.'}</small>}
      </div>
      <div className="modal-foot"><div className="spacer" /><button type="button" className="btn" onClick={close}>Cancel</button>
        <button className="btn btn-primary" disabled={!name.trim()}>Create workspace</button>
      </div>
    </form>
  </Modal>
}
