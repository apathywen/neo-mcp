import {journal} from './pair-recovery.mjs'
import {bindings} from './bindings.mjs'
import {macBridge} from './pair-host.mjs'
import {randomBytes} from 'node:crypto'
import {mkdtempSync,rmSync,readdirSync,readFileSync,statSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
const dir=mkdtempSync(join(tmpdir(),'neo-resume-'))
const random=()=>randomBytes(32).toString('hex')
const mac=random(),phone=random(),other=random()
const config={file:join(dir,'lab.db'),secret:randomBytes(32),authenticate:s=>s===other?'b':[mac,phone].includes(s)?'a':null}
let registry
try{
 registry=bindings({...config,create:true})
 const {ticket,code}=registry.pair.begin(mac)
 const run=spawnSync(process.execPath,['--input-type=module','-e',`
  import {journal} from '${new URL('./pair-recovery.mjs',import.meta.url).href}'
  import {readFileSync} from 'node:fs'
  const {dir,mac,ticket}=JSON.parse(readFileSync(0,'utf8'))
  journal(dir,mac).save(ticket)
  process.kill(process.pid,'SIGKILL')
 `],{input:JSON.stringify({dir,mac,ticket}),timeout:10000})
 assert.equal(run.signal,'SIGKILL')
 const store=journal(dir,mac),ref=store.load()
 const file=join(dir,readdirSync(dir).find(s=>s.startsWith('pending-')))
 assert.equal(statSync(file).mode&0o077,0)
 assert.equal(readFileSync(file,'utf8'),ref)
 assert.notEqual(ref,ticket)
 assert.equal(journal(dir,phone).load(),null)
 assert.throws(()=>registry.pair.claim(mac,ref))
 assert.equal(registry.pair.inspect(mac,ref).status,'pending')
 registry.pair.approve(phone,code)
 const {device}=registry.pair.claim(mac,ticket)
 await registry.close()
 registry=bindings(config)
 for(const s of [phone,other])assert.deepEqual(registry.pair.inspect(s,ref),{status:'unconfirmed'})
 const calls=[]
 const bridge=macBridge(async(op,input)=>{
  calls.push(op)
  assert.equal(op,'inspect')
  return {http:200,...registry.pair.inspect(mac,input.reference)}
 },()=>assert.fail(),store)
 assert.deepEqual(await bridge('restore'),{status:'recovered',id:device.id})
 assert.equal((await bridge('begin')).status,'recovered')
 assert.deepEqual(calls,['inspect','inspect'])
 const verify=macBridge(async(op,body)=>{
  if(op==='list')return {http:200,devices:registry.list(mac)}
  assert.equal(op,'verify')
  registry.revoke(mac,device.id,device.revision)
  assert.throws(()=>registry.verify(mac,body.id,body.revision,body.key),/unavailable/)
  return {http:409}
 },()=>assert.fail(),store,()=>device)
 assert.deepEqual(await verify('verify'),{status:'changed'})
 assert.equal((await bridge('restore')).status,'unconfirmed')
 writeFileSync(file,'bad')
 assert.equal((await bridge('restore')).status,'unreadable')
 assert.equal((await bridge('forget')).status,'forgotten')
 assert.equal(store.load(),null)
 console.log('Recovery passed: abrupt client exit, relay restart, isolated read-only reference, revoked and damaged records')
}finally{await registry?.close();rmSync(dir,{recursive:true,force:true})}
