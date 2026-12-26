import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {runDrafts} from './file-draft-fixture.mjs'

await runDrafts(async({plan,call,other,n,contents,load,list,labels,actions,bindings,hooks,receiptText,restart})=>{
 const all=['wechat','douyin','gmail']
 const statuses=r=>r.outcomes.map(x=>x.status)
 const allow=flag=>actions.configure(bindings.get('douyin'),'demo',flag?['create']:[])
 let token=await load(contents)
 const start=async(target=all)=>{
  const p=await plan(target,token)
  assert.equal(p.executed,false)
  assert.deepEqual(p.steps.map(s=>s.slot),all.filter(t=>target.includes(t)))
  return {requestId:p.requestId}
 }
 const reads=n.state.reads
 assert.equal((await plan(['gmail','gmail'],token)).status,'duplicate_target')
 allow(false)
 assert.equal((await plan(all,token)).status,'scope_denied')
 assert.equal(n.state.reads,reads)
 allow(true)
 const blocked=await start()
 allow(false)
 const denied=await call('execute',blocked)
 assert.deepEqual(statuses(denied),['not_attempted','scope_denied','not_attempted'])
 assert.deepEqual(await call('receipt',blocked),denied)
 assert.equal((await list()).length,0)
 allow(true)
 // Every two-target subset and the complete group. Repeat the same request concurrently.
 for(const targets of [['gmail','douyin'],['gmail','wechat'],['douyin','wechat'],[...all].reverse()]){
  const before=(await list()).length
  const ref=await start(targets)
  assert.equal((await list()).length,before)
  const [r,again]=await Promise.all([call('execute',ref),call('execute',ref)])
  assert.deepEqual(r,again)
  assert.equal(r.status,'drafts_saved')
  assert.equal(r.completedSteps,targets.length)
  assert.deepEqual(statuses(r),targets.map(()=>'draft_saved'))
  const drafts=await list()
  assert.equal(drafts.length,before+targets.length)
  for(const t of targets){
   const d=drafts.find(d=>d.target===labels[t])
   assert(d.text.includes('A17')&&d.text.includes('91')&&!d.text.includes('INJECT'))
   assert(d.text.startsWith({gmail:'Subject:',wechat:'您好',douyin:'今天介绍'}[t]))
  }
 }
 assert.equal((await list()).length,9)
 let partial
 for(const reason of ['scope_denied','source_changed','source_unavailable']){
  const ref=await start(),count=(await list()).length
  hooks.after=async input=>{
   assert.equal(input.target,'微信')
   if(reason==='scope_denied')allow(false)
   if(reason==='source_changed')await writeFile(n.file,contents.replace('91','92'))
   if(reason==='source_unavailable')n.state.mode='cut'
  }
  const r=await call('execute',ref)
  hooks.after=null
  n.state.mode=''
  allow(true)
  assert.equal(r.status,'stopped')
  assert.equal(r.completedSteps,1)
  assert.deepEqual(statuses(r),['draft_saved',reason,'not_attempted'])
  assert.deepEqual(await call('execute',ref),r)
  assert.equal((await list()).length,count+1)
  assert.equal((await other('receipt',ref)).status,'not_found')
  const raw=await receiptText(ref.requestId)
  assert(!raw.includes(token)&&!raw.includes('A17'))
  partial=ref
  token=await load(contents)
 }
 // The adapter lost the acknowledgement after the actual write. Do not claim failure or replay.
 hooks.after=async input=>input.target==='抖音'?{ok:false,status:'unconfirmed'}:undefined
 const lost=await start()
 const uncertain=await call('execute',lost)
 assert.equal(uncertain.status,'uncertain')
 assert.deepEqual(statuses(uncertain),['draft_saved','unconfirmed','not_attempted'])
 assert.equal(uncertain.autoRetry,false)
 assert.equal((await list()).length,14)
 const reader=await restart()
 assert.deepEqual(await reader('receipt',lost),uncertain)
 assert.deepEqual(statuses(await reader('receipt',partial)),['draft_saved','source_unavailable','not_attempted'])
 assert.equal((await list()).length,14)
})
console.log('M07b passed: four target groups, preflight, dedup, mid-batch revoke/change/cut, lost acknowledgement, restart')
