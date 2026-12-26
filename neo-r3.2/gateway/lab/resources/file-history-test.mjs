import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {runDrafts} from './file-draft-fixture.mjs'

await runDrafts(async({plan,load,n,contents,call,hooks,list,advance,restart,reader,other,receiptText})=>{
 const ref=p=>({requestId:p.requestId})
 const history=(client,p)=>client('history',ref(p))
 const all=['wechat','douyin','gmail']
 const quote=price=>contents.replace('91',String(price))
 const first=await plan(all,await load(contents))
 assert.equal((await history(call,first)).status,'not_found')
 const rows=[first]
 for(const price of [92,93]){
  const parent=rows.at(-1)
  hooks.after=async()=>{await writeFile(n.file,quote(price))}
  const r=await call('execute',ref(parent))
  assert.equal(r.completedSteps,1)
  advance(1000)
  const next=await call('replan',{...ref(parent),token:await load(quote(price))})
  assert.equal(next.executed,false)
  rows.push(next)
 }
 hooks.after=null
 const last=rows.at(-1)
 assert.equal((await call('execute',ref(last))).status,'drafts_saved')
 const reads=n.state.reads
 const expected=await history(call,first)
 assert.equal(expected.status,'historical')
 assert.equal(expected.partial,false)
 assert.deepEqual(expected.reviewSaved,['wechat','douyin'])
 assert.deepEqual(expected.entries.map(r=>r.requestId),rows.map(r=>r.requestId))
 assert.deepEqual(expected.entries.map(r=>r.sourceChanged),[false,true,true])
 assert.deepEqual(expected.entries.flatMap(r=>r.outcomes.filter(o=>o.status==='draft_saved').map(o=>o.target)),all)
 for(const p of rows){
  assert.deepEqual(await history(call,p),expected)
  assert.equal((await history(other,p)).status,'not_found')
  const raw=await receiptText(p.requestId)
  assert(!raw.includes('A17')&&!raw.includes('INJECT')&&!raw.includes('token'))
 }
 const outside=await reader('other-account','original')
 assert.equal((await history(outside,first)).status,'not_found')
 const changed=await reader(undefined,'new-grant')
 assert.equal((await history(changed,last)).status,'not_found')
 const fresh=await restart()
 for(const p of rows)assert.deepEqual(await history(fresh,p),expected)
 assert(!JSON.stringify(expected).includes('A17'))
 advance(86400000-2000)
 assert.equal((await history(fresh,first)).status,'not_found')
 const partial=await history(fresh,last)
 assert.equal(partial.partial,true)
 assert.equal(partial.entries.length,2)
 assert(!JSON.stringify(partial).includes(first.requestId))
 advance(2000)
 assert.equal((await history(fresh,last)).status,'not_found')
 assert.equal(n.state.reads,reads)
 assert.equal((await list()).length,3)
})
console.log('M07d passed: three receipt lookups, restart, old prices, scope boundaries, partial expiry, no reread or replay')
