import { useContext } from 'react'
import { LayoutViewContext } from './ModeSwitch'
import { selectRoutineItem } from '../lib/routines'
import { useId, useState } from 'react'
import { parseCsv } from '../../../shared/markdown'
import type { Block, ListEntry, Page } from '../types'
import { toast, updatePage, useData } from '../store'
import { makeChecklistTask, openChecklistTask } from '../lib/checklistTasks'
import { api } from '../lib/api'
import { today, uid } from '../lib/util'
import { Button, Checkbox, MenuButton, Modal, PreferenceGroup, SourceSelect } from './ui'
import { fieldValue, listFieldKinds, listLines, listOptions, parseListValue, valueLabel, type ListCategory, type ListField, type ListOptions, type ListValue } from '../lib/listFields'
import { Marks } from './Blocks'

const createEntry=(name:string,category='Unsorted'):ListEntry=>({id:uid(),name,category,target:1,done:0,unit:''})
const normalized=(value:string)=>value.trim().toLowerCase().replace(/\s+/g,' ')

function CollectionSettings({page,close}:{page:Page;close:()=>void}) {
  const prior=listOptions(page)
  const [statuses,setStatuses]=useState(prior.statuses.join('\n'))
  const [fields,setFields]=useState(prior.fields)
  const [categories,setCategories]=useState<ListCategory[]>(() => [...prior.categories, ...Array.from(new Set((page.entries ?? []).map(row => row.category).filter((name): name is string => !!name && name !== 'Unsorted')))
    .filter(name => !prior.categories.some(category => category.name === name)).map(name => ({ id: uid(), name }))])
  const [originalCategories] = useState(() => new Map(categories.map(category => [category.id, category.name])))
  const [description,setDescription]=useState(prior.description)
  const [progress,setProgress]=useState(prior.progress)
  const [groupBy,setGroupBy]=useState(prior.groupBy)
  const [layout,setLayout]=useState(prior.layout)
  const updateField=(id:string,patch:Partial<ListField>):void=>setFields(items=>items.map(field=>field.id===id?{...field,...patch}:field))
  const updateCategory=(id:string,patch:Partial<ListCategory>):void=>setCategories(items=>items.map(category=>category.id===id?{...category,...patch}:category))
  const names=categories.map(category=>normalized(category.name))
  const fieldNames=fields.map(field=>normalized(field.name))
  const invalid=names.some(name=>!name || name==='unsorted') || new Set(names).size!==names.length ||
    fieldNames.some(name=>!name) || new Set(fieldNames).size!==fieldNames.length
  function save(): void {
    const nextCategories=categories.map(category=>({...category,name:category.name.trim()}))
    const nextFields=fields.map(field=>({...field,name:field.name.trim()}))
    const changes=new Map([...originalCategories].map(([id,name])=>[name,nextCategories.find(category=>category.id===id)?.name ?? 'Unsorted']))
    updatePage(page.id,p=>{
      const settings:ListOptions={categories:nextCategories,fields:nextFields,description,progress,layout,statuses:listLines(statuses),groupBy:nextFields.some(field=>field.id===groupBy) || ['category','status','none'].includes(groupBy) ? groupBy : 'category'}
      p.view={...p.view,collection:settings}
      for (const row of [...p.entries ?? [],...p.removedEntries ?? []]) {
        if (row.category && changes.has(row.category)) row.category=changes.get(row.category)
      }
    })
    close()
  }
  return <Modal title="Customize list" width={700} onClose={close}><div className="modal-body doc-tool-dialog custom-list-settings">
    <label>Description<textarea className="input" value={description} onChange={event=>setDescription(event.target.value)}/></label>
    <label>Display<select className="input" value={layout} onChange={event=>setLayout(event.target.value==='checklist'?'checklist':'list')}>
      <option value="list">Plain list</option><option value="checklist">Checklist</option>
    </select></label>
    <label><input type="checkbox" checked={progress} onChange={event=>setProgress(event.target.checked)}/> Track completed and target amounts</label>
    <label>Group by<select className="input" value={groupBy} onChange={event=>setGroupBy(event.target.value)}>
      <option value="category">Category</option><option value="status">Status</option><option value="none">None</option>
      {fields.map(field=><option key={field.id} value={field.id}>{field.name}</option>)}
    </select></label>
    <PreferenceGroup label="Categories">
      {categories.map(category=><div key={category.id} className="list-settings-row">
        <label>Name<input className="input" value={category.name} onChange={event=>updateCategory(category.id,{name:event.target.value})}/></label>
        <label>Description<input className="input" value={category.description ?? ''} onChange={event=>updateCategory(category.id,{description:event.target.value})}/></label>
        <Button small kind="ghost" icon="x" title={'Remove category '+category.name} onClick={()=>{
          setCategories(items=>items.filter(item=>item.id!==category.id));setFields(items=>items.map(field=>field.category===category.id?{...field,category:undefined}:field))
        }}/>
      </div>)}
      <Button small icon="plus" onClick={()=>setCategories(items=>[...items,{id:uid(),name:''}])}>Add category</Button>
    </PreferenceGroup>
    <PreferenceGroup label="Custom fields">
      {fields.map(field=><div key={field.id} className="list-settings-row list-field-settings">
        <label>Name<input className="input" value={field.name} onChange={event=>updateField(field.id,{name:event.target.value})}/></label>
        <label>Type<select className="input" value={field.kind} disabled={[...page.entries ?? [],...page.removedEntries ?? []].some(row=>fieldValue(row,field)!==undefined && fieldValue(row,field)!=='')}
          onChange={event=>updateField(field.id,{kind:event.target.value as ListField['kind']})}>
          {Object.entries(listFieldKinds).map(([kind,label])=><option key={kind} value={kind}>{label}</option>)}
        </select></label>
        <label>Applies to<select className="input" value={field.category ?? ''} onChange={event=>updateField(field.id,{category:event.target.value || undefined})}>
          <option value="">All categories</option>{categories.map(category=><option key={category.id} value={category.id}>{category.name || 'New category'}</option>)}
        </select></label>
        <Button small kind="ghost" icon="x" title={'Remove field '+field.name} onClick={()=>setFields(items=>items.filter(item=>item.id!==field.id))}/>
        {(field.kind==='select'||field.kind==='multi') && <FieldChoices field={field} update={options=>updateField(field.id,{options})}/>}
      </div>)}
      <Button small icon="plus" onClick={()=>setFields(items=>[...items,{id:uid(),name:'',kind:'text'}])}>Add field</Button>
    </PreferenceGroup>
    <PreferenceGroup label="Statuses"><label>One status per line<textarea className="input" value={statuses} onChange={event=>setStatuses(event.target.value)}/></label></PreferenceGroup>
    {invalid && <span className="small danger" role="status">Give each category and field a unique name.</span>}
    <Button kind="primary" disabled={invalid} onClick={save}>Save list settings</Button>
  </div></Modal>
}

