/// <reference types="vite/client" />
import { Icon } from './Icon'

const assets = import.meta.glob<string>('../assets/services/*.{png,svg,ico}', { eager: true, import: 'default', query: '?url' })
const logos = new Map(Object.entries(assets).map(([path, url]) => [path.split('/').pop()!.split('.')[0], url]))

export function ServiceLogo({ name }: { name: string }): JSX.Element {
  const logo = logos.get(name === 'mail' ? 'gmail' : name)
  return <span className="service-logo" aria-hidden>
    {logo ? <img src={logo} alt="" draggable={false} /> : <Icon name="mail" size={19} />}
  </span>
}
