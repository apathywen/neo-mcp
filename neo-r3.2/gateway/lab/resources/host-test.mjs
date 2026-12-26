import {compareSources} from './evidence.mjs'
import assert from 'node:assert/strict'
import {mkdtemp,rm,writeFile,mkdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {resourceHost} from './host.mjs'
import {registerGateway} from '../../gateway.mjs'

const root=await mkdtemp(join(tmpdir(),'neo-host-'))
process.env.NEO_TEST_DIR=join(root,'empty')
const {createRelay}=await import('../../relay.mjs')
const clients=[]
async function pair(init){
 const s=new McpServer({name:'isolated',version:'1'})
 init(s)
 const c=new Client({name:'fixture',version:'1'})
 const [a,b]=InMemoryTransport.createLinkedPair()
 await s.connect(a);await c.connect(b)
 clients.push(c)
 return c
}
const reply=(v,isError)=>({content:[{type:'text',text:JSON.stringify(v)}],isError})
async function mac(label,authorized){
 const dir=join(root,label,'docs')
 await mkdir(dir,{recursive:true})
 await writeFile(join(dir,'A17报价.txt'),label)
 process.env.NEO_TEST_DIR=join(root,label,'settings')
 const start=()=>createRelay(()=>({ai:{enabled:true},rights:{},labels:{}}),null,async()=>({ok:true,path:dir}))
 let relay=start()
 const manage=async(op,args={})=>relay.handle('manage',{op,revision:(await relay.handle('manage',{op:'list'})).revision,...args})
 const issued=await manage('create',{name:'fixture',allow:[]})
 const id=issued.clients[0].id
 const change=async enabled=>assert((await manage(enabled?'pickAIResource':'forgetAIResource',{id})).ok)
 if(authorized)await change(true)
 relay=start() // Verify discovery from the persisted, isolated gateway record.
 process.env.NEO_GATEWAY_KEY=issued.issued.mcpServers.neo.env.NEO_GATEWAY_KEY
 const log=[]
 const client=await pair(s=>registerGateway(s,{guarded:f=>f,reply,request:(path,args)=>{
  log.push([path,args.query])
  return relay.handle(path.slice(8),args)
 }}))
 delete process.env.NEO_GATEWAY_KEY
 return {client,change,log}
}
const search=c=>call(c,'neo_resource_search',{query:'A17'})
const read=(c,id)=>call(c,'neo_resource_read',{id})
async function call(c,name,args){
 const raw=(await c.callTool({name,arguments:args})).content[0].text
 assert(!raw.includes(root))
 return JSON.parse(raw)
}
try{
 const a=await mac('north',true),b=await mac('south',true),x=await mac('denied',false)
 let clock=0
 const session=async account=>{
  const host=resourceHost({account,agent:'muse',session:'fixture'},{now:()=>clock,timeout:500})
  return {host,client:await pair(host.register)}
 }
 const one=await session('shopA'),two=await session('shopB')
 const c=one.client,h=one.host
 const disconnect=h.begin('work')(a.client,()=>true,100)
 two.host.begin('work')(b.client,()=>true,100)
 const drop=h.begin('spare')(x.client,()=>true,100)
 const initial=await search(c)
 assert(initial.partial)
 assert.equal(initial.items.length,1)
 assert.deepEqual(x.log,[['gateway/discover',undefined]])
 assert.equal(b.log.length,0)
 const id=initial.items[0].id
 assert.equal((await read(c,id)).text,'north')
 assert(!(await read(two.client,id)).ok)
 assert.equal((await read(two.client,(await search(two.client)).items[0].id)).text,'south')
 await a.change(false)
 const before=a.log.length
 assert(!(await search(c)).ok)
 assert.deepEqual(a.log.slice(before),[['gateway/discover',undefined]])
 assert(!(await read(c,id)).ok)
 await a.change(true)
 drop()
 assert(!(await read(c,id)).ok)
 console.log('N02 passed: persisted gateway grants, separate accounts, same device alias, no query to unapproved gateway, selective withdrawal')
 const north='北仓 V2 ¥86 7天',south='南仓 V3 ¥91 4天'
 await writeFile(join(root,'north','docs','A17报价.txt'),north)
 await writeFile(join(root,'south','docs','A17报价.txt'),south)
 const compare=()=>compareSources(c,{query:'A17',expected:['work','second']})
 const removeSecond=h.begin('second')(b.client,()=>true,100)
 const both=await compare()
 assert(both.complete)
 assert.deepEqual(both.rows.map(r=>r.text),[north,south])
 assert(both.rows.every(r=>r.modifiedMs>0&&r.folder==='docs'&&r.id.length===64))
 assert.notEqual(both.rows[0].id,both.rows[1].id)
 await writeFile(join(root,'south','docs','A17报价旧.txt'),'旧稿')
 const ambiguous=await compare()
 assert(!ambiguous.complete&&ambiguous.rows[1].status==='ambiguous'&&!ambiguous.rows[1].text)
 removeSecond()
 const missing=await compare()
 assert(!missing.complete&&missing.rows[1].status==='incomplete'&&missing.guidance.includes('不能判定最低价'))
 await rm(join(root,'south','docs','A17报价旧.txt'))
 await writeFile(join(root,'south','docs','A17报价.txt'),'south')
 console.log('N04 passed: two same-name quotes, source and version references, ambiguous match, missing warehouse')
 const stale=h.begin('work')
 const reconnect=h.begin('work')
 reconnect(b.client,()=>true,100)
 assert.throws(()=>stale(a.client,()=>true,100),/stale/)
 disconnect()
 assert.equal((await read(c,id)).status,'stale_resource')
 const current=(await search(c)).items[0]
 assert.equal((await read(c,current.id)).text,'south')
 clock=100
 assert(!(await read(c,current.id)).ok)
 assert.equal((await search(c)).status,'scope_denied')
 let finish,started
 const wait=new Promise(r=>{finish=r}),entered=new Promise(r=>{started=r})
 const delayed={async callTool(...args){
  const value=await a.client.callTool(...args)
  if(args[0].name==='neo_resource_read'){started();await wait}
  return value
 }}
 const revoke=h.begin('work')(delayed,()=>true,200)
 const pending=read(c,(await search(c)).items[0].id)
 await entered
 revoke()
 finish()
 const blocked=await pending
 assert(!blocked.ok&&!blocked.text)
 h.begin('work')(a.client,()=>true,200)
 const slow={async callTool(){await new Promise(r=>setTimeout(r,600));return reply({ok:true,resources:{source:'mac',enabled:true,folderCount:1}})}}
 h.begin('slow')(slow,()=>true,200)
 const partial=await search(c)
 assert(partial.partial&&partial.items.length===1&&partial.devices.some(d=>d.status==='timeout'))
 h.close()
 assert(!(await read(c,partial.items[0].id)).ok)
 assert.throws(()=>h.begin('new'))
 console.log('N03 passed: reconnect, stale attach/disconnect, expiry, in-flight revocation, timed-out sibling, logout')
}finally{
 await Promise.all(clients.map(c=>c.close()))
 await rm(root,{recursive:true,force:true})
}
