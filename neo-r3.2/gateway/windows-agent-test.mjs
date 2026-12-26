import assert from 'node:assert/strict'
import {windowsAgent} from './windows-agent.mjs'
let calls=[]
const agent=windowsAgent({deviceId:'win-lab',adapter:{
 async launch(v){calls.push(['launch',v]);return {ok:true,status:'launch_verified'}},
 async openUrl(v){calls.push(['url',v]);return {ok:true,status:'browser_requested'}},
 async searchFiles(v){calls.push(['search',v]);return {ok:true,status:'searched',data:{items:['quote.txt']}}}
}})
assert.equal(agent.discover().device.platform,'windows')
const id='11111111-1111-4111-8111-111111111111'
assert.equal((await agent.invoke({action:'windows.launch',value:'Calculator',requestId:id})).status,'launch_verified')
assert.equal((await agent.invoke({action:'windows.launch',value:'Calculator',requestId:id})).ms>=0,true)
assert.equal(calls.length,1)
assert.equal((await agent.invoke({action:'windows.open_url',value:'https://github.com'})).status,'browser_requested')
assert.equal((await agent.invoke({action:'windows.file_search',value:'A17'})).data.items[0],'quote.txt')
assert.equal((await agent.invoke({action:'windows.open_url',value:'file:///secret'})).status,'invalid_url')
assert.equal((await agent.invoke({action:'windows.launch',value:'powershell & del *'})).status,'invalid_target')
assert.equal(agent.receipt(id).device,'win-lab')
console.log('Windows Agent passed: discovery, allowlist, idempotent receipt, URL and command injection rejection')
