import assert from 'node:assert/strict'
import {linuxAgent} from './linux-agent.mjs'
const calls=[];const a=linuxAgent({adapter:{launch:async v=>(calls.push(['launch',v]),{ok:true,status:'launch_verified'}),openUrl:async v=>(calls.push(['url',v]),{ok:true,status:'browser_requested'}),searchFiles:async v=>(calls.push(['search',v]),{ok:true,status:'searched',data:{items:['A17.txt']}})}})
assert.equal(a.discover().device.platform,'linux')
const id='22222222-2222-4222-8222-222222222222'
const r=await a.invoke({action:'windows.launch',value:'Files',requestId:id})
assert.equal(r.status,'launch_verified')
assert.equal((await a.invoke({action:'windows.launch',value:'Files',requestId:id})).requestId,id)
assert.equal(a.receipt(r.requestId).device,'linux')
assert.equal(calls.length,1)
assert.equal((await a.invoke({action:'windows.open_url',value:'https://example.com'})).status,'browser_requested')
assert.equal((await a.invoke({action:'windows.file_search',value:'A17'})).data.items[0],'A17.txt')
assert.equal((await a.invoke({action:'windows.open_url',value:'file:///secret'})).status,'invalid_url')
assert.equal((await a.invoke({action:'windows.launch',value:'sh; cat ~/.ssh/id_rsa'})).status,'invalid_target')
assert.equal((await a.invoke({action:'linux.exec',value:'whoami'})).status,'invalid_input')
console.log('Linux Agent passed: shared protocol, platform identity, idempotent receipt and command injection rejection')
