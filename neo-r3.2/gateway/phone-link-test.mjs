import assert from 'node:assert/strict'
import {phoneLink} from './phone-link.mjs'
let now=100000,on=true
const a={id:'A',until:1000000},b={...a},c={...a,id:'B'}
const sessions=new Map([[1,a],[2,b],[3,c]])
const link=phoneLink(sessions,()=>on,()=>now)
const step=(action,id,r=a)=>link.receive(r,{action,id})
const first=step('start').id
assert.equal(step('start').id,first)
assert.equal(step('start',null,b).status,'busy')
assert.equal(step('seen',first,c),undefined)
assert.equal(step('confirm',first).status,'queued')
assert.equal(step('seen',first).status,'seen')
assert.equal(step('confirm',first).status,'confirmed')
assert(!link.send('B',first.slice(0,6)).ok)
now+=17000
assert(!link.status('A').online)
assert(!link.send('A',first.slice(0,6)).ok)
step('pulse')
assert(link.send('A',first.slice(0,6)).ok)
assert(!link.send('A',first.slice(0,6)).ok)
const next=step('confirm',first)
assert.equal(next.status,'queued')
assert.notEqual(next.id,first)
now+=120001
assert.equal(step('seen',next.id),undefined)
const key=step('start').id
on=false
assert(!step('confirm',key))
on=true
assert(!link.status('A'))
step('start')
sessions.delete(1)
assert(!link.status('A'))
step('start',null,b)
link.clear()
assert(!link.status('A'))
console.log('Session isolation, stale ACK, duplicate send, reconnection, expiry, pause and signout passed')
