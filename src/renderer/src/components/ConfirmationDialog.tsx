import { useConfirmation } from '../lib/confirmation'
import { Button, Modal } from './ui'

export function ConfirmationDialog(): JSX.Element | null {
  const request = useConfirmation(s => s.request)
  if (!request) return null
  const close = (): void => useConfirmation.setState({ request: null })
  return <Modal title={request.title} width={480} onClose={close}>
    <div className="confirm-action">
      <p className="muted">{request.message}</p>
      <div className="row">
        <Button onClick={close}>Cancel</Button>
        <Button kind={request.danger === false ? 'primary' : 'danger'} onClick={() => {
          close()
          request.confirm()
        }}>{request.action}</Button>
      </div>
    </div>
  </Modal>
}