function FieldChoices({field,update}:{field:ListField;update:(options:string[])=>void}):JSX.Element {
  const [draft,setDraft]=useState((field.options ?? []).join('\n'))
  return <label className="list-field-choices">Options, one per line<textarea className="input" value={draft}
    onChange={event=>{setDraft(event.target.value);update(listLines(event.target.value))}} /></label>
}

function CollectionCsv({page,close}:{page:Page;close:()=>void}) {
  const [raw,setRaw]=useState('')
  const [mapping,setMapping]=useState<Record<string,string>>(page.view?.csvMapping ?? {})
  const matrix=parseCsv(raw)
  const labels=matrix[0] || []
  const custom=listOptions(page).fields
  const fields=[...new Set(['Title','Description','Category','Status','Mood','Minutes','Series',...custom.map(field=>field.name)])]
  const index=(field:string)=>mapping[field] ? labels.indexOf(mapping[field]) : labels.findIndex(label=>normalized(label)===normalized(field) || (field==='Title' && normalized(label)==='name'))
  const converted=matrix.slice(1,10001).flatMap(row=>{
    const get=(field:string)=>row[index(field)]?.trim() || ''
    if(!get('Title'))return []
    return [{...createEntry(get('Title'),get('Category')||'Unsorted'),description:get('Description'),status:get('Status'),mood:get('Mood'),minutes:Number(get('Minutes'))>0?Number(get('Minutes')):undefined,series:get('Series'),
      properties:Object.fromEntries(custom.flatMap(field=>{const value=parseListValue(get(field.name),field);return value===undefined?[]:[[field.id,value]]}))}]
  })
  return <Modal title="Import list CSV" onClose={close}><div className="modal-body doc-tool-dialog">
    <label>CSV file<input type="file" accept=".csv,text/csv" onChange={async e=>{
      const file=e.target.files?.[0];if(file && file.size<=5_000_000){try{setRaw(await file.text())}catch{toast('Could not read the CSV.')}}else if(file)toast('Choose a CSV smaller than 5 MB.')
    }}/></label>
    <label>Or paste CSV<textarea className="input" placeholder="Title,Category,Status" maxLength={5_000_000} value={raw} onChange={e=>setRaw(e.target.value)}/></label>
    {!!labels.length && <>{fields.map(field=><label key={field}>{field}<select className="input input-sm" value={labels[index(field)] || ''} onChange={e=>setMapping({...mapping,[field]:e.target.value||'-skip-'})}>
      <option value="">Skip field</option>{labels.map((label,i)=><option key={i}>{label}</option>)}
    </select></label>)}
      <div>{converted.length} rows ready</div><ul>{converted.slice(0,5).map(row=><li key={row.id}>{row.name} · {row.category}</li>)}</ul>
      <Button disabled={!converted.length} kind="primary" onClick={()=>{updatePage(page.id,p=>{
        ;(p.entries ??=[]).push(...converted)
        p.view={...p.view,csvMapping:Object.fromEntries(fields.map(field=>[field,labels[index(field)] || '-skip-']))}
      });toast('List imported',{undo:true});close()}}>Import rows</Button></>}
  </div></Modal>
}

