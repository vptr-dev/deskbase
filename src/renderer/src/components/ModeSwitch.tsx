import { createContext } from 'react'
import { Icon } from './Icon'

export const LayoutViewContext = createContext(false)

type Props = {
  scope: 'Page' | 'Desktop'
  editing: boolean
  onChange: (editing: boolean) => void
}

/** A mode changes layout controls. The existing content stays interactive. */
export function ModeSwitch({ scope, editing, onChange }: Props): JSX.Element {
  return <div className="mode-switch no-drag" role="group" aria-label={scope + ' mode'} data-mode={editing ? 'edit' : 'view'}>
    <button type="button" aria-label={'View ' + scope.toLowerCase()} aria-pressed={!editing}
      title={'View ' + scope.toLowerCase() + ' and use its content'} onClick={() => onChange(false)}>
      <Icon name="eye" size={14} /><span>View</span>
    </button>
    <button type="button" aria-label={'Edit ' + scope.toLowerCase()} aria-pressed={editing}
      title={'Edit ' + scope.toLowerCase() + ' layout'} onClick={() => onChange(true)}>
      <Icon name="edit" size={14} /><span>Edit</span>
    </button>
  </div>
}
