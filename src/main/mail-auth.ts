import { createServer } from 'node:http'
import { randomBytes, createHash } from 'node:crypto'
import { shell, net } from 'electron'

declare const __DESKBASE_GOOGLE_CLIENT_ID__: string
declare const __DESKBASE_MICROSOFT_CLIENT_ID__: string

export function browserClient(provider: MailProvider): string {
  const id = provider === 'outlook'
    ? (typeof __DESKBASE_MICROSOFT_CLIENT_ID__ !== 'undefined' && __DESKBASE_MICROSOFT_CLIENT_ID__) || process.env.DESKBASE_MICROSOFT_CLIENT_ID
    : (typeof __DESKBASE_GOOGLE_CLIENT_ID__ !== 'undefined' && __DESKBASE_GOOGLE_CLIENT_ID__) || process.env.DESKBASE_GOOGLE_CLIENT_ID
  return id?.trim() || ''
}

const providers = {
  calendar: { host: '', authorize: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', scope: 'https://www.googleapis.com/auth/calendar.events.readonly' },
  gmail: { host: 'imap.gmail.com', authorize: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', scope: 'https://mail.google.com/' },
  outlook: { host: 'outlook.office365.com', authorize: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize', token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token', scope: 'offline_access https://outlook.office.com/IMAP.AccessAsUser.All' }
}
export type MailProvider = keyof typeof providers
export interface MailGrant {provider:MailProvider;user:string;client:string;clientSecret:string;refresh:string;access:string;expires:number}
async function exchange(provider:MailProvider, fields:Record<string,string>) {
  const r=await net.fetch(providers[provider].token,{method:'POST',body:new URLSearchParams(fields).toString(),headers:{'Content-Type':'application/x-www-form-urlencoded'}})
  const t=await r.json()
  if(!r.ok||typeof t.access_token!=='string')throw Error('Provider rejected the authorization. Please try signing in again.')
  return {access:t.access_token as string,refresh:typeof t.refresh_token==='string'?t.refresh_token:'',expires:Date.now()+(Number(t.expires_in)||3600)*1000}
}
export async function authorizeMail(provider:MailProvider,user:string,client:string,clientSecret:string,signal?:AbortSignal):Promise<MailGrant>{
  if (!Object.hasOwn(providers, provider) || !client.trim()) throw Error('Browser sign-in is unavailable.')
  if (provider === 'outlook' && !user.trim()) throw Error('Enter your Outlook email address.')
  const identify = provider !== 'outlook' && !user.trim()
  const {code,redirect,verifier}=await browserCode(providers[provider].authorize,{client_id:client,response_type:'code',scope:providers[provider].scope + (identify ? " email" : ""),...(user ? {login_hint:user} : {}),...(provider!=='outlook'?{access_type:'offline',prompt:'consent select_account'}:{})},0,true,signal,provider === 'outlook' ? 'localhost' : '127.0.0.1')
    const tokens=await exchange(provider,{grant_type:'authorization_code',code,client_id:client,...(clientSecret?{client_secret:clientSecret}:{}),code_verifier:verifier,redirect_uri:redirect})
    if(!tokens.refresh)throw Error('Offline access was not granted. Sign in again.')
    if (identify) {
      const response = await net.fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + tokens.access } })
      const profile = await response.json()
      if (!response.ok || typeof profile.email !== 'string' || profile.email_verified !== true) throw Error('Google did not confirm the mailbox address.')
      user = profile.email
    }
    return {provider,user,client,clientSecret,...tokens}
}
export async function browserCode(endpoint:string,parameters:Record<string,string>,port=0,pkce=true,signal?:AbortSignal,host: 'localhost' | '127.0.0.1' = '127.0.0.1'){
  const state=randomBytes(32).toString('hex'),verifier=randomBytes(48).toString('base64url')
  const server=createServer()
  let abort: (() => void) | undefined
  signal?.throwIfAborted()
  try{
    await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve)})
    const address=server.address();if(!address||typeof address==='string')throw Error('Could not start local sign-in')
    const redirect='http://'+host+':'+address.port+'/'
    const u=new URL(endpoint)
    u.search=new URLSearchParams({...parameters,redirect_uri:redirect,state,...(pkce?{code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')}:{})}).toString()
    const code=await new Promise<string>((resolve,reject)=>{
      abort = () => reject(Error('Sign-in cancelled.'))
      if (signal?.aborted) { abort(); return }
      signal?.addEventListener('abort', abort, { once: true })
      const timer=setTimeout(()=>reject(Error('Sign-in timed out. Try again.')),180000)
      server.once('close',()=>clearTimeout(timer))
      server.on('request',(req,res)=>{
        res.shouldKeepAlive=false
        if(req.method!=='GET'||!URL.canParse(req.url||'/',redirect)){res.writeHead(400);res.end();return}
        const url=new URL(req.url||'/',redirect)
        if(url.origin!==new URL(redirect).origin||url.pathname!=='/'||url.searchParams.get('state')!==state){res.writeHead(404);res.end();return}
        const code=url.searchParams.get('code')
        res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store'});res.end('Return to Deskbase to finish signing in.')
        if(code)resolve(code);else reject(Error('Sign-in cancelled by provider'))
      })
      void shell.openExternal(u.href).catch(reject)
    })
    return {code,redirect,verifier}
  }finally{if(abort)signal?.removeEventListener('abort',abort);server.close()}
}
export async function renewMail(g:MailGrant):Promise<MailGrant>{
  const t=await exchange(g.provider,{grant_type:'refresh_token',client_id:g.client,...(g.clientSecret?{client_secret:g.clientSecret}:{}),refresh_token:g.refresh})
  return {...g,...t,refresh:t.refresh||g.refresh}
}
export function matchesMail(g:MailGrant,host:string,user:string):boolean{
  return g.provider !== 'calendar' && providers[g.provider]?.host===host.toLowerCase()&&user.toLowerCase()===g.user.toLowerCase()
}
