import assert from 'node:assert/strict'
import {run} from './neo-gateway/scripts/neo.mjs'
let sent=0
const input={action:'mac.launch',target:'计算器'}
const mock=async(url,opts)=>{
 assert.equal(opts.redirect,'error')
 assert.equal(JSON.parse(opts.body).credential,'test-only')
 if(url.endsWith('/discover'))return Response.json({ok:true,routes:[{action:'mac.launch',enabledForClient:true,targets:[{target:'计算器',status:'ready'},{target:'other',status:'permission_required'}],input:'none'}]})
 assert.equal(url,'http://127.0.0.1:18742/gateway/invoke')
 assert.deepEqual(JSON.parse(opts.body).input,input)
 if(++sent>1)throw Error()
 return Response.json({ok:true,status:'launch_verified',launch:{state:'running',checkedAt:Date.now()}})
}
const send=i=>run('invoke',i,'test-only',mock)
assert.equal((await run('invoke',input,undefined,mock)).status,'credential_required')
assert.equal((await send({...input,action:'mac.read'})).status,'scope_denied')
assert.equal((await send({...input,target:'other'})).status,'permission_required')
assert.equal((await send({...input,value:'extra'})).status,'invalid_input')
assert.equal((await send({...input,credential:'x'})).status,'invalid_input')
assert.equal(sent,0)
assert.equal((await send(input)).launch.state,'running')
assert.equal((await send(input)).status,'unconfirmed')
assert.equal(sent,2)
console.log('CLI mock checks passed')
