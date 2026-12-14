/// <reference types="vite/client" />
import { isService, serviceInfo } from '../../../shared/services'
import { Icon } from './Icon'

const assets = import.meta.glob<string>('../assets/services/*.{png,svg,ico}', { eager: true, import: 'default', query: '?url' })
const logos = new Map(Object.entries(assets).map(([path, url]) => [path.split('/').pop()!.split('.')[0], url]))

export function ServiceLogo({ name }: { name: string }): JSX.Element {
  const logo = logos.get(({mail:'gmail',googledrive:'google',onedrive:'microsoft',sharepoint:'microsoft',teams:'microsoft'} as Record<string,string>)[name] ?? name)
  return <span className="service-logo" aria-hidden>
    {logo ? <img src={logo} alt="" draggable={false} /> : <Icon name={isService(name)?serviceInfo(name).icon:'plug'} size={19} />}
  </span>
}
