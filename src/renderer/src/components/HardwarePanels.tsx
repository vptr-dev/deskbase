import {useEffect,useId,useState,type CSSProperties} from 'react'
import {useSys} from './PanelKit'
import {useBattery} from './PanelKit2'
import {rate,useNet,useNetHistory} from './PanelKit3'
import {AppUsage,usePerformance} from './PerformancePanels'
import {useWifi} from './SystemControls'
import {Meter,isMeter} from './DataMeters'
import {ColorField,Field} from './WidgetConfig'
import {Button,PreferenceGroup,Toggle} from './ui'
import {api} from '../lib/api'
import {Icon} from './Icon'
import {
  defaultMetricColor,metricNames,metricOptions,metricView,metricViews,rangeChoices,
  systemSources,usesCombinedMetrics,usesCustomCeiling,type MetricId,type MetricOption,type MetricPanel
} from '../lib/systemMetrics'

type Config=Record<string,any>
type Point={at:number;value:number}
type Reading={amount:number|null;format:(n:number)=>string;max:number;detail?:string;points?:Point[]}
type Series=Omit<MetricOption,'detail'> & Reading & {name:string;ink:string;style:string;showDetail?:boolean}
const number=new Intl.NumberFormat(undefined,{maximumFractionDigits:1})
const capacity=(bytes:number)=>number.format(bytes/1073741824)+' GiB'
const percent=(n:number)=>number.format(n)+'%'
const seconds=(cfg:Config)=>rangeChoices.find(n=>n===cfg.metricRange)??(cfg.metricSamples===10?15:cfg.metricSamples===20?30:60)
const units=(id:MetricId)=>id==='gpu-power'?'W':id==='gpu-temperature'?'°C':'Mbps'
const label=(option:MetricOption)=>option.label?.trim()||metricNames[option.id]
const color=(option:MetricOption)=>option.color??defaultMetricColor(option.id)
const fraction=(n:number,max:number)=>Math.max(0,Math.min(1,n/max))
const graphStyle=(option:MetricOption,cfg:Config)=>option.view??metricView(cfg.metricView)
const sampledValues:Record<MetricId,number>={cpu:36,ram:62,'memory-free':38,disk:54,'disk-free':46,'disk-secondary':29,
  network:24000000,upload:3000000,gpu:25,'gpu-memory':54,'gpu-shared':512,'gpu-dedicated':2048,'gpu-temperature':62,'gpu-power':93,'gpu-fan':45,battery:78,wifi:866}

