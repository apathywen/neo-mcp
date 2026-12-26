import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {randomBytes} from 'node:crypto'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {protocol} from '../../connectors/protocol.mjs'
import {registry,draftAdapter} from '../../connectors/registry.mjs'
import {registerCustomer} from './customer.mjs'

const root=process.env.NEO_TEST_DIR=await mkdtemp(join(tmpdir(),'neo-shared-'))
const {createRelay}=await import('../../relay.mjs')
const sessions=[]
const directory=join(root,'jobs')
let host=protocol({directory}),reads=0,source='Chrome · Fixture\nSKU: A55\nCNY: 86\nDAYS: 7'
const mac=createRelay(()=>({ai:{enabled:true},online:false,rights:{web:true},labels:{},version:1}),async({text})=>{
 assert.equal(text,'读取当前网页')
 reads++
 return {history:[{text,from:'Mac',time:Date.now(),answer:source}]}
})
const manage=async fields=>mac.handle('manage',{...fields,revision:(await mac.handle('manage',{op:'list'})).revision})
const gates=new Map()
const writes=[]
async function connect(owner,principal,grantId,{writable=true}={}){
 const state={enabled:true,page:true}
 const valid=()=>state.enabled
 const invoke=async input=>{
  const r=await mac.handle('invoke',{input},owner)
  if(r.status==='draft_saved')writes.push([principal,input.target])
  if(input.target==='微信')await gates.get(principal)?.(state)
  return r
 }
 const book=registry(new Map([['wechat',draftAdapter('微信',invoke)],['gmail',draftAdapter('Gmail',invoke)]]))
 const bindings=new Map()
 for(const type of ['wechat','gmail']){
  const {id}=book.add({type,name:type})
  if(writable)book.configure(id,principal,['create'])
  bindings.set(type,id)
 }
 const api=host.bind({owner,principal,grantId,valid,bindings,client:book.bind(principal)})
 const server=new McpServer({name:'lab',version:'1'})
 const readPage=async()=>{
  if(!state.page)return {ok:false,status:'scope_denied'}
  const r=await mac.handle('invoke',{input:{action:'mac.read',target:'Chrome'}},owner)
  if(state.afterRead)await state.afterRead()
  return state.page?r:{ok:false,status:'scope_denied'}
 }
 registerCustomer(server,{api,valid,writable,readPage})
 const client=new Client({name:'test',version:'1'})
 const [a,b]=InMemoryTransport.createLinkedPair()
 await server.connect(a);await client.connect(b)
 sessions.push(client)
 const call=async(op,id)=>{
  const r=await client.callTool({name:'neo_customer_'+op,arguments:id?{requestId:id}:{}})
  const body=r.content[0].text
  assert(!body.includes('PRIVATE')&&!body.includes('scope":'))
  return JSON.parse(body)
 }
 return {api,client,state,plan:()=>call('plan'),run:id=>call('execute',id),get:id=>call('receipt',id)}
}
try{
 const owner=(await manage({op:'create',remote:true,name:'Shared',allow:['draft.create','mac.read']})).clients[0].id
 const drafts=async()=> (await manage({op:'draftList',id:owner})).drafts
 const a=await connect(owner,'alpha','PRIVATE-A')
 const b=await connect(owner,'beta','PRIVATE-B')
 const [p,q]=await Promise.all([a.plan(),b.plan()])
 assert(p.ok&&q.ok)
 assert.equal((await b.run(p.requestId)).status,'not_found')
 const done=await Promise.all([a.run(p.requestId),a.run(p.requestId),b.run(q.requestId)])
 assert(done.every(x=>x.completedSteps===2&&x.status==='drafts_saved'))
 assert.equal((await drafts()).length,4)
 assert.equal((await a.get(q.requestId)).status,'not_found')
 const plan=await a.plan()
 a.api.release()
 const count=reads
 assert.equal((await a.run(plan.requestId)).status,'scope_denied')
 assert.equal((await a.get(p.requestId)).status,'scope_denied')
 assert.equal(reads,count)
 assert.equal((await b.get(q.requestId)).completedSteps,2)
 const restored=await connect(owner,'alpha','PRIVATE-A')
 assert.equal((await restored.get(p.requestId)).completedSteps,2)
 assert.equal((await restored.run(plan.requestId)).status,'not_found')
 const unfinished=await restored.plan()
 const rotated=await connect(owner,'alpha','PRIVATE-A2')
 restored.api.release()
 assert.equal((await restored.run(unfinished.requestId)).status,'scope_denied')
 assert.equal((await rotated.run(unfinished.requestId)).status,'not_found')
 assert.equal((await rotated.get(p.requestId)).status,'not_found')
 assert.equal((await rotated.run(p.requestId)).status,'not_found')
 const legacy=await connect(owner,'alpha',undefined,{writable:false})
 assert.equal((await legacy.get(p.requestId)).status,'not_found')
 assert.deepEqual((await legacy.client.listTools()).tools.map(t=>t.name),['neo_customer_receipt'])
 assert.equal((await drafts()).length,4)
 assert(!String(await readFile(join(directory,p.requestId+'.json'))).includes('PRIVATE'))
 console.log('AI03 passed: concurrent callers on one fixture Mac, separate grants, logout, reconnect, replaced authorization and legacy isolation')
 const original=source
 source=''
 assert.equal((await rotated.plan()).status,'page_unavailable')
 source=original
 const stale=await rotated.plan()
 rotated.state.afterRead=()=>{rotated.state.page=false}
 assert.equal((await rotated.run(stale.requestId)).status,'page_unavailable')
 rotated.state.page=true;rotated.state.afterRead=null
 const beforeRetry=reads
 assert.equal((await rotated.run(stale.requestId)).status,'page_unavailable')
 assert.equal((await rotated.get(stale.requestId)).guidance.next,'check_page')
 assert.equal(reads,beforeRetry)
 const pending=await rotated.plan()
 const other=await b.plan()
 gates.set('alpha',s=>{s.page=false})
 const [partial,complete]=await Promise.all([rotated.run(pending.requestId),b.run(other.requestId)])
 assert.equal(partial.status,'stopped')
 assert.equal(partial.guidance.phase,'partial')
 assert.equal(complete.guidance.phase,'completed')
 assert.equal(partial.guidance.autoRetry,false)
 assert.equal(partial.completedSteps,1)
 assert.equal(partial.results[1].status,'page_unavailable')
 assert.equal(complete.completedSteps,2)
 gates.clear()
 assert.equal((await drafts()).length,7)
 assert.deepEqual(writes.filter(([p])=>p==='alpha').map(([,t])=>t),['微信','Gmail','微信'])
 host.close()
 host=protocol({directory})
 const reader=await connect(owner,'alpha','PRIVATE-A2',{writable:false})
 assert.equal((await reader.get(pending.requestId)).completedSteps,1)
 assert.equal((await reader.get(p.requestId)).status,'not_found')
 const writer=await connect(owner,'alpha','PRIVATE-A2')
 assert.equal((await writer.run(pending.requestId)).status,'stopped')
 assert.equal((await drafts()).length,7)
 const pre=await writer.plan()
 writer.state.afterRead=()=>writer.api.release()
 assert.equal((await writer.run(pre.requestId)).status,'scope_denied')
 assert.equal((await drafts()).length,7)
 console.log('AI04 passed: missing page, lost read access during refresh and between saves, concurrent sibling completion, restart and no automatic retry')
 host.close()
 host=protocol({directory,queueKey:randomBytes(32)})
 const queue=await connect(owner,'queue','PRIVATE-Q')
 const job=queue.api.plan('customer',{reply:'模拟',email:'sample'},'queued')
 assert.equal((await queue.api.execute(job.requestId)).status,'queued')
 const next=await connect(owner,'queue','PRIVATE-Q2')
 assert.equal(queue.api.current(),false)
 assert.throws(()=>queue.api.startWorker())
 assert.equal(queue.api.receipt(job.requestId).status,'not_found')
 assert.equal(next.api.cancel(job.requestId).status,'not_found')
 assert.deepEqual(await next.api.drain(),[])
 assert.equal(next.api.receipt(job.requestId).status,'not_found')
 assert.equal(JSON.parse(await readFile(join(directory,job.requestId+'.json'))).status,'stopped')
 assert.equal((await drafts()).length,7)
 console.log('Queue rotation passed: no disclosure, cancellation or replay by the replacement grant')
}finally{
 host.close()
 await Promise.all(sessions.map(c=>c.close()))
 await rm(root,{recursive:true,force:true})
}
