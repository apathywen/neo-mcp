import {bindings} from './bindings.mjs'
import {mkdtempSync,writeFileSync,rmSync,mkdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomBytes,randomUUID} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import {once} from 'node:events'
import http from 'node:http'
import assert from 'node:assert/strict'
const work=process.env.NEO_TEST_DIR=mkdtempSync(join(tmpdir(),'neo-m05c-'))
const {createRelay}=await import('../../relay.mjs')
const {remoteService}=await import('../../remote.mjs')
const config={file:join(work,'relay.db'),secret:randomBytes(32),authenticate:s=>s}
const owners=['north','south'],services=[],shared=randomUUID()
let relay,port,paused=true
const held=[],late=[]
const release=Promise.withResolvers()
function send(origin,path,headers,body,signal){
 return new Promise((resolve,reject)=>{
  const req=http.request({host:'127.0.0.1',port,method:'POST',path,agent:false,signal,
   headers:{Host:new URL(origin).host,'Content-Type':'application/json',...headers}},res=>{
   const chunks=[]
   res.on('data',c=>chunks.push(c))
   res.on('error',reject)
   res.on('end',()=>resolve(new Response(Buffer.concat(chunks),{status:res.statusCode,headers:res.headers})))
  })
  req.on('error',reject)
  req.setTimeout(18000,()=>req.destroy(Error('timeout')))
  req.end(body)
 })
}
async function until(predicate){
 for(let i=0;i<300;i++){if(predicate())return;await wait(25)}
 throw Error('reconnect timeout')
}
async function start(owner,target){
 const dir=process.env.NEO_TEST_DIR=join(work,owner)
 mkdirSync(dir)
 const device=relay.bind(owner)
 const {origin,key}=device
 writeFileSync(join(dir,'connect.json'),JSON.stringify({origin,key}),{mode:0o600})
 const gateway=createRelay(()=>({ai:{enabled:true},rights:{},labels:{},version:1}),()=>assert.fail('unexpected external action'))
 const created=await gateway.handle('manage',{op:'create',name:owner,remote:true,allow:['draft.create'],revision:0})
 const id=created.clients[0].id
 const transport=async(url,{headers,body,signal})=>{
  const u=new URL(url)
  assert.equal(u.origin,origin)
  if(paused&&u.pathname==='/node/result'&&JSON.parse(body).result?.status==='draft_saved'){
   held.push(owner)
   await release.promise
   const response=await send(origin,u.pathname,headers,body,signal)
   late.push(response.status)
   return response
  }
  return send(origin,u.pathname,headers,body,signal)
 }
 const service=remoteService(gateway,{dir,port:0,nodeTransport:transport})
 services.push(service)
 await once(service.server,'listening')
 let cookie=''
 const post=async(op,data,auth=cookie)=>{
  const res=await send(origin,'/'+op,{Origin:origin,'X-Routa-Remote':'1',Cookie:auth},JSON.stringify(data))
  const set=res.headers.get('set-cookie')
  if(set)cookie=set.split(';')[0]
  return res.json()
 }
 await until(()=>relay.presence(owner)[0].state==='listening')
 const invite=await service.invite(id)
 assert(invite.connect)
 const registration=await post('register',{invite:new URL(invite.url).hash.slice(1),user:owner,password:randomUUID(),remember:true})
 assert(registration.ok&&registration.remembered)
 const submit=(requestId=shared)=>post('invoke',{requestId,input:{action:'draft.create',target,value:'fictional-'+owner}})
 const check=(auth=cookie,watch=shared)=>post('state',{watch,receiptOnly:true},auth)
 const drafts=async()=> (await gateway.handle('manage',{op:'draftList',id})).drafts
 return {owner,target,device,submit,check,drafts,cookie}
}
try{
 relay=bindings({...config,create:true})
 port=await relay.start()
 const nodes=[await start('north','微信'),await start('south','Gmail')]
 const outstanding=Promise.allSettled(nodes.map(n=>n.submit()))
 await until(()=>held.length===2)
 for(const node of nodes)assert.equal((await node.drafts()).length,1)
 await relay.close()
 assert((await outstanding).every(r=>r.status==='rejected'))
 relay=bindings(config)
 port=await relay.start()
 paused=false
 release.resolve()
 await until(()=>late.length===2)
 assert.deepEqual(late,[410,410])
 await until(()=>owners.every(owner=>relay.presence(owner)[0].state==='listening'))
 await Promise.all(nodes.map(async(n,i)=>{
  const result=await n.check()
  assert.equal(result.task.phase,'done')
  assert.equal(result.task.id,shared)
  assert.equal(result.task.event.target,n.target)
  assert.equal(result.task.event.status,'draft_saved')
  assert(!JSON.stringify(result).includes('fictional-'))
  assert.equal((await n.check(nodes[1-i].cookie)).status,'login')
  assert.equal((await n.submit()).status,'already_processed')
  assert.deepEqual((await n.drafts()).map(d=>d.text),['fictional-'+n.owner])
 }))
 const fresh=randomUUID()
 assert.equal((await nodes[0].submit(fresh)).status,'draft_saved')
 assert.equal((await nodes[1].check(nodes[1].cookie,fresh)).task,undefined)
 relay.revoke('north',nodes[0].device.id,1)
 assert.equal((await nodes[1].check()).task.event.target,'Gmail')
 console.log('M05c passed: two local Macs, same ID, two lost responses, relay restart, late replies, isolated receipts, no duplicate drafts and independent revocation')
}finally{
 release.resolve()
 for(const s of services)s.server.close()
 await relay?.close()
 rmSync(work,{recursive:true,force:true})
}
