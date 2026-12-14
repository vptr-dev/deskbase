// Provider-neutral pieces of the assistant. OpenAI-compatible servers (Ollama, LM Studio,
// OpenAI, anything custom) are called with fetch so this file runs in both the main process
// and a plain browser. Anthropic goes through the official SDK in the main process.

export type AiProvider = 'ollama' | 'lmstudio' | 'openai' | 'anthropic' | 'gemini' | 'openrouter' | 'custom'

export interface AiConfig {
  /** the default for new chats */
  provider: AiProvider
  baseUrl: string
  model: string
  hasKey: boolean
  enabled: boolean
  /** every provider's address, saved key and last model */
  providers: Record<AiProvider, { baseUrl: string; hasKey: boolean; model: string }>
}

/** What one request uses; anything left out comes from the defaults. */
export interface ChatOptions { provider?: AiProvider; model?: string; temperature?: number | null; maxTokens?: number | null }

export interface ChatMessage { role: 'user' | 'assistant'; content: string }

export const PROVIDERS: { id: AiProvider; name: string; short: string; baseUrl: string; local: boolean; needsKey: boolean; defaultModel: string; fixedUrl?: boolean; keyUrl?: string }[] = [
  { id: 'ollama', name: 'Ollama (local)', short: 'Ollama', baseUrl: 'http://localhost:11434', local: true, needsKey: false, defaultModel: '' },
  { id: 'lmstudio', name: 'LM Studio (local)', short: 'LM Studio', baseUrl: 'http://localhost:1234', local: true, needsKey: false, defaultModel: '' },
  { id: 'anthropic', name: 'Anthropic', short: 'Anthropic', baseUrl: 'https://api.anthropic.com', local: false, needsKey: true, defaultModel: 'claude-opus-5-5', fixedUrl: true, keyUrl: 'https://console.anthropic.com/settings/keys' },
  { id: 'openai', name: 'OpenAI', short: 'OpenAI', baseUrl: 'https://api.openai.com', local: false, needsKey: true, defaultModel: '', fixedUrl: true, keyUrl: 'https://platform.openai.com/api-keys' },
  { id: 'gemini', name: 'Google Gemini', short: 'Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', local: false, needsKey: true, defaultModel: '', fixedUrl: true, keyUrl: 'https://aistudio.google.com/apikey' },
  { id: 'openrouter', name: 'OpenRouter', short: 'OpenRouter', baseUrl: 'https://openrouter.ai/api', local: false, needsKey: true, defaultModel: '', fixedUrl: true, keyUrl: 'https://openrouter.ai/keys' },
  { id: 'custom', name: 'Other OpenAI-compatible', short: 'Custom', baseUrl: 'http://localhost:8080', local: false, needsKey: false, defaultModel: '' }
]

export const providerInfo = (p: AiProvider): (typeof PROVIDERS)[number] => PROVIDERS.find((x) => x.id === p) ?? PROVIDERS[0]

/** Accept a server, API root, or pasted endpoint. Keep gateway prefixes. */
export function aiServerUrl(value: string): URL {
  let url: URL
  try { url = new URL(value.trim()) } catch { throw new Error('Enter an HTTP or HTTPS server address.') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('Use an HTTP or HTTPS address without credentials, query parameters or a fragment.')
  }
  return url
}

const ollamaRoot = (value: string): string => {
  const url = aiServerUrl(value)
  url.pathname = url.pathname.replace(/\/+$/, '').replace(/\/(?:api(?:\/chat|\/tags)?|v1)$/, '')
  return url.href.replace(/\/+$/, '')
}

export function openAiApiRoot(value: string): string {
  const url = aiServerUrl(value)
  const path = url.pathname.replace(/\/+$/, '').replace(/\/(?:chat\/completions|models)$/, '')
  url.pathname = !path ? '/v1' : url.hostname === 'openrouter.ai' && path === '/api' ? '/api/v1' : path
  return url.href.replace(/\/$/, '')
}

