import { panelSourceKey, type NamedPanel, type WidgetSource } from '../lib/widgetSources'
import { widgetDef } from './Widgets'
import { SourceSelect } from './ui'

export function PanelSourcePicker({ options, source, choose }: {
  options: NamedPanel[]; source?: WidgetSource; choose: (panel: NamedPanel) => void
}): JSX.Element {
  return <SourceSelect label="Source panel" placeholder="Choose a source panel" value={source ? panelSourceKey(source) : ''}
    options={options.map(panel=>({value:panel.key,label:panel.name,group:panel.pageName,detail:widgetDef(panel.type).name}))}
    onChange={value=>{const panel=options.find(option=>option.key===value);if(panel)choose(panel)}}/>
}
