import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {appSessionStore} from '../app-session-store.mjs'
import {registry} from './registry.mjs'
import {configuredAdapters} from './config-adapter.mjs'
import {sessionBoundHost} from './session-host.mjs'

const dir=mkdtempSync(join(tmpdir(),'neo-session-host-'))
try{
 const file=join(dir,'sessions.json')
 let clock=Date.now()
 const sessions=appSessionStore(file,{now:()=>clock})
 const proof='fictional-orders-proof-for-device-2026'
 const mailProof='fictional-mail-proof-for-device-2026'
 const orders=sessions.register({owner:'owner-a',device:'mac-fictional',app:'订单应用',account:'shop-demo',scopes:['read'],allowedAi:['muse'],sessionRef:proof,expiresAt:clock+60000})
 const mail=sessions.register({owner:'owner-a',device:'mac-fictional',app:'邮件应用',account:'mail-demo',scopes:['read'],allowedAi:['muse'],sessionRef:mailProof,expiresAt:clock+60000})
 assert.equal(orders.ok,true)
 assert.equal(mail.ok,true)
 const calls=[]
 const host=sessionBoundHost({
  sessions,owner:'owner-a',ai:'muse',
  bindings:new Map([
   ['orders_demo',{device:'mac-fictional',app:'订单应用',account:'shop-demo',sessionId:orders.sessionId,sessionRef:proof}],
   ['mail_demo',{device:'mac-fictional',app:'邮件应用',account:'mail-demo',sessionId:mail.sessionId,sessionRef:mailProof}]
  ]),
  handlers:{
   read_status:async input=>{calls.push(input);return {ok:true,status:'simulated',items:[{id:'F-17',state:'待本人核对'}]}}
  }
 })
 const configs=[
  {type:'orders_demo',name:'订单应用',actions:[{key:'orders.read',label:'查看订单状态',input:'none',operation:'read_status'}]},
  {type:'mail_demo',name:'邮件应用',actions:[{key:'mail.read',label:'查看收件摘要',input:'none',operation:'read_status'}]}
 ]
 const r=registry(configuredAdapters(configs,host))
 const order=r.add({type:'orders_demo',name:'订单实例'}), mailItem=r.add({type:'mail_demo',name:'邮件实例'})
 assert.equal(r.configure(order.id,'muse',['orders.read']).ok,true)
 assert.equal(r.configure(mailItem.id,'muse',['mail.read']).ok,true)
 const muse=r.bind('muse')
 assert.equal(muse.discover().length,2)
 assert.equal((await muse.invoke(order.id,'orders.read')).status,'simulated')
 assert.equal(calls[0].account,'shop-demo')
 assert(!JSON.stringify(calls).includes(proof))
 assert(!JSON.stringify(calls).toLowerCase().includes('password'))
 const codexHost=sessionBoundHost({sessions,owner:'owner-a',ai:'codex',bindings:new Map([
  ['orders_demo',{device:'mac-fictional',app:'订单应用',account:'shop-demo',sessionId:orders.sessionId,sessionRef:proof}]
 ]),handlers:{read_status:async()=>({ok:true,status:'simulated'})}})
 assert.equal((await codexHost.invoke({type:'orders_demo',operation:'read_status'})).status,'scope_denied')
 assert.equal(sessions.revoke({owner:'owner-a',sessionId:orders.sessionId}).status,'revoked')
 assert.equal(host.online('orders_demo'),false)
 assert.equal((await host.invoke({type:'orders_demo',operation:'read_status'})).status,'reauth_required')
 assert.equal((await muse.invoke(order.id,'orders.read')).status,'offline')
 clock+=61000
 assert.equal(host.online('mail_demo'),false)
 assert.equal((await host.invoke({type:'mail_demo',operation:'read_status'})).status,'reauth_required')
 console.log('N11 session host: device session gate, two read-only apps, AI isolation, revoke and expiry passed')
}finally{rmSync(dir,{recursive:true,force:true})}
