import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {orderHost} from './order-host.mjs'
const config=JSON.parse(await readFile(new URL('./order-apps.json',import.meta.url)))
const [a,b]=config,clients=[]
let clock=10,calls=0
const host=orderHost(config,{now:()=>clock,timeout:150})
const auth=lookup=>({subject:'private-subject',until:1000,valid:()=>true,lookup})
const north=({orderId})=>{
 calls++
 return {orderId,state:'shipped',private:'never-return',token:'fixture-only'}
}
async function pair(owner){
 const server=new McpServer({name:'orders',version:'1'})
 const client=new Client({name:'sample',version:'1'})
 const control=owner.bind(server)
 const [x,y]=InMemoryTransport.createLinkedPair()
 await server.connect(x);await client.connect(y)
 clients.push(client)
 async function call(name,args){
  const res=await client.callTool({name,arguments:args})
  const value=res.content[0].text
  assert.doesNotMatch(value,/private-subject|never-return|fixture-only|token|raw-error|A-17/)
  if(res.isError&&!value.startsWith('{'))return {ok:false,status:'invalid_input'}
  return JSON.parse(value)
 }
 return {...control,discover:async()=> (await call('neo_order_apps',{})).apps,
  read:(appId,id='A-17')=>call('neo_order_status',{appId,orderId:id})}
}
try{
 const muse=await pair(host),codex=await pair(host),other=await pair(orderHost(config))
 assert.deepEqual(await muse.discover(),[])
 muse.set(a.name,a.permission)
 const [{id,ready}]=await muse.discover()
 assert.equal(ready,false)
 assert.equal((await muse.discover())[0].guidance.next,'sign_in_locally')
 assert.equal((await muse.read(id)).status,'login_required')
 const logout=host.login(a.name,auth(north))
 assert.equal((await muse.discover())[0].guidance.phase,'ready')
 assert.deepEqual(await codex.discover(),[])
 assert.equal((await codex.read(id)).status,'scope_denied')
 other.set(a.name,a.permission)
 assert.equal((await other.read(id)).status,'scope_denied')
 assert.equal(calls,0)
 assert.deepEqual(await muse.read(id),{ok:true,status:'order_state',state:'shipped'})
 assert.equal((await muse.read(id,'https://example.invalid')).ok,false)
 assert.equal(calls,1)
 logout()
 assert.equal((await muse.read(id)).status,'login_required')
 const old=host.login(a.name,auth(north))
 host.login(a.name,auth(north))
 old()
 assert((await muse.read(id)).ok)
 assert.throws(()=>host.login(a.name,{...auth(north),subject:'different'}))
 assert.equal((await muse.read(id)).status,'login_required')
 host.login(a.name,{...auth(north),until:11})
 clock=11
 assert.equal((await muse.read(id)).status,'login_required')
 host.login(a.name,auth(()=>{throw Error('raw-error')}))
 assert.equal((await muse.read(id)).status,'unconfirmed')
 host.login(a.name,auth(()=>({orderId:'B-1',state:'delivered'})))
 assert.equal((await muse.read(id)).status,'unconfirmed')
 host.login(a.name,auth(({orderId})=>({orderId,state:'never-return'})))
 assert.equal((await muse.read(id)).status,'unconfirmed')
 host.login(a.name,auth(()=>null))
 assert.equal((await muse.read(id)).status,'not_found')
 for(const kind of ['logout','revoke','replace']){
  let finish,entered
  const before=new Promise(r=>{entered=r})
  const exit=host.login(a.name,auth(({orderId})=>new Promise(resolve=>{
   finish=()=>resolve({orderId,state:'delivered'})
   entered()
  })))
  const pending=muse.read(id)
  await before
  if(kind==='logout')exit()
  if(kind==='replace')host.login(a.name,auth(north))
  if(kind==='revoke'){muse.set(a.name,false);muse.set(a.name,a.permission)}
  finish()
  const r=await pending
  assert(!r.ok&&!r.state)
 }
 host.login(a.name,auth(()=>new Promise(()=>{})))
 assert.equal((await muse.read(id)).status,'timeout')
 host.login(a.name,auth(north))
 assert((await muse.read(id)).ok)
 console.log('N11 passed: default deny, caller/account isolation, login renewal, order mismatch, expiry, timeout, revocation in flight and redacted results')
 for(const bad of [{url:'https://example.invalid'},{script:'run()'},{action:'order.write'},{permission:'all'},{receipt:'token'},{lookupField:'__proto__'},{stateField:'secret'}]){
  assert.throws(()=>orderHost([{...a,...bad}]))
 }
 assert.throws(()=>orderHost([a,a]))
 assert.throws(()=>muse.set(b.name,'orders.write'))
 host.login(b.name,auth(({reference})=>({reference,fulfillment:'processing',private:'never-return'})))
 assert.equal((await muse.discover()).length,1)
 muse.set(b.name,b.permission)
 const south=(await muse.discover()).find(x=>x.name===b.name)
 assert.deepEqual(await muse.read(south.id),{ok:true,status:'order_state',state:'processing'})
 codex.set(b.name,b.permission)
 muse.close()
 assert.equal((await muse.read(south.id)).status,'scope_denied')
 assert((await codex.read(south.id)).ok)
 assert.throws(()=>muse.set(a.name,a.permission))
 console.log('N12 passed: two configured schemas, unknown action, field, URL and script rejected, independent grants')
}finally{await Promise.all(clients.map(c=>c.close()))}
