import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {mkdtempSync,readFileSync,rmSync,cpSync,writeFileSync} from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {protocol} from './protocol.mjs'
import {registerRecipes} from './protocol-mcp.mjs'
const dir=process.env.NEO_TEST_DIR=mkdtempSync(join(tmpdir(),'neo-queue-'))
const directory=join(dir,'jobs'),templates=join(dir,'templates')
cpSync(new URL('./recipes/',import.meta.url),templates,{recursive:true})
let clock=Date.now(),host,api,online=false,valid=true,hook
const queueKey=randomBytes(32)
const values={reply:'草稿正文不出现在回执里',email:'样例邮件'}
const bindings=new Map([['wechat','id-w'],['gmail','id-g']])
const row=id=>JSON.parse(readFileSync(join(directory,id+'.json'),'utf8'))
const server=new McpServer({name:'queue-fixture',version:'1.0.0'})
const mcp=new Client({name:'local-test',version:'1.0.0'})
try{
 const {createRelay}=await import('../relay.mjs')
 const gateway=createRelay(()=>({ai:{enabled:true},rights:{},labels:{}}),()=>{throw Error('Unexpected external action')})
 const manage=async fields=>gateway.handle('manage',{revision:(await gateway.handle('manage',{op:'list'})).revision,...fields})
 const account=(await manage({op:'create',remote:true,name:'Queue Test',allow:['draft.create']})).clients[0]
 const count=async()=>(await manage({op:'draftList',id:account.id})).drafts.length
 const client={
  discover:()=>[...bindings.values()].map(id=>({id,online,actions:[{key:'create',input:'text'}]})),
  async invoke(id,action,value){
   assert.equal(action,'create')
   assert(online&&valid)
   const r=await gateway.handle('invoke',{input:{action:'draft.create',target:id==='id-w'?'微信':'Gmail',value}},account.id)
   if(hook)await hook()
   return r
  }
 }
 const options={owner:account.id,principal:'test',client,bindings,grantId:'grant-v1',valid:()=>valid}
 const restart=()=>{
  host?.close()
  host=protocol({directory,templates,queueKey,clock:()=>clock})
  api=host.bind(options)
 }
 restart()
 registerRecipes(server,api,{writable:true})
 const [a,b]=InMemoryTransport.createLinkedPair()
 await server.connect(a);await mcp.connect(b)
 const call=async(op,args={})=>{
  const result=await mcp.callTool({name:'neo_recipe_'+op,arguments:args})
  assert(!result.isError,result.content[0].text)
  return JSON.parse(result.content[0].text)
 }
 const enqueue=async()=>{
  const p=api.plan('customer',values,'queued')
  assert(p.ok)
  assert.equal((await api.execute(p.requestId)).status,'queued')
  return p.requestId
 }
 assert.equal(api.plan('customer',values).status,'offline')
 assert.equal((await call('discover')).templates[0].available,false)
 assert(!api.plan('customer',{reply:'incomplete'},'queued').ok)
 const args={template:'customer',values,delivery:'queued'}
 const plan=await call('plan',args)
 const {requestId}=plan
 assert.equal(plan.device,'mac')
 assert.equal(plan.requiresPhone,false)
 assert.equal(plan.queueTtlSeconds,600)
 assert.equal((await call('execute',{requestId})).status,'queued')
 clock+=3500
 const view=await call('receipt',{requestId})
 assert.equal(view.status,'queued')
 assert.equal(view.remainingSeconds,597)
 assert.equal(view.phase,'queued')
 assert.equal((await call('cancel',{requestId})).status,'cancelled')
 assert(!row(requestId).payload)
 const id=await enqueue()
 assert(row(id).payload&&!JSON.stringify(row(id)).includes(values.reply))
 assert(!JSON.stringify(api.receipt(id)).includes('payload'))
 const other=host.bind({...options,owner:'elsewhere'})
 assert.equal(other.cancel(id).status,'not_found')
 assert.deepEqual(await other.drain(),[])
 await api.drain()
 assert.equal(await count(),0)
 restart()
 online=true
 hook=()=>{online=false}
 await Promise.all([api.drain(),api.drain()])
 assert.equal(await count(),1)
 assert.equal(api.receipt(id).status,'queued')
 assert.equal(api.receipt(id).completedSteps,1)
 restart()
 hook=null
 const stop=api.startWorker(100)
 online=true
 for(let i=0;i<30&&api.receipt(id).status==='queued';i++)await wait(50)
 stop()
 assert.equal(api.receipt(id).status,'drafts_saved')
 assert.equal(api.receipt(id).phase,'completed')
 assert.equal(await count(),2)
 assert(!row(id).payload)
 restart()
 await api.execute(id);await api.drain()
 assert.equal(await count(),2)
 const expired=await enqueue()
 clock+=600001;await api.drain()
 assert.equal(api.receipt(expired).status,'expired')
 assert(!row(expired).payload)
 assert.match(api.receipt(expired).message,/期限已到/)
 const revoked=await enqueue()
 valid=false;await api.drain();valid=true
 assert.equal(api.receipt(revoked).status,'stopped')
 const replaced=await enqueue()
 await host.bind({...options,grantId:'grant-v2'}).drain()
 assert.equal(row(replaced).status,'stopped')
 assert.equal(api.receipt(replaced).status,'not_found')
 restart()
 const changed=await enqueue()
 const file=join(templates,'customer.json')
 const data=JSON.parse(readFileSync(file,'utf8'))
 data.name='新模板'
 writeFileSync(file,JSON.stringify(data));host.reload();await api.drain()
 assert.equal(api.receipt(changed).status,'stopped')
 const inFlight=await enqueue()
 hook=()=>assert.equal(api.cancel(inFlight).status,'stopping')
 await api.drain();hook=null
 assert.equal(api.receipt(inFlight).status,'cancelled')
 assert.equal(await count(),3)
 const crash=await enqueue()
 hook=()=>{throw Error('No confirmation after write')}
 await api.drain();hook=null;restart()
 assert.equal(api.receipt(crash).status,'uncertain')
 await api.drain()
 assert.equal(await count(),4)
 console.log('Queue passed: MCP opt-in, encrypted storage, cancel, expiry, revoke, restart between steps, automatic resume and uncertain result isolation')
}finally{
 await mcp.close();await server.close();host?.close()
 rmSync(dir,{recursive:true,force:true})
}