const entryBlockTypes = { p: 'Text', todo: 'To-do', callout: 'Note', bookmark: 'Web link', h3: 'Heading', bullet: 'Bullet', quote: 'Quote', divider: 'Divider' } as const
type EntryBlockType = keyof typeof entryBlockTypes

function EntryBlocks({pageId,row,editing,update}:{pageId:string;row:ListEntry;editing:boolean;update:(recipe:(blocks:Block[])=>void)=>void}): JSX.Element {
  const blocks=row.blocks ?? []
  const tasks=useData(d=>d.tasks)
  const patchBlock=(id:string,patch:Partial<Block>)=>update(items=>{
    const found=items.find(item=>item.id===id)
    if(found)Object.assign(found,patch)
  })
  return <div className="list-entry-blocks">
    {blocks.map(block=>{
      const task=block.linkedTaskId ? tasks[block.linkedTaskId] : undefined
      const web=block.type==='bookmark' && /^https?:\/\//i.test(block.url ?? '') ? block.url : undefined
      const taskAction=block.type==='todo' && block.text.trim() ? task
        ? {label:'Open task planner',icon:'pageLink',onClick:()=>openChecklistTask(task.id)}
        : {label:'Make a task',icon:'square-check-big',onClick:()=>{
          if (makeChecklistTask(pageId,block.id,row.id)) toast('Added to Task planner',{undo:true})
        }}
        : undefined
      return <div className="list-entry-block" key={block.id}>
        {block.type==='todo' && <Checkbox checked={!!block.checked} onChange={checked=>patchBlock(block.id,{checked})}/>}
        {block.type==='divider' ? <hr/> : editing ? <div className="list-block-fields">
          <textarea rows={1} className="input list-block-input" aria-label={entryBlockTypes[block.type as EntryBlockType] ?? 'Block'}
            value={block.text} onChange={event=>patchBlock(block.id,{text:event.target.value})}/>
          {block.type==='bookmark' && <input className="input input-sm" type="url" aria-label="Link address" placeholder="https://" value={block.url ?? ''}
            onChange={event=>patchBlock(block.id,{url:event.target.value})}/>}
        </div> : web ? <button className="link list-block-link" onClick={()=>void api.openExternal(web)}>{block.text || web}</button> :
          <span className={'list-block-'+block.type}>{block.type==='bullet' && '• '}<Marks text={block.text}/></span>}
        {(editing || taskAction) && <MenuButton title="Entry block actions" icon="ellipsis" items={[
          ...(taskAction ? [taskAction] : []),
          ...(editing ? [{label:'Remove block',icon:'x',danger:true,onClick:()=>update(items=>{
            const at=items.findIndex(item=>item.id===block.id)
            if(at>=0)items.splice(at,1)
          })}] : [])
        ]}/>}
      </div>
    })}
    {editing && <MenuButton title="Add entry block" label="Add block" icon="plus" items={Object.entries(entryBlockTypes).map(([type,label])=>({label,onClick:()=>update(items=>items.push({id:uid(),type:type as EntryBlockType,text:''}))}))}/>}
  </div>
}

