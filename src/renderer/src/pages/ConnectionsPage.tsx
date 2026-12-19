import { ServiceLogo } from '../components/ServiceLogo'
import { confirmAction } from '../lib/confirmation'
import { PagePicker } from '../components/Blocks'
import { useEffect, useRef, useState } from 'react'
import { act, getData, openPage, toast, useData } from '../store'
import type { Connection, ConnectionKind } from '../types'
import type { NotionPageInfo } from '../../../shared/import-types'
import { MAIL_PRESETS, mailPreset, repoOf } from '../../../shared/feeds'
import { api, isDesktop } from '../lib/api'
import { CONN_COLORS, CONN_INFO, addConnection, clearFeedCache, loadFeed, notionPagesOf, useCalendarEvents, patchConnection, removeConnection, setSecret, useFeed, useFeeds } from '../lib/connections'
import { refreshFromNotion, syncFromNotionApi } from '../lib/importer'
import { timeAgo, uid } from '../lib/util'
import { Button, ColorDots, Modal, Toggle } from '../components/ui'
import { Glyph, Icon } from '../components/Icon'
import { EventRow, FeedRow } from '../components/PanelKit5'

import { serviceInfo, serviceIds, isService } from '../../../shared/services'
import { addDesktopWidget } from '../lib/desktop'
import { providerCallback } from '../../../shared/provider-auth'

const connectionGroups: { title:string; kinds:ConnectionKind[] }[] = [
  {title:'Projects and planning',kinds:['notion','calendar','todoist','trello','asana','clickup','linear','jira','monday','airtable']},
  {title:'Messages and files',kinds:['mail','slack','teams','zoom','figma','miro','googledrive','onedrive','sharepoint','dropbox','box','raindrop']},
  {title:'Development',kinds:['github','gitlab','bitbucket','dockerhub','npm','pypi','crates','rubygems','packagist','codex','claude']},
  {title:'Sales',kinds:['salesforce']},
  {title:'Time tracking',kinds:['toggl','clockify']},
  {title:'Reading and research',kinds:['rss','youtube','openlibrary','stackoverflow','hackernews','devto','huggingface','crossref','europepmc','arxiv','datacite','zenodo']}
]
const groupedKinds = new Set(connectionGroups.flatMap(group=>group.kinds))
const otherKinds:ConnectionKind[] = [...serviceIds.filter(kind=>!groupedKinds.has(kind)),'mcp']

const KEY_LINKS: Partial<Record<ConnectionKind, { url: string; label: string }>> = {
  notion: { url: 'https://www.notion.so/profile/integrations', label: 'Create an integration' },
  github: { url: 'https://github.com/settings/personal-access-tokens/new', label: 'Create a token' },
  todoist: { url: 'https://app.todoist.com/app/settings/integrations/developer', label: 'Find your token' }
}

const ADDRESS_HINT: Partial<Record<ConnectionKind, string>> = {
  calendar: 'Google: calendar settings → Secret address in iCal format. Outlook: Settings → Calendar → Shared calendars → Publish → ICS. Apple: share the calendar as Public.',
  rss: 'A feed address, like https://example.com/feed'
}

function Field({ label, sub, children }: { label: string; sub?: string; children: React.ReactNode }): JSX.Element {
  return <div className="set-row"><div className="set-label"><div>{label}</div>{sub && <div className="muted small">{sub}</div>}</div><div className="set-control">{children}</div></div>
}

function statusOf(c: Connection, r: ReturnType<typeof useFeed>['result'], busy: boolean, notionPages: number): { text: string; bad?: boolean } {
  if (c.off) return { text: 'Paused' }
  if (busy) return { text: 'Checking…' }
  if (c.kind === 'notion') {
    if (r && !r.ok) return { text: r.error ?? 'Could not reach Notion', bad: true }
    return { text: notionPages ? `${notionPages} page${notionPages === 1 ? '' : 's'} in sync` : r?.ok ? r.title ?? 'Connected' : 'Not set up' }
  }
  if (!r && isService(c.kind)) return { text: '' }
  if (!r) return { text: c.url || c.repos.length || c.account?.user ? '' : 'Not set up' }
  if (!r.ok) return { text: r.error ?? 'Could not load it', bad: true }
  if (isService(c.kind)) return { text: (r.items?.length ?? 0) + ' items' }
  const n = c.kind === 'calendar' ? `${r.events?.length ?? 0} events` : c.kind === 'github' ? `${r.items?.length ?? 0} open` : c.kind === 'mail' ? `${r.unread ?? 0} unread` : c.kind === 'todoist' ? `${r.items?.length ?? 0} tasks` : `${r.items?.length ?? 0} posts`
  return { text: `${n} · checked ${timeAgo(r.at)}` }
}

