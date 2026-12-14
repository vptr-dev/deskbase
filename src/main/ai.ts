// Assistant backend. Settings live in ai.json next to the data folder; API keys are encrypted
// with the OS keychain (safeStorage) and never sent to the renderer or exports. Each provider
// keeps its own address, key and last model, so chats can switch between them.
import { app, ipcMain, safeStorage, type WebContents } from 'electron'
import fs from 'fs'
import path from 'path'
import Anthropic from '@anthropic-ai/sdk'
import { type AiConfig, type AiProvider, type ChatMessage, type ChatOptions, PROVIDERS, aiServerUrl, listOpenAiModels, providerInfo, sameAiEndpoint, streamOllama, streamOpenAi } from '../shared/ai-core'

interface Slot { baseUrl: string; model: string; key?: string }
interface Stored { provider: AiProvider; enabled: boolean; autodetected?: boolean; slots: Partial<Record<AiProvider, Slot>> }
interface Legacy { provider?: AiProvider; baseUrl?: string; model?: string; key?: string; enabled?: boolean; autodetected?: boolean; slots?: Stored['slots'] }

const file = (): string => path.join(app.getPath('userData'), 'ai.json')
const running = new Map<string, AbortController>()

function read(): Stored {
  let raw: Legacy = {}
  try { raw = JSON.parse(fs.readFileSync(file(), 'utf8')) } catch { /* first run */ }
  const provider = PROVIDERS.some((p) => p.id === raw.provider) ? raw.provider! : 'ollama'
  const slots: Stored['slots'] = { ...(raw.slots ?? {}) }
  // Before 0.14 there was one provider with one key.
  if (!raw.slots && (raw.baseUrl || raw.model || raw.key)) slots[provider] = { baseUrl: raw.baseUrl || providerInfo(provider).baseUrl, model: raw.model ?? '', key: raw.key }
  return { provider, enabled: raw.enabled !== false, autodetected: raw.autodetected, slots }
}

function write(s: Stored): void {
  fs.writeFileSync(file(), JSON.stringify(s, null, 2))
}

function slot(s: Stored, p: AiProvider): Slot {
  const info = providerInfo(p)
  const x = s.slots[p] ?? { baseUrl: info.baseUrl, model: info.defaultModel }
  return { ...x, baseUrl: info.fixedUrl ? info.baseUrl : x.baseUrl || info.baseUrl }
}

function getKey(sl: Slot): string | undefined {
  if (!sl.key) return undefined
  try {
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(sl.key, 'base64')) : Buffer.from(sl.key, 'base64').toString('utf8')
  } catch {
    return undefined
  }
}

const sealKey = (key: string): string => (safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(key).toString('base64') : Buffer.from(key, 'utf8').toString('base64'))

function publicConfig(s: Stored): AiConfig {
  const d = slot(s, s.provider)
  const providers = Object.fromEntries(PROVIDERS.map((p) => { const x = slot(s, p.id); return [p.id, { baseUrl: x.baseUrl, model: x.model, hasKey: Boolean(x.key) }] })) as AiConfig['providers']
  return { provider: s.provider, baseUrl: d.baseUrl, model: d.model, enabled: s.enabled, hasKey: Boolean(d.key), providers }
}

/** First run: if Ollama or LM Studio is running locally, use it with its first model. */
async function detectLocal(): Promise<{provider:AiProvider;models:string[]}[]> {
  const candidates = ['ollama','lmstudio'] as const
  const found = await Promise.allSettled(candidates.map(async provider=>({
    provider, models:await listOpenAiModels(providerInfo(provider).baseUrl,undefined,provider)
  })))
  return found.flatMap(result=>result.status==='fulfilled' ? [result.value] : [])
}

async function autodetect(): Promise<void> {
  const before=read()
  if (before.autodetected || !providerInfo(before.provider).local || Object.keys(before.slots).length) return
  const found=await detectLocal()
  const live=read()
  if (live.autodetected || live.provider!==before.provider || Object.keys(live.slots).length) return
  const match=found.find(item=>item.models.length)
  if (match) {
    live.provider=match.provider
    live.slots[match.provider]={baseUrl:providerInfo(match.provider).baseUrl,model:match.models[0]}
  }
  live.autodetected=true
  write(live)
}

async function listModels(s: Stored, p: AiProvider): Promise<string[]> {
  const sl = slot(s, p)
  if (p === 'anthropic') {
    const key = getKey(sl)
    if (!key) throw new Error('Add your Anthropic API key first.')
    const client = new Anthropic({ apiKey:key, maxRetries:0, timeout:8000 })
    const ids: string[] = []
    for await (const m of client.models.list()) {
      ids.push(m.id)
      if (ids.length>=300) break
    }
    return ids
  }
  if (providerInfo(p).needsKey && !getKey(sl)) throw new Error(`Add your ${providerInfo(p).short} API key first.`)
  return listOpenAiModels(sl.baseUrl, getKey(sl), p)
}