function EntryField({field,value,onChange}:{field:ListField;value:ListValue|undefined;onChange:(value:ListValue)=>void}): JSX.Element {
  const text = valueLabel(value)
  switch (field.kind) {
    case 'checkbox': return <label><input type="checkbox" checked={value===true} onChange={event=>onChange(event.target.checked)}/> {field.name}</label>
    case 'note': return <label>{field.name}<textarea className="input" value={text} onChange={event=>onChange(event.target.value)}/></label>
    case 'select': return <label>{field.name}<select className="input" value={text} onChange={event=>onChange(event.target.value)}><option value="">None</option>
      {[...new Set([...(field.options ?? []),...(text?[text]:[])])].map(choice=><option key={choice}>{choice}</option>)}
    </select></label>
    case 'multi': {
      const selected=Array.isArray(value)?value:[]
      return <fieldset className="list-field-options"><legend>{field.name}</legend>{[...new Set([...(field.options ?? []),...selected])].map(choice=><label key={choice}>
        <input type="checkbox" checked={selected.includes(choice)} onChange={event=>onChange(event.target.checked?[...selected,choice]:selected.filter(item=>item!==choice))}/> {choice}
      </label>)}</fieldset>
    }
    default: return <label>{field.name}<input className="input" type={field.kind} value={text} onChange={event=>onChange(parseListValue(event.target.value,field) ?? '')}/></label>
  }
}

