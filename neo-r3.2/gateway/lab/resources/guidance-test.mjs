import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {protocol} from '../../connectors/protocol.mjs'
import {registerCustomer} from './customer.mjs'
import {draftHint,orderHint,resourceHint} from './guidance.mjs'

for(const status of ['unknown','__proto__','PRIVATE','timeout','scope_denied','revoked','running','stopped','queued','uncertain','expired']){
 const sample={status,message:'PRIVATE',id:'PRIVATE',results:[{slot:'PRIVATE',status:'PRIVATE'}]}
 for(const h of [draftHint(sample),resourceHint(sample),orderHint(status)]){
  assert.equal(h.autoRetry,false)
  assert(!JSON.stringify(h).includes('PRIVATE'))
 }
}
assert.deepEqual(draftHint({status:'not_found'}),draftHint({status:'scope_denied'}))
assert.equal(draftHint({status:'drafts_saved',ok:true,completedSteps:2,results:[]}).phase,'unknown')
assert.equal(draftHint({status:'uncertain',completedSteps:1}).phase,'unknown')
assert.equal(resourceHint({status:'searched',ok:true,partial:true}).phase,'partial')
assert.equal(resourceHint({status:'revoked'}).phase,'revoked')
assert.equal(resourceHint({status:'stale_resource'}).next,'search_again')
assert.equal(resourceHint({status:'transfer_incomplete'}).next,'verify_source')
assert.equal(resourceHint({status:'resume_unavailable'}).next,'verify_source')
assert.equal(resourceHint({status:'offline'}).next,'check_connection')
for(const status of ['stale_resource','transfer_incomplete','resume_unavailable','offline'])assert.equal(resourceHint({status}).autoRetry,false)
assert.equal(orderHint('login_required').next,'sign_in_locally')
const directory=await mkdtemp(join(tmpdir(),'neo-hints-'))
let now=0,readCount=0,writeCount=0,holdRead,holdWrite
const host=protocol({directory,clock:()=>now}),clients=[]
const page='Chrome · PRIVATE\nSKU: A17\nCNY: 99\nDAYS: 7'
function gate(){
 let start,finish
 const entered=new Promise(r=>{start=r})
 const released=new Promise(r=>{finish=r})
 return {entered,finish,pause:()=>{start();return released}}
}
async function connect(principal){
 const bindings=[['wechat','one'],['gmail','two']]
 const client={
  discover:()=>bindings.map(([,id])=>({id,online:true,actions:[{key:'create',input:'text'}]})),
  async invoke(){
   writeCount++
   if(holdWrite)await holdWrite.pause()
   return {status:'draft_saved',ok:true,sent:false}
  }
 }
 const api=host.bind({principal,owner:'PRIVATE',client,bindings,grantId:'PRIVATE',valid:()=>true})
 const server=new McpServer({name:'lab',version:'1'})
 registerCustomer(server,{api,clock:()=>now,writable:true,valid:()=>true,readPage:async()=>{
  readCount++
  if(holdRead)await holdRead.pause()
  return {ok:true,status:'read',untrustedPageText:page}
 }})
 const c=new Client({name:'fixture',version:'1'})
 const [a,b]=InMemoryTransport.createLinkedPair()
 await server.connect(a);await c.connect(b);clients.push(c)
 return async(op,requestId)=>{
  const r=await c.callTool({name:'neo_customer_'+op,arguments:requestId?{requestId}:{}})
  const raw=r.content[0].text
  assert(!raw.includes('PRIVATE'))
  if(op==='receipt')assert(!/A17|CNY|Subject:/.test(raw))
  return JSON.parse(raw)
 }
}
try{
 const a=await connect('a'),b=await connect('b')
 const {requestId:id}=await a('plan')
 const peek=()=>a('receipt',id)
 assert.equal((await peek()).guidance.phase,'ready')
 assert.equal((await b('receipt',id)).status,'not_found')
 holdRead=gate();holdWrite=gate()
 const pending=a('execute',id)
 await holdRead.entered
 assert.equal((await peek()).status,'checking')
 assert.equal((await peek()).guidance.next,'check_receipt')
 assert.equal(writeCount,0)
 holdRead.finish()
 await holdWrite.entered
 assert.equal((await peek()).status,'running')
 assert.equal((await b('receipt',id)).status,'not_found')
 assert.equal(writeCount,1)
 holdWrite.finish()
 const done=await pending
 assert.equal(done.guidance.phase,'completed')
 assert.deepEqual(await peek(),done)
 assert.equal(readCount,3)
 assert.equal(writeCount,2)
 const next=await a('plan')
 now+=120001
 assert.equal((await a('receipt',next.requestId)).status,'plan_expired')
 assert.equal((await a('execute',next.requestId)).status,'plan_expired')
 assert.equal((await a('receipt',next.requestId)).guidance.phase,'expired')
 now+=120001
 assert.equal((await a('receipt',next.requestId)).status,'not_found')
 assert.equal(writeCount,2)
 console.log('Guidance passed: preflight, live checks, running, completed, bounded expiry, no replays, private fields or cross-caller status')
}finally{
 host.close()
 await Promise.all(clients.map(c=>c.close()))
 await rm(directory,{recursive:true,force:true})
}
