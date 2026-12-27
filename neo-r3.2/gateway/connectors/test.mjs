import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {registry,simulatedLamp,draftAdapter} from './registry.mjs'
const dir=process.env.NEO_TEST_DIR=mkdtempSync(join(tmpdir(),'neo-registry-'))
try{
 const {createRelay}=await import('../relay.mjs')
 const gateway=createRelay(()=>({ai:{enabled:true},rights:{},labels:{}}),()=>{throw Error('Unexpected action')})
 const manage=async fields=>gateway.handle('manage',{revision:(await gateway.handle('manage',{op:'list'})).revision,...fields})
 const account=(await manage({op:'create',remote:true,name:'Test',allow:['draft.create']})).clients[0]
 const invoke=input=>gateway.handle('invoke',{input},account.id)
 const adapters=new Map([['lamp',simulatedLamp],['gmail',draftAdapter('Gmail',invoke)]])
 const g=registry(adapters)
 const mac=g.bind('mac:one'),phone=g.bind('phone:one'),ai=g.bind('ai:one'),other=g.bind('ai:two')
 const {id}=g.add({type:'lamp',name:'灯'})
 assert(!g.add({type:'arbitrary',name:'未知'}).ok)
 assert(!g.add({type:'lamp',name:'灯'}).ok)
 assert.equal(mac.discover().length,0)
 assert(!g.configure(id,'ai:one',['unknown']).ok)
 g.configure(id,'phone:one',['level'])
 g.configure(id,'mac:one',['read'])
 assert.equal((await phone.invoke(id,'level',95)).brightness,95)
 assert.equal((await mac.invoke(id,'read')).brightness,95)
 assert.equal((await ai.invoke(id,'level',0)).status,'scope_denied')
 g.configure(id,'ai:one',['level'])
 assert.equal((await ai.invoke(id,'level',101)).status,'invalid_input')
 assert.equal((await ai.invoke(id,'level',10)).brightness,10)
 assert.equal(other.discover().length,0)
 const running=ai.invoke(id,'level',12)
 const concurrent=phone.invoke(id,'level',13)
 g.configure(id,'ai:one',[])
 assert.equal((await concurrent).status,'busy')
 assert.equal((await running).status,'revoked_during_execution')
 g.remove(id)
 assert.equal(phone.discover().length,0)
 assert.notEqual(g.add({type:'lamp',name:'灯'}).id,id)
 assert.equal((await phone.invoke(id,'level',3)).status,'scope_denied')
 const app=g.add({type:'gmail',name:'工作邮箱'}).id
 g.configure(app,'ai:one',['create'])
 const r=await ai.invoke(app,'create','仅测试，不发送')
 assert.equal(r.status,'draft_saved')
 assert.equal(r.sent,false)
 assert.equal((await manage({op:'draftList',id:account.id})).drafts[0].target,'Gmail')
 await manage({op:'update',id:account.id,allow:[]})
 assert.equal((await ai.invoke(app,'create','禁止')).status,'scope_denied')
 console.log('Connector lab passed: simulated lamp across principals, revoke, remove, concurrent access, real isolated Routa draft store and underlying permission checks')
}finally{rmSync(dir,{recursive:true,force:true})}
