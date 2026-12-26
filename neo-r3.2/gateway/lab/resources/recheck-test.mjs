import assert from 'node:assert/strict'
import {rechecks,sourceStamp} from './recheck.mjs'
const identity=['device-a','file-a','revision-a','approval-a']
const bytes=Buffer.from('sample')
assert.throws(()=>sourceStamp([],bytes))
assert.throws(()=>sourceStamp(new Array(4),bytes))
const stamp=sourceStamp(identity,bytes)
assert.notEqual(stamp,sourceStamp(identity,Buffer.from('sample2')))
let time=0
const book=rechecks(()=>time)
const scope=book.scoped(['a','b','g'])
const sources=[{stamp,device:'a',until:1e6},{stamp:'other',device:'b',until:1e6}]
const citations=[{paragraph:1,quote:'sample'},{paragraph:1,quote:'sample2'}]
assert.equal(scope([sources[0],sources[0]],citations,true),null)
const proof=scope(sources,citations,true)
const first=proof.issue()
assert.equal(first.expiresAtMs,300000)
assert(!scope(sources,citations,false).matches(first.id))
assert(!book.scoped(['a','other','g'])(sources,citations,true).matches(first.id))
time=300000
assert(!proof.matches(first.id))
const oldest=proof.issue()
for(let i=0;i<256;i++)proof.issue()
assert(!proof.matches(oldest.id))
const latest=proof.issue()
assert(proof.matches(latest.id))
book.clear()
assert(!proof.matches(latest.id))
console.log('Recheck passed: mode, caller, expiry, duplicate version, bounded retention and shutdown')
