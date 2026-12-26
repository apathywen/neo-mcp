import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {contentSession} from './content.mjs'
import {workspaceHost} from './workspace.mjs'
import {projectGrant} from '../../project-status.mjs'
import {describeFolder,macResource} from '../../phone-tools.mjs'
const root=await mkdtemp(join(tmpdir(),'neo-scope-'))
const clients=[]
let now=Date.now()
const host=workspaceHost(root,{now:()=>now,timeout:1000})
async function connect(init){
 const s=new McpServer({name:'test',version:'1'})
 const control=init(s)
 const c=new Client({name:'sample',version:'1'})
 const [a,b]=InMemoryTransport.createLinkedPair()
 await s.connect(a);await c.connect(b);clients.push(c)
 const tools=async()=>(await c.listTools()).tools.map(x=>x.name).sort()
 async function call(name,args={}){
  const res=await c.callTool({name:'neo_'+name,arguments:args})
  const raw=res.content[0].text
  assert(!raw.includes(root)&&!raw.includes('PRIVATE'))
  if(res.isError&&!raw.startsWith('{'))return {ok:false,status:'hidden'}
  return JSON.parse(raw)
 }
 return {control,c,tools,call}
}
const caller=(account,agent,grant='original')=>connect(s=>host.bind(s,{account,agent,session:randomUUID(),grant},()=>true))
const search=c=>c.call('content_search',{query:'样品'})
const verify=(c,id)=>c.call('content_verify',{id})
try{
 const src=[]
 for(const device of ['north','south']){
  const folder=join(root,device)
  await mkdir(folder)
  await writeFile(join(folder,'报价.txt'),device+' 样品')
  const grant={...await describeFolder(folder),id:randomUUID()}
  const body=contentSession()
  body.authorize(grant,()=>true,now+600000)
  const {c}=await connect(s=>body.register(s))
  src.push({device,allowed:()=>true,until:now+600000,client:c,grant})
 }
 const mac=await caller('A','first'),second=await caller('A','second'),other=await caller('B','first')
 assert.deepEqual(await mac.tools(),['neo_workspace_discover'])
 const legacy={...src[0],client:{async callTool({name,arguments:args}){
  const result=name==='neo_discover'?{ok:true,resources:{source:'mac',folderCount:1,enabled:true}}:await macResource(src[0].grant,args,()=>true)
  return {content:[{type:'text',text:JSON.stringify(result)}]}
 }}}
 const hide=mac.control.attach('files',[legacy])
 const named=await mac.call('resource_search',{query:'报价'})
 assert.equal(named.items.length,1)
 assert.equal((await mac.call('resource_read',{id:named.items[0].id})).text,'north 样品')
 assert(!(await mac.tools()).includes('neo_content_search'))
 assert.throws(()=>mac.control.attach('content',[{...src[0],allowed:()=>false}]))
 const remove=mac.control.attach('content',src)
 second.control.attach('content',src)
 other.control.attach('content',[src[1]])
 const result=await search(mac)
 assert(!result.partial)
 assert.deepEqual(result.items.map(x=>[x.device,x.excerpt]),[['north','north 样品'],['south','south 样品']])
 const id=result.items[0].id
 assert((await verify(mac,id)).ok)
 assert(!(await verify(second,id)).ok)
 assert(!(await verify(other,id)).ok)
 assert(!(await mac.call('resource_read',{id})).ok)
 assert(!(await verify(mac,named.items[0].id)).ok)
 hide()
 assert(!(await mac.tools()).includes('neo_resource_read'))
 assert((await verify(mac,id)).ok)
 const slow=await caller('C','third')
 let permitted=true,enter,finish
 const inside=new Promise(resolve=>{enter=resolve})
 const resume=new Promise(resolve=>{finish=resolve})
 const paused={...src[0],allowed:()=>permitted,client:{async callTool(...args){
  const value=await src[0].client.callTool(...args)
  enter();await resume
  return value
 }}}
 slow.control.attach('content',[paused,src[1]])
 const pending=search(slow)
 await inside
 permitted=false
 finish()
 const lost=await pending
 assert(!lost.ok&&!lost.items)
 const half=await search(slow)
 assert(half.partial&&half.items.length===1&&half.items[0].device==='south')
 assert(!JSON.stringify(half).includes('north'))
 const path=join(root,'project')
 await mkdir(path)
 const file='catalog.mjs',text=await readFile(new URL('../../catalog.mjs',import.meta.url),'utf8')
 await writeFile(join(path,file),text)
 const project={...await projectGrant(path),checks:true,preview:true,regression:true}
 const dropSummary=mac.control.summary(project)
 assert.equal((await mac.call('project_summary')).files,1)
 assert(!(await mac.tools()).includes('neo_patch_check'))
 assert.throws(()=>mac.control.patches({...project,preview:false}))
 const patch=mac.control.patches(project)
 const version=patch.pin(file,text)
 const line=text.split('\n').findIndex(x=>x.startsWith('export const canonical='))+1
 const input={requestId:randomUUID(),version,file,edits:[{line,replacement:'export const canonical=name=>names.get(normalize(name)) // PRIVATE'}]}
 const check=c=>c.call('patch_check',input)
 const status=c=>c.call('patch_receipt',{requestId:input.requestId,operation:'status'})
 second.control.patches(project);other.control.patches(project)
 for(const c of [second,other])assert.equal((await check(c)).status,'stale_version')
 assert.equal((await check(mac)).status,'running')
 let r
 for(let i=0;i<200;i++){
  r=await status(mac)
  if(r.status!=='running')break
  await wait(20)
 }
 assert.equal(r.status,'passed')
 for(const c of [second,other])assert.equal((await status(c)).status,'not_found')
 dropSummary()
 assert(!(await mac.tools()).includes('neo_project_summary'))
 assert.equal((await status(mac)).status,'passed')
 assert((await patch.review()).current)
 const reconnect=await caller('A','first')
 assert.deepEqual(await mac.tools(),[])
 assert.throws(()=>patch.pin(file,text))
 patch.remove();remove()
 reconnect.control.attach('content',src)
 assert(!(await verify(reconnect,id)).ok)
 reconnect.control.patches(project)
 assert.equal((await status(reconnect)).status,'passed')
 assert.equal((await reconnect.call('patch_check',{...input,requestId:randomUUID()})).status,'stale_version')
 const changed=await caller('A','first','different')
 changed.control.patches(project)
 assert.equal((await status(changed)).status,'not_found')
 assert.equal(await readFile(join(path,file),'utf8'),text)
 assert.equal((await search(second)).items.length,2)
 now+=600001
 assert.deepEqual((await second.call('workspace_discover')).capabilities,['patch'])
 assert(!(await second.tools()).includes('neo_content_verify'))
 host.close()
 assert.deepEqual(await second.tools(),[])
 console.log('Workspace MCP passed: legacy reader, two body sources, scoped discovery and removals, receipt isolation, reconnect and authorization change')
}finally{
 host.close()
 await Promise.all(clients.map(c=>c.close()))
 await rm(root,{recursive:true,force:true})
}
