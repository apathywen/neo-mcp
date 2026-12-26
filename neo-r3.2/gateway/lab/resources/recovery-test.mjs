import assert from 'node:assert/strict'
import {rechecks} from './recheck.mjs'
import {citationHint} from './guidance.mjs'
let time=0
const book=rechecks(()=>time)
const owner=book.scoped(['account','client','grant'])
const foreign=[['other','client','grant'],['account','other','grant'],['account','client','other']].map(book.scoped)
const proof=owner([{stamp:'a',until:5},{stamp:'b',until:5}],[{id:'old1'},{id:'old2'}],true)
const ticket=proof.issue().id
assert.equal(owner.reason(ticket,'old1'),'old_id')
assert.equal(owner.reason(ticket,'foreign'),'unknown')
function isolate(){
 for(const other of foreign){
  for(const missing of [undefined,'old1']){
   assert.equal(other.reason(ticket,missing),'unknown')
   assert.deepEqual(citationHint('recheck_unavailable',other.reason(ticket,missing)),
    citationHint('recheck_unavailable',other.reason('unknown',missing)))
  }
 }
}
isolate()
time=5
assert.equal(owner.reason(ticket),'expired')
isolate()
time=60005
assert.equal(owner.reason(ticket),'unknown')
time=0
assert(!proof.matches(ticket))
for(const status of ['PRIVATE','scope_denied','stale_resource','quote_mismatch','revoked','format_mismatch','duplicate_source','no_text_layer']){
 const h=citationHint(status,'PRIVATE')
 assert(h.autoRetry===false&&h.allowFallback===false)
 assert(!JSON.stringify(h).includes('PRIVATE'))
}
console.log('Recovery privacy passed: foreign account, client and grant, expiry cleanup, fixed responses, no automatic fallback')