export function sameAiEndpoint(a: string, b: string): boolean {
  try { return openAiApiRoot(a) === openAiApiRoot(b) } catch { return false }
}

export function chatModelIds(input: unknown[]): string[] {
  return [...new Set(input.filter((id): id is string => typeof id === 'string')
    .map(id=>id.replace(/^models\//,'').trim())
    .filter(id=>id && !/(?:^|[-_/ ])(?:embeddings?|whisper|tts|dall-e|moderation|rerank|transcribe)(?:$|[-_/ .])/i.test(id)))].sort()
}

export async function listOpenAiModels(baseUrl: string, key?: string, provider?: AiProvider): Promise<string[]> {
  if (provider === 'ollama') {
    try {
      const r = await fetch(ollamaRoot(baseUrl)+'/api/tags', { signal: AbortSignal.timeout(3000) })
      if (r.ok) {
        const j = await r.json()
        if (Array.isArray(j.models)) return chatModelIds(j.models.map((m: any)=>m?.name ?? m?.model))
      }
    } catch { /* Try the compatible models endpoint. */ }
  }
  const r = await fetch(openAiApiRoot(baseUrl)+'/models', {
    headers: key ? { Authorization: 'Bearer '+key } : {}, redirect: 'error', signal: AbortSignal.timeout(8000)
  })
  if (r.status === 401 || r.status === 403) throw new Error('The API key was rejected.')
  if (!r.ok) throw new Error(r.status===404 || r.status===405 ? 'This server does not list models. Enter the model ID manually.' : 'Model list returned HTTP '+r.status+'.')
  const j = await r.json()
  const models = j.data ?? j.models
  if (!Array.isArray(models)) throw new Error('The server did not return a model list. Check the API address or enter the model ID manually.')
  return chatModelIds(models.map((m: any)=>typeof m==='string'?m:m?.id ?? m?.name))
}

type OpenAiRequest = {
  baseUrl: string; key?: string; model: string; system: string; messages: ChatMessage[]; signal: AbortSignal
  onText: (t: string) => void; onThinking?: () => void; temperature?: number | null; maxTokens?: number | null
}

function completionText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.map(part=>typeof part?.text === 'string' ? part.text : '').join('')
}

/** Supports OpenAI-compatible streaming and servers that return a plain completion. */
export async function streamOpenAi(opts: OpenAiRequest): Promise<string> {
  const endpoint = openAiApiRoot(opts.baseUrl)+'/chat/completions'
  const payload: Record<string, unknown> = {
    model:opts.model, stream:true,
    messages:opts.system ? [{ role:'system',content:opts.system },...opts.messages] : opts.messages
  }
  if (typeof opts.temperature==='number') payload.temperature=opts.temperature
  if (opts.maxTokens) payload.max_tokens=opts.maxTokens
  const send = () => fetch(endpoint,{
    method:'POST', redirect:'error',
    headers:{'Content-Type':'application/json',...(opts.key?{Authorization:'Bearer '+opts.key}:{})},
    body:JSON.stringify(payload),signal:opts.signal
  })
  for (let attempt=0; attempt<6; attempt++) {
    const response=await send()
    if (!response.ok) {
      const detail=(await response.text().catch(()=> '')).slice(0,1500)
      if (response.status===400 || response.status===422) {
        if (Object.hasOwn(payload,'max_tokens') && /max_completion_tokens/.test(detail)) {
          payload.max_completion_tokens=payload.max_tokens
          delete payload.max_tokens
          continue
        }
        if (Object.hasOwn(payload,'temperature') && /temperature/i.test(detail) && /unsupported|not support|default|not allowed|unknown/i.test(detail)) {
          delete payload.temperature
          continue
        }
        if (payload.stream && /stream/i.test(detail) && /unsupported|not support|not allowed/i.test(detail)) {
          payload.stream=false
          continue
        }
      }
      if (response.status===401 || response.status===403) throw new Error('The model provider rejected the credential. Check your API key and model access.')
      if (response.status===429) throw new Error('The provider is rate limiting requests or your quota has been reached.')
      throw new Error('Model request returned HTTP '+response.status+(detail?' · '+detail.slice(0,240):''))
    }
    if (!response.body) throw new Error('The model server returned an empty response.')
    let full=''
    let thought=false
    let reason=''
    const append=(j: any):void=>{
      if (j.error) throw new Error(typeof j.error === 'string' ? j.error : j.error.message ?? 'The model server reported an error.')
      const choice=j.choices?.[0]
      const delta=choice?.delta ?? choice?.message ?? j.message ?? {}
      const content=completionText(delta.content ?? choice?.text)
      if (content) { full+=content; opts.onText(content) }
      if (!thought && (delta.reasoning || delta.reasoning_content)) { thought=true; opts.onThinking?.() }
      reason=choice?.finish_reason ?? reason
    }
    const format=response.headers.get('content-type') ?? ''
    if (!payload.stream || /application\/json\b/i.test(format)) {
      append(await response.json())
    } else {
      const reader=response.body.getReader()
      const decoder=new TextDecoder()
      let buffer=''
      function line(value: string): void {
        const data=value.trim().replace(/^data:\s*/, '')
        if (!data.startsWith('{')) return
        let json: any
        try { json=JSON.parse(data) } catch { return }
        append(json)
      }
      try {
        for (;;) {
          const chunk=await reader.read()
          if (chunk.done) break
          buffer+=decoder.decode(chunk.value,{stream:true})
          let newline: number
          while ((newline=buffer.indexOf('\n'))>=0) {
            const part=buffer.slice(0,newline)
            buffer=buffer.slice(newline+1)
            if (part.trim()==='data: [DONE]') { await reader.cancel(); break }
            line(part)
          }
        }
        line(buffer+decoder.decode())
      } finally { reader.releaseLock() }
    }
    if (full) return full
    if (reason==='length') throw new Error('The model reached its output limit before answering. Increase the limit or shorten the request.')
    if (payload.stream) { payload.stream=false; continue }
    throw new Error('The model returned no text. Choose a chat model.')
  }
  throw new Error('This server could not accept the chat settings. Check the model and endpoint.')
}

/** Ollama's native API lets us size the context window to fit the page (its default of 4096 is too small). */
export async function streamOllama(opts: {
  baseUrl: string; model: string; system: string; messages: ChatMessage[]; signal: AbortSignal; onText: (t: string) => void; onThinking?: () => void
  temperature?: number | null; maxTokens?: number | null
}): Promise<string> {
  const chars = opts.system.length + opts.messages.reduce((n, m) => n + m.content.length, 0)
  let ctx = 8192
  while (ctx < chars / 3 + 6144 && ctx < 32768) ctx *= 2
  const r = await fetch(`${ollamaRoot(opts.baseUrl)}/api/chat`, {
    method: 'POST', redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: opts.model, stream: true, options: { num_ctx: ctx, ...(typeof opts.temperature === 'number' ? { temperature: opts.temperature } : {}), ...(opts.maxTokens ? { num_predict: opts.maxTokens } : {}) }, messages: [{ role: 'system', content: opts.system }, ...opts.messages] }),
    signal: opts.signal
  })
  if (!r.ok || !r.body) {
    const t = await r.text().catch(() => '')
    throw new Error(`Ollama answered ${r.status}${t ? `: ${t.slice(0, 200)}` : ''}`)
  }
  const reader = r.body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  let full = ''
  let thought = false
  let reason = ''
  const handle = (line: string): void => {
    if (!line.trim()) return
    let j: any
    try { j = JSON.parse(line) } catch { return }
    if (j.error) throw new Error(String(j.error))
    const piece: string = j.message?.content ?? ''
    if (piece) { full += piece; opts.onText(piece) } else if (!thought && j.message?.thinking) { thought = true; opts.onThinking?.() }
    if (j.done) reason = j.done_reason ?? ''
  }
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    let nl: number
    while ((nl = buf.indexOf('\n')) >= 0) { handle(buf.slice(0, nl)); buf = buf.slice(nl + 1) }
  }
  handle(buf)
  if (!full && reason === 'length') throw new Error('The model ran out of room before answering. Try a shorter page or a model with a larger context.')
  return full
}

