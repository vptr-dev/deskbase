import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { build } from 'esbuild'

const scratch = await mkdtemp(path.join(tmpdir(), 'deskbase-connections-'))
const fixture = {
  trello: ['https://trello.com/b/12345678', { name: 'Board', lists: [{ id: '1', name: 'Doing', pos: 1 }], cards: [{ id: '2', idList: '1', name: 'Card', pos: 1, shortLink: 'abcd1234' }] }],
  asana: ['123', { data: [{ gid: '1', name: 'Plan', permalink_url: 'https://app.asana.com/0/1' }] }],
  clickup: ['123', { tasks: [{ id: '1', name: 'Plan', url: 'https://app.clickup.com/t/1', status: { status: 'open' } }] }],
  linear: ['', { data: { viewer: { assignedIssues: { nodes: [{ id: '1', identifier: 'APP-1', title: 'Plan', url: 'https://linear.app/team/issue/APP-1' }] } } } }],
  jira: ['https://team.atlassian.net',{issues:[{id:'1',key:'APP-1',fields:{summary:'Plan',status:{name:'Open'}}}]}],
  miro: ['',{data:[{id:'board-1',name:'Design'}]}],
  monday: ['3', { data: { boards: [{ items_page: { items: [{ id: '4', name: 'Plan', url: 'https://example.monday.com/boards/3/pulses/4' }] } }] } }],
  airtable: ['app123/tbl456', { records: [{ id: 'rec7', fields: { Name: 'Plan' } }] }],
  figma: ['123', { files: [{ key: 'abc', name: 'Design' }] }],
  slack: ['C123', { ok: true, messages: [{ ts: '1712345678.001', text: 'Message' }] }],
  raindrop: ['0', { items: [{ _id: 1, title: 'Bookmark', link: 'https://example.com' }] }],
  dropbox: ['', { entries: [{ id: 'id:1', name: 'File', '.tag': 'file', path_display: '/File' }] }],
  googledrive: ['https://drive.google.com/drive/folders/folder_123', { files: [{ id: '1', name: 'Guide', webViewLink: 'https://drive.google.com/open?id=1' }] }],
  onedrive: ['', { value: [{ id: '1', name: 'Guide', webUrl: 'https://onedrive.live.com/?id=1' }] }],
  sharepoint: ['b!fixture', { value: [{ id: '1', name: 'Guide', webUrl: 'https://example.sharepoint.com/guide' }] }],
  teams: ['', { value: [{ id: '1', displayName: 'Design' }] }],
  zoom: ['', { meetings: [{ id: 1, topic: 'Design', start_time: '2027-01-13T10:00:00Z' }] }],
  salesforce: ['https://team.my.salesforce.com', { records: [{ Id: '1', Name: 'Opportunity', StageName: 'New' }] }],
  box: ['0', { entries: [{ id: '1', type: 'file', name: 'File' }] }],
  toggl: ['', [{ id: 1, description: 'Design', duration: 600 }]],
  clockify: ['123', [{ id: '1', name: 'Design' }]],
  gitlab: ['group/repo', [{ id: 1, title: 'Issue', web_url: 'https://gitlab.com/group/repo/-/issues/1' }]],
  bitbucket: ['team/repo', { values: [{ id: 1, title: 'Change', links: { html: { href: 'https://bitbucket.org/team/repo/pull-requests/1' } } }] }],
  dockerhub: ['library/node', { results: [{ name: 'lts' }] }],
  huggingface: ['model', [{ id: 'org/model' }]],
  npm: ['@scope/pkg', { time: { created: '2025-01-01', '1.0.0': '2025-01-03' } }],
  pypi: ['package', { releases: { '1.0': [{ upload_time_iso_8601: '2025-01-03' }] } }],
  crates: ['serde', { versions: [{ id: 1, num: '1.0' }] }],
  rubygems: ['rails', [{ number: '7.0', platform: 'ruby' }]],
  packagist: ['org/pkg', { packages: { 'org/pkg': [{ version: 'v1' }] } }],
  stackoverflow: ['js', { items: [{ question_id: 1, title: 'Question', creation_date: 1700000000, link: 'https://stackoverflow.com/q/1' }] }],
  hackernews: ['tech', { hits: [{ objectID: '1', title: 'Story' }] }],
  devto: ['js', [{ id: 1, title: 'Article', url: 'https://dev.to/a/article' }]],
  openlibrary: ['history', { docs: [{ key: '/works/OL1W', title: 'Book' }] }],
  crossref: ['energy', { message: { items: [{ DOI: '10.123/test', title: ['Paper'], URL: 'https://doi.org/10.123/test' }] } }],
  europepmc: ['science', { resultList: { result: [{ id: '1', source: 'MED', title: 'Paper' }] } }],
  datacite: ['data', { data: [{ id: '10.123/test', attributes: { titles: [{ title: 'Dataset' }] } }] }],
  zenodo: ['weather', { hits: { hits: [{ id: 1, metadata: { title: 'Dataset' }, links: {} }] } }]
}
const atom = '<feed xmlns="http://www.w3.org/2005/Atom"><title>Updates</title><entry><id>id1</id><title>Update</title><link href="https://example.com/item" rel="alternate"/><published>2025-01-03T00:00:00Z</published></entry></feed>'
fixture.youtube = ['UC_x5XG1OV2P6uZZ5FSM9Ttw', atom]
fixture.arxiv = ['robotics', atom]
try {
  const out = path.join(scratch, 'modules')
  await build({ entryPoints: ['src/main/service-feeds.ts', 'src/main/github-mcp.ts', 'src/main/trello.ts', 'src/shared/services.ts'], outdir: out, bundle: true, platform: 'node', format: 'cjs' })
  const require = createRequire(import.meta.url)
  const { serviceFeed } = require(path.join(out, 'main/service-feeds.js'))
  const { serviceIds, serviceInfo } = require(path.join(out, 'shared/services.js'))
  const {githubMcpFeed,linearMcpFeed}=require(path.join(out,'main/github-mcp.js'))
  const calls=[]
  const issue={id:42,title:'Open issue',html_url:'https://github.com/deskbase/demo/issues/42',state:'open'}
  const pull={id:43,title:'Open pull',html_url:'https://github.com/deskbase/demo/pull/43',state:'open'}
  const connect=async(url,headers,run)=>run({callTool:async({name,arguments:args})=>{
    calls.push({host:url.host,name,args,auth:headers.Authorization})
    const result=name==='search_issues'?{items:[issue]}:name==='search_pull_requests'?{items:[pull]}:
      name==='get_me'?{login:'deskbase'}:{issues:[{id:'x',identifier:'QA-1',title:'Assigned',status:'Open',url:'https://linear.app/test/issue/QA-1'}]}
    return {content:[{type:'text',text:JSON.stringify(result)}]}
  }})
  const gh=await githubMcpFeed('fixture',['deskbase/demo'],connect)
  assert.deepEqual(gh.items.map(item=>item.kind),['issue','pr'])
  assert.ok(calls.filter(call=>call.host==='api.githubcopilot.com').every(call=>call.args.query.includes('repo:deskbase/demo')&&call.auth==='Bearer fixture'))
  const linear=await linearMcpFeed('fixture',connect)
  assert.equal(linear.items[0].title,'QA-1 Assigned')
  assert.deepEqual(calls.at(-1).args,{assignee:'me',limit:50})
  await assert.rejects(()=>githubMcpFeed('fixture',['bad repo'],connect),/Invalid repository/)

  assert.deepEqual(serviceIds.filter(k => !['codex','claude'].includes(k)).sort(), Object.keys(fixture).sort())
  for (const [id, [setting, response]] of Object.entries(fixture)) {
    const token = id === 'trello' ? 'a'.repeat(32) + ':' + 'b'.repeat(44) : id === 'jira' ? 'user@example.com:fixture-token' : 'fixture-token'
    const read = async (url, init) => {
      assert.equal(new URL(url).protocol, 'https:')
      if (id === 'zenodo') assert.ok(Number(new URL(url).searchParams.get('size')) <= 25)
      assert.ok(!url.includes(token))
      if (serviceInfo(id).secret) assert.equal(init.redirect, 'error')
      if (id === 'googledrive') assert.match(new URL(url).searchParams.get('q'), /'folder_123' in parents/)
      if (id === 'sharepoint') assert.equal(new URL(url).pathname, '/v1.0/drives/b!fixture/root/children')
      if (id === 'salesforce') assert.equal(new URL(url).hostname, 'team.my.salesforce.com')
      if (id === 'jira') assert.equal(new URL(url).hostname,'team.atlassian.net')
      return new Response(typeof response === 'string' ? response : JSON.stringify(response))
    }
    const result = await serviceFeed(id, setting, token, read)
    assert.equal(result.items.length, 1, id)
    assert.ok(result.items[0].id && result.items[0].title, id)
    assert.match(result.items[0].url, /^https?:/, id)
  }
  await assert.rejects(serviceFeed('jira','https://team.atlassian.net.evil.example','user@example.com:token',async()=>{
    assert.fail('Jira credentials must stay on the Atlassian Cloud host')
  }),/Atlassian Cloud/)
  await assert.rejects(serviceFeed('salesforce','https://team.my.salesforce.com.evil.example','token',async()=>{
    assert.fail('Salesforce credentials must stay on the Salesforce host')
  }),/salesforce.com/)
  await serviceFeed('youtube','https://www.youtube.com/playlist?list=PL123456789','',async address=>{
    assert.equal(new URL(address).searchParams.get('playlist_id'),'PL123456789')
    return new Response(atom)
  })
  const { editTrelloBoard } = require(path.join(out, 'main/trello.js'))
  const writes = []
  const mockBoard = {
    name: 'Fixture',
    lists: [{ id: 'todo', name: 'To do', pos: 1 }, { id: 'done', name: 'Done', pos: 2 }],
    cards: [{ id: 'card', idList: 'todo', name: 'Review', shortLink: 'abcd1234', pos: 1 }]
  }
  const provider = async (address, init) => {
    assert.equal(new URL(address).hostname,'api.trello.com')
    if(!init.method)return new Response(JSON.stringify(mockBoard))
    writes.push({method:init.method,path:new URL(address).pathname,body:JSON.parse(init.body)})
    return new Response('{}')
  }
  const access = { key:'a'.repeat(32),token:'b'.repeat(44) }
  await editTrelloBoard('abcd1234', access, {kind:'create',list:'todo',name:'A reviewed checklist',description:'- [ ] Outline'}, provider)
  await editTrelloBoard('abcd1234', access, {kind:'move',list:'done',card:'card'}, provider)
  await editTrelloBoard('abcd1234', access, {kind:'move',list:'todo',card:'card'}, provider)
  await assert.rejects(editTrelloBoard('abcd1234',access,{kind:'move',list:'missing',card:'card'},provider), /no longer on this board/)
  assert.deepEqual(writes, [
    {method:'POST',path:'/1/cards',body:{idList:'todo',pos:'bottom',name:'A reviewed checklist',desc:'- [ ] Outline'}},
    {method:'PUT',path:'/1/cards/card',body:{idList:'done',pos:'bottom'}}
  ])
  await assert.rejects(serviceFeed('linear', '', '', () => { throw Error('unexpected request') }), /credential/)
  await assert.rejects(serviceFeed('figma', '123', 'token', async () => new Response('', { status: 403 })), /denied access/)
  for (const kind of ['codex', 'claude']) {
    const dir = path.join(scratch, kind)
    process.env[kind === 'codex' ? 'CODEX_HOME' : 'CLAUDE_CONFIG_DIR'] = dir
    await mkdir(dir)
    const id = '12345678-1234-1234-1234-123456789012'
    const entry = kind === 'codex' ? { id, thread_name: 'Planner', updated_at: '2025-01-01' } : { sessionId: id, project: '/work/Planner', timestamp: 1700000000000, display: 'private prompt' }
    await writeFile(path.join(dir, kind === 'codex' ? 'session_index.jsonl' : 'history.jsonl'), 'partial line\n' + JSON.stringify(entry) + '\n' + JSON.stringify(entry))
    const result = await serviceFeed(kind, '', '', () => { throw Error('unexpected network access') })
    assert.equal(result.items.length, 1)
    assert.equal(result.items[0].title, 'Planner')
    assert.ok(result.items[0].resumeCommand.endsWith(id))
    assert.ok(!JSON.stringify(result).includes('private prompt'))
  }
  console.log(serviceIds.length + ' connection adapters passed')
  if (process.argv.includes('--public')) {
    const publicSamples = {
      gitlab: 'gitlab-org/gitlab', bitbucket: 'tutorials/markdowndemo', dockerhub: 'library/node',
      huggingface: 'whisper', npm: 'is-number', pypi: 'six', crates: 'serde', rubygems: 'rake',
      packagist: 'symfony/console', stackoverflow: 'typescript', hackernews: 'engineering', devto: 'webdev',
      youtube: 'UC_x5XG1OV2P6uZZ5FSM9Ttw', openlibrary: 'electronics', crossref: 'telemetry',
      europepmc: 'sleep', arxiv: 'robotics', datacite: 'meteorology', zenodo: 'weather'
    }
    const queue = Object.entries(publicSamples)
    async function probe() {
      while (queue.length) {
        const [provider, input] = queue.shift()
        try {
          const r = await serviceFeed(provider, input, '', fetch)
          console.log('Live ' + provider + ': ' + r.items.length + ' items')
        } catch (error) {
          console.log('::warning::Live ' + provider + ': ' + error.message)
        }
      }
    }
    await Promise.all(Array.from({ length: 4 }, probe))
  }
} finally { await rm(scratch, { recursive: true, force: true }) }
