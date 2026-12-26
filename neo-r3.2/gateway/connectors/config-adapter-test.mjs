import assert from 'node:assert/strict'
import {registry} from './registry.mjs'
import {configuredAdapters,validateAppConfigs} from './config-adapter.mjs'

const configs=[
 {type:'orders_demo',name:'虚构订单应用',actions:[
  {key:'orders.read',label:'查看订单状态',input:'none',operation:'read_status'},
  {key:'orders.draft',label:'保存订单草稿',input:'text',operation:'create_draft'}
 ]},
 {type:'mail_demo',name:'虚构邮件应用',actions:[
  {key:'mail.read',label:'查看收件摘要',input:'none',operation:'read_status'}
 ]}
]
const checked=validateAppConfigs(configs)
assert.equal(checked.ok,true)
assert.equal(checked.configs.length,2)
for(const bad of [
 [{type:'bad',name:'执行脚本',actions:[{key:'run',label:'命令',input:'none',operation:'shell'}]}],
 [{type:'bad',name:'远程地址',url:'https://example.test',actions:[{key:'read',label:'读取',input:'none',operation:'read_status'}]}],
 [{type:'bad',name:'代码',actions:[{key:'read',label:'读取',input:'none',operation:'read_status',handler:'return secret'}]}],
 [{type:'bad',name:'重复',actions:[{key:'x',label:'一',input:'none',operation:'read_status'},{key:'x',label:'二',input:'none',operation:'read_status'}]}]
])assert.equal(validateAppConfigs(bad).status,'invalid_input')
const calls=[]
const adapters=configuredAdapters(configs,{
 online:type=>type==='orders_demo'||type==='mail_demo',
 async invoke({type,operation,value}){
  calls.push({type,operation,value})
  if(operation==='read_status')return {ok:true,status:'simulated',items:[{id:'F-17',state:'待本人核对'}]}
  return {ok:true,status:'draft_saved',sent:false,length:value.length}
 }
})
const r=registry(adapters)
const added= r.add({type:'orders_demo',name:'订单实例'})
const mail=r.add({type:'mail_demo',name:'邮件实例'})
assert.equal(added.ok,true)
assert.equal(mail.ok,true)
const principal='muse-demo'
assert.equal(r.configure(added.id,principal,['orders.read','orders.draft']).ok,true)
assert.equal(r.configure(mail.id,principal,['mail.read']).ok,true)
const bound=r.bind(principal)
const discovered=bound.discover()
assert.equal(discovered.length,2)
assert.deepEqual(discovered.find(item=>item.name==='订单实例').actions.map(item=>item.key),['orders.read','orders.draft'])
assert.equal((await bound.invoke(added.id,'orders.read')).status,'simulated')
assert.equal((await bound.invoke(added.id,'orders.draft','虚构草稿')).status,'draft_saved')
const beforeReplay=calls.length
const first=await bound.invoke(added.id,'orders.read',undefined,'request_read_1')
const second=await bound.invoke(added.id,'orders.read',undefined,'request_read_1')
assert.equal(first.requestId,'request_read_1')
assert.equal(second.replayed,true)
assert.equal(calls.length,beforeReplay+1)
assert.equal((await bound.invoke(added.id,'orders.read',undefined,'bad id')).status,'invalid_input')
assert.equal((await bound.invoke(added.id,'orders.draft',' ')).status,'invalid_input')
assert.equal((await bound.invoke(added.id,'unknown')).status,'scope_denied')
assert.equal(calls.length,3)
assert(!JSON.stringify(discovered).includes('password'))
assert(!JSON.stringify(calls).includes('token'))
assert.equal(r.configure(added.id,principal,['unknown']).status,'invalid_input')
assert.equal(r.remove(added.id).ok,true)
assert.equal((await bound.invoke(added.id,'orders.read')).status,'scope_denied')
console.log('N12 config adapters: two apps, fixed operations, permission binding, unknown-action and unsafe-config rejection passed')