function EntryDetails({row,options,patch}:{row:ListEntry;options:ListOptions;patch:(fields:Partial<ListEntry>)=>void}) {
  const [date,setDate]=useState(today),[note,setNote]=useState('')
  const category=options.categories.find(item=>item.name===row.category)
  const legacy=[row.series,row.lender,row.handover,row.spoiler,row.minutes,row.installment,row.returnBy,row.mood,row.runs?.length].some(Boolean)
  return <div className="collection-details doc-tool-dialog">
    <label>Description<textarea className="input" value={row.description ?? ''} onChange={event=>patch({description:event.target.value})}/></label>
    {(options.statuses.length>0 || row.status) && <label>Status<select className="input" value={row.status || ''} onChange={e=>patch({status:e.target.value})}>
      <option value="">None</option>{[...new Set([...options.statuses,...row.status?[row.status]:[]])].map(s=><option key={s}>{s}</option>)}
    </select></label>}
    <div className="list-custom-fields">
      {options.fields.filter(field=>!field.category || category?.id===field.category || fieldValue(row,field)!==undefined).map(field=><EntryField key={field.id} field={field}
        value={fieldValue(row,field)} onChange={value=>patch({properties:{...row.properties,[field.id]:value}})}/>)}
      {options.progress && <>
        <label>Completed amount<input className="input" type="number" min={0} max={row.target} step="any" value={row.done} onChange={event=>patch({done:Math.min(row.target,Math.max(0,Number(event.target.value)))})}/></label>
        <label>Target<input className="input" type="number" min={1} step="any" value={row.target} onChange={event=>{
          const target=Math.max(1,Number(event.target.value));patch({target,done:Math.min(target,row.done)})
        }}/></label>
        <label>Unit<input className="input" value={row.unit} onChange={event=>patch({unit:event.target.value})}/></label>
      </>}
    </div>
    {legacy && <details><summary>Original entry details</summary><div className="purchase-budget">
      {(['series','lender','handover','spoiler'] as const).map(field=><label key={field}>{field==='handover'?'Handover note':field==='spoiler'?'Spoiler note':field[0].toUpperCase()+field.slice(1)}
        <input className="input" value={row[field] || ''} onChange={e=>patch({[field]:e.target.value})}/></label>)}
      <label>Run time (minutes)<input className="input" type="number" min="1" value={row.minutes ?? ''} onChange={e=>patch({minutes:Number(e.target.value)||undefined})}/></label>
      <label>Instalment number<input className="input" type="number" min="1" value={row.installment ?? ''} onChange={e=>patch({installment:Number(e.target.value)||undefined})}/></label>
      <label>Return by<input className="input" type="date" value={row.returnBy || ''} onChange={e=>patch({returnBy:e.target.value})}/></label>
      <label>Mood<input className="input" value={row.mood || ''} onChange={event=>patch({mood:event.target.value})}/></label>
    </div>
    <details><summary>Activity ({row.runs?.length || 0})</summary>
      {(row.runs || []).map(run=><div key={run.id} className="row gap-sm wrap">{run.date} · {run.notes || 'No notes'}
        <Button small onClick={()=>patch({runs:row.runs?.filter(r=>r.id!==run.id)})}>Remove</Button></div>)}
      <div className="row gap-sm wrap"><input aria-label="Run date" className="input" type="date" value={date} onChange={e=>setDate(e.target.value)}/><input aria-label="Run notes" className="input" value={note} onChange={e=>setNote(e.target.value)}/>
        <Button small disabled={!date} onClick={()=>{patch({runs:[...row.runs ?? [],{id:uid(),date,notes:note.trim()}]});setNote('')}}>Add run</Button>
      </div>
    </details></details>}
  </div>
}

function CollectionExport({page,close}:{page:Page;close:()=>void}) {
  const [privateFields,setPrivate]=useState(false)
  const settings=listOptions(page)
  const fields=['name','description','category','status','done','target','unit','blocks','series','installment','mood','minutes','runs','fields','properties',...privateFields?['lender','returnBy','handover','spoiler']:[]]
  const items=(page.entries || []).map(entry=>({
    name:entry.name,category:entry.category,status:entry.status,series:entry.series,installment:entry.installment,mood:entry.mood,minutes:entry.minutes,runs:entry.runs,
    description:entry.description, done:entry.done, target:entry.target, unit:entry.unit, blocks:entry.blocks,
    fields:Object.fromEntries(settings.fields.map(field=>[field.name,fieldValue(entry,field)])),
    properties:entry.properties,
    ...(privateFields ? {lender:entry.lender,returnBy:entry.returnBy,handover:entry.handover,spoiler:entry.spoiler} : {})
  }))
  const title=page.title || 'Custom list'
  return <Modal title="List export preview" onClose={close}><div className="modal-body doc-tool-dialog">
    <label><input type="checkbox" checked={privateFields} onChange={e=>setPrivate(e.target.checked)}/> Include borrowing and spoiler notes</label>
    <p>{items.length} entries · {fields.join(', ')}</p><ul>{items.slice(0,10).map((i,index)=><li key={index}>{i.name}</li>)}</ul>
    <Button kind="primary" onClick={()=>void api.exportFile(JSON.stringify({kind:'deskbase-collection',title,settings,items},null,2),(title.replace(/[^\w -]+/g,'').trim()||'Custom list')+'.json')
      .then(file=>{if(file)close()}).catch(()=>toast('Could not save the export.'))}>Export JSON</Button>
  </div></Modal>
}

