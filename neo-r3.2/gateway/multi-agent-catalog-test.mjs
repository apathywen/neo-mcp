import test from 'node:test'
import assert from 'node:assert/strict'
import {discoverMultiAgent,planAgentHandoff} from './multi-agent-catalog.mjs'

test('catalog discovers supported AI clients and app capabilities without credentials',()=>{
  const result=discoverMultiAgent({connected:['muse','codex']})
  assert.equal(result.ok,true)
  assert(result.clients.some(x=>x.id==='codex'&&x.connected))
  assert(result.clients.some(x=>x.id==='claude'&&x.transport==='mcp'))
  assert(result.clients.some(x=>x.id==='ollama'&&x.billing==='free_local'))
  assert(result.clients.some(x=>x.id==='deepseek'&&x.billing==='provider_free_tier'))
  assert(result.apps.some(x=>x.id==='wechat'&&x.platforms.includes('iphone')))
  assert(!JSON.stringify(result).match(/password|secret|cookie|apiKey/i))
})

test('handoff preflight is ready only when both clients and app grants are present',()=>{
  const ready=planAgentHandoff({from:'chatgpt',to:'codex',task:'Check the isolated project receipt',apps:['project','files'],connected:['chatgpt','codex'],grants:{project:true,files:true}})
  assert.equal(ready.status,'ready')
  assert.equal(ready.execute,'neo_invoke_required')
  assert.deepEqual(ready.apps.map(x=>x.id),['project','files'])
  const blocked=planAgentHandoff({from:'chatgpt',to:'codex',task:'Read the approved file',apps:['files'],connected:['chatgpt'],grants:{files:true}})
  assert.equal(blocked.status,'blocked')
  assert.equal(blocked.checks[1].name,'target_connected')
})

test('handoff rejects unknown apps, same-agent calls and oversized tasks',()=>{
  assert.equal(planAgentHandoff({from:'codex',to:'codex',task:'x'}).status,'invalid_agents')
  assert.equal(planAgentHandoff({from:'codex',to:'claude',task:'x',apps:['banking'],connected:['codex','claude']}).status,'invalid_apps')
  assert.equal(planAgentHandoff({from:'codex',to:'claude',task:'x'.repeat(1001),connected:['codex','claude']}).status,'invalid_task')
})

console.log('Multi-agent catalog and app capability preflight passed')