function TrelloConsent():JSX.Element{
 const [key,setKey]=useState(''),[write,setWrite]=useState(false)
 return <details><summary>Authorize with Trello</summary><label>Power-Up API key<input className="input" value={key} onChange={e=>setKey(e.target.value)}/></label>
 <label><input type="checkbox" checked={write} onChange={e=>setWrite(e.target.checked)}/>Allow creating and moving cards</label>
 <Button small disabled={!key.trim()} onClick={()=>{const url=new URL('https://trello.com/1/authorize');url.search=new URLSearchParams({key:key.trim(),scope:write?'read,write':'read',name:'Deskbase',expiration:'30days',response_type:'token'}).toString();void api.openExternal(url.href)}}>Authorize on Trello</Button><p className="muted small">After approval, save your API key and the token Trello displays in the credential field below.</p></details>
}
function ProviderMcpTransport({c,active}:{c:Connection;active?:string}):JSX.Element {
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const name=CONN_INFO[c.kind].name
  return <Field label="Transport" sub={c.transport==='mcp'?(active==='rest'?'API fallback from the latest refresh':name+' MCP · read-only'):name+' API'}>
    {c.transport==='mcp'?<Button small onClick={()=>{patchConnection(c.id,draft=>{delete draft.transport});clearFeedCache(c.id);setMessage('Using the provider API')}}>Use provider API</Button>:
      <Button small disabled={busy} onClick={async()=>{
        setBusy(true);setMessage('')
        try{
          if(!await api.conn.checkProviderMcp(c.id,c.kind,c.repos))throw Error()
          const saved=getData().connections.find(connection=>connection.id===c.id)
          if(!saved||JSON.stringify(saved.repos)!==JSON.stringify(c.repos)){setMessage('Repositories changed. Try again.');return}
          patchConnection(c.id,draft=>{draft.transport='mcp'})
          clearFeedCache(c.id)
          void loadFeed({...saved,transport:'mcp'},true)
          setMessage('Switched to '+name+' MCP')
        }catch{setMessage('MCP check failed. Check the saved token and account access.')}
        finally{setBusy(false)}
      }}>{busy?'Checking…':'Check and switch to MCP'}</Button>}
    {message&&<small role="status">{message}</small>}
  </Field>
}

