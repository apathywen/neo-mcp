import test from 'node:test'
import assert from 'node:assert/strict'
import {createDispatch} from './multi-agent-dispatch.mjs'

test('dispatch sends a bounded task to a connected and granted target AI',async()=>{
  const seen=[]
  const d=createDispatch({now:()=>1700000000000})
  d.register('chatgpt',{handler:async()=>({ok:true,status:'accepted'})})
  d.register('codex',{handler:async envelope=>{seen.push(envelope);return {ok:true,status:'project_checked'}}})
  d.grant('codex','project')
  const r=await d.dispatch({from:'chatgpt',to:'codex',task:'Check the isolated project receipt',apps:['project'],requestId:'handoff-1'})
  assert.equal(r.status,'dispatch_verified')
  assert.equal(r.targetStatus,'project_checked')
  assert.deepEqual(seen[0],{requestId:'handoff-1',from:'chatgpt',to:'codex',task:'Check the isolated project receipt',apps:['project'],issuedAt:1700000000000})
})

test('dispatch blocks missing target connection or app grant',async()=>{
  const d=createDispatch()
  d.register('chatgpt',{handler:async()=>({ok:true})})
  d.register('codex',{handler:async()=>({ok:true}),connected:false})
  d.grant('codex','project')
  assert.equal((await d.dispatch({from:'chatgpt',to:'codex',task:'Check project',apps:['project'],requestId:'offline-1'})).status,'blocked')
  d.setOnline('codex',true)
  assert.equal((await d.dispatch({from:'chatgpt',to:'codex',task:'Read files',apps:['files'],requestId:'grant-1'})).status,'blocked')
})

test('dispatch is idempotent and receipt omits handler payloads',async()=>{
  const d=createDispatch()
  d.register('chatgpt',{handler:async()=>({ok:true})})
  d.register('codex',{handler:async()=>({ok:true,status:'done',password:'never-return',token:'never-return'})})
  d.grant('codex','files')
  const first=await d.dispatch({from:'chatgpt',to:'codex',task:'Read the approved file',apps:['files'],requestId:'same-1'})
  const second=await d.dispatch({from:'chatgpt',to:'codex',task:'Read the approved file',apps:['files'],requestId:'same-1'})
  assert.equal(first.status,'dispatch_verified')
  assert.equal(second.replayed,true)
  assert.equal(d.calls('same-1'),1)
  assert(!JSON.stringify(first).match(/password|token|never-return/i))
})

console.log('Multi-agent dispatch adapter passed')
