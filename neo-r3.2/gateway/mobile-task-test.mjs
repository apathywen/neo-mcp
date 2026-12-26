import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {phoneTasks} from './phone-link.mjs'
let on=true,time=100000
const a={id:'A',until:1000000},b={...a},c={...a,id:'B'},tab=randomUUID()
const sessions=new Map([[1,a],[2,b],[3,c]])
const tasks=phoneTasks(sessions,()=>on,()=>time)
const step=(action,id,r=a,key=tab)=>tasks.receive(r,{action,id,tab:key})
const current=()=>tasks.status('A')
assert(!tasks.send('A',undefined,'ChatGPT').ok)
step('start')
assert(step('start',null,b).busy)
const {offer}=current()
assert(!tasks.send('B',offer,'Gmail').ok)
assert(!tasks.send('A',offer,'https://example.org').ok)
assert(tasks.send('A',offer,'Muse').ok)
assert(!tasks.send('A',offer,'Gmail').ok)
const id=current().task.id
assert(!step('seen',id,c))
assert(!step('tap',id,a,randomUUID()))
assert.equal(step('opened',id).task.status,'queued')
assert.equal(step('seen',id).task.status,'seen')
assert.equal(step('tap',id).task.status,'tapped')
assert.equal(step('failed',id).task.status,'failed')
assert(!tasks.send('A',offer,'ChatGPT').ok)
assert(tasks.send('A',current().offer,'GitHub').ok)
assert(!tasks.cancel('A',id).ok)
assert(tasks.cancel('A',current().task.id).ok)
assert.equal(current().task.status,'cancelled')
assert(tasks.send('A',current().offer,'Gmail').ok)
time+=121000
assert.equal(step('tap',current().task.id).task.status,'expired')
time+=19000
assert(!current().offer)
step('pulse')
on=false
assert(!current())
on=true
assert(!current())
step('start')
time+=601000
assert(!current())
console.log('Phone task checks passed: opt-in, target, tab, account, expiry, replay, cancellation and revocation')
let active=true
const events=[]
const shared=phoneTasks(sessions,()=>true,()=>time,(owner,grant)=>active&&owner==='A'&&grant==='muse',(...args)=>events.push(args))
const start=muse=>shared.receive(a,{action:'start',muse,tab})
const agent={grant:'muse',requestId:randomUUID()}
start(false)
assert(!shared.route('A','muse'))
assert(!shared.send('A',shared.status('A').offer,'GitHub',agent).ok)
shared.receive(a,{action:'stop',tab})
start(true)
assert(!shared.route('A','other'))
assert(shared.route('A','muse').ready)
assert(shared.send('A',shared.status('A').offer,'GitHub',agent).ok)
assert.equal(shared.status('A').task.source,'Muse')
assert(!shared.route('A','muse').ready)
active=false
assert.equal(shared.status('A').task.status,'cancelled')
assert.deepEqual(events,[['A','muse',agent.requestId,'cancelled','grant_inactive']])
assert(shared.send('A',shared.status('A').offer,'Gmail').ok)
shared.receive(a,{action:'stop',tab})
assert.equal(events.length,1)
console.log('Muse opt-in, grant isolation, shared queue, revocation and Mac-only receipts passed')
const handset={id:'phone',until:time+900000,receiver:{key:randomUUID()}}
const queue=phoneTasks(new Map([[1,handset]]),()=>true,()=>time,()=>true,(...args)=>events.push(args))
const changeMode=(action,key=handset.receiver.key,from=tab)=>queue.receive(handset,{action,tab:from,receiverKey:key})
const begun=changeMode('start')
assert(queue.send('phone',queue.status('phone').offer,'GitHub').ok)
const pendingCard=queue.status('phone').task
assert(!changeMode('includeMuse',randomUUID()).muse)
assert(!changeMode('includeMuse',handset.receiver.key,randomUUID()))
assert(!queue.status('phone').muse)
const switched=changeMode('includeMuse')
assert.equal(switched.muse,true)
assert.equal(switched.until,begun.until)
assert.deepEqual(switched.task,pendingCard)
assert.equal(queue.route('phone','approved').ready,false)
console.log('Switch preserves pending card, deadline and tab ownership')
changeMode('stop')
const auto=(action,id)=>queue.receive(handset,{action,id,mode:'github-preview-v1',muse:true,tab,receiverKey:handset.receiver.key})
assert(auto('start').autoGitHub)
const nextOffer=queue.status('phone').offer
assert(!queue.send('phone',nextOffer,'Gmail').ok)
assert(queue.send('phone',nextOffer,'GitHub').ok)
const job=queue.status('phone').task.id
assert.equal(auto('loaded',job).task.status,'queued')
assert.equal(auto('tap',job).task.status,'queued')
assert.equal(auto('load',job).task.status,'loading')
assert.equal(auto('opened',job).task.status,'loading')
assert(queue.cancel('phone',job).ok)
assert.equal(auto('loaded',job).task.status,'cancelled')
console.log('Native preview: target restriction, stale results, cancellation and manual status isolation passed')

for(const reason of ['left_foreground','stop_button','mac_withdrawn','receiver_detached','untrusted']){
 auto('start')
 const requestId=randomUUID()
 assert(queue.send('phone',queue.status('phone').offer,'GitHub',{grant:'muse',requestId}).ok)
 auto('load',requestId)
 if(reason==='mac_withdrawn')queue.cancel('phone',requestId)
 else if(reason==='receiver_detached')queue.detach(handset)
 else queue.receive(handset,{action:'stop',tab,reason})
 assert.deepEqual(events.at(-1),['phone','muse',requestId,'cancelled',reason==='untrusted'?'receiver_stopped':reason])
}