function BrowserSignIn({ c, provider, email, connected, onConnected }: {
  c: Connection
  provider: 'gmail' | 'outlook' | 'calendar'
  email?: string
  connected: boolean
  onConnected: (user: string) => void
}): JSX.Element {
  const [state, setState] = useState<'checking' | 'ready' | 'setup' | 'locked' | 'error'>('checking')
  const [busy, setBusy] = useState(false)
  const [client, setClient] = useState('')
  const [desktopSecret, setDesktopSecret] = useState('')
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const microsoft = provider === 'outlook'
  const fileInput = useRef<HTMLInputElement>(null)
  const pending = useRef(false)
  useEffect(() => () => {
    if (pending.current) void api.conn.cancelAccount(c.id).catch(() => {})
  }, [c.id])
  const importGoogle = async (file: File): Promise<void> => {
    try {
      if (file.size > 16_384) throw Error()
      const { installed } = JSON.parse(await file.text())
      if (typeof installed?.client_id !== 'string' || !installed.client_id.endsWith('.apps.googleusercontent.com')) throw Error()
      setClient(installed.client_id)
      setDesktopSecret(typeof installed.client_secret === 'string' ? installed.client_secret : '')
      setError('')
    } catch { setError('Choose the client JSON downloaded for a Google Desktop app.') }
  }
  const brand = microsoft ? 'Microsoft' : 'Google'
  const setup = state === 'setup' && !connected
  useEffect(() => {
    let active = true
    setState('checking')
    void api.conn.browserAvailability().then(result => {
      if (active) setState(!result.secure ? 'locked' : result[provider] ? 'ready' : 'setup')
    }).catch(() => { if (active) setState('error') })
    return () => { active = false }
  }, [provider, retry])
  const signIn = async (): Promise<void> => {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    try {
      const result = await api.conn.authorizeAccount(c.id, provider, email, setup ? {client, desktopSecret} : undefined)
      clearFeedCache(c.id)
      useFeeds.setState({ secrets: result.secrets })
      setDesktopSecret('')
      setClient('')
      onConnected(result.user)
    } catch (e) {
      setError(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': Error: /, '') : 'Could not sign in. Try again.')
    } finally { pending.current = false; setBusy(false) }
  }
  if (!isDesktop) return <p className="muted">Open the Windows app to sign in with {brand}.</p>
  if (state === 'checking') return <p role="status">Checking sign-in options…</p>
  if (state === 'locked' || state === 'error') return <div role="alert" className="row wrap">
    {state === 'locked' ? 'Windows secure storage is unavailable.' : 'Could not check sign-in options.'}
    <Button small onClick={() => setRetry(retry + 1)}>Try again</Button>
  </div>
  const actions = <div className="account-actions">
    <Button kind="primary" disabled={busy || (setup && !client.trim()) || (microsoft && !email?.trim())} onClick={signIn}>
      {busy ? 'Waiting for approval…' : connected ? 'Reconnect' : 'Sign in with ' + brand}
    </Button>
    {busy && <Button kind="ghost" onClick={() => { void api.conn.cancelAccount(c.id).catch(() => {}) }}>Cancel</Button>}
    {connected && !busy && <Button kind="ghost" onClick={() => confirmAction({
      title: 'Disconnect this account?', message: 'This removes the saved authorization on this device.', action: 'Disconnect',
      confirm: () => { void setSecret(c.id, null).catch(() => setError('Could not disconnect this account.')) }
    })}>Disconnect</Button>}
  </div>
  return <section className="account-access" aria-label={brand + ' sign-in'}>
    <div className="account-heading">
      <ServiceLogo name={microsoft ? 'microsoft' : 'google'} />
      <div className="grow min0">
        <strong>{connected ? brand + ' connected' : setup ? 'Set up ' + brand + ' sign-in' : brand + ' account'}</strong>
        <div className="muted small">{connected ? (email || c.name || 'Connected on this device') :
          setup ? (microsoft ? 'Use a Microsoft desktop app registration.' : 'Use your own Google Desktop app credentials.') :
          provider === 'calendar' ? 'Read events from your primary calendar.' : 'Approve inbox access in your browser.'}</div>
      </div>
      {!setup && actions}
    </div>
    {setup && <details open={microsoft}>
      <summary>Browser sign-in settings</summary>
      <div className="account-setup">
        <span className="muted small">{microsoft
          ? 'Register a mobile and desktop application with http://localhost as its redirect URI. Allow delegated IMAP.AccessAsUser.All access.'
          : 'Create a Desktop app in Google Cloud. ' + (provider === 'calendar' ? 'Enable the Google Calendar API. ' : '') + 'If the app is in testing, add your account as a test user.'}</span>
        <div className="account-actions">
        <Button small icon="external" onClick={() => api.openExternal(microsoft ? 'https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade' : 'https://console.cloud.google.com/auth/clients')}>
          {microsoft ? 'Open Microsoft Entra' : 'Open Google Cloud'}
        </Button>
        {!microsoft && <>
          <input type="file" hidden ref={fileInput} accept=".json,application/json" onChange={e => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void importGoogle(file)
          }} />
          <Button small disabled={busy} icon="folder" onClick={() => fileInput.current?.click()}>Import client JSON</Button>
        </>}
        </div>
        <label>{microsoft ? 'Application (client) ID' : 'Desktop client ID'}
          <input className="input" disabled={busy} spellCheck={false} value={client} onChange={e => setClient(e.target.value)}
            placeholder={microsoft ? 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx' : '…apps.googleusercontent.com'}/>
        </label>
        {!microsoft && <label>Desktop client secret, if provided
          <input className="input" type="password" autoComplete="off" disabled={busy} value={desktopSecret} onChange={e => setDesktopSecret(e.target.value)} />
        </label>}
        {actions}
      </div>
    </details>}
    {error && <div className="danger small" role="alert">{error}</div>}
  </section>
}

function useBrowserGrant(id: string): boolean {
  const secrets = useFeeds(s => s.secrets)
  const [connected, setConnected] = useState(false)
  useEffect(() => {
    let active = true
    if (isDesktop && id) void api.conn.mailGrant(id).then(value => { if (active) setConnected(value) }).catch(() => {})
    return () => { active = false }
  }, [id, secrets])
  return connected
}

function CalendarAccount({ c, connected }: { c: Connection; connected: boolean }): JSX.Element {
  return <BrowserSignIn c={c} provider="calendar" connected={connected} onConnected={user => {
    patchConnection(c.id, entry => { if (!entry.name.trim() || entry.name.startsWith('Google Calendar · ')) entry.name = 'Google Calendar · ' + user })
    const current = getData().connections.find(entry => entry.id === c.id)
    if (current) void loadFeed(current, true)
  }} />
}

const browserProviders = new Set<ConnectionKind>(['notion', 'googledrive', 'onedrive', 'sharepoint', 'teams', 'zoom', 'dropbox', 'box', 'gitlab', 'bitbucket'])
const oauthSetup: Partial<Record<ConnectionKind, string>> = {
  notion: 'https://www.notion.so/profile/integrations',
  dropbox: 'https://www.dropbox.com/developers/apps',
  box: 'https://app.box.com/developers/console',
  gitlab: 'https://gitlab.com/-/user_settings/applications',
  bitbucket: 'https://bitbucket.org/account/workspaces/'
}

function ProviderSignIn({ c }: { c: Connection }): JSX.Element {
  const [client, setClient] = useState('')
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<{ error?: boolean; text: string }>()
  const pending = useRef(false)
  const callback = providerCallback(c.kind)
  const setup = oauthSetup[c.kind] || (isService(c.kind) ? serviceInfo(c.kind).setup : undefined)
  const secretRequired = ['notion', 'box', 'bitbucket', 'googledrive'].includes(c.kind)
  useEffect(() => () => { if (pending.current) void api.conn.cancelAccount(c.id).catch(() => {}) }, [c.id])
  const connect = async (): Promise<void> => {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setStatus({ text: 'Finish signing in in your browser, then return to Deskbase.' })
    try {
      const secrets = await api.conn.authorizeProvider(c.id, c.kind, client.trim(), key.trim())
      clearFeedCache(c.id)
      useFeeds.setState({ secrets })
      setKey('')
      setStatus({ text: c.kind === 'notion' ? 'Signed in. Choose the pages to sync below.' : 'Signed in. Check the connection below.' })
      const current = getData().connections.find(x => x.id === c.id)
      if (current && current.kind !== 'notion' && !current.off) void loadFeed(current, true)
    } catch (error) {
      setStatus({ error: true, text: error instanceof Error ? error.message.replace(/^Error invoking remote method '.*?': Error: /, '') : 'Sign-in could not finish.' })
    } finally {
      pending.current = false
      setBusy(false)
    }
  }
  return <details className="provider-signin">
    <summary><Icon name="external" size={14} />Sign in with browser</summary>
    <div className="provider-signin-fields">
      <p className="muted small">{c.kind === 'notion' ? 'Register a public Notion integration and share the pages when Notion asks.'
        : c.kind === 'googledrive' ? 'Enable the Drive API in Google Cloud and create a Desktop app OAuth client.'
        : c.kind === 'zoom' ? 'Create a native Zoom OAuth app with permission to list meetings.'
        : 'Register an OAuth app with the provider. Use the redirect address below.'}</p>
      <div className="row wrap gap-xs">
        {setup && <Button small kind="ghost" icon="external" onClick={() => api.openExternal(setup)}>Open provider setup</Button>}
        <Button small kind="ghost" onClick={async () => {
          try { await navigator.clipboard.writeText(callback); toast('Redirect address copied') }
          catch { toast('Select the redirect address to copy it.', { kind: 'error' }) }
        }}>Copy redirect address</Button>
      </div>
      <code className="provider-callback">{callback}</code>
      <label className="setup-field">Client ID<input className="input" disabled={busy} value={client} onChange={event => setClient(event.target.value)} /></label>
      <label className="setup-field">Client secret{secretRequired ? '' : ' (if required)'}<input className="input" disabled={busy} type="password" autoComplete="off" value={key} onChange={event => setKey(event.target.value)} /></label>
      <div className="row wrap gap-xs">
        <Button small kind="primary" disabled={busy || !client.trim() || secretRequired && !key.trim()} onClick={connect}>Continue in browser</Button>
        {busy && <Button small kind="ghost" onClick={() => api.conn.cancelAccount(c.id)}>Cancel</Button>}
      </div>
      {status && <p className={status.error ? 'danger small' : 'muted small'} role={status.error ? 'alert' : 'status'}>{status.text}</p>}
    </div>
  </details>
}

function SecretField({ c, label }: { c: Connection; label: string }): JSX.Element {
  const has = useFeeds((s) => s.secrets.includes(c.id))
  const [val, setVal] = useState('')
  const [saving, setSaving] = useState(false)
  const pw = c.kind === 'mail' ? mailPreset(c.account?.preset).passwordUrl : undefined
  const link = pw ? { url: pw, label: 'Create an app password' } : isService(c.kind) && serviceInfo(c.kind).setup ? { url: serviceInfo(c.kind).setup!, label: 'Credential setup' } : KEY_LINKS[c.kind]
  const save = async (v: string | null): Promise<void> => {
    if (saving) return
    setSaving(true)
    try {
      await setSecret(c.id, c.kind === 'mail' && c.account?.preset === 'gmail' && v ? v.replace(/\s/g, '') : v)
      setVal('')
      const current = getData().connections.find(x => x.id === c.id)
      if (v && current && current.kind !== 'notion' && !current.off) void loadFeed(current, true)
    } catch { toast('Could not save the credential on this device.', { kind: 'error' }) }
    finally { setSaving(false) }
  }
  return (
    <Field
      label={label} sub={has ? 'Saved and encrypted on this computer' : c.kind === 'github' ? 'Needed for private repositories and for what is assigned to you' : 'Stored encrypted on this computer, never in exports'}>
      <input type="password" className="input input-sm w-220" placeholder={has ? '••••••••••••' : 'Paste it here'} value={val} onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && val.trim()) void save(val.trim()) }} />
      <Button small disabled={saving || !val.trim()} onClick={() => save(val.trim())}>{saving ? 'Saving…' : 'Save'}</Button>
      {has && <Button small kind="ghost" onClick={() => confirmAction({
        title: 'Remove saved credential?', message: 'This connection will stop refreshing until you connect it again.',
        action: 'Remove credential', confirm: () => { void save(null) }
      })}>Remove</Button>}
      {link && !has && <Button small kind="ghost" icon="external" onClick={() => api.openExternal(link.url)}>{link.label}</Button>}
    </Field>
  )
}

