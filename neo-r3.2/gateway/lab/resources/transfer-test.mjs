import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {withRelay} from './transfer-fixture.mjs'

await withRelay(['shop'],async({state,session,disconnect,file,text})=>{
 let call=await session()
 const search=await call('search',{query:'A17'})
 assert.equal(search.items.length,1,JSON.stringify(search))
 const args={id:search.items[0].id}
 state.mode='short'
 assert.equal((await call('read',args)).status,'transfer_incomplete')
 state.mode='cut'
 assert.equal((await call('read',args)).ok,false)
 assert.equal(state.cuts,1)
 state.mode=''
 const first=await call('read',args)
 assert.equal(first.text,text)
 const ref={token:first.resume.token}
 state.mode='short'
 assert.equal((await call('resume',ref)).status,'transfer_incomplete')
 state.mode='changed'
 assert.equal((await call('resume',ref)).status,'stale_resource')
 state.mode='cut'
 assert.equal((await call('resume',ref)).ok,false)
 assert.equal(state.cuts,2)
 assert.equal(state.reads,6)
 await disconnect()
 state.mode=''
 call=await session()
 const recovered=await call('resume',ref)
 assert.equal(recovered.resumed,true)
 assert.equal(recovered.text,text)
 await writeFile(file,'SAMPLE changed')
 assert.equal((await call('resume',ref)).ok,false)
 assert.equal(state.reads,8)
 console.log('M06c passed: HTTP MCP, two socket cuts, short JSON payload, UTF-8 BOM, reconnect, stale version')
})