async function chat(wc: WebContents, id: string, system: string, messages: ChatMessage[], opts: ChatOptions & { effort?: 'low' | 'medium' | 'high' } = {}): Promise<string> {
  const s = read()
  const p = opts.provider && PROVIDERS.some((x) => x.id === opts.provider) ? opts.provider : s.provider
  const sl = slot(s, p)
  const model = opts.model || sl.model
  if (!model) throw new Error(`Choose a ${providerInfo(p).short} model first.`)
  const ctrl = new AbortController()
  running.set(id, ctrl)
  const onText = (t: string): void => { if (!wc.isDestroyed()) wc.send('ai:chunk', id, t) }
  const onThinking = (): void => { if (!wc.isDestroyed()) wc.send('ai:chunk', id, '', true) }
  try {
    if (p === 'anthropic') {
      const key = getKey(sl)
      if (!key) throw new Error('Add your Anthropic API key in Settings → Assistant.')
      const client = new Anthropic({ apiKey: key })
      let started = false
      const effort = opts.effort ?? 'medium'
      const run = async (withEffort: boolean) => {
        const stream = client.messages.stream({
          model, max_tokens: opts.maxTokens || 4096, ...(system ? { system } : {}), messages,
          ...(withEffort ? { output_config: { effort } } : {})
        }, { signal: ctrl.signal })
        stream.on('text', (t) => { started = true; onText(t) })
        stream.on('thinking', () => { if (!started) { started = true; onThinking() } })
        return stream.finalMessage()
      }
      const msg = await run(true).catch(error => {
        if (!started && error instanceof Anthropic.BadRequestError && /effort|output_config/i.test(error.message)) {
          return run(false)
        }
        throw error
      })
      if (msg.stop_reason === 'refusal') onText('\n\n_The model declined this request._')
      return msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('')
    }
    const common = { model, system, messages, signal: ctrl.signal, onText, onThinking, temperature: opts.temperature, maxTokens: opts.maxTokens }
    if (p === 'ollama') return await streamOllama({ baseUrl: sl.baseUrl, ...common })
    const key=getKey(sl)
    if (providerInfo(p).needsKey && !key) throw new Error('Add the provider API key first.')
    return await streamOpenAi({ baseUrl: sl.baseUrl, key, ...common })
  } catch (e: any) {
    if (ctrl.signal.aborted) return ''
    if (e instanceof Anthropic.AuthenticationError) throw new Error('The Anthropic API key was rejected. Check it in Settings → Assistant.')
    if (e instanceof Anthropic.RateLimitError) throw new Error('Anthropic is rate limiting requests. Try again in a moment.')
    if (e instanceof Anthropic.APIError) throw new Error(`Anthropic error ${e.status ?? ''}: ${e.message}`)
    if (e?.cause?.code === 'ECONNREFUSED' || /fetch failed/i.test(String(e?.message))) {
      throw new Error(`Can't reach ${providerInfo(p).name} at ${sl.baseUrl}. Is it running?`)
    }
    throw e
  } finally {
    running.delete(id)
  }
}

type Patch = Partial<Pick<AiConfig, 'provider' | 'baseUrl' | 'model' | 'enabled'>> & { key?: string | null; target?: AiProvider }

export function registerAi(): void {
  autodetect().catch(() => {})
  ipcMain.handle('ai:getConfig', () => publicConfig(read()))
  // `target` picks the provider whose address, key or model changes; `provider` alone sets the default.
  ipcMain.handle('ai:setConfig', (_e, patch: Patch) => {
    const s = read()
    if (patch.provider && PROVIDERS.some((p) => p.id === patch.provider)) s.provider = patch.provider
    if (typeof patch.enabled === 'boolean') s.enabled = patch.enabled
    const t = patch.target ?? s.provider
    if (!PROVIDERS.some(p=>p.id===t)) throw new Error('Unknown AI provider.')
    const sl = slot(s, t)
    if (typeof patch.baseUrl === 'string' && !providerInfo(t).fixedUrl) {
      const next = aiServerUrl(patch.baseUrl).href.replace(/\/$/, '')
      if (sl.key && !sameAiEndpoint(sl.baseUrl, next) && patch.key !== null && !patch.key?.trim()) {
        throw new Error('Replace or remove the saved key before using a different server address.')
      }
      sl.baseUrl = next
    }
    if (typeof patch.model === 'string') sl.model = patch.model.trim()
    if (patch.key === null) delete sl.key
    else if (typeof patch.key === 'string' && patch.key.trim()) {
      if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure API key storage is unavailable on this device.')
      sl.key = sealKey(patch.key.trim())
    }
    s.slots[t] = sl
    write(s)
    return publicConfig(s)
  })
  ipcMain.handle('ai:models', async (_e, p?: AiProvider) => listModels(read(), p ?? read().provider))
  ipcMain.handle('ai:detect', detectLocal)
  ipcMain.handle('ai:chat', (e, id: string, system: string, messages: ChatMessage[], opts?: ChatOptions) => chat(e.sender, id, system, messages, opts ?? {}))
  ipcMain.handle('ai:abort', (_e, id: string) => { running.get(id)?.abort() })
}
