import assert from 'node:assert/strict'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const dir=process.env.NEO_TEST_DIR=mkdtempSync(join(tmpdir(),'neo-watch-'))
const {remoteService}=await import('../../remote.mjs')
const id=randomUUID(),requestId=randomUUID()
const client={id,enabled:true,allow:['draft.create']}
let count=0,allowed=true
const service=remoteService({
 account:key=>key===id?client:null,
 summary:()=>({enabled:true}),
 handle:async(op,b)=>{
  if(op==='discover')return {ok:true,routes:allowed?[{action:'draft.create',targets:[{target:'微信'}]}]:[]}
  assert.equal(op,'invoke')
  count++
  return {ok:true,status:'draft_saved',action:'draft.create',target:'微信'}
 }
},{dir,port:0})
try{
 await once(service.server,'listening')
 const url=new URL((await service.invite(id)).url)
 let cookie=''
 async function post(op,body){
  const res=await fetch(url.origin+'/'+op,{method:'POST',headers:{Origin:url.origin,'X-Routa-Remote':'1',Cookie:cookie},body:JSON.stringify(body)})
  if(res.headers.has('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0]
  return res.json()
 }
 assert((await post('register',{user:'fictional',password:randomUUID(),invite:url.hash.slice(1)})).ok)
 const input={requestId,input:{action:'draft.create',target:'微信',value:'SAMPLE_ONLY'}}
 assert.equal((await post('invoke',input)).status,'draft_saved')
 assert.equal((await post('invoke',input)).status,'already_processed')
 const check=()=>post('state',{watch:requestId,receiptOnly:true})
 assert.equal((await post('state',{receiptOnly:true,watch:requestId,listen:true})).status,'invalid_input')
 const result=await check()
 assert.deepEqual(Object.keys(result).sort(),['ok','task'])
 assert.equal(result.task.event.status,'draft_saved')
 assert.equal(result.task.event.id,requestId)
 assert(!JSON.stringify(result).includes('SAMPLE_ONLY'))
 allowed=false
 assert.deepEqual(await check(),{ok:true})
 await post('logout',{})
 assert.equal((await check()).status,'login')
 assert.equal(count,1)
 console.log('Local account receipt-only check passed: one dispatch, duplicate denied, scope removal and logout')
}finally{service.server.close();service.server.closeAllConnections();rmSync(dir,{recursive:true,force:true})}
