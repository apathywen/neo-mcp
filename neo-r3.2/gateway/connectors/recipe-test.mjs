import {recipes} from './recipe.mjs'
import {registry,draftAdapter} from './registry.mjs'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
const dir=process.env.NEO_TEST_DIR=mkdtempSync(tmpdir()+'/neo-recipes-')
try{
 const {createRelay}=await import('../relay.mjs')
 const gateway=createRelay(()=>({ai:{enabled:true},rights:{},labels:{}}),()=>{throw Error('Unexpected action')})
 const manage=async fields=>gateway.handle('manage',{revision:(await gateway.handle('manage',{op:'list'})).revision,...fields})
 const account=(await manage({op:'create',remote:true,name:'Recipe test',allow:['draft.create']})).clients[0]
 const invoke=input=>gateway.handle('invoke',{input},account.id)
 const adapters=new Map(Object.entries({wechat:'微信',gmail:'Gmail',douyin:'抖音',x:'X'}).map(([k,t])=>[k,draftAdapter(t,invoke)]))
 const g=registry(adapters),slots=new Map()
 for(const type of adapters.keys()){
  const {id}=g.add({type,name:type});slots.set(type,id);g.configure(id,'test',['create'])
 }
 const lab=recipes(g.bind('test'),slots),list=async()=>(await manage({op:'draftList',id:account.id})).drafts
 const load=name=>JSON.parse(readFileSync(new URL('./recipes/'+name+'.json',import.meta.url)))
 const customer=load('customer'),content=load('content'),v={reply:'样例回复',email:'样例邮件',script:'样例脚本',post:'样例短文'}
 assert(!lab.plan({...customer,script:'forbidden'},v).ok)
 assert(!lab.plan(customer,{reply:'only'}).ok)
 assert(!recipes(g.bind('other'),slots).plan(customer,v).ok)
 assert(!JSON.stringify(lab.plan(customer,v)).includes('样例'))
 assert.equal((await list()).length,0)
 for(const spec of [customer,content])assert.equal((await lab.execute(spec,v)).status,'drafts_saved')
 assert.deepEqual((await list()).map(d=>d.target).sort(),['微信','Gmail','抖音','X'].sort())
 const pending=lab.execute(customer,v)
 g.configure(slots.get('gmail'),'test',[])
 assert.equal((await pending).status,'stopped')
 assert.equal((await list()).length,5)
 assert.equal((await lab.execute(customer,v)).status,'scope_denied')
 assert.equal((await list()).length,5)
 console.log('PASS two recipes, four isolated local draft types, permission denial, revoke mid-run, no external sends')
}finally{rmSync(dir,{recursive:true,force:true})}