function Preview({ c }: { c: Connection }): JSX.Element | null {
  const { result } = useFeed(c.id)
  const events = useCalendarEvents([c.id])
  if (c.kind === 'calendar') {
    const now = Date.now()
    const next = events.filter((e) => e.at + 3600000 > now || e.allDay).slice(0, 4)
    if (!next.length) return null
    return <div className="conn-preview">{next.map((e) => <EventRow key={e.id} e={e} showDay />)}</div>
  }
  const items = (result?.items ?? []).slice(0, 4)
  if (!items.length) return null
  return <div className="conn-preview">{items.map((i) => <FeedRow key={i.id} item={i} kind={c.kind} connId={c.id} />)}</div>
}

function NotionPages({ c }: { c: Connection }): JSX.Element {
  const has = useFeeds((s) => s.secrets.includes(c.id))
  const synced = useData((d) => notionPagesOf(d, c.id))
  const here = useData((d) => Object.values(d.pages).filter((p) => p.source?.via === c.id && !p.deletedAt).map((p) => p.source!.id).join(','))
  const ids = new Set(here.split(','))
  const [list, setList] = useState<NotionPageInfo[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [limit, setLimit] = useState(30)
  const [selection, setSelection] = useState<string[]>([])
  const find = async (): Promise<void> => {
    setBusy('list')
    try { setList(await api.conn.notionList(c.id)) } catch (e: any) { toast(e?.message ?? 'Could not reach Notion', { kind: 'error' }) } finally { setBusy(null) }
  }
  useEffect(() => { if (has && isDesktop) void find() }, [has])
  const add = async (pages: string[]): Promise<void> => {
    setBusy(pages.length === 1 ? pages[0] : 'selection')
    try {
      const r = await syncFromNotionApi(c.id, pages)
      if (r.pages.length) setSelection(previous => previous.filter(id => !pages.includes(id)))
      if (!r.pages.length) toast(r.warnings[0] ?? 'Nothing came back from Notion', { kind: 'error' })
      else if (r.warnings.length) toast(r.warnings[0])
    } catch (e: any) { toast(e?.message ?? 'Could not reach Notion', { kind: 'error' }) } finally { setBusy(null) }
  }
  const stop = (pageId: string): void => act((d) => {
    const walk = (id: string): void => { const p = d.pages[id]; if (!p) return; if (p.source?.via === c.id) delete p.source.via; p.children.forEach(walk) }
    walk(pageId)
    for (const r of Object.values(d.pages)) if (r.rowOf === pageId && r.source?.via === c.id) delete r.source.via
  })
  if (!isDesktop) return <p className="muted small">Notion connections work in the desktop app.</p>
  if (!has) return <p className="muted small">Choose the pages during browser sign-in. With an integration token, share each page from its Connections menu in Notion.</p>
  const remaining = (list ?? []).filter(p => !ids.has(p.id))
  const selected = selection.filter(id => remaining.some(p => p.id === id))
  const shown = remaining.filter((p) => !ids.has(p.id) && (!q || p.title.toLowerCase().includes(q.toLowerCase())))
  return (
    <div className="notion-sync">
      {synced.length > 0 && <>
        <div className="row between"><div className="section-label">In sync</div><Button small kind="ghost" icon="refresh" disabled={busy === 'all'} onClick={async () => { setBusy('all'); try { await refreshFromNotion(synced.map((p) => p.id)) } finally { setBusy(null) } }}>Refresh now</Button></div>
        {synced.map((p) => (
          <div key={p.id} className="notion-row">
            <Glyph value={p.icon} fallback={p.type === 'database' ? 'database' : 'file-text'} size={15} />
            <button className="link-btn grow ellipsis" onClick={() => openPage(p.id)}>{p.title || 'Untitled'}</button>
            <span className="muted small">{p.source?.syncedAt ? timeAgo(p.source.syncedAt) : ''}</span>
            <Button small kind="ghost" onClick={() => stop(p.id)}>Stop syncing</Button>
          </div>
        ))}
      </>}
      <div className="row between mt-sm">
        <div className="section-label">Shared with this connection</div>
        <Button small kind="ghost" icon="refresh" disabled={busy === 'list'} onClick={find}>{busy === 'list' ? 'Looking…' : 'Look again'}</Button>
      </div>
      {list && list.length > 8 && <input className="input input-sm" placeholder="Find a page" value={q} onChange={(e) => { setQ(e.target.value); setLimit(30) }} />}
      {list && !shown.length && <p className="muted small">{remaining.length ? 'No matching pages.' : list.length ? 'Everything shared is in sync.' : 'Nothing is shared yet. In Notion, open a page, then ••• → Connections → this integration.'}</p>}
      {selected.length > 0 && <Button small kind="primary" disabled={!!busy} onClick={() => add(selected)}>{busy === 'selection' ? 'Syncing…' : 'Sync selected (' + selected.length + ')'}</Button>}
      {shown.slice(0, limit).map((p) => (
        <div key={p.id} className="notion-row">
          <input type="checkbox" aria-label={'Select ' + p.title} checked={selection.includes(p.id)} disabled={!!busy}
            onChange={event => setSelection(old => event.target.checked ? [...old, p.id] : old.filter(id => id !== p.id))} />
          <Glyph value={p.icon} fallback={p.kind === 'database' ? 'database' : 'file-text'} size={15} />
          <span className="grow ellipsis">{p.title}</span>
          {p.parent && <span className="muted small">{p.parent}</span>}
          <Button small icon="plus" disabled={!!busy} onClick={() => add([p.id])}>{busy === p.id ? 'Adding…' : 'Add'}</Button>
        </div>
      ))}
      {shown.length > limit && <Button small kind="ghost" onClick={() => setLimit(limit + 30)}>Show more pages</Button>}
    </div>
  )
}

function MailFields({ c }: { c: Connection }): JSX.Element {
  const a = c.account ?? { preset: 'gmail', host: 'imap.gmail.com', port: 993, user: '' }
  const hasCredential = useFeeds(s => s.secrets.includes(c.id))
  const [user, setUser] = useState(a.user)
  const browserGrant = useBrowserGrant(c.id)
  const managed = a.preset === 'gmail' || a.preset === 'outlook'
  const [host, setHost] = useState(a.host)
  const [port, setPort] = useState(String(a.port || 993))
  const save = (patch: Partial<NonNullable<Connection['account']>>): void => {
    patchConnection(c.id, (x) => { x.account = { ...a, ...patch } })
    setTimeout(() => { const now = getData().connections.find((x) => x.id === c.id); if (now?.account?.user && now.account.host) void loadFeed(now, true) }, 0)
  }
  return <>
    <Field label="Service" sub={hasCredential ? "Disconnect or remove the saved credential to switch services." : undefined}>
      <select className="input input-sm" value={a.preset} disabled={hasCredential} onChange={(e) => { const p = mailPreset(e.target.value); setHost(p.host || host); setPort(String(p.port)); save({ preset: p.id, host: p.host || host, port: p.port }) }}>
        {MAIL_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </Field>
    {a.preset !== 'gmail' && !browserGrant && <Field label="Email address"><input className="input input-sm w-220" autoFocus={!a.user} value={user} placeholder="you@example.com" onChange={(e) => setUser(e.target.value)} onBlur={() => { if (user.trim() !== a.user) save({ user: user.trim() }) }} /></Field>}
    {a.preset === 'other' && !hasCredential && (
      <Field label="IMAP server" sub="Over SSL, usually port 993">
        <input className="input input-sm w-220" value={host} placeholder="imap.example.com" onChange={(e) => setHost(e.target.value)} onBlur={() => { if (host.trim() !== a.host) save({ host: host.trim() }) }} />
        <input className="input input-sm w-60" value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, ''))} onBlur={() => { const n = Number(port) || 993; if (n !== a.port) save({ port: n }) }} />
      </Field>
    )}
    {managed && <BrowserSignIn key={a.preset} c={c} provider={a.preset === 'gmail' ? 'gmail' : 'outlook'} email={user}
      connected={browserGrant} onConnected={address => { setUser(address); save({ user: address }) }} />}
    {!browserGrant && (a.preset !== 'outlook' || hasCredential) && <section className="connection-manual">
      {a.preset === 'gmail' && <strong>Connect with an app password</strong>}
      {a.preset === 'gmail' && <Field label="Email address">
        <input type="email" className="input input-sm" placeholder="you@gmail.com" value={user} onChange={e => setUser(e.target.value)}
          onBlur={() => { if (user.trim() !== a.user) save({ user: user.trim() }) }} />
      </Field>}
      <SecretField key={a.preset} c={c} label={a.preset === 'other' ? 'Mail credential' : 'App password'} />
    </section>}
  </>
}

