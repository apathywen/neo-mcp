import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const dir=process.env.NEO_TEST_DIR=mkdtempSync(join(tmpdir(),'neo-directory-'))
const {createRelay}=await import('../relay.mjs')
const open=()=>createRelay(()=>({ai:{enabled:true},rights:{},labels:{}}),()=>assert.fail())
let gateway=open()
const admin=async(op,b={})=>gateway.handle('manage',{revision:(await gateway.handle('manage',{op:'list'})).revision,op,...b})
const action='draft.create'
const add=async name=>(await admin('create',{name,allow:[action],remote:true})).clients.at(-1).id
try{
 const id=await add('A'),other=await add('B')
 const save=entries=>admin('directory',{id,action,entries})
 const targets=async(web,user=id)=>(await gateway.handle('discover',{},user,web)).routes[0].targets.map(x=>x.target)
 const invoke=(web,target)=>gateway.handle('invoke',{input:{action,target,value:'example',web:!web}},id,web)
 const entry={target:'微信',web:true,ai:false}
 assert(!(await save([entry,entry])).ok)
 assert(!(await save([{...entry,target:'unknown'}])).ok)
 assert((await save([entry,{target:'X',web:false,ai:true}])).ok)
 gateway=open()
 assert.deepEqual(await targets(true),['微信'])
 assert.deepEqual(await targets(false),['X'])
 assert.equal((await targets(false,other)).length,4)
 assert.equal((await invoke(false,'微信')).status,'scope_denied')
 assert.equal((await invoke(true,'X')).status,'scope_denied')
 assert((await invoke(true,'微信')).ok)
 assert((await invoke(false,'X')).ok)
 assert((await save([])).ok)
 assert.equal((await invoke(true,'微信')).status,'scope_denied')
 await save([entry])
 await admin('update',{id,allow:[]})
 await admin('update',{id,allow:[action]})
 assert.deepEqual(await targets(true),[])
 console.log('Directory persistence, web vs AI, account isolation and revocation passed')
}finally{rmSync(dir,{recursive:true,force:true})}