/** Pulls ```actions fenced JSON blocks out of an assistant reply. */
export function extractActions(text: string): { clean: string; actions: AiAction[] } {
  const actions: AiAction[] = []
  const clean = text.replace(/```(?:actions|json)\s*\n([\s\S]*?)```/g, (whole, body) => {
    try {
      const parsed = JSON.parse(body)
      const list = Array.isArray(parsed) ? parsed : [parsed]
      const ok = list.filter((a) => a && typeof a === 'object' && typeof a.type === 'string')
      if (!ok.length) return whole
      actions.push(...ok)
      return ''
    } catch {
      return whole
    }
  })
  return { clean: clean.trim(), actions }
}

export interface AssistantPanelEdit {
  action?:'add'|'configure'|'move'|'remove'
  id?:string; kind?:string; title?:string; source?:string
  x?:number; y?:number; width?:number; height?:number
  appearance?:'compact'|'comfortable'
  config?:{ count?:number; minutes?:number; filter?:string; mode?:string; text?:string }
}
export type AiAction =
  | {type:'open_view';view:string}
  | {type:'set_preference';setting:string;enabled:boolean}
  | {type:'adjust_value';value:string;amount:number;mode?:'add'|'set'}
  | {type:'edit_layout';page:string;create?:boolean;panels:AssistantPanelEdit[]}
  | {type:'add_tool';page:string;kind:string;source?:string;title?:string}
  | {type:'edit_view';page:string;view?:string;kind?:string;name?:string;groupBy?:string;date?:string}
  | {type:'edit_block';page:string;id:string;text:string}
  | {type:'set_routine';page:string;panel?:string;title?:string;steps:{kind:'task'|'addValue'|'setValue'|'toggle'|'page';target?:string;page?:string;title?:string;amount?:number;when?:'weekday'|'weekend'|'travel'}[]}
  | { type: 'add_task'; title: string; due?: string; time?: string; priority?: number; tags?: string[]; difficulty?: string; notes?: string; subtasks?: string[] }
  | { type: 'create_page'; title: string; pageType?: string; icon?: string; markdown?: string }
  | { type: 'copy_notion_page'; connection: string; page: string; title?: string }
  | { type: 'append_to_page'; markdown: string; page?: string }
  | { type: 'add_habit'; name: string; icon?: string; kind?: 'good' | 'bad' }
  | { type: 'add_goal'; title: string; milestones?: string[]; deadline?: string }
  | { type: 'add_journal'; text: string; mood?: number }
  | { type: 'complete_task'; id: string }
  | { type: 'update_task'; id: string; title?: string; due?: string | null; time?: string | null; priority?: number; notes?: string }
  | { type: 'add_row'; database: string; title: string; props?: Record<string, unknown> }
  | { type: 'rename_page'; page: string; title: string }

/** Pulls ```tool fenced JSON blocks (read-only lookups the app answers) out of a reply. */
export function extractToolCalls(text: string): { clean: string; calls: AiToolCall[] } {
  const calls: AiToolCall[] = []
  const clean = text.replace(/```tool\s*\n([\s\S]*?)```/g, (whole, body) => {
    try {
      const parsed = JSON.parse(body)
      const list = Array.isArray(parsed) ? parsed : [parsed]
      for (const c of list) if (c && typeof c.name === 'string') calls.push({ name: c.name, args: c.args && typeof c.args === 'object' ? c.args : {} })
      return ''
    } catch { return whole }
  })
  return { clean: clean.trim(), calls }
}

export interface AiToolCall { name: string; args: Record<string, any> }
