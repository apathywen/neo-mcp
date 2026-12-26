import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,readFileSync,writeFileSync,cpSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {protocol} from './protocol.mjs'
import {registerRecipes} from './protocol-mcp.mjs'
import {registry,draftAdapter} from './registry.mjs'
const dir=process.env.NEO_TEST_DIR=mkdtempSync(join(tmpdir(),'neo-protocol-'))
const directory=join(dir,'receipts'),templates=join(dir,'templates')
cpSync(new URL('./recipes/',import.meta.url),templates,{recursive:true})
const peers=[]
let host,now=Date.now()
try{
 const {createRelay}=await import('../relay.mjs')
 const gateway=createRelay(()=>({ai:{enabled:true},rights:{},labels:{}}),()=>{throw Error('Unexpected action')})
 const manage=async fields=>gateway.handle('manage',{revision:(await gateway.handle('manage',{op:'list'})).revision,...fields})
 const account=(await manage({op:'create',remote:true,name:'Protocol test',allow:['draft.create']})).clients[0]
 const invoke=input=>gateway.handle('invoke',{input},account.id)
 const adapters=new Map(Object.entries({wechat:'微信',gmail:'Gmail',douyin:'抖音',x:'X'}).map(([k,t])=>[k,draftAdapter(t,invoke)]))
 const g=registry(adapters),slots=new Map()
 for(const type of adapters.keys()){
  const {id}=g.add({type,name:type});slots.set(type,id);g.configure(id,'ai',['create'])
 }
 const options={owner:account.id,principal:'ai',client:g.bind('ai'),bindings:slots,valid:()=>true}
 const boot=()=>protocol({directory,templates,clock:()=>now})
 host=boot()
 const api=host.bind(options)
 async function connect(writable){
  const server=new McpServer({name:'neo-lab',version:'1.0.0'})
  registerRecipes(server,api,{writable})
  const [a,b]=InMemoryTransport.createLinkedPair()
  const c=new Client({name:'isolated-client',version:'1.0.0'})
  await server.connect(a);await c.connect(b);peers.push(c,server)
  return c
 }
 const c=await connect(true),reader=await connect(false)
 assert.deepEqual((await reader.listTools()).tools.map(t=>t.name).sort(),['neo_recipe_discover','neo_recipe_receipt'])
 const call=async(op,args={})=>{
  const r=await c.callTool({name:'neo_recipe_'+op,arguments:args})
  assert(!r.isError,r.content[0].text)
  return JSON.parse(r.content[0].text)
 }
 const count=async()=>(await manage({op:'draftList',id:account.id})).drafts.length
 const customer={reply:'NEO_PRIVATE_TEST',email:'客户跟进'}
 assert.equal((await call('discover')).templates.length,2)
 assert(!api.plan('customer',{...customer,extra:'no'}).ok)
 assert(!api.plan('customer',{...customer,email:'bad\x00'}).ok)
 for(const [template,values] of Object.entries({customer,content:{script:'文案',post:'短文'}})){
  const base=await count()
  const plan=await call('plan',{template,values})
  assert(plan.ok&&!plan.executed)
  assert(!JSON.stringify(plan).includes(customer.reply))
  assert.equal(await count(),base)
  const job={requestId:plan.requestId}
  assert.equal((await host.bind(options).execute(job.requestId)).status,'not_found')
  const results=await Promise.all([call('execute',job),call('execute',job)])
  assert(results.some(r=>r.status==='drafts_saved'))
  const receipt=await call('receipt',job)
  assert.equal(receipt.results.length,2)
  assert.deepEqual(await call('execute',job),receipt)
  assert.equal(await count(),base+2)
  assert.equal(host.bind({...options,principal:'other'}).receipt(job.requestId).status,'not_found')
  assert.equal(host.bind({...options,owner:'other'}).receipt(job.requestId).status,'not_found')
 }
 const old=api.plan('customer',customer)
 cpSync(new URL('./examples/follow.json',import.meta.url),join(templates,'follow.json'))
 host.reload()
 assert.equal((await call('discover')).templates.length,3)
 assert.equal((await api.execute(old.requestId)).status,'not_found')
 const job=api.plan('follow',{reply:'售后提醒'})
 assert.equal((await api.execute(job.requestId)).status,'drafts_saved')
 const bad=join(templates,'unapproved.json')
 writeFileSync(bad,JSON.stringify({version:1,name:'bad',steps:[{slot:'wechat',action:'send',field:'reply'}]}))
 assert.throws(()=>host.reload())
 assert.equal(api.discover().templates.length,3)
 const expired=api.plan('customer',customer)
 now+=120001
 assert.equal((await api.execute(expired.requestId)).status,'not_found')
 const pending=api.execute(api.plan('customer',customer).requestId)
 g.configure(slots.get('gmail'),'ai',[])
 const interrupted=await pending
 assert.equal(interrupted.status,'stopped')
 assert.deepEqual(interrupted.results.map(s=>s.status),['draft_saved','scope_denied'])
 assert.equal(api.discover().templates.length,2)
 assert.equal(await count(),6)
 for(const f of readdirSync(directory))assert(!readFileSync(join(directory,f),'utf8').includes(customer.reply))
 const lost=api.plan('follow',{reply:'lost'})
 const crash=join(directory,lost.requestId+'.json')
 writeFileSync(crash,JSON.stringify({owner:account.id,principal:'ai',status:'running',started:now,key:'follow',results:[]}))
 host.close();rmSync(bad);host=boot()
 const restarted=host.bind(options)
 assert.equal((await restarted.execute(lost.requestId)).status,'uncertain')
 assert.equal((await restarted.execute(job.requestId)).status,'drafts_saved')
 assert.equal(await count(),6)
 now+=86400001
 assert.equal(restarted.receipt(job.requestId).status,'not_found')
 console.log('Protocol passed: MCP discovery, preview, invoke, receipt, two recipes, live addition, concurrent duplicate, restart, privacy and revoke')
}finally{
 host?.close()
 for(const peer of peers)await peer.close()
 rmSync(dir,{recursive:true,force:true})
}
