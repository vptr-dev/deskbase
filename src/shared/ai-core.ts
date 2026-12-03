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

const trimUrl = (u: string): string => u.replace(/\/+$/, '').replace(/\/v1$/, '')
/** The OpenAI-style API root of a server: Gemini's compatible endpoint has no /v1. */
const apiRoot = (u: string): string => (/\/openai$/.test(u.replace(/\/+$/, '')) ? u.replace(/\/+$/, '') : `${trimUrl(u)}/v1`)

export async function listOpenAiModels(baseUrl: string, key?: string, provider?: AiProvider): Promise<string[]> {
  const base = trimUrl(baseUrl)
  if (provider === 'ollama') {
    try {
      const r = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(4000) })
      if (r.ok) {
        const j = await r.json()
        return (j.models ?? []).map((m: any) => m.name as string)
      }
    } catch { /* fall through to /v1/models */ }
  }
  const r = await fetch(`${apiRoot(baseUrl)}/models`, { headers: key ? { Authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(8000) })
  if (r.status === 401 || r.status === 403) throw new Error('The API key was rejected.')
  if (!r.ok) throw new Error(`Server answered ${r.status}`)
  const j = await r.json()
  return (j.data ?? []).map((m: any) => String(m.id).replace(/^models\//, '')).sort()
}

/** Streams a chat completion. Calls onText with each new piece and resolves with the full text. */
export async function streamOpenAi(opts: {
  baseUrl: string; key?: string; model: string; system: string; messages: ChatMessage[]; signal: AbortSignal; onText: (t: string) => void; onThinking?: () => void
  temperature?: number | null; maxTokens?: number | null
}): Promise<string> {
  const r = await fetch(`${apiRoot(opts.baseUrl)}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(opts.key ? { Authorization: `Bearer ${opts.key}` } : {}), 'X-Title': 'Deskbase' },
    body: JSON.stringify({
      model: opts.model, stream: true, messages: [{ role: 'system', content: opts.system }, ...opts.messages],
      ...(typeof opts.temperature === 'number' ? { temperature: opts.temperature } : {}),
      ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {})
    }),
    signal: opts.signal
  })
  if (!r.ok || !r.body) {
    const t = await r.text().catch(() => '')
    throw new Error(`The model server answered ${r.status}${t ? `: ${t.slice(0, 200)}` : ''}`)
  }
  const reader = r.body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  let full = ''
  let thought = false
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    let nl: number
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim()
      buf = buf.slice(nl + 1)
      if (!line.startsWith('data:')) continue
      const data = line.slice(5).trim()
      if (data === '[DONE]') return full || fallback(opts)
      try {
        const j = JSON.parse(data)
        const delta = j.choices?.[0]?.delta ?? {}
        const piece: string = delta.content ?? ''
        if (piece) { full += piece; opts.onText(piece) } else if (!thought && (delta.reasoning || delta.reasoning_content)) { thought = true; opts.onThinking?.() }
        if (j.choices?.[0]?.finish_reason === 'length' && !full) throw new Error('The model ran out of room before answering. Try a shorter page or a model with a larger context.')
        if (j.error) throw new Error(typeof j.error === 'string' ? j.error : j.error.message ?? 'The model server reported an error')
      } catch (e) { if (e instanceof Error && !(e instanceof SyntaxError)) throw e }
    }
  }
  return full || fallback(opts)
}

/** Ollama's native API lets us size the context window to fit the page (its default of 4096 is too small). */
export async function streamOllama(opts: {
  baseUrl: string; model: string; system: string; messages: ChatMessage[]; signal: AbortSignal; onText: (t: string) => void; onThinking?: () => void
  temperature?: number | null; maxTokens?: number | null
}): Promise<string> {
  const chars = opts.system.length + opts.messages.reduce((n, m) => n + m.content.length, 0)
  let ctx = 8192
  while (ctx < chars / 3 + 6144 && ctx < 32768) ctx *= 2
  const r = await fetch(`${trimUrl(opts.baseUrl)}/api/chat`, {
    method: 'POST',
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

/** Some servers stream only reasoning and never the answer; ask once more without streaming. */
async function fallback(opts: { baseUrl: string; key?: string; model: string; system: string; messages: ChatMessage[]; signal: AbortSignal; onText: (t: string) => void }): Promise<string> {
  if (opts.signal.aborted) return ''
  const r = await fetch(`${apiRoot(opts.baseUrl)}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(opts.key ? { Authorization: `Bearer ${opts.key}` } : {}) },
    body: JSON.stringify({ model: opts.model, stream: false, messages: [{ role: 'system', content: opts.system }, ...opts.messages] }),
    signal: opts.signal
  })
  if (!r.ok) throw new Error(`The model server answered ${r.status}`)
  const j = await r.json()
  const text: string = j.choices?.[0]?.message?.content ?? ''
  if (text) opts.onText(text)
  return text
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
