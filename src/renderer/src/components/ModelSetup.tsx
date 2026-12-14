import { useEffect, useId, useRef, useState } from 'react'
import { PROVIDERS, providerInfo, sameAiEndpoint, type AiConfig, type AiProvider } from '../../../shared/ai-core'
import { api, isDesktop } from '../lib/api'
import { uid } from '../lib/util'
import { Button, Segmented } from './ui'
import { confirmAction } from '../lib/confirmation'

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error))
type StorageMode = 'local'|'cloud'
type Detected = Awaited<ReturnType<typeof api.ai.detect>>

export function ModelSetup({ config, onChange }: {config:AiConfig;onChange:(config:AiConfig)=>void}): JSX.Element {
  const [mode,setMode]=useState<StorageMode>(providerInfo(config.provider).local || config.provider==='custom' && /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?=[:/]|$)/i.test(config.baseUrl) ? 'local' : 'cloud')
  const [selected,select]=useState<AiProvider>(config.provider)
  const [detected,setDetected]=useState<Detected>()
  const [discovering,discover]=useState(false)
  const [error,setError]=useState('')
  const providers=PROVIDERS.filter(p=>p.id==='custom' || p.local===(mode==='local'))
  const provider=providers.find(p=>p.id===selected) ?? providers[0]
  async function scan():Promise<void> {
    discover(true);setError('')
    try {
      const results=await api.ai.detect()
      setDetected(results)
      if (results.length && !results.some(result => result.provider === provider.id)) select(results[0].provider)
      if (!results.length) setError('No running Ollama or LM Studio server found on their usual ports.')
    } catch (e) { setError(message(e)) }
    finally { discover(false) }
  }
  return <div className="model-setup">
    <div className="model-setup-mode">
      <Segmented value={mode} onChange={setMode} options={[{value:'local',label:'On this computer'},{value:'cloud',label:'Cloud provider'}]} />
      {mode==='local' && <Button small icon="search" disabled={discovering} onClick={scan}>{discovering?'Looking…':'Find local servers'}</Button>}
    </div>
    {mode==='local' && error && <p className="muted small" role="status">{error}</p>}
    <label className="setup-field"><span>Provider</span>
      <select className="input" value={provider.id} onChange={e=>select(e.target.value as AiProvider)}>
        {providers.map(p=><option key={p.id} value={p.id}>{p.id==='custom'?'Custom OpenAI-compatible server':p.name}{detected?.some(item=>item.provider===p.id)?' · Found':''}</option>)}
      </select>
    </label>
    <ModelProvider key={provider.id} provider={provider.id} config={config} onChange={onChange}
      discovered={detected?.find(item=>item.provider===provider.id)?.models}/>
  </div>
}

