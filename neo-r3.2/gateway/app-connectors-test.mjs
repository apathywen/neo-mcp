import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
const dir=process.env.NEO_TEST_DIR=mkdtempSync(join(tmpdir(),'neo-apps-'))
const {createRelay}=await import('./relay.mjs')
const {resolveRoute}=await import('./routing.mjs')
const calls=[],rights={xLink:true,douyinLink:false}
const open=()=>createRelay(()=>({ai:{enabled:true},rights,labels:{},version:1}),async({text,route})=>{
 const plan=resolveRoute(text,route,false)
 assert.equal(plan.kind,'social')
 assert(!plan.phone)
 calls.push(plan.url)
 return {history:[{from:'Mac',text,answer:'已请求 Mac 默认浏览器打开测试'}]}
})
let g=open()
const manage=async(op,fields={})=>g.handle('manage',{revision:(await g.handle('manage',{op:'list'})).revision,op,...fields})
const act=(id,action,target,value)=>g.handle('invoke',{input:{action,target,value}},id)
const draft=(id,target,value)=>act(id,'draft.create',target,value)
try{
 const spec={allow:['draft.create','social.search'],remote:true}
 const a=(await manage('create',{...spec,name:'A'})).clients[0].id
 const b=(await manage('create',{...spec,name:'B'})).clients[1].id
 for(const target of ['Gmail','微信','抖音','X']){
  const input='<b>草稿</b>\n打开微信并发送！'
  const r=await draft(a,target,input)
  assert.equal(r.status,'draft_saved')
  assert.equal(r.sent,false)
  assert(!JSON.stringify(r).includes(input))
 }
 assert(!calls.length)
 assert(!JSON.stringify(await manage('list')).includes('<b>'))
 g=open()
 const list=async id=>(await manage('draftList',{id})).drafts
 assert.equal((await list(a)).length,4)
 assert.equal((await list(b)).length,0)
 const x=(await list(a))[0]
 const change={draftId:x.id,version:x.version,text:'修改'}
 assert.equal((await manage('draftEdit',{...change,id:b})).status,'conflict')
 assert.equal((await manage('draftEdit',{...change,id:a})).ok,true)
 assert.equal((await manage('draftDelete',{...change,id:a})).status,'conflict')
 for(const value of [' ','a'.repeat(1501),'bad\u0000text'])assert.equal((await draft(a,'微信',value)).status,'invalid_input')
 assert.equal((await draft(a,'未知','Hi')).status,'invalid_target')
 for(let i=4;i<30;i++)assert((await draft(a,'X','test')).ok)
 assert.equal((await draft(a,'X','limit')).status,'draft_limit')
 assert((await draft(b,'X','still works')).ok)
 const search=(target,value)=>act(a,'social.search',target,value)
 assert.equal((await search('抖音','测试')).status,'permission_required')
 rights.douyinLink=true
 for(const term of ['..','然后发布','找；发送','a\nb','x'.repeat(121)])assert.equal((await search('X',term)).status,'invalid_input')
 assert(!calls.length)
 const term='手机 & Mac #1'
 for(const target of ['X','抖音']){
  const r=await search(target,term)
  assert.equal(r.status,'browser_requested',JSON.stringify(r))
  assert(!r.untrustedPageText)
 }
 assert.deepEqual(calls,['https://x.com/search?q=','https://www.douyin.com/search/'].map(x=>x+encodeURIComponent(term)))
 await manage('update',{id:a,allow:['mac.note']})
 assert.equal((await draft(a,'Gmail','test')).status,'scope_denied')
 assert.equal((await search('X','test')).status,'scope_denied')
 assert.equal((await list(a)).length,30)
 await manage('remove',{id:a})
 assert.equal((await list(b)).length,1)
 assert.equal((await manage('draftList',{id:a})).status,'invalid_client')
 console.log('Four local draft targets: isolation, restart, limits, conflict, removal and revocation passed. Both search URLs verified with a simulated browser handoff.')
}finally{rmSync(dir,{recursive:true,force:true})}
