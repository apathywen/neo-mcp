import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {draftInbox} from './draft-inbox.mjs'
let now=100000,valid=true
const events=[],r={id:'a',until:2000000},other={...r}
const inbox=draftInbox(new Map([[1,r],[2,other]]),()=>true,(_,g)=>valid&&g==='m',(...event)=>events.push(event),()=>now)
const tab=randomUUID(),id=randomUUID()
const send=()=>inbox.send('a','m',id,'私有文本')
const poll=(action,card=id)=>inbox.poll(r,{action,id:card,tab})
assert(!send().ok)
assert(poll('start').ok)
assert(!inbox.send('a','m',id,' '.repeat(10)).ok)
assert(!inbox.send('a','m',id,'a'.repeat(1501)).ok)
assert(!inbox.send('a','other',id,'test').ok)
assert(send().ok)
assert(!send().ok)
assert(!inbox.poll(other,{action:'pulse',tab}).ok)
assert(!inbox.poll(r,{action:'pulse',tab:randomUUID()}).ok)
assert.equal(poll('received',randomUUID()).card.draft,'私有文本')
assert.equal(events.length,0)
poll('received');poll('received');poll('dismiss')
assert.equal(events.length,1)
assert.equal(events[0][3],'draft_received')
assert(send().ok)
valid=false
assert(!poll('pulse').card)
valid=true
assert(send().ok)
now+=11000
assert(!poll('pulse').ok)
assert.equal(events.at(-1)[3],'draft_expired')
poll('start');send();poll('stop')
assert.equal(events.at(-1)[3],'draft_cancelled')
assert(!JSON.stringify(events).includes('私有文本'))
console.log('Draft inbox isolation, invalid input, revoke, timeout, stop and ACK passed')