function ModelProvider({provider, config, onChange, discovered}:{
  provider:AiProvider;config:AiConfig;onChange:(config:AiConfig)=>void;discovered?:string[]
}):JSX.Element {
  const info=providerInfo(provider)
  const slot=config.providers[provider]
  const [url, setUrl]=useState(slot.baseUrl)
  const [key, setKey]=useState('')
  const [model, setModel]=useState(slot.model)
  const [models,setModels]=useState<string[]>([])
  const [status,setStatus]=useState<{error?:boolean;text:string}>()
  const [busy,setBusy]=useState('')
  const testId=useRef('')
  const modelListId=useId()
  const results=[...new Set([...models,...(url.trim()===info.baseUrl ? discovered ?? [] : [])])]
  useEffect(()=>()=>{if(testId.current) void api.ai.abort(testId.current)},[])
  function applyConfig(next: AiConfig): void {
    onChange(next)
    window.dispatchEvent(new CustomEvent('desk:ai-configuration', { detail: next }))
  }
  async function save(setDefault=false):Promise<AiConfig> {
    const next=await api.ai.setConfig({
      target:provider,
      ...(!info.fixedUrl && {baseUrl:url.trim() || info.baseUrl}),
      ...(key.trim() && {key:key.trim()}),
      model:model.trim(),
      ...(setDefault && {provider,enabled:true})
    })
    applyConfig(next)
    setKey('')
    return next
  }
  async function run(action:'models'|'default'|'test'):Promise<void> {
    if (busy) return
    setBusy(action);setStatus(undefined)
    try {
      await save(action==='default')
      if (action==='models') {
        const available=await api.ai.models(provider)
        setModels(available)
        if (available.length===1 && !model) setModel(available[0])
        setStatus({text:available.length ? 'Models loaded. Choose one or enter its ID.' : 'The server returned no chat models. Enter an ID or load a model in the server.'})
      } else if (action==='test') {
        const id='setup-test-'+uid()
        testId.current=id
        const timeout=setTimeout(()=>void api.ai.abort(id),45000)
        try {
          const reply=await api.ai.chat(id,'',[{role:'user',content:'Reply briefly to confirm the chat connection is working.'}],{provider,model:model.trim()})
          if (!reply.trim()) throw new Error('No test reply received. Check that the model is ready.')
          setStatus({text:'Test reply received. '+reply.trim().replace(/\s+/g,' ').slice(0,100)})
        } finally { clearTimeout(timeout);testId.current='' }
      } else setStatus({text:'Saved as the default for new chats.'})
    } catch (e) { setStatus({error:true,text:message(e)}) }
    finally { setBusy('') }
  }
  const changedServer=slot.hasKey && !info.fixedUrl && !sameAiEndpoint(slot.baseUrl, url.trim() || info.baseUrl)
  const keyNeeded=(changedServer || info.needsKey && !slot.hasKey) && !key.trim()
  const unsupported=provider==='anthropic' && !isDesktop
  return <div className="model-setup-provider" aria-busy={!!busy}>
    {!info.fixedUrl && <label className="setup-field"><span>Server address</span>
      <input className="input" value={url} placeholder={info.baseUrl} onChange={e=>{setUrl(e.target.value);setModels([]);setStatus(undefined)}}/>
    </label>}
    {(info.needsKey || provider==='custom') && <div className="setup-field">
      <label htmlFor={'setup-key-'+provider}>API key{provider==='custom'?' (optional)':''}</label>
      <div className="row wrap gap-xs">
        <input className="input grow" type="password" autoComplete="off" id={'setup-key-'+provider}
          placeholder={changedServer?'Enter the new server key':slot.hasKey?'Key saved on this device':'Paste API key'} value={key} onChange={e=>setKey(e.target.value)}/>
        {info.keyUrl && <Button small kind="ghost" icon="external" onClick={()=>api.openExternal(info.keyUrl!)}>Get a key</Button>}
        {slot.hasKey && <Button small kind="ghost" disabled={!!busy} onClick={()=>confirmAction({
          title:'Remove saved API key?',message:'Chats using this provider will need a new key.',action:'Remove key',
          confirm:()=>{void api.ai.setConfig({target:provider,key:null}).then(applyConfig).catch(e=>setStatus({error:true,text:message(e)}))}
        })}>Remove key</Button>}
      </div>
    </div>}
    {changedServer && !key.trim() && <p className="muted small">Replace or remove the saved key before changing the server address.</p>}
    <label className="setup-field"><span>Model ID</span>
      <input className="input" list={modelListId} value={model} placeholder="Choose or enter the exact model ID" onChange={e=>setModel(e.target.value)}/>
      <datalist id={modelListId}>{results.map(name=><option key={name} value={name}/>)}</datalist>
    </label>
    {results.length>0 && <label className="setup-field"><span>Available models</span>
      <select className="input" value={results.includes(model)?model:''} onChange={e=>{if(e.target.value)setModel(e.target.value)}}>
        <option value="">Choose a discovered model</option>
        {results.map(name=><option key={name} value={name}>{name}</option>)}
      </select>
    </label>}
    <div className="row wrap gap-sm">
      <Button small kind="ghost" icon="refresh" disabled={!!busy||keyNeeded||unsupported} onClick={()=>void run('models')}>{busy==='models'?'Loading…':'Load models'}</Button>
      <Button small disabled={!!busy||keyNeeded||!model.trim()||unsupported} onClick={()=>void run('test')}>{busy==='test'?'Waiting for reply…':'Test reply'}</Button>
      <Button small kind="primary" disabled={!!busy||keyNeeded||!model.trim()||unsupported} onClick={()=>void run('default')}>Use for new chats</Button>
    </div>
    {status && <p className={status.error?'danger small':'muted small'} role={status.error?'alert':'status'}>{status.text}</p>}
    {!status && unsupported && <p className="muted small">Anthropic is available in the desktop app.</p>}
    {!status && config.provider===provider && slot.model && <p className="muted small">Default for new chats · {slot.model}</p>}
  </div>
}
