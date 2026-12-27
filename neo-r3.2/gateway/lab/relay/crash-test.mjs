import assert from 'node:assert/strict'
import {fork} from 'node:child_process'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

async function worker(mode){
 const {createRelay}=await import('../../relay.mjs')
 const {remoteService}=await import('../../remote.mjs')
 const gateway=createRelay(()=>({ai:{enabled:true},labels:{},rights:{}}),()=>assert.fail('external action'))
 const manage=b=>gateway.handle('manage',b)
 const snapshot=await manage({op:'list'})
 const id=(snapshot.clients[0]||(await manage({op:'create',name:'Lab',remote:true,allow:['draft.create'],revision:0})).clients[0]).id
 const handle=gateway.handle
 gateway.handle=async(...args)=>{
  if(args[0]==='invoke'&&mode==='before')process.kill(process.pid,'SIGKILL')
  const result=await handle(...args)
  if(args[0]==='invoke'&&mode==='after'&&result.status==='draft_saved')process.kill(process.pid,'SIGKILL')
  return result
 }
 const service=remoteService(gateway,{port:0})
 await once(service.server,'listening')
 const origin='http://127.0.0.1:'+service.server.address().port
 process.send({origin,invite:mode==='recover'?null:new URL((await service.invite(id)).url).hash.slice(1)})
 process.on('disconnect',()=>process.exit(0))
}

async function scenario(mode){
 const dir=mkdtempSync(join(tmpdir(),'neo-draft-crash-'))
 const requestId=randomUUID(),credentials={user:'lab',password:randomUUID()}
 const task={requestId,input:{action:'draft.create',target:'微信',value:'SAMPLE_PRIVATE'}}
 let child,origin,cookie=''
 async function start(stage){
  child=fork(new URL(import.meta.url),[stage],{env:{...process.env,NEO_TEST_DIR:dir},timeout:15000})
  const [ready]=await once(child,'message',{signal:AbortSignal.timeout(10000)})
  origin=ready.origin
  return ready
 }
 async function post(op,body){
  const res=await fetch(origin+'/'+op,{method:'POST',headers:{Origin:origin,'X-Routa-Remote':'1',Cookie:cookie},body:JSON.stringify(body),signal:AbortSignal.timeout(5000)})
  if(res.headers.has('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0]
  return res.json()
 }
 try{
  const {invite}=await start(mode)
  assert((await post('register',{...credentials,invite})).ok)
  const exit=once(child,'exit')
  await assert.rejects(post('invoke',task))
  assert.equal((await exit)[1],'SIGKILL')
  const file=join(dir,'task-receipts-v1.json')
  const [reserved]=JSON.parse(readFileSync(file))
  assert.equal(reserved.phase,'pending')
  assert.notEqual(reserved.draftId,requestId)
  await start('recover')
  assert((await post('login',credentials)).ok)
  const watch=()=>post('state',{receiptOnly:true,watch:requestId})
  const {task:receipt}=await watch()
  assert.equal(receipt.phase,mode==='after'?'done':'uncertain')
  if(mode==='after'){
   assert.equal(receipt.event.status,'draft_saved')
   assert.equal(receipt.event.recovered,true)
   assert.equal(receipt.event.target,'微信')
  }else assert.equal(receipt.event,undefined)
  assert.equal((await post('invoke',task)).status,'already_processed')
  assert.deepEqual((await watch()).task,receipt)
  const drafts=JSON.parse(readFileSync(join(dir,'gateway-v2.json'))).drafts||[]
  assert.equal(drafts.length,mode==='after'?1:0)
  if(drafts.length)assert.equal(drafts[0].id,reserved.draftId)
  const ledger=readFileSync(file,'utf8')
  assert(!ledger.includes('SAMPLE_PRIVATE')&&!ledger.includes(reserved.draftId))
 }finally{
  if(child&&child.exitCode===null&&child.signalCode===null){const end=once(child,'exit');child.kill();await end}
  rmSync(dir,{recursive:true,force:true})
 }
}
if(process.send)await worker(process.argv[2])
else{
 for(const mode of ['before','after'])await scenario(mode)
 console.log('M05d passed: process killed before and after draft commit, recovered exact evidence, uncertain without proof, no replay')
}

if(!process.send){
 const dir=process.env.NEO_TEST_DIR=mkdtempSync(join(tmpdir(),'neo-draft-proof-'))
 const {receipts}=await import('../../receipts.mjs')
 const {createRelay}=await import('../../relay.mjs')
 const g=createRelay(()=>({ai:{enabled:true},labels:{},rights:{}}),()=>assert.fail('external action'))
 const owner=(await g.handle('manage',{op:'create',name:'Lab',remote:true,allow:['draft.create'],revision:0})).clients[0].id
 const grant=randomUUID(),other=randomUUID(),visible=()=>true
 let ledger=receipts(dir)
 try{
  const jobs=[]
  for(const mode of ['ok','edited','deleted','owner']){
   const id=randomUUID(),draftId=randomUUID()
   assert.equal(ledger.begin(mode==='owner'?other:owner,id,grant,draftId),undefined)
   const result=await g.handle('invoke',{input:{action:'draft.create',target:'Gmail',value:'SAMPLE_PRIVATE'}},owner,false,undefined,draftId)
   assert.equal(result.status,'draft_saved')
   if(['edited','deleted'].includes(mode)){
    const op=mode==='edited'?'draftEdit':'draftDelete'
    assert((await g.handle('manage',{op,id:owner,draftId,version:1,text:'updated'})).ok)
   }
   jobs.push({id,mode})
  }
  ledger.close()
  ledger=receipts(dir,Date.now,g.draftEvidence)
  for(const {mode,id} of jobs){
   const account=mode==='owner'?other:owner
   assert.equal(ledger.lookup(account,id,visible,'wrong'),undefined)
   const found=ledger.lookup(account,id,visible,grant)
   if(mode==='ok'){
    assert.equal(found.event.source,'AI')
    assert.equal(found.event.status,'draft_saved')
    assert.equal(ledger.lookup(owner,id,()=>false,grant),undefined)
   }else assert.equal(found.phase,'uncertain')
  }
  console.log('AI recovery: grant isolation, revoked visibility, wrong owner, edited and deleted drafts passed')
 }finally{ledger.close();rmSync(dir,{recursive:true,force:true})}
}
