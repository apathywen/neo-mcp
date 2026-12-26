import assert from 'node:assert/strict'
import {linuxAgent} from './linux-agent.mjs'
const calls=[];const a=linuxAgent({adapter:{launch:async v=>(calls.push(v),{ok:true,status:'launch_verified'}),openUrl:async()=>({ok:true,status:'browser_requested'}),searchFiles:async()=>({ok:true,status:'searched',data:{items:['A17.txt']}})}})
assert.equal(a.discover().device.platform,'linux');const r=await a.invoke({action:'windows.launch',value:'Files'});assert.equal(r.status,'launch_verified');assert.equal(a.receipt(r.requestId).device,'linux');assert.equal(calls.length,1);console.log('Linux Agent passed: shared protocol, platform identity and receipt')
