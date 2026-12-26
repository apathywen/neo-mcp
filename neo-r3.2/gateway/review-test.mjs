import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {receipts} from './receipts.mjs'
const dir=mkdtempSync(join(tmpdir(),'neo-review-'))
let now=Date.now(),store=receipts(dir,()=>now)
const owner=randomUUID(),grant='a',review=id=>store.review(owner,grant,id)
function send(sharedPhone=true){
 const id=randomUUID()
 assert.equal(store.begin(owner,id,grant),undefined)
 store.finish(owner,id,{source:'AI',action:'phone.open',target:'GitHub',status:'manual_tap_required',sharedPhone})
 return id
}
try{
 send(false)
 assert.deepEqual(review(),[])
 const id=send()
 assert.deepEqual(store.review(randomUUID(),grant,id),[])
 assert.deepEqual(store.review(owner,'b',id),[])
 assert.equal(review(id)[0].status,'manual_tap_required')
 store.delivery(owner,grant,id,'seen')
 assert.equal(review(id)[0].status,'phone_received')
 assert.equal(store.feedback(owner,grant,id,'allow').status,'not_found')
 assert.equal(review()[0].status,'unconfirmed')
 store.delivery(owner,grant,id,'tapped')
 store.delivery(owner,grant,id,'failed')
 store.close()
 store=receipts(dir,()=>now)
 assert.equal(review()[0].status,'user_reported_failed')
 const submit=text=>store.feedback(owner,grant,id,'submit',text).status
 assert.equal(submit('test'),'scope_denied')
 assert.equal(store.feedback(owner,grant,id,'allow').status,'allowed')
 assert.equal(store.feedback(randomUUID(),grant,id,'submit','other').status,'not_found')
 assert.equal(store.feedback(owner,'another',id,'submit','other').status,'not_found')
 for(const text of ['','  ','x'.repeat(301),'bad\u0000',123])assert.equal(submit(text),'invalid_input')
 assert.equal(store.feedback(owner,grant,id,'cancel').status,'closed')
 assert.equal(submit('test'),'scope_denied')
 assert.equal(store.feedback(owner,grant,id,'allow').status,'allowed')
 const note='建议'.repeat(150)
 assert.equal(submit(note),'submitted')
 assert.equal(submit('replacement'),'already_submitted')
 store.close()
 store=receipts(dir,()=>now)
 assert.equal(store.review(owner,grant,null,true)[0].note,note)
 assert.equal(review()[0].feedback,'submitted')
 assert(!JSON.stringify([review(),store.lookup(owner,id,()=>true),store.recent(owner,()=>true)]).includes(note))
 const last=[send(),send(),send()].reverse()
 assert.deepEqual(review().map(t=>t.requestId),last)
 now+=86400001
 assert.deepEqual(review(),[])
 assert.equal(submit('test'),'not_found')
 console.log('Review isolation, consent, interrupted jobs, restart, cap and expiry passed')
}finally{store.close();rmSync(dir,{recursive:true,force:true})}
