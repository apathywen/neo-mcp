import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {dirname,join} from 'node:path'
import {runDrafts} from './file-draft-fixture.mjs'

await runDrafts(async({call,n,hooks,contents,load,resource,plan,list,actions,bindings,advance,receiptText})=>{
 const all=['wechat','douyin','gmail']
 const ref=({requestId})=>({requestId})
 const save=p=>call('execute',ref(p))
 const again=(p,token)=>call('replan',{...ref(p),token})
 const updated=contents.replace('91','92')
 const token=await load(contents)
 const first=await plan(all,token)
 hooks.after=async()=>{await writeFile(n.file,updated)}
 const stopped=await save(first)
 hooks.after=null
 assert.equal(stopped.completedSteps,1)
 assert.equal((await again(first,token)).status,'source_changed')
 const alt=join(dirname(n.file),'A17-other.txt')
 await writeFile(alt,updated)
 const item=(await resource('search',{query:'A17-other'})).items[0]
 const other=(await resource('read',{id:item.id})).resume.token
 assert.equal((await again(first,other)).status,'source_mismatch')
 assert.equal((await again(first,await load(updated.replace('A17','B18')))).status,'source_mismatch')
 const next=await load(updated)
 actions.configure(bindings.get('douyin'),'demo',[])
 const before=n.state.reads
 assert.equal((await again(first,next)).status,'scope_denied')
 assert.equal(n.state.reads,before)
 actions.configure(bindings.get('douyin'),'demo',['create'])
 const attempts=await Promise.all([again(first,next),again(first,next)])
 assert.equal(attempts.filter(r=>r.ok).length,1)
 const second=attempts.find(r=>r.ok)
 assert.deepEqual(second.targets,['douyin','gmail'])
 assert.deepEqual(second.reviewSaved,['wechat'])
 assert.equal(second.sourceChanged,true)
 assert.equal(second.facts.price,'92')
 assert.equal(second.executed,false)
 assert.equal((await again(first,next)).status,'already_planned')
 assert.equal((await list()).length,1)
 hooks.after=async()=>{await writeFile(n.file,contents.replace('91','93'))}
 const [a,b]=await Promise.all([save(second),save(second)])
 hooks.after=null
 assert.deepEqual(a,b)
 assert.equal(a.completedSteps,1)
 assert.equal((await again(first,next)).status,'replan_unavailable')
 const latest=await load(contents.replace('91','93'))
 const third=await again(second,latest)
 assert.deepEqual(third.reviewSaved,['wechat','douyin'])
 assert.deepEqual(third.targets,['gmail'])
 assert.equal((await save(third)).status,'drafts_saved')
 assert.equal((await again(third,latest)).status,'replan_unavailable')
 const drafts=await list()
 assert.equal(drafts.length,3)
 for(const [target,price] of [['微信','91'],['抖音','92'],['Gmail','93']]){
  assert(drafts.find(x=>x.target===target).text.includes(price))
 }
 assert.deepEqual(await call('receipt',ref(first)),stopped)
 const raw=await receiptText(second.requestId)
 assert(!raw.includes('A17')&&!raw.includes(next))
 // A write with a lost acknowledgement or a concurrent revoke is never replayable.
 for(const status of ['unconfirmed','revoked_during_execution']){
  const p=await plan(all,latest)
  hooks.after=async()=>({ok:false,status})
  await save(p)
  hooks.after=null
  assert.equal((await again(p,latest)).status,'replan_unavailable')
 }
 const p=await plan(all,latest)
 n.state.mode='cut'
 assert.equal((await save(p)).status,'stopped')
 n.state.mode=''
 const child=await again(p,latest)
 assert.deepEqual(child.targets,all)
 advance(120001)
 assert.equal((await save(child)).status,'plan_expired')
 const fresh=await again(p,latest)
 assert(fresh.ok&&fresh.requestId!==child.requestId)
 advance(180000)
 assert.equal((await again(p,latest)).status,'replan_unavailable')
 assert.equal((await list()).length,5)
})
console.log('M07c passed: same source and SKU, two price changes, saved draft preservation, dedup, expiry, scope and uncertain writes')
