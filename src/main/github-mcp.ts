import {version} from '../../package.json'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {githubItems,type FeedResult} from '../shared/feeds'

const endpoint='https://api.githubcopilot.com/mcp/readonly'

export async function withMcp<T>(url:URL,headers:Record<string,string>,work:(client:Client)=>Promise<T>):Promise<T>{
  const client=new Client({name:'Deskbase',version})
  const transport=new StreamableHTTPClientTransport(url,{
    fetch:(input,init)=>fetch(input,{...init,signal:init?.signal?AbortSignal.any([init.signal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000)}),
    requestInit:{redirect:'error',headers}
  })
  try{
    await client.connect(transport,{timeout:10000})
    return await work(client)
  }finally{
    await transport.terminateSession().catch(()=>{})
    await client.close()
  }
}

export async function mcpJson(client:Client,name:string,args:Record<string,unknown>){
  const result=await client.callTool({name,arguments:args},undefined,{timeout:10000})
  if(result.isError)throw Error('MCP rejected '+name+'.')
  if(result.structuredContent)return result.structuredContent
  const body=Array.isArray(result.content)?result.content.find(item=>item.type==='text')?.text:undefined
  if(typeof body!=='string')throw Error('MCP returned no data.')
  return JSON.parse(body)
}

export async function linearMcpFeed(token:string,connect=withMcp):Promise<FeedResult>{
  return connect(new URL('https://mcp.linear.app/mcp/readonly'),{Authorization:'Bearer '+token},async client=>{
    const result=await mcpJson(client,'list_issues',{assignee:'me',limit:50})
    if(!Array.isArray(result?.issues))throw Error('Linear MCP returned an unsupported issue list.')
    const items=result.issues.flatMap((issue:any)=>{
      if(typeof issue?.id!=='string'||typeof issue.title!=='string'||typeof issue.url!=='string')return []
      return [{id:issue.id,title:[issue.identifier,issue.title].filter(Boolean).join(' '),url:issue.url,
        summary:typeof issue.status==='string'?issue.status:undefined}]
    })
    if(result.issues.length&&!items.length)throw Error('Linear MCP returned unreadable issues.')
    return {ok:true,at:Date.now(),items,transport:'mcp'}
  })
}

export async function githubMcpFeed(token:string,repos:string[],connect=withMcp):Promise<FeedResult>{
  const clean=repos.filter(repo=>/^[\w.-]+\/[\w.-]+$/.test(repo))
  if(repos.length!==clean.length)throw Error('Invalid repository name.')
  return connect(new URL(endpoint),{Authorization:'Bearer '+token,'X-MCP-Toolsets':'issues,pull_requests,users'},async client=>{
    const call=(name:string,args:Record<string,unknown>)=>mcpJson(client,name,args)
    const login=clean.length?undefined:(await call('get_me',{})).login
    if(!clean.length&&(typeof login!=='string'||!/^[\w-]+$/.test(login)))throw Error('GitHub MCP did not return the signed-in account.')
    const scopes=clean.length?clean.map(repo=>'repo:'+repo):['assignee:'+login]
    const items=[]
    for(const scope of scopes){
      const args={query:'is:open '+scope,sort:'updated',order:'desc',perPage:40}
      const [issues,pulls]=await Promise.all([call('search_issues',args),call('search_pull_requests',args)])
      if(!Array.isArray(issues?.items)||!Array.isArray(pulls?.items))throw Error('GitHub MCP returned an unsupported search result.')
      const repo=scope.startsWith('repo:')?scope.slice(5):undefined
      items.push(...githubItems(issues.items,repo),...githubItems(pulls.items.map((item:Record<string,unknown>)=>({...item,pull_request:item.pull_request??{}})),repo))
    }
    return {ok:true,items:items.sort((a,b)=>(b.date??0)-(a.date??0)).slice(0,60),at:Date.now(),title:login??clean.join(', '),transport:'mcp'}
  })
}

