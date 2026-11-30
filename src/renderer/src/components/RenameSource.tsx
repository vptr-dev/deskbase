import { useState } from 'react'
import { renamePageTitle, useData } from '../store'
import type { Page } from '../types'
import { nameKey, sourceNameTaken } from '../lib/pageNames'
import { Button, Modal } from './ui'

export function RenameSource({ page, onClose }: { page: Page; onClose: () => void }): JSX.Element {
  const pages = useData(d => d.pages)
  const [name, setName] = useState(page.title)
  const duplicate = sourceNameTaken(pages, page.type, name, page.id)
  return <Modal title="Rename shared source" width={460} onClose={onClose}>
    <form onSubmit={event => {
      event.preventDefault()
      if (!nameKey(name) || duplicate) return
      if (renamePageTitle(page.id, name)) onClose()
    }}>
      <div className="modal-body doc-tool-dialog">
        <label>Source name<input className="input" autoFocus value={name} onChange={event => setName(event.target.value)} /></label>
        <small>Updates the name wherever this source is used.</small>
        {duplicate && <small className="source-error" role="status">This name is already in use.</small>}
      </div>
      <div className="modal-foot"><Button type="button" onClick={onClose}>Cancel</Button><Button type="submit" kind="primary" disabled={!nameKey(name) || duplicate}>Save name</Button></div>
    </form>
  </Modal>
}
