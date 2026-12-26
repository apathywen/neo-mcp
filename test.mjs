import {test} from 'node:test'
import assert from 'node:assert/strict'
import {connect} from './demo.mjs'
import {compareSources} from './src/evidence.mjs'
const call=async(c,name,args)=>JSON.parse((await c.callTool({name,arguments:args})).content[0].text)
test('stdio exposes two read-only tools and preserves both sources',async t=>{
  const c=await connect()
  t.after(()=>c.close())
  const {tools}=await c.listTools()
  assert.deepEqual(tools.map(r=>r.name).sort(),['neo_resource_read','neo_resource_search'])
  assert(tools.every(r=>r.annotations.readOnlyHint))
  const {items}=await call(c,'neo_resource_search',{query:'quote'})
  assert.equal(items.length,2)
  assert(items.every(r=>r.duplicateName))
  const result=await compareSources(c,{query:'quote',expected:['studio','office']})
  assert(result.complete)
  assert.deepEqual(result.rows.map(r=>r.text),['Sample quote, USD 86 per unit.','Sample quote, USD 91 per unit.'])
})
test('a different process cannot reuse an identifier',async t=>{
  const a=await connect()
  t.after(()=>a.close())
  const b=await connect()
  t.after(()=>b.close())
  const {items:[{id}]}=await call(a,'neo_resource_search',{query:'quote'})
  assert.equal((await call(b,'neo_resource_read',{id})).status,'stale_resource')
})
test('missing quotes produce no comparison',async t=>{
  const c=await connect()
  t.after(()=>c.close())
  const r=await compareSources(c,{query:'missing',expected:['studio','office']})
  assert(!r.complete&&r.rows.every(row=>row.status==='missing'))
})
