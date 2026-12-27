import {strict as assert} from 'node:assert'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {remoteService} from './remote.mjs'
const dir=mkdtempSync(join(tmpdir(),'neo-account-test-'))
const fetchLocal=globalThis.fetch
let gateway={account:id=>id==='owner'?{enabled:true}:null,handle:async()=>({ok:true,status:'saved'})}
const account=remoteService(gateway,{dir,port:0})
try{
 await once(account.server,'listening')
 const base=account.info().origin
 const invitation=await account.invite('owner')
 let cookie='',canceled=false,live=false
 async function post(path,body={}){
  const response=await fetchLocal(base+'/'+path,{method:'POST',headers:{cookie,Origin:base,'X-Routa-Remote':'1'},body:JSON.stringify(body)})
  if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0]
  return response.json()
 }
 const config=key=>writeFileSync(join(dir,'stripe-test.json'),JSON.stringify({key,price:'price_test'}))
 config('sk_test_rejected')
 assert(!account.info().billing)
 const invite=invitation.url.split('#')[1]
 assert((await post('register',{user:'tester',password:'only-for-testing',invite})).ok)
 for(let i=0;i<30;i++)assert((await post('invoke')).ok)
 assert.equal((await post('invoke')).status,'quota')
 config('sk_test_placeholder')
 globalThis.fetch=async(url,opt)=>{
  assert(url.startsWith('https://api.stripe.com/v1/'))
  let body
  if(url.endsWith('checkout/sessions')){
   assert.equal(opt.body.get('client_reference_id'),'owner')
   body={id:'cs_test_1',url:'https://checkout.stripe.com/test'}
  }else if(url.endsWith('checkout/sessions/cs_test_1'))body={status:'complete',client_reference_id:'owner',subscription:'sub_test'}
  else{
   assert(url.endsWith('subscriptions/sub_test'))
   if(opt.body?.get('cancel_at_period_end')==='true')canceled=true
   body={id:'sub_test',status:'active',cancel_at_period_end:canceled,items:{data:[{price:{id:'price_test'},current_period_end:Math.floor(Date.now()/1000)+3600}]}}
  }
  return Response.json({...body,livemode:live})
 }
 assert((await post('checkout')).ok)
 live=true;assert.equal((await post('sync')).status,'billing_error')
 live=false
 assert.equal((await post('sync')).usage.plan,'Pro')
 assert((await post('invoke')).ok)
 assert.equal((await post('state')).usage.used,31)
 assert.equal((await post('cancel')).usage.renewal,false)
 console.log('Account limit, simulated Stripe checkout, test mode restriction, plan activation and cancellation passed')
}finally{globalThis.fetch=fetchLocal;account.server.close();rmSync(dir,{recursive:true,force:true})}
