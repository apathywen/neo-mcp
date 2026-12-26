import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {socialStore} from './social.mjs'
import {phoneControl} from './phone-tools.mjs'
const dir=mkdtempSync(join(tmpdir(),'neo-social-'))
try{
 let store=socialStore(dir),revision=0
 const call=(op,data={})=>{
  const r=store.manage({owner:'test',revision,op,...data},()=>({remote:true,phoneAllow:['wechat']}))
  revision=r.revision??revision
  return r
 }
 const a={channel:'微信',contact:'模拟客户',role:'客户',trigger:'在吗',reply:'请问有什么需要？'}
 const first=call('add',a).rules[0]
 assert.equal(first.active,false)
 assert.equal(call('add',a).status,'duplicate')
 const b={...a,contact:'模拟对象',role:'对象',reply:'在呀'}
 call('add',b)
 const sim=(rule)=>call('simulate',{...rule,incoming:'在吗'}).reply
 assert.equal(sim(a),a.reply);assert.equal(sim(b),b.reply)
 for(const channel of ['抖音评论','抖音私信']){
  const rule={...a,channel,reply:channel+'示例'}
  const saved=call('add',rule).rules.at(-1)
  assert.equal(sim(rule),rule.reply)
  assert.equal(call('toggle',{id:saved.id,active:true}).status,'permission')
 }
 assert(call('plan',{title:'测试',video:'test.mp4',when:new Date().toISOString()}).ok)
 let sent=0
 const row=(text,stamp)=>({sender:a.contact,incoming:true,stamp,text})
 const rows=[row('模拟历史',1)]
 const native=async(op,_,json)=>{
  if(op==='wxSnapshot')return {ok:true,contact:a.contact,rows}
  assert.equal(op,'wxReply');assert.equal(JSON.parse(json).reply,a.reply);sent++
  return {ok:true,status:'wx_requested'}
 }
 const check=async(c=a.contact)=>(await store.check('test',c,native,()=>true)).status
 assert.equal(await check(),'wx_no_rule')
 call('toggle',{id:first.id,active:true})
 assert.equal(await check(),'wx_baseline')
 assert.equal(await check(b.contact),'wx_no_rule')
 rows.push(row('不在吗',2))
 assert.equal(await check(),'wx_miss')
 rows.push({...row('在吗',3),incoming:false})
 assert.equal(await check(),'wx_unverified')
 rows.push(row('在吗',4))
 assert.equal(await check(),'wx_requested')
 store=socialStore(dir)
 assert.equal(await check(),'wx_duplicate')
 rows.push(row('在吗',5))
 assert.equal(await check(),'wx_cooldown')
 assert.equal(sent,1)
 assert(!readFileSync(join(dir,'social-v1.json'),'utf8').includes('模拟历史'))
 assert.equal((await phoneControl({gateway:{summary:()=>({enabled:true}),account:()=>({enabled:true,phoneAllow:['screen']})},body:{tool:'wechat',method:'find',query:'测试'},valid:()=>true})).status,'scope_denied')
 console.log('Rule isolation, role, simulation, baseline, exact match, sender, duplicate, restart, cooldown, local drafts passed')
}finally{rmSync(dir,{recursive:true,force:true})}
