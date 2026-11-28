import { useState } from 'react'
import type { OutingData, Page } from '../types'
import { act, addTask, getData, toast, updatePage } from '../store'
import { addDays, today, uid } from '../lib/util'
import { validDay } from '../lib/recurrence'
import { newPage } from '../lib/defaults'
import { pickImageData } from '../lib/image'
import { api } from '../lib/api'
import { Button, Segmented } from '../components/ui'

export const emptyOutings=():OutingData=>({contacts:[],trips:[],occasions:[],appliances:[],errands:[],parcels:[],rooms:[]})
type Change=(fn:(d:OutingData)=>void)=>void
function AddName({label,onAdd}:{label:string;onAdd:(name:string)=>void}) {
  const [name,setName]=useState('')
  return <form className="row gap-xs wrap" onSubmit={e=>{e.preventDefault();if(name.trim()){onAdd(name.trim());setName('')}}}>
    <input className="input input-sm" aria-label={label} value={name} onChange={e=>setName(e.target.value)}/><Button small type="submit" disabled={!name.trim()}>Add {label.toLowerCase()}</Button>
  </form>
}
function Text({label,value,set,type='text'}:{label:string;value?:string|number;set:(value:string)=>void;type?:string}) {
  return <label>{label}<input type={type} className="input input-sm" value={value ?? ''} onChange={e=>set(e.target.value)}/></label>
}
function Notes({label,value,set}:{label:string;value?:string;set:(v:string)=>void}) {
  return <label>{label}<textarea className="input" value={value || ''} onChange={e=>set(e.target.value)}/></label>
}
const count=(s:string,max=365)=>Math.min(max,Math.max(1,Math.trunc(Number(s)||1)))
function saveText(text:string,file:string):void {
  void api.exportFile(text,file).catch(()=>toast('Could not save '+file))
}
function patch<T extends {id:string}>(items:T[],id:string,fields:Partial<T>):void {
  const item=items.find(row=>row.id===id)
  if(item)Object.assign(item,fields)
}
function tripPacking(trip:OutingData['trips'][number]):string[] {
  const items=['Travel documents','Phone charger','Toiletries','Daily essentials × '+trip.days]
  const conditions=trip.weather.toLowerCase(), activities=trip.activities.toLowerCase()
  if(/rain|wet|storm/.test(conditions))items.push('Rain jacket','Waterproof bag')
  if(/snow|cold|frost/.test(conditions))items.push('Warm layers','Gloves')
  if(/hot|sun|warm/.test(conditions))items.push('Sun hat','Sunglasses')
  if(/hike|walk|trail/.test(activities))items.push('Walking shoes','Water bottle')
  if(/swim|beach|pool/.test(activities))items.push('Swimwear','Towel')
  return items
}
function People({data,change,page}:{data:OutingData;change:Change;page:Page}) {
  const [privateView,reveal]=useState(false)
  const [contact,setContact]=useState('')
  const [todayPlan,setTodayPlan]=useState(false)
  function remind(name:string, date:string):void {
    if(!validDay(date) || date<today())return
    const d=getData()
    let planner=d.pages[page.id]?.children.find(id=>d.pages[id]?.type==='tasks' && d.pages[id].title==='Occasion reminders' && !d.pages[id].deletedAt)
    if(!planner){
      const tasks=newPage('tasks','Occasion reminders',page.id)
      planner=tasks.id
      act(dr=>{dr.pages[tasks.id]=tasks;dr.pages[page.id].children.push(tasks.id)})
    }
    if(Object.values(getData().tasks).some(t=>t.pageId===planner && t.title===name && t.due===date && !t.done)){toast('Reminder already scheduled');return}
    addTask(planner,{title:name,due:date,remindAt:Math.max(Date.now()+1000,new Date(date+'T09:00').getTime())})
    toast('Reminder scheduled',{undo:true})
  }
  return <div className="doc-tool-dialog">
    <div className="row wrap gap-sm"><label><input type="checkbox" checked={privateView} onChange={e=>reveal(e.target.checked)}/> Show private contact and gift details</label>
      <Button small onClick={()=>setTodayPlan(!todayPlan)}>{todayPlan?'Hide birthday dates':'Birthday and preparation dates'}</Button></div>
    {todayPlan && <ul>{data.contacts.flatMap(c=>[c.prepare?{date:c.prepare,title:'Prepare for '+(c.preferred || c.name)}:null,c.birthday?{date:c.birthday,title:(c.preferred || c.name)+' birthday'}:null].filter(Boolean))
      .sort((a,b)=>a!.date.localeCompare(b!.date)).map((row,i)=><li key={i}>{row!.date} · {row!.title}</li>)}</ul>}
    <AddName label="Contact" onAdd={name=>{const id=uid();change(d=>d.contacts.push({id,name,preferred:'',zone:'',last:'',birthday:'',prepare:'',sizes:'',gifts:''}));setContact(id)}}/>
    {data.contacts.map(c=>{
      const edit=(fields:Partial<typeof c>)=>change(d=>patch(d.contacts,c.id,fields))
      return <details className="lab-section" key={c.id} open={contact===c.id || undefined}><summary>{c.preferred || c.name}</summary><div className="purchase-budget">
        <Text label="Preferred name" value={c.preferred} set={preferred=>edit({preferred})}/>
        <Text label="Time zone" value={c.zone} set={zone=>edit({zone})}/>
        <Text label="Last catch-up" type="date" value={c.last} set={last=>edit({last})}/>
        <Text label="Next birthday" type="date" value={c.birthday} set={birthday=>edit({birthday})}/>
        <Text label="Prepare by" type="date" value={c.prepare} set={prepare=>edit({prepare})}/>
        <Button small disabled={!validDay(c.birthday)||c.birthday<today()} onClick={()=>remind((c.preferred || c.name)+' birthday',c.birthday)}>Set birthday reminder</Button>
        <Button small disabled={!validDay(c.prepare)||c.prepare<today()} onClick={()=>remind('Prepare for '+(c.preferred || c.name),c.prepare)}>Set preparation reminder</Button>
        {privateView && <><Text label="Gift sizes" value={c.sizes} set={sizes=>edit({sizes})}/><Notes label="Gift preferences" value={c.gifts} set={gifts=>edit({gifts})}/></>}
      </div><Button small onClick={()=>change(d=>{d.contacts=d.contacts.filter(row=>row.id!==c.id)})}>Remove contact</Button></details>
    })}
  </div>
}
function TripCard({trip,page,change}:{trip:OutingData['trips'][number];page:Page;change:Change}) {
  const [revealed,setRevealed]=useState(false)
  const [note,setNote]=useState('')
  const [date,setDate]=useState(today)
  const edit=(fn:(t:typeof trip)=>void)=>change(d=>{const row=d.trips.find(t=>t.id===trip.id);if(row)fn(row)})
  const set=(fields:Partial<typeof trip>)=>edit(t=>Object.assign(t,fields))
  function journal():void {
    if(!trip.highlights.length)return
    let name=''
    act(d=>{
      const article=newPage('doc',trip.name+' highlights',page.id)
      article.blocks=trip.highlights.slice().sort((a,b)=>a.date.localeCompare(b.date)).flatMap(h=>[
        {id:uid(),type:'h3',text:h.date},
        {id:uid(),type:'p',text:h.text}
      ])
      article.blocks.unshift({id:uid(),type:'link',text:'',ref:page.id})
      d.pages[article.id]=article
      d.pages[page.id].children.push(article.id)
      name=article.title
    })
    if(name)toast(name+' created',{undo:true})
  }
  return <details className="lab-section"><summary>{trip.name}</summary><div className="doc-tool-dialog">
    <div className="purchase-budget"><Text label="Trip length (days)" type="number" value={trip.days} set={v=>set({days:count(v)})}/>
      <Text label="Weather expectations" value={trip.weather} set={weather=>set({weather})}/>
      <Text label="Activities" value={trip.activities} set={activities=>set({activities})}/></div>
    <div className="row gap-xs wrap">{revealed ? <Text label="Booking reference" value={trip.reference} set={reference=>set({reference})}/> : <span>Booking reference · {trip.reference?'••••••':'Empty'}</span>}
      <Button small onClick={()=>setRevealed(!revealed)}>{revealed?'Mask reference':'Reveal or edit reference'}</Button></div>
    <details><summary>Packing list</summary><div className="doc-tool-dialog">
      <Button small onClick={()=>edit(t=>{for(const name of tripPacking(t))if(!t.packing.some(p=>p.name===name))t.packing.push({id:uid(),name,packed:false})})}>Suggest packing list</Button>
      <AddName label="Packing item" onAdd={name=>edit(t=>t.packing.push({id:uid(),name,packed:false}))}/>
      {trip.packing.map(item=><label key={item.id}><input type="checkbox" checked={item.packed} onChange={e=>edit(t=>patch(t.packing,item.id,{packed:e.target.checked}))}/> {item.name}</label>)}
    </div></details>
    <details><summary>Itinerary</summary><div className="doc-tool-dialog">
      <Button small onClick={()=>edit(t=>t.legs.push({id:uid(),origin:'',destination:'',depart:'',arrive:'',originZone:'',arrivalZone:''}))}>Add leg</Button>
      {trip.legs.map(leg=><div className="purchase-budget" key={leg.id}>
        {([['origin','From','text'],['destination','To','text'],['depart','Local departure','datetime-local'],['arrive','Local arrival','datetime-local'],['originZone','Departure time zone','text'],['arrivalZone','Arrival time zone','text']] as const).map(([key,label,type])=>
          <Text key={key} label={label} type={type} value={leg[key]} set={v=>edit(t=>patch(t.legs,leg.id,{[key]:v}))}/>)}
        <Button small onClick={()=>edit(t=>{t.legs=t.legs.filter(l=>l.id!==leg.id)})}>Remove leg</Button>
      </div>)}
    </div></details>
    <details><summary>Places to visit</summary><div className="doc-tool-dialog">
      <AddName label="Place" onAdd={name=>edit(t=>t.places.push({id:uid(),name,area:'',hours:'',notes:''}))}/>
      {trip.places.map(place=><div className="purchase-budget" key={place.id}><strong>{place.name}</strong>
        <Text label="Neighbourhood" value={place.area} set={area=>edit(t=>patch(t.places,place.id,{area}))}/>
        <Text label="Opening hours" value={place.hours} set={hours=>edit(t=>patch(t.places,place.id,{hours}))}/>
        <Notes label="Visit notes" value={place.notes} set={notes=>edit(t=>patch(t.places,place.id,{notes}))}/>
      </div>)}
    </div></details>
    <details><summary>Trip highlights</summary><div className="doc-tool-dialog">
      <Text label="Highlight date" type="date" value={date} set={setDate}/><Notes label="Highlight" value={note} set={setNote}/>
      <Button small disabled={!date || !note.trim()} onClick={()=>{edit(t=>t.highlights.push({id:uid(),date,text:note.trim()}));setNote('')}}>Add highlight</Button>
      {trip.highlights.map(h=><p key={h.id}>{h.date} · {h.text}</p>)}
      <Button small disabled={!trip.highlights.length} onClick={journal}>Create dated journal</Button>
    </div></details>
  </div></details>
}
function Occasions({data,change}:{data:OutingData;change:Change}) {
  return <div className="doc-tool-dialog"><AddName label="Occasion" onAdd={name=>change(d=>d.occasions.push({id:uid(),name,date:today(),directions:'',access:'',contact:'',items:[]}))}/>
    {data.occasions.map(o=>{
      const edit=(changes:Partial<typeof o>)=>change(d=>patch(d.occasions,o.id,changes))
      return <details className="lab-section" key={o.id}><summary>{o.name}</summary><div className="doc-tool-dialog">
        <Text label="Date" type="date" value={o.date} set={date=>edit({date})}/>
        <Notes label="Directions" value={o.directions} set={directions=>edit({directions})}/>
        <Notes label="Accessibility" value={o.access} set={access=>edit({access})}/>
        <Notes label="Event contact" value={o.contact} set={contact=>edit({contact})}/>
        <AddName label="Item to bring" onAdd={name=>edit({items:[...o.items,{id:uid(),name,person:''}]})}/>
        {o.items.map(item=><div className="row gap-xs wrap" key={item.id}><span>{item.name}</span><Text label="Who is bringing it" value={item.person}
          set={person=>edit({items:o.items.map(i=>i.id===item.id?{...i,person}:i)})}/></div>)}
        <Button small onClick={()=>saveText([o.name,o.date,'Directions\n'+o.directions,'Accessibility\n'+o.access,'Contact\n'+o.contact,
          'Items to bring\n'+o.items.map(i=>i.name+' — '+(i.person || 'Unassigned')).join('\n')].join('\n\n'),'event-brief.txt')}>Save event brief</Button>
      </div></details>
    })}
  </div>
}
function Errands({data,change}:{data:OutingData;change:Change}) {
  const [rooms,setRooms]=useState<string[]>([])
  return <div className="doc-tool-dialog">
    <details className="lab-section"><summary>Appliance maintenance</summary><div className="doc-tool-dialog">
      <AddName label="Appliance" onAdd={name=>change(d=>d.appliances.push({id:uid(),name,interval:90,last:today()}))}/>
      {data.appliances.map(a=><details key={a.id}><summary>{a.name} · Next {a.last?addDays(a.last,a.interval):'—'}</summary><div className="purchase-budget">
        <Text label="Service interval (days)" type="number" value={a.interval} set={v=>change(d=>patch(d.appliances,a.id,{interval:count(v,3650)}))}/>
        <Text label="Last serviced" type="date" value={a.last} set={last=>change(d=>patch(d.appliances,a.id,{last}))}/>
        <label>Attach PDF manual<input type="file" accept="application/pdf,.pdf" onChange={async e=>{
          const file=e.target.files?.[0];if(!file)return
          if(file.size>8_000_000){toast('Choose a PDF smaller than 8 MB.');return}
          const reader=new FileReader()
          reader.onload=()=>{
            const data=String(reader.result)
            if(!/^data:application\/pdf;base64,/i.test(data)){toast('Choose a PDF manual.');return}
            change(d=>patch(d.appliances,a.id,{manual:{data,name:file.name}}))
          }
          reader.onerror=()=>toast('Could not read manual.')
          reader.readAsDataURL(file)
        }}/></label>
        {a.manual && /^data:application\/pdf;base64,[a-z0-9+/=]+$/i.test(a.manual.data) && <a className="link" href={a.manual.data} download={a.manual.name}>{a.manual.name}</a>}
      </div></details>)}
    </div></details>
    <details className="lab-section"><summary>Errands by neighbourhood</summary><div className="doc-tool-dialog">
      <AddName label="Errand" onAdd={name=>change(d=>d.errands.push({id:uid(),name,area:'',done:false}))}/>
      {[...new Set(data.errands.map(r=>r.area))].map(area=><section key={area}><strong>{area || 'Unassigned'}</strong>
        {data.errands.filter(r=>r.area===area).map(row=><div className="row gap-xs wrap" key={row.id}>
          <label><input type="checkbox" checked={row.done} onChange={e=>change(d=>patch(d.errands,row.id,{done:e.target.checked}))}/> {row.name}</label>
          <Text label="Neighbourhood" value={row.area} set={area=>change(d=>patch(d.errands,row.id,{area}))}/>
        </div>)}</section>)}
    </div></details>
    <details className="lab-section"><summary>Parcels</summary><div className="doc-tool-dialog">
      <AddName label="Parcel" onAdd={name=>change(d=>d.parcels.push({id:uid(),name,status:'Ordered',deadline:''}))}/>
      {data.parcels.map(p=><div key={p.id} className="purchase-budget">
        <strong>{p.name}</strong><select className="input" aria-label={'Status for '+p.name} value={p.status} onChange={e=>change(d=>patch(d.parcels,p.id,{status:e.target.value}))}>
          {['Ordered','Shipped','Ready for pickup','Delivered','Collected'].map(s=><option key={s}>{s}</option>)}
        </select><Text label="Pickup deadline" type="date" value={p.deadline} set={deadline=>change(d=>patch(d.parcels,p.id,{deadline}))}/>
      </div>)}
    </div></details>
    <details className="lab-section"><summary>Room inventory and moving checklist</summary><div className="doc-tool-dialog">
      <AddName label="Room" onAdd={name=>change(d=>d.rooms.push({id:uid(),name,entries:[]}))}/>
      {data.rooms.map(room=><details key={room.id}><summary>{room.name}</summary>
        <label><input type="checkbox" checked={rooms.includes(room.id)} onChange={e=>setRooms(old=>e.target.checked?[...old,room.id]:old.filter(id=>id!==room.id))}/> Include in packing checklist</label>
        <AddName label="Inventory item" onAdd={name=>change(d=>{const row=d.rooms.find(r=>r.id===room.id);if(row)row.entries.push({id:uid(),name,count:1})})}/>
        {room.entries.map(item=><div className="row gap-xs wrap" key={item.id}><strong>{item.name}</strong>
          <Text label="Quantity" type="number" value={item.count} set={v=>change(d=>{const r=d.rooms.find(x=>x.id===room.id);if(r)patch(r.entries,item.id,{count:count(v,100000)})})}/>
          {item.photo && <img className="wish-receipt" src={item.photo} alt={item.name}/>}
          <Button small onClick={async()=>{const photo=await pickImageData(1000,800);if(photo)change(d=>{const r=d.rooms.find(x=>x.id===room.id);if(r)patch(r.entries,item.id,{photo})})}}>Attach item photo</Button>
          <label><input type="checkbox" checked={!!item.packed} onChange={e=>change(d=>{const r=d.rooms.find(x=>x.id===room.id);if(r)patch(r.entries,item.id,{packed:e.target.checked})})}/> Packed</label>
        </div>)}
      </details>)}
      <Button small disabled={!rooms.length} onClick={()=>saveText(data.rooms.filter(r=>rooms.includes(r.id)).map(r=>r.name+'\n'+r.entries.map(i=>(i.packed?'[x] ':'[ ] ')+i.name+' × '+i.count).join('\n')).join('\n\n'),'moving-checklist.txt')}>Save selected rooms checklist</Button>
    </div></details>
  </div>
}
export function OutingsPage({page}:{page:Page}){
  const [tab,setTab]=useState<'people'|'trips'|'occasions'|'errands'>('people')
  const data=page.outings || emptyOutings()
  const change:Change=fn=>updatePage(page.id,p=>fn(p.outings??=emptyOutings()))
  return <div className="doc-tool-dialog outings-page">
    <Segmented value={tab} onChange={setTab} options={[{value:'people',label:'People'},{value:'trips',label:'Trips'},{value:'occasions',label:'Occasions'},{value:'errands',label:'Home & errands'}]}/>
    {tab==='people'?<People page={page} data={data} change={change}/>:tab==='occasions'?<Occasions data={data} change={change}/>:tab==='errands'?<Errands data={data} change={change}/>:
      <div className="doc-tool-dialog"><AddName label="Trip" onAdd={name=>change(d=>d.trips.push({id:uid(),name,days:2,weather:'',activities:'',reference:'',packing:[],legs:[],places:[],highlights:[]}))}/>
        {data.trips.map(trip=><TripCard key={trip.id} trip={trip} page={page} change={change}/>)}</div>}
  </div>
}