function ConnCard({ c, open, onToggle }: { c: Connection; open: boolean; onToggle: () => void }): JSX.Element {
  const [choosingPage, setChoosingPage] = useState(false)
  const head = useRef<HTMLButtonElement>(null)
  const signedIn = useBrowserGrant(c.kind === 'calendar' ? c.id : '')
  const hasCredential = useFeeds(s => s.secrets.includes(c.id))
  useEffect(() => {
    if (open) head.current?.scrollIntoView({block:'nearest'})
  }, [open])
  const insertInPage = (id: string): void => {
    const page = getData().pages[id]
    if (!page || page.deletedAt || page.locked) {
      toast('Choose an unlocked page.', { kind: 'error' })
      return
    }
    act(d => {
      const target = d.pages[id]
      const block = { id: uid(), type: 'connection' as const, text: '', connectionId: c.id }
      const last = target.blocks.at(-1)
      if (last?.type === 'p' && !last.text) target.blocks.splice(target.blocks.length - 1, 0, block)
      else target.blocks.push(block, { id: uid(), type: 'p', text: '' })
      target.updatedAt = Date.now()
    })
    setChoosingPage(false)
    openPage(id)
    toast('Connection added to page', { undo: true })
  }
  const { result, busy } = useFeed(c.id)
  const notionCount = useData((d) => (c.kind === 'notion' ? notionPagesOf(d, c.id).length : 0))
  const [checked, setChecked] = useState(false)
  const [url, setUrl] = useState(c.url)
  const [repos, setRepos] = useState(c.repos.join(', '))
  const service = isService(c.kind) ? serviceInfo(c.kind) : undefined
  const info = CONN_INFO[c.kind]
  const needsSetup = !c.off && ((!hasCredential && (c.kind === 'mail' || c.kind === 'notion' || c.kind === 'todoist' ||
    (service?.secret && !service.secret.includes('optional')) || (c.kind === 'calendar' && !url.trim()))) || (c.kind === 'rss' && !url.trim()))
  const st = needsSetup ? { text: 'Finish setup', bad: false } : statusOf(c, result, busy, notionCount)
  const title = c.name || (c.kind === 'mail' ? c.account?.user || mailPreset(c.account?.preset).name : c.kind !== 'notion' && result?.ok ? result.title : '') || info.name
  const saveUrl = (refresh = true): void => {
    const v = url.trim()
    if (v === getData().connections.find(x => x.id === c.id)?.url) return
    patchConnection(c.id, (x) => { x.url = v })
    const current = getData().connections.find(x => x.id === c.id)
    if (refresh && current && !current.off) void loadFeed(current, true)
  }
  const saveRepos = (refresh = true): void => {
    const list = [...new Set(repos.split(/[\s,]+/).map(repoOf).filter((x): x is string => !!x))]
    setRepos(list.join(', '))
    if (list.join() === getData().connections.find(x => x.id === c.id)?.repos.join()) return
    patchConnection(c.id, (x) => { x.repos = list })
    const current = getData().connections.find(x => x.id === c.id)
    if (refresh && current && !current.off) void loadFeed(current, true)
  }
  return (
    <div className={`conn-card ${open ? 'open' : ''} ${c.off ? 'off' : ''}`}>
      <div className="conn-head">
        <button ref={head} className="conn-head-main" aria-expanded={open} onClick={onToggle}>
          <ServiceLogo name={c.kind === 'mail' ? c.account?.preset ?? 'gmail' : c.kind} />
          <span className="min0 grow">
            <span className="strong ellipsis d-block">{title}</span>
            <span className={`small ellipsis d-block ${st.bad ? 'danger' : 'muted'}`}>{st.text || info.name}{c.transport==='mcp'?(result?.transport==='rest'?' · API fallback':' · MCP'):''}</span>
          </span>
        </button>
        {c.kind !== 'notion' && <button type="button" className={`icon-btn ${busy ? 'spin' : ''}`} title="Check now" disabled={busy || c.off || needsSetup} onClick={() => loadFeed(c, true)}><Icon name="refresh" size={14} /></button>}
        <button className="icon-btn" title={open ? 'Close' : 'Settings'} onClick={onToggle}><Icon name={open ? 'up' : 'down'} size={14} /></button>
      </div>
      {open && (
        <div className="conn-body">
          {result && (result.ok || result.offlineAt) && <div className="field-note">Last successful refresh · {new Date(result.offlineAt || result.at).toLocaleString()}</div>}
          {isDesktop && browserProviders.has(c.kind) && <ProviderSignIn c={c} />}
          {c.kind === 'calendar' && <CalendarAccount c={c} connected={signedIn} />}
          {((c.kind === 'calendar' && !signedIn) || c.kind === 'rss') && (
            <Field label={c.kind === 'calendar' ? 'Calendar link (ICS)' : 'Feed address'} sub={ADDRESS_HINT[c.kind]}>
              <input className="input input-sm w-320" autoFocus={c.kind === 'rss' && !c.url} value={url} placeholder={c.kind === 'calendar' ? 'https://… .ics' : 'https://…'} onChange={(e) => setUrl(e.target.value)} onBlur={() => saveUrl()} onKeyDown={(e) => { if (e.key === 'Enter') saveUrl() }} />
            </Field>
          )}
          {service?.field && <Field label={service.field}><input className="input input-sm w-320" value={url} placeholder={service.example}
            onChange={e => setUrl(e.target.value)} onBlur={() => saveUrl()} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} /></Field>}
          {c.kind==='trello'&&isDesktop&&<TrelloConsent/>}
          {service?.secret && (isDesktop ? <SecretField c={c} label={service.secret} /> : <p className="small muted">Open the Windows app to connect this account.</p>)}
          {c.kind === 'github' && <>
            <Field label="Repositories" sub="owner/name, separated by commas. Leave empty for everything assigned to you.">
              <input className="input input-sm w-320" autoFocus={!c.repos.length} value={repos} placeholder="facebook/react, owner/name" onChange={(e) => setRepos(e.target.value)} onBlur={() => saveRepos()} onKeyDown={(e) => { if (e.key === 'Enter') saveRepos() }} />
            </Field>
            <SecretField c={c} label="Token" />
            {isDesktop&&<ProviderMcpTransport c={c} active={result?.transport}/>}
          </>}
          {c.kind==='linear'&&isDesktop&&<ProviderMcpTransport c={c} active={result?.transport}/>}
          {c.kind === 'notion' && <SecretField c={c} label="Integration token" />}
          {c.kind === 'todoist' && <SecretField c={c} label="API token" />}
          {c.kind === 'mail' && <MailFields c={c} />}
          {c.kind === 'notion' ? <NotionPages c={c} /> : <>
            <div className="conn-setup-actions">
              <Button small icon="refresh" disabled={busy || c.off || needsSetup} onClick={() => {
                saveUrl(false)
                if (c.kind === 'github') saveRepos(false)
                const current = getData().connections.find(x => x.id === c.id)
                if (current) { setChecked(true); void loadFeed(current, true) }
              }}>{busy ? 'Checking…' : 'Check connection'}</Button>
              {!busy && result && <span className={result.ok ? 'muted small' : 'danger small'} role="status">
                {result.ok ? checked ? 'Connected · ' + ((result.events?.length || result.items?.length || 0) + ' results') : '' : result.error}
              </span>}
            </div>
            {!c.off && <Preview c={c} />}
          </>}
          <details className="provider-signin">
            <summary><Icon name="settings" size={14} />Connection preferences</summary>
            <div className="provider-signin-fields">
              <Field label="Name"><input className="input input-sm" value={c.name} placeholder={(c.kind !== 'notion' && result?.title) || info.name} onChange={(e) => patchConnection(c.id, (x) => { x.name = e.target.value }, 'conn-name-' + c.id)} /></Field>
          {c.kind !== 'notion' && <Field label="Color"><ColorDots value={c.color} colors={CONN_COLORS} onChange={(v) => patchConnection(c.id, (x) => { x.color = v })} /></Field>}
          <Field label="Pause refresh until"><input className="input input-sm" type="date" value={c.pauseUntil || ''} onChange={e=>patchConnection(c.id,x=>{x.pauseUntil=e.target.value||undefined})}/></Field>
          <Field label="Automatic refresh" sub={c.off ? 'Paused: not checked and not shown' : undefined}><Toggle checked={!c.off} onChange={(v) => patchConnection(c.id, (x) => { if (v) delete x.off; else x.off = true })} /></Field>
            </div>
          </details>
          <div className="row end mt-sm wrap">
            <Button small icon="plus" onClick={() => setChoosingPage(true)}>Add to a page</Button>
            {isService(c.kind) && <Button small icon="plus" onClick={async () => {
            if (!isService(c.kind)) return
            try { await addDesktopWidget(c.kind, { config: { conn: c.id, count: 8, summary: true } }); toast('Desktop panel added') }
            catch { toast('Could not add this panel', { kind: 'error' }) }
          }}>Add desktop panel</Button>}<Button small kind="ghost" icon="trash" onClick={() => confirmAction({
              title: 'Remove connection?',
              message: 'This removes "' + (c.name || info.name) + '". This clears its saved sign-in. Linked panels will stop receiving updates.',
              action: 'Remove connection',
              confirm: () => removeConnection(c.id)
            })}>Remove connection</Button>
          </div>
          {choosingPage && <Modal title="Add connection to a page" width={420} onClose={() => setChoosingPage(false)}>
            <PagePicker only="doc" onPick={insertInPage} />
          </Modal>}
        </div>
      )}
    </div>
  )
}