export function HardwareFields({cfg,primary,set}:{cfg:Config;primary:MetricPanel;set:(key:string,value:unknown)=>void}):JSX.Element {
  const options=metricOptions(cfg,primary)
  const combined=usesCombinedMetrics(primary,cfg)
  const canUseClassic=!['cpu','ram','disk'].includes(primary)
  const [selection,select]=useState<MetricId>(options[0]?.id??'cpu')
  const [adapters,setAdapters]=useState<string[]>()
  const [detecting,setDetecting]=useState(false)
  const active=options.find(option=>option.id===selection)??options[0]
  const has=(...ids:MetricId[])=>options.some(option=>ids.includes(option.id))
  const patch=(values:Partial<MetricOption>)=>{
    if(active)set('systemReadings',options.map(option=>option.id===active.id?{...option,...values}:option))
  }
  const addReadings=(ids:readonly MetricId[])=>{
    const missing=ids.filter(id=>!has(id))
    if(missing.length){set('systemReadings',[...options,...missing.map(id=>({id}))]);select(missing[0])}
  }
  const move=(id:MetricId,step:number)=>{
    const index=options.findIndex(option=>option.id===id)
    const order=[...options]
    const [current]=order.splice(index,1)
    order.splice(index+step,0,current)
    set('systemReadings',order)
  }
  return <>
    <Field label="Default display"><select className="input" value={combined?metricView(cfg.metricView):''} onChange={event=>set('metricView',event.target.value)}>
      {canUseClassic&&<option value="">Original layout</option>}
      {metricViews.map(({value,label})=><option key={value} value={value}>{label}</option>)}
    </select></Field>
    {combined&&<>
      <PreferenceGroup initiallyOpen label="Readings" description="Pick what to monitor, then select a reading to customize it. The order here matches the panel.">
        <div className="metric-settings-list" tabIndex={0} role="region" aria-label="Reading order">
          {options.map((option,index)=><div key={option.id} className="metric-settings-row" data-active={active?.id===option.id}>
            <button type="button" aria-pressed={active?.id===option.id} onClick={()=>select(option.id)}>
              <span className="metric-dot" style={{background:color(option)}}/><span>{label(option)}</span>
              <small>{metricViews.find(view=>view.value===graphStyle(option,cfg))?.label}</small>
            </button>
            <Button small kind="ghost" icon="up" title={'Move '+label(option)+' up'} disabled={index===0} onClick={()=>move(option.id,-1)}/>
            <Button small kind="ghost" icon="down" title={'Move '+label(option)+' down'} disabled={index===options.length-1} onClick={()=>move(option.id,1)}/>
            <Button small kind="ghost" icon="x" title={'Remove '+label(option)} onClick={()=>set('systemReadings',options.filter(row=>row.id!==option.id))}/>
          </div>)}
        </div>
        <Field label="Add a reading"><select aria-label="Add a reading" className="input" value="" onChange={event=>{
          const id=event.target.value as MetricId
          if(!id)return
          addReadings([id])
        }}>
          <option value="">Choose a reading</option>
          {Object.values(systemSources).map(group=><optgroup key={group.label} label={group.label}>
            {group.readings.map(id=><option key={id} value={id} disabled={has(id)}>{metricNames[id]}</option>)}
          </optgroup>)}
        </select></Field>
        <div className="row wrap gap-xs">
          <Button small kind="ghost" onClick={()=>addReadings(['cpu','ram','disk','network','upload','gpu','battery','wifi'])}>Add system overview</Button>
          <Button small kind="ghost" onClick={()=>addReadings(Object.values(systemSources).flatMap(group=>[...group.readings]))}>Add all readings</Button>
        </div>
        {active&&<div className="metric-settings-detail">
          <Field label="Name"><input className="input" placeholder={metricNames[active.id]} value={active.label??''} maxLength={45} onChange={event=>patch({label:event.target.value})}/></Field>
          <Field label="Color"><ColorField key={active.id} value={active.color??''} auto="Reading color" onChange={value=>patch({color:value||undefined})}/></Field>
          <Field label="Display"><select className="input" value={active.view??''} onChange={event=>patch({view:event.target.value?metricView(event.target.value):undefined})}>
            <option value="">Use default</option>
            {metricViews.map(view=><option key={view.value} value={view.value}>{view.label}</option>)}
          </select></Field>
          <Field label="Details"><select className="input" value={active.detail===undefined?'default':active.detail?'show':'hide'}
            onChange={event=>patch({detail:event.target.value==='default'?undefined:event.target.value==='show'})}>
            <option value="default">Use panel setting</option><option value="show">Always show</option><option value="hide">Hide</option>
          </select></Field>
          {usesCustomCeiling(active.id)&&<Field label={'Scale maximum ('+units(active.id)+')'} sub="Leave blank to use the reading’s default scale.">
            <input className="input" type="number" min="1" max="100000" placeholder="Automatic" value={active.ceiling??''}
              onChange={event=>patch({ceiling:event.target.valueAsNumber||undefined})}/>
          </Field>}
          <Field label="Highlight above (%)" sub="Uses the reading’s full scale. Leave blank for no warning."><input className="input" type="number"
            min="1" max="100" value={active.warning??''} onChange={event=>patch({warning:event.target.valueAsNumber||undefined})}/></Field>
        </div>}
      </PreferenceGroup>
      <PreferenceGroup label="Panel layout">
        <Field label="Reading columns"><select className="input" value={cfg.metricColumns??0} onChange={event=>set('metricColumns',Number(event.target.value))}>
          <option value={0}>Automatic</option>{[1,2,3,4].map(n=><option key={n} value={n}>{n}</option>)}
        </select></Field>
        <Field label="Density"><select className="input" value={cfg.metricDensity??'normal'} onChange={event=>set('metricDensity',event.target.value)}>
          <option value="compact">Compact</option><option value="normal">Comfortable</option>
        </select></Field>
        <Field label="Always show details"><Toggle checked={(cfg.metricDetails??cfg.details)===true} onChange={value=>set('metricDetails',value)}/></Field>
        <Field label="Hide unavailable readings"><Toggle checked={cfg.metricHideUnavailable===true} onChange={value=>set('metricHideUnavailable',value)}/></Field>
        {options.some(option=>graphStyle(option,cfg)==='graph')&&<>
          <Field label="Graph layout"><select className="input" value={cfg.metricGraphLayout??'together'} onChange={event=>set('metricGraphLayout',event.target.value)}>
            <option value="together">Overlay on a shared time axis</option><option value="separate">Separate graph for each reading</option>
          </select></Field>
          <Field label="Graph history"><select className="input" value={seconds(cfg)} onChange={event=>set('metricRange',Number(event.target.value))}>
            {rangeChoices.map(n=><option key={n} value={n}>{n} seconds</option>)}
          </select></Field>
        </>}
      </PreferenceGroup>
      <PreferenceGroup label="Sources">
        {has('disk','disk-free')&&<Field label="Drive"><input className="input" maxLength={1} placeholder="System drive" value={String(cfg.drive??'').charAt(0)}
          onChange={event=>set('drive',event.target.value.replace(/[^a-z]/gi,'').toUpperCase())}/></Field>}
        {has('disk-secondary')&&<Field label="Second drive"><input className="input" maxLength={1} placeholder="D" value={cfg.metricDrive2??''}
          onChange={event=>set('metricDrive2',event.target.value.replace(/[^a-z]/gi,'').toUpperCase())}/></Field>}
        {has('network','upload')&&<Field label="Network speed units"><select className="input" value={cfg.unit==='bits'?'bits':'bytes'}
          onChange={event=>set('unit',event.target.value)}><option value="bytes">Bytes per second</option><option value="bits">Bits per second</option></select></Field>}
        {has('gpu','gpu-memory','gpu-temperature','gpu-power','gpu-fan')&&<Field label="Graphics adapter" sub="Sensors depend on the adapter and its driver.">
          <div className="row wrap gap-xs">
            <select className="input grow" aria-label="Graphics adapter" value={cfg.metricAdapter??''} onChange={event=>set('metricAdapter',event.target.value===''?undefined:Number(event.target.value))}>
              <option value="">Automatic</option>
              {cfg.metricAdapter!=null&&!adapters?.[cfg.metricAdapter]&&<option value={cfg.metricAdapter}>GPU {cfg.metricAdapter+1}</option>}
              {adapters?.map((name,index)=><option key={index} value={index}>{name}</option>)}
            </select>
            <Button small kind="ghost" disabled={detecting} onClick={()=>{
              setDetecting(true)
              void api.performanceReading(true).then(reading=>setAdapters(reading.cards.map(card=>card.name))).catch(()=>setAdapters([])).finally(()=>setDetecting(false))
            }}>{detecting?'Detecting…':'Detect adapters'}</Button>
            {adapters?.length===0&&<small className="muted" role="status">Windows counters remain available in Automatic mode.</small>}
          </div>
        </Field>}
        <Field label="Top apps" sub="Include a ranked app list in this panel."><Toggle checked={cfg.metricApps??primary==='app-usage'} onChange={value=>set('metricApps',value)}/></Field>
        {(cfg.metricApps??primary==='app-usage')&&primary!=='app-usage'&&<>
          <Field label="Rank apps by"><select className="input" value={cfg.rankBy??'ram'} onChange={event=>set('rankBy',event.target.value)}>
            <option value="ram">Memory</option><option value="cpu">CPU</option><option value="gpu">GPU</option><option value="vram">VRAM</option>
          </select></Field>
          <Field label="Apps shown"><select className="input" value={cfg.rowCount??5} onChange={event=>set('rowCount',Number(event.target.value))}>
            {[3,5,8,12,20].map(n=><option key={n} value={n}>{n}</option>)}
          </select></Field>
          <Field label="Exclude apps"><input className="input" placeholder="Separate app names with commas" value={cfg.excludeApps??''} onChange={event=>set('excludeApps',event.target.value)}/></Field>
        </>}
      </PreferenceGroup>
    </>}
  </>
}

