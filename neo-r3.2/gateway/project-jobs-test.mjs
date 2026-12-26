import assert from 'node:assert/strict'
import {mkdtemp,writeFile,readFile,mkdir,symlink,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {randomUUID} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import {createRelay} from './relay.mjs'
const root=await mkdtemp(join(tmpdir(),'neo-jobs-'))
const dir=process.env.NEO_TEST_DIR=join(root,'store'),path=join(root,'project')
try{
 await mkdir(path)
 const file='sample.mjs',original='throw Error("never execute source")\n'
 await writeFile(join(path,file),original)
 await symlink(join(path,file),join(path,'linked.js'))
 const start=()=>createRelay(()=>({ai:{enabled:true},rights:{},labels:{}}),null,async()=>({ok:true,path}))
 let gateway=start()
 const manage=async(op,b={})=>gateway.handle('manage',{op,revision:(await gateway.handle('manage',{op:'list'})).revision,...b})
 const c=await manage('create',{name:'test',allow:[]})
 const id=c.clients[0].id,credential=c.issued.mcpServers.neo.env.NEO_GATEWAY_KEY
 const projectId=(await manage('pickProject',{id})).clients[0].project.id
 const mode=mode=>manage('projectMode',{id,projectId,mode})
 const call=input=>gateway.handle('projectJob',{credential,input})
 const task=()=>({requestId:randomUUID(),operation:'syntax',file})
 const get=(t,operation='status')=>call({operation,requestId:t.requestId})
 const poll=async t=>{
  for(let i=0;i<200;i++){
   const r=await get(t)
   if(r.status!=='running')return r
   await wait(25)
  }
  throw Error('timeout')
 }
 const t=task()
 assert.equal((await call(t)).status,'scope_denied')
 await mode('syntax')
 assert.equal((await call({...task(),file:'../bad.js'})).status,'invalid_input')
 assert.equal((await call({...task(),command:'unused'})).status,'invalid_input')
 const linked={...task(),file:'linked.js'}
 await call(linked)
 assert.equal((await poll(linked)).status,'source_unavailable')
 assert.equal((await call(t)).status,'running')
 assert.equal((await call(t)).status,'running')
 assert.equal((await call({...t,file:'other.mjs'})).status,'request_conflict')
 assert.equal((await poll(t)).status,'passed')
 assert.equal((await gateway.handle('project',{credential})).lastCheck.id,t.requestId)
 gateway=start()
 assert.equal((await call(t)).status,'passed')
 const edit={...task(),operation:'preview',line:1,replacement:'const privateMarker = ;'}
 assert.equal((await call(edit)).status,'scope_denied')
 await mode('preview')
 await call(edit)
 assert.equal((await poll(edit)).status,'failed')
 const good={...edit,requestId:randomUUID(),replacement:'const privateMarker = 1'}
 await call(good)
 assert.equal((await poll(good)).status,'passed')
 assert.equal(await readFile(join(path,file),'utf8'),original)
 assert.equal((await gateway.handle('project',{credential})).lastCheck.id,t.requestId)
 const cancel=task()
 await call(cancel)
 await get(cancel,'cancel')
 assert.equal((await poll(cancel)).status,'cancelled')
 const pending=task()
 await call(pending)
 await mode('off')
 assert.equal((await get(pending)).status,'scope_denied')
 await mode('syntax')
 assert.equal((await poll(pending)).status,'revoked')
 const disk=await readFile(join(dir,'project-jobs.json'),'utf8')
 assert.doesNotMatch(disk,/never execute|privateMarker|sample.mjs/)
 assert.equal(JSON.parse(disk).filter(x=>x.requestId===t.requestId).length,1)
 const interrupted=JSON.parse(disk)
 interrupted.find(x=>x.requestId===t.requestId).status='running'
 await writeFile(join(dir,'project-jobs.json'),JSON.stringify(interrupted))
 gateway=start()
 assert.equal((await call(t)).status,'interrupted')
 await writeFile(join(dir,'project-jobs.json'),'{broken')
 gateway=start()
 assert.equal((await call(task())).status,'storage')
 assert.equal((await gateway.handle('project',{credential})).status,'inspected')
 console.log('JS syntax, preview, original integrity, permissions, cancellation, revoke, deduplication, restart, private receipts passed')
}finally{await rm(root,{recursive:true,force:true})}
