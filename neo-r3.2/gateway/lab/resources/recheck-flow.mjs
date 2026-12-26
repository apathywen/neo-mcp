import assert from 'node:assert/strict'
export async function checkReconnect(connect,samples,citations,offer,advance){
 const previousCheck=offer.recheck.id
 assert.equal(offer.recheck.expiresAtMs,15)
 let reads=0
 const open=async(entries=samples,account='quotes',grant='one')=>{
  const c=await connect(account,grant)
  c.binding.documents(entries.map(e=>({...e,load:()=>{reads++;return e.load()}})))
  const list=await c.list()
  const fresh=citations.map((r,i)=>({...r,id:list[i].id}))
  return (args=fresh)=>c.call('neo_document_check',{citations:args,comparePrices:true,previousCheck})
 }
 const retry=await open()
 const old=await retry(citations)
 assert.equal(old.status,'scope_denied')
 assert.equal(old.guidance.next,'list_current_documents')
 assert(!old.guidance.autoRetry&&!old.guidance.allowFallback)
 const success=await retry()
 assert(success.rechecked&&success.price.deltaMinor===500&&!success.recheck)
 assert.equal(reads,2)
 async function denied(call,next='verify_sources'){
  const n=reads, r=await call()
  assert(r.status==='recheck_unavailable'&&!r.price&&!r.citations)
  assert.equal(r.guidance.next,next)
  assert.equal(n,reads)
 }
 await denied(await open(samples,'another'),'check_access')
 await denied(await open(samples,'quotes','another'),'check_access')
 await denied(await open([...samples].reverse()))
 for(let i=0;i<4;i++){
  const stableIdentity=samples[0].stableIdentity.slice()
  stableIdentity[i]='replacement'
  await denied(await open([{...samples[0],stableIdentity},samples[1]]))
 }
 await denied(await open([{...samples[0],snapshot:Buffer.from('changed')},samples[1]]))
 const c=await connect('quotes')
 c.binding.documents(samples)
 const list=await c.list()
 const args=citations.map((r,i)=>({...r,id:list[i].id,paragraph:2}))
 await denied(()=>c.call('neo_document_check',{comparePrices:true,citations:args,previousCheck}))
 const stale=await open([{...samples[0],load:()=>Buffer.from('modified after discovery')},samples[1]])
 const result=await stale()
 assert(result.status==='stale_resource'&&!result.price&&!result.citations)
 assert.equal(result.guidance.next,'review_version')
 const renewed=samples.map(s=>({...s,until:90}))
 advance()
 await denied(await open(renewed),'confirm_new_check')
 await denied(await open(renewed,'another'),'check_access')
 assert.equal(reads,4)
 console.log('Recovery passed: old IDs, changed source, stale bytes, expired ticket and foreign scope, no retry')
 console.log('MCP reconnect passed: fresh IDs, live reload, same alias swap, location, grant, revision and changed bytes')
}
