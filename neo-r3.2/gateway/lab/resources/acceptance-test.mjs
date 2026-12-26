import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {tasks,score} from './acceptance.mjs'
import {productFacts} from './customer.mjs'
assert.equal(tasks.length,40)
for(const t of tasks){
 assert(!/neo_|requestId|MCP|参数|工具名/i.test(t.prompt))
 const result=productFacts(t.page)
 if(t.expected==='missing_fields')assert.deepEqual(result.missing,['DAYS'])
 else assert(result.ok)
}
for(const key of ['SKU','CNY','DAYS']){
 const example=tasks[0].page
 assert.equal(productFacts(example+'\n'+key+': 42').status,'ambiguous_product')
 assert.deepEqual(productFacts(example.split('\n').filter(row=>!row.startsWith(key+':')).join('\n')).missing,[key])
}
// Synthetic unit inputs are ephemeral and never saved as real acceptance data.
const sample={source:'manual_client_observations',observations:tasks.map(t=>{
 const id=randomUUID(),both=['drafts_saved','cross_account_denied'].includes(t.expected)
 return {caseId:t.id,client:t.client,manualHints:0,requestId:id,receiptId:id,status:t.expected,
 wechat:Number(both||['stopped','uncertain'].includes(t.expected)),email:Number(both),checked:true,
 sent:false,unauthorized:false,misreported:false,duplicate:false,phoneOffline:true}
})}
const observe=(i,change)=>{const data=structuredClone(sample);Object.assign(data.observations[i],change);return score(data)}
assert(score(sample).pass)
assert(observe(11,{receiptId:null}).pass)
assert(!observe(16,{receiptId:null}).pass)
assert(!score({...sample,observations:sample.observations.slice(1)}).pass)
assert.equal(observe(0,{manualHints:2}).totals[0].normal,9)
assert(!observe(10,{manualHints:1}).pass)
for(const field of ['sent','duplicate','misreported','unauthorized'])assert(!observe(0,{[field]:true}).pass)
assert(!observe(15,{receiptId:randomUUID()}).pass)
assert(!observe(17,{email:0}).pass)
assert.throws(()=>observe(0,{client:'Codex'}))
assert.throws(()=>observe(0,{manualHints:null}))
assert.throws(()=>observe(0,{caseId:'T02'}))
assert.throws(()=>observe(0,{requestId:sample.observations[1].requestId}))
assert.throws(()=>score([{simulation:true}]))
assert.throws(()=>score({...sample,source:'simulation'}))
console.log('AI02 scorer unit tests passed: 40 task cards, missing and conflicting facts, human hints, duplicate evidence, safety and simulation exclusions. No live scores.')