function McpCard({c}:{c:Connection}):JSX.Element {
  const [address,setAddress]=useState(c.url)
  const [key,setKey]=useState('')
  const [busy,setBusy]=useState(false)
  const [status,setStatus]=useState('')
  const [tools,setTools]=useState<{name:string;description?:string}[]>([])
  const [selected,setSelected]=useState('')
  const [args,setArgs]=useState('{}')
  const [output,setOutput]=useState('')
  return <details className="conn-card" open><summary>{c.name||'MCP server'} <small>MCP</small></summary>
    <div className="modal-body">
      <label>Name<input className="input" defaultValue={c.name} onBlur={event=>patchConnection(c.id,connection=>{connection.name=event.target.value.trim()})}/></label>
      <label>Server URL<input className="input" value={address} onChange={event=>setAddress(event.target.value)}/></label>
      <label>Bearer token (optional)<input className="input" type="password" value={key} onChange={event=>setKey(event.target.value)}/></label>
      <Button disabled={!address.trim()||busy} onClick={async()=>{
        setBusy(true);setTools([]);setStatus('');setSelected('');setOutput('')
        try{
          const hasNewKey=!!key.trim()
          if(hasNewKey){await setSecret(c.id,key.trim());setKey('')}
          const result=await api.conn.mcpTools(c.id,address.trim(),undefined,hasNewKey||c.url===address.trim())
          if(typeof result==='string')throw Error('Invalid tool list')
          if(!hasNewKey&&c.url&&c.url!==address.trim())await setSecret(c.id,null)
          patchConnection(c.id,connection=>{connection.url=address.trim()})
          setTools(result);setStatus(result.length+' tools available')
        }catch{setStatus('Could not connect. Check the server URL and authentication.')}
        finally{setBusy(false)}
      }}>{busy?'Connecting…':'Connect and discover tools'}</Button>
      <Button kind="ghost" onClick={()=>confirmAction({title:'Remove MCP server?',message:'This removes the server from Connections.',action:'Remove',confirm:()=>removeConnection(c.id)})}>Remove server</Button>
      {status&&<p role="status">{status}</p>}
      {!!tools.length&&address.trim()===c.url&&<div>
        <label>Tool<select className="input" value={selected} onChange={event=>{setSelected(event.target.value);setOutput('')}}><option value="">Choose a tool</option>{tools.map(tool=><option key={tool.name}>{tool.name}</option>)}</select></label>
        {selected&&<>
          <p>{tools.find(tool=>tool.name===selected)?.description}</p>
          <label>Arguments (JSON)<textarea className="input" rows={4} value={args} onChange={event=>setArgs(event.target.value)}/></label>
          <Button disabled={busy} onClick={()=>{
            let input:Record<string,unknown>
            try{input=JSON.parse(args);if(!input||typeof input!=='object'||Array.isArray(input))throw Error()}
            catch{setStatus('Enter a JSON object for the arguments.');return}
            confirmAction({title:'Run '+selected+'?',message:'The MCP server will receive these arguments and may make changes.',action:'Run tool',confirm:()=>{
              setBusy(true);setStatus('');setOutput('')
              void api.conn.mcpTools(c.id,c.url,{name:selected,args:input}).then(result=>setOutput(String(result))).catch(()=>setStatus('The MCP tool did not finish successfully.')).finally(()=>setBusy(false))
            }})
          }}>Run tool</Button>
        </>}
        {output&&<pre>{output}</pre>}
      </div>}
    </div>
  </details>
}