function trend<T>(items:T[],at:(item:T)=>number,read:(item:T)=>number|null|undefined):Point[] {
  return items.flatMap(item=>{const value=read(item);return typeof value==='number'&&Number.isFinite(value)?[{at:at(item),value}]:[]})
}

export function HardwarePanel({cfg,primary,preview,set}:{cfg:Config;primary:MetricPanel;preview?:boolean;set?:(key:string,value:unknown)=>void}):JSX.Element {
  const options=metricOptions(cfg,primary)
  const has=(...ids:MetricId[])=>!preview&&options.some(option=>ids.includes(option.id))
  const graph=(...ids:MetricId[])=>options.some(option=>ids.includes(option.id)&&graphStyle(option,cfg)==='graph')
  const sys=useSys(String(cfg.drive??''),has('cpu','ram','memory-free','disk','disk-free'))
  const secondary=useSys(String(cfg.metricDrive2||'D'),has('disk-secondary'))
  const net=useNet(has('network','upload'))
  const netHistory=useNetHistory(has('network','upload'))
  const gpuIds=['gpu','gpu-memory','gpu-shared','gpu-dedicated','gpu-temperature','gpu-power','gpu-fan'] as const
  const gpu=usePerformance(true,cfg.refresh,graph(...gpuIds)?60:0,has(...gpuIds))
  const battery=useBattery(has('battery'))
  const wifi=useWifi(has('wifi'),!!preview).state
  const [batteryLog,setBatteryLog]=useState<Point[]>([])
  const [wifiLog,setWifiLog]=useState<Point[]>([])
  const [hidden,setHidden]=useState<MetricId[]>([])
  const [appList,setAppList]=useState(true)
  const currentBattery=battery?.level
  const batteryGraph=has('battery')&&graph('battery')
  useEffect(()=>{
    if(!batteryGraph||currentBattery===undefined){setBatteryLog([]);return}
    const record=()=>setBatteryLog(log=>[...log.slice(-24),{at:Date.now(),value:currentBattery*100}])
    record()
    const timer=setInterval(record,6000)
    return ()=>clearInterval(timer)
  },[batteryGraph,currentBattery])
  const wifiGraph=has('wifi')&&graph('wifi')
  useEffect(()=>{
    if(!wifiGraph){setWifiLog([]);return}
    if(wifi?.link && wifi.link>0)setWifiLog(log=>[...log.slice(-10),{at:Date.now(),value:wifi.link!/1e6}])
  },[wifiGraph,wifi])
  const bits=cfg.unit==='bits'
  const rateValue=(n:number)=>rate(n,bits)
  const forceCapacity=cfg.metricCapacity!==false
  const now=sys.current
  const available=(item:typeof now)=>item?.diskTotal?item.disk:null
  const graphicsCard=(reading:Pick<NonNullable<typeof gpu.reading>,'cards'>)=>reading.cards[cfg.metricAdapter??0]
  const graphicsLoad=(reading:Pick<NonNullable<typeof gpu.reading>,'cards'|'engines'>)=>{
    const card=graphicsCard(reading)
    if(card?.load!=null)return card.load
    return cfg.metricAdapter===undefined&&Object.keys(reading.engines).length?Math.max(...Object.values(reading.engines)):null
  }
  const graphicsMemory=(reading:Pick<NonNullable<typeof gpu.reading>,'cards'>)=>{
    const card=graphicsCard(reading)
    return card?.total&&card.used!=null?100*card.used/card.total:null
  }
  const selectedCard=gpu.reading&&graphicsCard(gpu.reading)
  const windowMs=seconds(cfg)*1000
  const frameTime=Date.now()
  const lastNetwork=netHistory.filter(row=>row.at>=frameTime-windowMs)
  const networkMax=Math.max(1000,...lastNetwork.map(row=>Math.max(row.down,row.up)),net?.down??0,net?.up??0)
  const tabular=(amount:number|null|undefined,detail?:string,points:Point[]=[]):Reading=>({amount:amount??null,max:100,format:percent,detail,points})
  const systemTrend=(id:MetricId,read:(item:NonNullable<typeof now>)=>number|null,history=sys.history)=>
    graph(id)?trend(history,item=>item.sampleAt,read):[]
  const gpuTrend=(id:MetricId,read:(item:(typeof gpu.history)[number])=>number|null|undefined)=>
    graph(id)?trend(gpu.history,item=>item.at,read):[]
  const diskInfo=(item:typeof now)=>{
    if(!item?.diskTotal)return undefined
    return [cfg.metricDriveLabel!==false&&item.diskRoot,forceCapacity&&capacity(item.diskFree)+' free of '+capacity(item.diskTotal)].filter(Boolean).join(' · ')
  }
  const compute=(id:MetricId):Reading=>{
    switch(id){
      case 'cpu':return tabular(now?.cpu,now?[cfg.metricModel!==false&&now.cpuModel,cfg.metricCoreInfo!==false&&now.logicalCores&&now.logicalCores+' logical processors',cfg.metricCoreInfo!==false&&now.architecture,cfg.metricUptime!==false&&'Up '+Math.floor(now.uptime/3600)+' h'].filter(Boolean).join(' · '):undefined,systemTrend(id,item=>item.cpu))
      case 'ram':case 'memory-free':{
        const free=id==='memory-free'
        const format=free?(_:number)=>now?capacity(now.ramTotal-now.ramUsed):'—':percent
        return {...tabular(now&&(free?100-now.ram:now.ram),now&&forceCapacity?capacity(now.ramTotal-now.ramUsed)+' available · '+capacity(now.ramTotal)+' total':undefined,
          systemTrend(id,item=>free?100-item.ram:item.ram)),format}
      }
      case 'disk':case 'disk-secondary':case 'disk-free':{
        const drive=id==='disk-secondary'?secondary:sys
        const item=drive.current
        const free=id==='disk-free'
        const used=available(item)
        const value=used===null?null:free?100-used:used
        const format=free?(_:number)=>item?capacity(item.diskFree):'—':percent
        return {...tabular(value,diskInfo(item),systemTrend(id,row=>!row.diskTotal?null:free?100-row.disk:row.disk,drive.history)),format}
      }
      case 'network':case 'upload':{
        const direction=id==='network'?'down':'up'
        const details=net?.supported?[cfg.metricAddress!==false&&net.ip.trim(),forceCapacity&&capacity(net[direction==='down'?'rx':'tx'])+' transferred'].filter(Boolean).join(' · '):undefined
        return {amount:net?.supported?net[direction]:null,max:networkMax,format:rateValue,detail:details,
          points:graph(id)?trend(lastNetwork,row=>row.at,row=>row[direction]):[]}
      }
      case 'gpu':return tabular(gpu.reading&&graphicsLoad(gpu.reading),selectedCard?.name,gpuTrend(id,graphicsLoad))
      case 'gpu-memory':return tabular(gpu.reading&&graphicsMemory(gpu.reading),selectedCard?.total&&selectedCard.used!=null
        ? capacity(selectedCard.used*1048576)+' of '+capacity(selectedCard.total*1048576):undefined,gpuTrend(id,graphicsMemory))
      case 'gpu-shared':case 'gpu-dedicated':{
        const key=id==='gpu-shared'?'shared':'dedicated'
        const points=gpuTrend(id,item=>item[key])
        const amount=gpu.reading?.[key]??null
        return {amount,max:Math.max(1024,amount??0,...points.map(point=>point.value)),format:n=>capacity(n*1048576),detail:'Across all GPUs',points}
      }
      case 'gpu-temperature':case 'gpu-power':case 'gpu-fan':{
        const key=id==='gpu-temperature'?'temperature':id==='gpu-power'?'watts':'fan'
        const unit=key==='temperature'?' °C':key==='watts'?' W':'%'
        return {amount:selectedCard?.[key]??null,max:key==='watts'?400:100,format:n=>number.format(n)+unit,detail:selectedCard?.name,
          points:gpuTrend(id,item=>graphicsCard(item)?.[key])}
      }
      case 'battery':return tabular(battery&&battery.level*100,battery?[battery.charging?(battery.level===1?'Plugged in':'Charging'):'On battery',
        Number.isFinite(battery.time)&&battery.time>0&&Math.round(battery.time/60)+' min '+(battery.charging?'to full':'left')].filter(Boolean).join(' · '):undefined,batteryLog)
      case 'wifi':return {amount:wifi?.link&&wifi.link>0?wifi.link/1e6:null,max:Math.max(1000,(wifi?.link??0)/1e6),format:n=>number.format(n)+' Mbps',
        detail:wifi?[wifi.status,wifi.name,wifi.adapter,wifi.ip].filter(Boolean).join(' · '):undefined,points:wifiLog}
    }
  }
  const rows:Series[]=options.map(option=>{
    const data=compute(option.id)
    const {id,ceiling}=option
    const sample=sampledValues[id]
    const max=ceiling?(id==='network'||id==='upload'?ceiling*125000:ceiling):preview?Math.max(data.max, sample*1.25):data.max
    const sampleText=id==='memory-free'?'6.1 GiB':id==='disk-free'?'91 GiB':undefined
    return {...option,...data,name:label(option),ink:color(option),style:graphStyle(option,cfg),showDetail:option.detail,max,
      amount:preview?sample:data.amount,format:preview&&sampleText?()=>sampleText:data.format,
      detail:preview?(data.detail||sampleDetails[id]):data.detail,
      points:preview?trend([.7,.9,.83,1],factor=>frameTime-(1-factor)*windowMs/.3,factor=>sample*factor):data.points}
  }).filter(row=>row.amount!==null||cfg.metricHideUnavailable!==true)
  const chart=rows.filter(row=>row.style==='graph')
  const separate=cfg.metricGraphLayout==='separate'
  const showDetails=cfg.metricExpanded===true||(cfg.metricDetails??cfg.details)===true
  const applications=cfg.metricApps??primary==='app-usage'
  const axes=cfg.metricColumns>=1&&cfg.metricColumns<=4?{'--metric-columns':String(cfg.metricColumns)} as CSSProperties:undefined
  return <div className="hardware-panel" data-density={cfg.metricDensity??'normal'} style={axes}>
    {!rows.length&&<small className="muted">{options.length?'Selected readings are unavailable.':'Add readings in panel settings.'}</small>}
    {!separate&&!!chart.length&&<div className="metric-overlay">
      <MetricPlot rows={chart.filter(row=>!hidden.includes(row.id))} now={frameTime} windowMs={windowMs} label="System history"/>
      <div className="metric-axis muted small"><span>{seconds(cfg)} s ago</span><span>Scaled to each reading</span><span>Now</span></div>
    </div>}
    {!!rows.length&&<div className="hardware-rows">
      {rows.map(row=>{
        const value=row.amount===null?'—':row.format(row.amount)
        const hot=row.amount!==null&&row.warning!=null&&row.amount>=row.max*row.warning/100
        const progress=row.amount===null?0:fraction(row.amount,row.max)
        return <section key={row.id} className="hardware-reading" data-hot={hot} style={{'--meter-accent':row.ink} as CSSProperties}>
          {row.style==='graph'&&!separate?<button type="button" className="hardware-legend meter-label" disabled={preview} aria-pressed={!hidden.includes(row.id)}
            title={'Toggle '+row.name+' on graph'} onClick={()=>setHidden(old=>old.includes(row.id)?old.filter(id=>id!==row.id):[...old,row.id])}>
            <i/>{row.name}</button>:<strong className="metric-label meter-label"><span className="metric-dot"/>{row.name}</strong>}
          {isMeter(row.style)&&row.amount!==null?<Meter shape={row.style} fraction={progress} text={value}/>:<b className="meter-value">{value}</b>}
          {row.style==='bars'&&row.amount!==null&&<progress max={1} value={progress} aria-label={row.name}/>}
          {row.style==='graph'&&separate&&<MetricPlot rows={[row]} now={frameTime} windowMs={windowMs} label={row.name+' history'}/>}
          {row.amount!==null&&row.detail&&(row.showDetail??showDetails)&&<small className="meter-detail">{row.detail}</small>}
          {row.amount===null&&<small className="meter-detail">{row.showDetail!==false&&row.detail||'Unavailable'}</small>}
        </section>
      })}
    </div>}
    {applications&&<section className="metric-apps">
      <button type="button" className="metric-apps-toggle" aria-expanded={appList} onClick={()=>setAppList(value=>!value)}><Icon name={appList?'down':'chevron'} size={13}/> Top apps</button>
      {appList&&<AppUsage cfg={cfg} preview={preview} set={set}/>}
    </section>}
  </div>
}