export function Collection({page}:{page:Page}):JSX.Element{
  const viewing = useContext(LayoutViewContext) || !!page.locked
  const rows=page.entries ?? []
  const options=listOptions(page)
  const categories=[...new Set([...options.categories.map(item=>item.name),...rows.map(r=>r.category||'Unsorted')])]
  const statuses=[...new Set([...options.statuses,...rows.flatMap(row=>row.status?[row.status]:[])])]
  const categoryList=useId()
  const [query,setQuery]=useState('')
  const [sort,setSort]=useState('added')
  const [title,setTitle]=useState(''),[category,setCategory]=useState(''),[filter,setFilter]=useState(''),[edit,setEdit]=useState('')
  const [status,setStatus]=useState(''),[time,setTime]=useState('')
  const [selection,select]=useState<string[]>([]),[moveTo,setMoveTo]=useState('')
  const [selecting,setSelecting]=useState(false)
  function changeSelection(next:string[]):void {
    select(next)
    selectRoutineItem(next.length===1?{pageId:page.id,kind:'list',id:next[0]}:null)
  }
  const [duplicate,confirm]=useState(false),[picked,pick]=useState('')
  const [modal,setModal]=useState<'fields'|'csv'|'export'|null>(null)
  const [group,groupBySeries]=useState(false)
  const clear=()=>{setTitle('');setCategory('');setEdit('');confirm(false)}
  const editRow=(id:string,fields:Partial<ListEntry>)=>updatePage(page.id,p=>{const row=p.entries?.find(r=>r.id===id);if(row)Object.assign(row,fields)})
  const term=normalized(query)
  const groupField=options.fields.find(field=>field.id===options.groupBy)
  const visible=rows.filter(r=>(!categories.includes(filter) || (r.category||'Unsorted')===filter) && (!statuses.includes(status) || r.status===status) &&
    (!time || (!!r.minutes && r.minutes<=Number(time))) && (!term || normalized([r.name,r.description,r.category,r.status,
      ...options.fields.map(field=>valueLabel(fieldValue(r,field)))].join(' ')).includes(term)))
  if(sort!=='added')visible.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true})*(sort==='desc'?-1:1))
  const key=(row:ListEntry):string=>group?row.series || 'Standalone':options.groupBy==='none'?'':options.groupBy==='status'?row.status || 'No status':groupField?valueLabel(fieldValue(row,groupField)) || 'No value':row.category || 'Unsorted'
  const groups=new Map<string,ListEntry[]>()
  for(const row of visible){const name=key(row);const items=groups.get(name);if(items)items.push(row);else groups.set(name,[row])}
  function saveEntry():void {
    const name=title.trim()
    if(!name)return
    if(!duplicate && rows.some(r=>r.id!==edit && normalized(r.name)===normalized(name))){confirm(true);return}
    const cat=categories.find(name=>normalized(name)===normalized(category)) || category.trim() || (categories.includes(filter)?filter:'') || 'Unsorted'
    if(edit){editRow(edit,{name,category:cat});clear();return}
    const item=createEntry(name,cat)
    updatePage(page.id,p=>{(p.entries??=[]).push(item)});clear()
  }
  return <section className="list-tracker custom-list" data-list-layout={options.layout} aria-label="Custom list">
    {options.description.trim() && <p className="list-description">{options.description}</p>}
    <form className="tracker-add" onSubmit={e=>{e.preventDefault();saveEntry()}}>
      <label>Item name<input className="input" aria-label="List item" required value={title} onChange={e=>{setTitle(e.target.value);confirm(false)}}/></label>
      <label>Category (optional)<input className="input" list={categoryList} placeholder="Optional" value={category} onChange={e=>setCategory(e.target.value)}/></label>
      <datalist id={categoryList}>{categories.map(c=><option key={c}>{c}</option>)}</datalist>
      <button className="btn btn-sm">{duplicate?'Save anyway':edit?'Save':'Add'}</button>{edit&&<Button small onClick={clear}>Cancel</Button>}
      {duplicate && <span className="danger small" role="alert">An entry already has that title.</span>}
    </form>
    <div className="row wrap gap-sm">
      {rows.length > 0 && <input className="input input-sm list-search" type="search" placeholder="Search entries" aria-label="Search entries" value={query} onChange={event=>setQuery(event.target.value)}/>}
      {!!categories.length && <SourceSelect label="Category" value={categories.includes(filter)?filter:''} onChange={setFilter} options={[{value:'',label:'All categories'},...categories.map(value=>({value,label:value}))]} />}
      {!!statuses.length && <SourceSelect label="Status" value={statuses.includes(status)?status:''} onChange={setStatus} options={[{value:'',label:'All statuses'},...statuses.map(value=>({value,label:value}))]} />}
      <MenuButton title="List options" icon="ellipsis" items={[
        ...(viewing ? [] : [{ label: 'Customize list', icon: 'settings', onClick: () => setModal('fields') }]),
        ...(rows.length ? [{ label: 'Select entries', checked: selecting, onClick: () => { setSelecting(!selecting);changeSelection([]) } }] : []),
        { label: 'Import CSV', icon: 'upload', onClick: () => setModal('csv') },
        { label: 'Export', icon: 'download', onClick: () => setModal('export') },
        ...(rows.length ? [{value:'added',label:'Added order'},{value:'asc',label:'Title A–Z'},{value:'desc',label:'Title Z–A'}].map(item=>({label:item.label,checked:sort===item.value,onClick:()=>setSort(item.value)})) : []),
        ...(rows.some(row=>row.series)?[{ label: 'Group by series', checked: group, onClick: () => groupBySeries(!group) }]:[])
      ]} />
    </div>


    {!!selection.length && <div className="row gap-sm wrap"><span>{selection.length} selected</span><input className="input" aria-label="Move selection to category" value={moveTo} onChange={e=>setMoveTo(e.target.value)}/>
      <Button small disabled={!moveTo.trim()} onClick={()=>{updatePage(page.id,p=>{for(const r of p.entries || [])if(selection.includes(r.id))r.category=moveTo.trim()});changeSelection([]);setMoveTo('');toast('Entries moved',{undo:true})}}>Move selected</Button>
    </div>}
    {!visible.length && <div className="muted small">{rows.length?'No matching entries.':'No entries yet.'}</div>}
    {[...groups].map(([name,entries])=>{
      if(group)entries.sort((a,b)=>(a.installment ?? Infinity)-(b.installment ?? Infinity))
      const next=group && name!=='Standalone' ? entries.find(r=>r.status!==options.statuses.at(-1) || !r.status) : undefined
      const description=!group && options.groupBy==='category' ? options.categories.find(item=>item.name===name)?.description : undefined
      return <section key={name} className="list-group">{name && (name !== 'Unsorted' || groups.size > 1) && <h3>{name}</h3>}{description && <p className="list-description">{description}</p>}{entries.map(row=><div key={row.id} data-widget-item={row.name}>
        <div className="list-entry">
          {selecting && <input type="checkbox" aria-label={'Select '+row.name} checked={selection.includes(row.id)} onChange={e=>changeSelection(e.target.checked?[...selection,row.id]:selection.filter(id=>id!==row.id))}/>}
          {(options.progress || options.layout==='checklist') && <Checkbox checked={row.done>=row.target} onChange={checked=>editRow(row.id,{done:checked?row.target:0})}/>}
          <span className="grow">{row.installment && group ? '#'+row.installment+' · ' : ''}{row.name}{next?.id===row.id && <small> · Up next</small>}{row.status && <small> · {row.status}</small>}{row.lender && <small> · From {row.lender}{row.returnBy?' · due '+row.returnBy:''}</small>}</span>
          <MenuButton title={'Actions for '+row.name} icon="ellipsis" items={[
            {label:'Edit entry',icon:'edit',onClick:()=>{setEdit(row.id);setTitle(row.name);setCategory(row.category || '')}},
            {label:'Remove entry',icon:'trash',danger:true,onClick:()=>{updatePage(page.id,p=>{
            ;(p.removedEntries ??=[]).push(row);p.entries=p.entries?.filter(r=>r.id!==row.id)
            });if(edit===row.id)clear();changeSelection(selection.filter(id=>id!==row.id));toast('Entry moved to Recently removed',{undo:true})}}
          ]}/>
        </div>
        {edit!==row.id && row.description && <p className="list-description entry-description">{row.description}</p>}
        {edit!==row.id && options.progress && row.target>1 && <div className="muted small entry-description">{row.done} / {row.target} {row.unit}</div>}
        {edit!==row.id && options.fields.some(field=>valueLabel(fieldValue(row,field))) && <dl className="list-field-preview">
          {options.fields.map(field=>{const value=valueLabel(fieldValue(row,field));return value && <div key={field.id}><dt>{field.name}</dt><dd>{value}</dd></div>})}
        </dl>}
        {row.spoiler && <details><summary>Reveal spoiler</summary>{row.spoiler}</details>}
        {edit===row.id && <EntryDetails key={row.id} row={row} options={options} patch={fields=>editRow(row.id,fields)}/>}
        {(edit===row.id || !!row.blocks?.length) && <EntryBlocks pageId={page.id} row={row} editing={edit===row.id && !viewing} update={recipe=>updatePage(page.id,p=>{
          const item=p.entries?.find(entry=>entry.id===row.id);if(item)recipe(item.blocks??=[])
        })}/>}
      </div>)}</section>
    })}
    {!!rows.length && <PreferenceGroup label="Pick an entry"><div className="row wrap gap-xs">
      {rows.some(row=>row.minutes) && <input className="input input-sm w-80" type="number" aria-label="Available minutes" min="1" placeholder="Min" value={time} onChange={e=>setTime(e.target.value)}/>}
      <Button small disabled={!visible.length} onClick={()=>pick(visible[Math.floor(Math.random()*visible.length)].id)}>Pick an entry</Button>
      {visible.some(r=>r.id===picked) && <strong>{visible.find(r=>r.id===picked)?.name}</strong>}
    </div></PreferenceGroup>}
    {!!page.removedEntries?.length && <details><summary>Recently removed ({page.removedEntries.length})</summary>{page.removedEntries.map(row=><div className="row between" key={row.id}>
      {row.name}<Button small onClick={()=>updatePage(page.id,p=>{
        if(!p.entries?.some(r=>r.id===row.id))(p.entries??=[]).push(row)
        p.removedEntries=p.removedEntries?.filter(r=>r.id!==row.id)
      })}>Restore {row.name}</Button></div>)}</details>}
    {modal==='fields' && !viewing && <CollectionSettings page={page} close={()=>setModal(null)}/>}
    {modal==='csv' && <CollectionCsv page={page} close={()=>setModal(null)}/>}
    {modal==='export' && <CollectionExport page={page} close={()=>setModal(null)}/>}
  </section>
}
