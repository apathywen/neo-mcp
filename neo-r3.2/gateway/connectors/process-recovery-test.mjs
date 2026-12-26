// Run independent test hosts sequentially, sharing only a temporary fixture directory.
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomBytes} from 'node:crypto'
import {appendFileSync,readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import assert from 'node:assert/strict'
import {protocol} from './protocol.mjs'

if(!process.env.NEO_RECOVERY_FIXTURE){
 const root=mkdtempSync(join(tmpdir(),'neo-process-'))
 try{
  writeFileSync(join(root,'fixture-key'),randomBytes(32),{mode:0o600})
  const run=(phase,expected=0)=>{
   const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),phase],{
    env:{...process.env,NEO_RECOVERY_FIXTURE:root},encoding:'utf8',timeout:10000
   })
   assert.equal(child.status,expected,child.stderr)
  }
  run('enqueue')
  run('part')
  run('complete')
  run('crash',73)
  run('recover')
  assert.equal(readFileSync(join(root,'actions'),'utf8'),'wechat\ngmail\nwechat\n')
  console.log('Process recovery passed: durable queue across five hosts; no replay after abrupt exit during write')
 }finally{rmSync(root,{recursive:true,force:true})}
}else{
 const root=process.env.NEO_RECOVERY_FIXTURE,phase=process.argv[2]
 const directory=join(root,'jobs'),file=join(root,'job')
 let online=phase!=='enqueue'
 const client={
  discover:()=>['wechat','gmail'].map(id=>({id,online,actions:[{key:'create',input:'text'}]})),
  async invoke(id){
   appendFileSync(join(root,'actions'),id+'\n',{flush:true})
   if(phase==='crash')process.exit(73)
   if(phase==='part')online=false
   return {ok:true,status:'draft_saved',sent:false}
  }
 }
 const host=protocol({directory,queueKey:readFileSync(join(root,'fixture-key'))})
 const api=host.bind({owner:'test',principal:'demo',grantId:'v1',client,valid:()=>true,
  bindings:[['wechat','wechat'],['gmail','gmail']]})
 if(phase==='enqueue'||phase==='crash'){
  const p=api.plan('customer',{reply:'example',email:'example'},'queued')
  assert.equal((await api.execute(p.requestId)).status,'queued')
  writeFileSync(file,p.requestId)
 }
 await api.drain()
 const receipt=api.receipt(readFileSync(file,'utf8'))
 assert.equal(receipt.status,({enqueue:'queued',part:'queued',complete:'drafts_saved',recover:'uncertain'})[phase])
 host.close()
}