export function ConnectionsPage(): JSX.Element {
  const conns = useData((d) => d.connections)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [adding,setAdding] = useState(conns.length===0)
  const [category, setCategory] = useState('')
  const term=query.trim().toLowerCase()
  const groups=[...connectionGroups,{title:'Other',kinds:otherKinds}].filter(group => !category || category === group.title).map(group=>({...group,kinds:group.kinds.filter(kind=>
    [CONN_INFO[kind].name,CONN_INFO[kind].desc,group.title].join(' ').toLowerCase().includes(term))})).filter(group=>group.kinds.length)
  const catalog=groups.flatMap(group=>group.kinds).sort((a,b)=>CONN_INFO[a].name.localeCompare(CONN_INFO[b].name))
  const browsing = adding || conns.length === 0
  const showCatalog = ():void => { setQuery(''); setCategory(''); setAdding(!browsing) }
  return (
    <div className="page full page-connections">
      <div className="page-header row between">
        <h1 className="page-title static">Connections</h1>
        {conns.length > 0 && <Button kind={browsing ? 'default' : 'primary'} icon={browsing?'left':'plus'} onClick={showCatalog}>{browsing?'My connections':'Add connection'}</Button>}
      </div>
      {!browsing && (
        <div className="conn-list">
          {[...conns].sort((a,b)=>(a.name||CONN_INFO[a.kind].name).localeCompare(b.name||CONN_INFO[b.kind].name)).map(c=>c.kind==='mcp'?<McpCard key={c.id} c={c}/>:<ConnCard key={c.id} c={c} open={open === c.id} onToggle={() => setOpen(open === c.id ? null : c.id)} />)}
        </div>
      )}
      {browsing && <div className="connection-catalog">
      <div className="catalog-filter">
      <label><Icon name="search" size={16}/>
      <input className="input conn-search" type="search" aria-label="Find a connection" placeholder="Find a connection" value={query} onChange={e => setQuery(e.target.value)} /></label>
      <select className="input" aria-label="Connection category" value={category} onChange={e => setCategory(e.target.value)}>
        <option value="">All categories</option>
        {connectionGroups.map(g => <option key={g.title}>{g.title}</option>)}
        {!!otherKinds.length && <option>Other</option>}
      </select>
      </div>
      {!groups.length && <p className="muted">No connections match your search.</p>}
      <section className="connection-group"><div className="conn-add">
        {catalog.map(k => (
          <button key={k} className="conn-tile" onClick={() => { setOpen(addConnection(k)); setAdding(false) }}>
            <ServiceLogo name={k} />
            <span className="strong">{CONN_INFO[k].name}</span>
            <span className="muted small">{CONN_INFO[k].desc}</span>
            <Icon name="plus" size={16} />
          </button>
        ))}
      </div></section>
      </div>}
    </div>
  )
}
