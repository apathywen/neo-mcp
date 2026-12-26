// Local developer trial. No credentials, paths, URLs or user content as inputs.
import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {runDrafts} from './file-draft-fixture.mjs'

await runDrafts(async({load,contents,n,plan,call,hooks,list,restart,resource})=>{
 const target=['wechat','douyin','gmail']
 const token=await load(contents)
 const ready=await plan(target,token)
 assert.equal(ready.executed,false)
 assert.equal((await list()).length,0)
 console.log('Synthetic A17 quote · three local drafts planned · no messages sent')
 hooks.after=async input=>{
  if(input.target==='微信')await writeFile(n.file,contents.replace('91','92'))
 }
 const ref={requestId:ready.requestId}
 const result=await call('execute',ref)
 const receipt=await call('receipt',ref)
 assert.deepEqual(receipt,result)
 assert.deepEqual(receipt.outcomes.map(o=>o.status),['draft_saved','source_changed','not_attempted'])
 const drafts=await list()
 assert.equal(drafts.length,1)
 assert.equal(drafts[0].target,'微信')
 assert(drafts[0].text.includes('91'))
 for(const row of receipt.outcomes)console.log(row.target,row.status)
 const item=(await resource('search',{query:'A17'})).items[0]
 const fresh=await resource('read',{id:item.id})
 const recovery=await call('replan',{...ref,token:fresh.resume.token})
 assert.equal(recovery.facts.price,'92')
 assert.deepEqual(recovery.targets,['douyin','gmail'])
 assert.deepEqual(recovery.reviewSaved,['wechat'])
 assert.equal(recovery.executed,false)
 assert.equal((await list()).length,1)
 console.log('Review WeChat at CNY 91. New plan at CNY 92 covers only Douyin and Gmail.')
 // Explicit fixture execution after checking source and targets. Never send.
 const child={requestId:recovery.requestId}
 const saved=await call('execute',child)
 assert.equal(saved.completedSteps,2)
 const reader=await restart()
 assert.deepEqual(await reader('receipt',ref),receipt)
 assert.deepEqual(await reader('receipt',child),saved)
 const history=await reader('history',child)
 assert.deepEqual(history,await reader('history',ref))
 assert.equal(history.partial,false)
 assert.deepEqual(history.reviewSaved,['wechat'])
 assert.equal(history.entries.length,2)
 console.log('Historical receipts linked. Review previously saved drafts:',history.reviewSaved.join(', '))
 const all=await list()
 assert.equal(all.length,3)
 assert.equal(all.filter(d=>d.target==='微信'&&d.text.includes('91')).length,1)
 for(const name of ['抖音','Gmail'])assert(all.find(d=>d.target===name).text.includes('92'))
 console.log('Verified three local drafts and both receipts. The original WeChat draft still needs review.')
})