const sampleDetails:Partial<Record<MetricId,string>>={
  cpu:'16 logical processors · x64',ram:'6.1 GiB available · 16 GiB total',disk:'C: · 91 GiB free',
  'disk-secondary':'D: · 343 GiB free',gpu:'Graphics adapter',battery:'On battery · 4 hr left',wifi:'Connected'
}

function MetricPlot({rows,now,windowMs,label}:{rows:Series[];now:number;windowMs:number;label:string}):JSX.Element {
  const title=useId()
  return <svg className="hardware-graph" viewBox="0 0 240 78" preserveAspectRatio="none" role="img" aria-labelledby={title}>
    <title id={title}>{label+' · each reading uses its configured scale'}</title>
    {[8,40,72].map(y=><path d={'M0 '+y+'H240'} key={y} stroke="currentColor" opacity=".16"/>)}
    {rows.map(row=>{
      const points=(row.points??[]).filter(point=>point.at>=now-windowMs).map(point=>({
        x:240*Math.max(0,Math.min(1,1-(now-point.at)/windowMs)),y:72-fraction(point.value,row.max)*64
      }))
      const end=points.at(-1)
      return <g key={row.id}>
        <polyline points={points.map(({x,y})=>x+','+y).join(' ')} fill="none" stroke={row.ink} strokeWidth="2" vectorEffect="non-scaling-stroke"/>
        {points.length===1&&end&&<circle cx={end.x} cy={end.y} r="1.5" fill={row.ink}/>}
      </g>
    })}
  </svg>
}
