import assert from 'node:assert/strict'
import {runDrafts} from './file-draft-fixture.mjs'

await runDrafts(async({plan,call,other,n,contents,load,list,labels,actions,bindings,receiptText,advance,restart})=>{
  assert.equal((await plan('wechat',await load(contents+'\nCNY: 92'))).status,'ambiguous_product')
  const token=await load(contents)
  let last
  for(const target of Object.keys(labels)){
   const count=(await list()).length
   const p=await plan(target,token)
   assert.equal(p.executed,false)
   assert.equal((await list()).length,count)
   last={requestId:p.requestId}
   const results=await Promise.all([call('execute',last),call('execute',last)])
   for(const r of results)assert.equal(r.status,'drafts_saved',JSON.stringify(r))
   const drafts=await list()
   assert.equal(drafts.length,count+1)
   const text=drafts.find(d=>d.target===labels[target]).text
   assert(text.includes('A17')&&text.includes('91')&&text.includes('4')&&!text.includes('INJECT'))
   assert.equal((await call('receipt',last)).completedSteps,1)
   assert.equal((await other('receipt',last)).status,'not_found')
   const raw=await receiptText(p.requestId)
   assert(!raw.includes(token)&&!raw.includes('A17'))
  }
  const prepare=async()=>({requestId:(await plan('wechat',token)).requestId})
  const expired=await prepare()
  advance(120001)
  assert.equal((await call('execute',expired)).status,'plan_expired')
  const blocked=await prepare()
  actions.configure(bindings.get('wechat'),'demo',[])
  const before=n.state.reads
  assert.equal((await plan('wechat',token)).status,'scope_denied')
  assert.equal((await call('execute',blocked)).ok,false)
  assert.equal(n.state.reads,before)
  actions.configure(bindings.get('wechat'),'demo',['create'])
  const cut=await prepare()
  n.state.mode='cut'
  assert.equal((await call('execute',cut)).results[0].status,'source_unavailable')
  n.state.mode=''
  const changed=await prepare()
  const next=await load(contents.replace('91','92'))
  const result=await call('execute',changed)
  assert.equal(result.status,'stopped')
  assert.equal(result.completedSteps,0)
  assert.equal((await call('receipt',changed)).results[0].status,'source_changed')
  const revoked=await plan('douyin',next)
  n.revoke()
  assert.equal((await call('execute',{requestId:revoked.requestId})).status,'stopped')
  const reader=await restart()
  assert.equal((await reader('receipt',last)).status,'drafts_saved')
  assert.equal((await list()).length,3)
 })
 console.log('M07a passed: scoped file to three local drafts, readback, dedup, expiry, cut, changed, revoke, restart')
