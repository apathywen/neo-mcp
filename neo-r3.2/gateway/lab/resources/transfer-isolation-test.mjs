import assert from 'node:assert/strict'
import {withRelay} from './transfer-fixture.mjs'
import {fileContinuity} from './file-resume.mjs'

// Use the same alias, grant, AI, folder and filename on both virtual Macs.
await withRelay(['shopA','shopB'],async(a,b)=>{
 const both=fn=>Promise.all([a,b].map(fn))
 async function reconnect(n){
  await n.disconnect()
  n.call=await n.session()
 }
 await both(reconnect)
 await both(async n=>{
  const r=await n.call('search',{query:'A17'})
  assert.equal(r.items.length,1)
  n.args={id:r.items[0].id}
 })
 const other=n=>n===a?b:a
 await both(async n=>{
  assert.equal((await n.call('read',other(n).args)).ok,false)
  assert.equal(n.state.reads,0)
 })
 await both(async n=>{
  const r=await n.call('read',n.args)
  assert.equal(r.text,n.text)
  n.ref={token:r.resume.token}
 })
 const resume=n=>n.call('resume',n.ref)
 await both(async n=>{
  n.state.mode='cut'
  assert.equal((await resume(n)).ok,false)
  assert.equal(n.state.cuts,1)
  n.state.mode=''
 })
 await both(reconnect)
 await both(async n=>{
  assert.equal((await n.call('resume',other(n).ref)).status,'resume_unavailable')
  assert.equal(n.state.reads,2)
 })
 await both(async n=>assert.equal((await resume(n)).text,n.text))

 // Pause after A's complete upstream reply, before the host can return it.
 const arrived=Promise.withResolvers(),release=Promise.withResolvers()
 a.state.beforeDelivery=()=>{arrived.resolve();return release.promise}
 const pending=resume(a)
 try{
  await Promise.race([arrived.promise,pending.then(()=>{throw Error('read returned before delivery barrier')})])
  a.revoke()
  assert.equal((await resume(b)).text,b.text)
 }finally{release.resolve()}
 assert.equal((await pending).ok,false)
 assert.equal((await resume(a)).ok,false)
 assert.equal(a.state.reads,4)
 await reconnect(b)
 assert.equal((await resume(b)).text,b.text)
 assert.equal(b.state.reads,5)
})

// One busy account cannot flush a quiet account's only live receipt by
// spreading its reads over many AI connections.
const cache=fileContinuity(()=>100)
const source={device:'north',bindingId:'fixture',active:()=>true,until:10000}
const scope=(account,agent)=>cache.scoped([account,agent,'original'],[source])
const quiet=scope('quiet','demo')
const saved=quiet.issue('north',{},'SAMPLE')
const busy=Array.from({length:16},(_,i)=>scope('busy','agent'+i))
const batch=Array.from({length:650},(_,i)=>busy[i%16].issue('north',{},'SAMPLE'))
assert(quiet.find(saved.token))
assert.equal(batch.filter((r,i)=>busy[i%16].find(r.token)).length,511)
assert(busy[649%16].find(batch[649].token))
console.log('M06d passed: concurrent same names, crossed handles, dual cuts, reconnect, revoke before delivery, account cache fairness')
