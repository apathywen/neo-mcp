import {pairing} from './pairing.mjs'
import {bindings} from './bindings.mjs'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomBytes} from 'node:crypto'
import assert from 'node:assert/strict'
let clock=0
const fail=fn=>assert.throws(fn,/pairing unavailable/)
const p=pairing({account:s=>s[0],now:()=>clock,bind:()=>assert.fail('unexpected binding')})
const first=p.begin('A')
clock=first.expiresAt
fail(()=>p.approve('A-phone',first.code))
const second=p.begin('A')
p.approve('A-phone',second.code)
clock=second.expiresAt
fail(()=>p.claim('A',second.ticket))
const third=p.begin('A')
for(let i=0;i<5;i++)fail(()=>p.approve('A-phone',third.code==='000000'?'000001':'000000'))
fail(()=>p.approve('A-phone',third.code))
for(let n=0;n<5;n++)p.cancel('B',p.begin('B').ticket)
fail(()=>p.begin('B'))
clock+=600000
assert(p.begin('B').ticket)
const dir=mkdtempSync(join(tmpdir(),'neo-m03-'))
const sessions=new Map([['mac','owner'],['phone','owner'],['other','someone']])
const options={file:join(dir,'relay.db'),secret:randomBytes(32),authenticate:s=>sessions.get(s)}
let app
try{
 app=bindings({...options,create:true})
 const pair=app.pair
 const {ticket,code}=pair.begin('mac')
 assert.match(code,/^\d{6}$/)
 fail(()=>pair.begin('mac'))
 fail(()=>pair.approve('other',code))
 fail(()=>pair.claim('other',ticket))
 fail(()=>pair.cancel('other',ticket))
 fail(()=>pair.claim('mac',code))
 assert.equal(pair.claim('mac',ticket).status,'waiting')
 assert.deepEqual(app.list('phone'),[])
 const approved=pair.approve('phone',code)
 assert.deepEqual(Object.keys(approved).sort(),['expiresAt','status'])
 fail(()=>pair.approve('phone',code))
 sessions.delete('mac')
 assert.throws(()=>pair.claim('mac',ticket),/unauthorized/)
 sessions.set('mac','owner')
 const results=await Promise.allSettled([1,2].map(()=>Promise.resolve().then(()=>pair.claim('mac',ticket))))
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
 const result=results.find(r=>r.status==='fulfilled').value
 assert.equal(result.status,'bound')
 const ref={status:'registered',device:{id:result.device.id,revision:1}}
 assert.deepEqual(pair.check('mac',ticket),ref)
 for(const s of ['phone','other'])assert.deepEqual(pair.check(s,ticket),{status:'unconfirmed'})
 assert.deepEqual(pair.check('mac','0'.repeat(64)),{status:'unconfirmed'})
 assert.equal(result.device.id,app.list('phone')[0].id)
 assert.equal(app.list('mac').length,1)
 assert.equal(app.list('other').length,0)
 const cancelled=pair.begin('mac')
 pair.cancel('mac',cancelled.ticket)
 fail(()=>pair.approve('phone',cancelled.code))
 const pending=pair.begin('mac')
 pair.approve('phone',pending.code)
 await app.close()
 app=bindings(options)
 fail(()=>app.pair.claim('mac',pending.ticket))
 assert.deepEqual(app.pair.check('mac',ticket),ref)
 app.rotate('mac',ref.device.id,1)
 assert.deepEqual(app.pair.check('mac',ticket),{status:'unconfirmed'})
 assert.throws(()=>app.revoke('mac',ref.device.id,1),/unavailable/)
 assert.equal(app.list('mac').length,1)
 console.log('M03 passed: owner scope, expiry, attempts, cancellation, revoked session, single claim, restart')
}finally{await app?.close();rmSync(dir,{recursive:true,force:true})}
