import assert from 'node:assert/strict'
import {receiver,generate} from './receiver.mjs'
import {createHmac} from 'node:crypto'
const key='isolated-sample'
const prefix='/receiver/'+createHmac('sha256',key).update('neo-ios-wechat-v1').digest('hex')
const r=receiver('localhost:8080',key)
const first={}
r.queue(first)
assert.match(first.answer,/没有发送/)
assert(!r.handle({url:'/receiver/bad/poll'},()=>{}))
const queued={}
let cmd
assert(r.handle({url:prefix+'/poll'},s=>cmd=s))
r.queue(queued)
assert.equal(cmd,'NEO_WECHAT')
assert.match(queued.answer,/取走/)
r.handle({url:prefix+'/done'},()=>{})
assert.match(queued.answer,/未读取/)
let repeat
r.handle({url:prefix+'/poll'},s=>repeat=s)
r.close()
assert.equal(repeat,'IDLE')
assert(!r.handle({url:prefix+'/poll'},()=>{}))
assert.equal(generate('http://localhost').WFWorkflowActions.filter(x=>x.WFWorkflowActionIdentifier.endsWith('openapp')).length,1)
console.log('offline, single delivery, callback, revocation passed')
