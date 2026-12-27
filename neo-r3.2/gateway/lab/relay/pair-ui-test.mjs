import {journal} from './pair-recovery.mjs'
import {chromium} from 'playwright-core'
import {macBridge,phoneBridge} from './pair-host.mjs'
import {enrollment} from './enrollment.mjs'
import {grantStore} from '../../connect/grants.mjs'
import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomBytes,createHash} from 'node:crypto'
import http from 'node:http'
import assert from 'node:assert/strict'
const dir=mkdtempSync(join(tmpdir(),'neo-ui-'))
const origin='https://enroll.neo.invalid'
const html=readFileSync(new URL('pair.html',import.meta.url),'utf8')
const grants=grantStore(dir,id=>({enabled:id==='test',allow:[]}))
const key=()=>randomBytes(32).toString('hex')
grants.bind(origin,key())
const app=enrollment({grants,file:join(dir,'lab.db'),secret:randomBytes(32),create:true})
let browser
try{
 const {port}=await app.start()
 function session(){
  const token=key()
  assert(grants.signIn('test',createHash('sha256').update(token).digest('hex'),true).ok)
  return (op,data)=>new Promise((resolve,reject)=>{
   const req=http.request({host:'127.0.0.1',port,method:'POST',agent:false,path:'/'+op,
    headers:{Host:'enroll.neo.invalid',Origin:origin,'Content-Type':'application/json','X-Routa-Remote':'1',Cookie:'__Host-neoConnect='+token}},res=>{
     let text=''
     res.on('data',s=>text+=s)
     res.on('end',()=>resolve({http:res.statusCode,...JSON.parse(text)}))
   })
   req.on('error',reject)
   req.setTimeout(3000,()=>req.destroy(Error('timeout')))
   req.end(JSON.stringify(data))
  })
 }
 const desktop=session(),mobile=session()
 browser=await chromium.launch({channel:'chrome'})
 const errors=[]
 async function page(role,bridge){
  const p=await browser.newPage({viewport:{width:role==='mac'?1024:375,height:812}})
  p.setDefaultTimeout(5500)
  p.on('pageerror',e=>errors.push(e.message))
  await p.exposeFunction('neoPair',bridge)
  await p.route('**/*',r=>r.request().url()===origin+'/'+role?r.fulfill({contentType:'text/html',body:html}):r.abort())
  await p.goto(origin+'/'+role)
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  return p
 }
 let saved,mode='normal'
 const record=journal(dir,key())
 const bridge=macBridge(async(op,body)=>{
  if(mode==='verifyOffline'&&op==='verify')throw Error('offline')
  if(mode==='offline'&&op==='claim')throw Error('offline')
  const result=await desktop(op,body)
  if(mode==='lost'&&op==='claim'&&result.status==='bound')throw Error('lost response')
  if(mode==='expire'&&op==='begin')result.expiresAt=Date.now()-1
  return result
 },async device=>{
  if(mode==='fail')throw Error('disk')
  saved=device
 },record,()=>saved)
 const mac=await page('mac',bridge),phone=await page('phone',phoneBridge(mobile))
 const verify=async part=>{
  await mac.click('#verify')
  await mac.locator('#verification').filter({hasText:part}).waitFor()
 }
 await verify('未找到本机凭据')
 const check=(p,part)=>p.locator('#status').filter({hasText:part}).waitFor()
 const start=async()=>{
  await mac.click('#go')
  await mac.waitForSelector('#digits')
  return mac.textContent('#digits')
 }
 const approve=async digits=>{
  await phone.fill('#code',digits)
  await phone.click('#go')
 }
 mode='expire'
 await start()
 await check(mac,'已过期')
 mode='fail'
 await approve(await start())
 await check(phone,'手机已确认')
 await check(mac,'已撤销本次绑定')
 assert.equal((await desktop('list',{})).devices.length,0)
 mode='normal'
 await phone.reload()
 const digits=await start()
 await approve(digits==='000000'?'000001':'000000')
 await check(phone,'无效')
 await approve(digits)
 await check(mac,'已绑定')
 assert.equal(saved.id,(await desktop('list',{})).devices[0].id)
 const original=saved
 await verify('凭据与中转登记一致')
 saved={...original,key:key()}
 await verify('未通过验证')
 saved={...original,revision:2}
 await verify('登记版本已变化')
 saved={...original,origin:'https://untrusted.invalid'}
 await verify('地址与登记不一致')
 saved=original
 mode='verifyOffline'
 await verify('无法确认中转状态')
 mode='normal'
 await verify('凭据与中转登记一致')
 for(const p of [mac,phone]){
  assert(!((await p.content()).includes(saved.key)))
  assert.equal(await p.evaluate(()=>localStorage.length+sessionStorage.length),0)
 }
 await mac.reload()
 mode='lost'
 await phone.reload()
 await approve(await start())
 await check(mac,'结果未知')
 assert.equal((await desktop('list',{})).devices.length,2)
 const restored=await page('mac',macBridge(desktop,()=>assert.fail(),record))
 await check(restored,'上次申请已登记')
 await restored.locator('#items p').nth(1).waitFor()
 assert.equal(await restored.locator('#items p').count(),2)
 assert.equal(await restored.locator('#items p').filter({hasText:'尚未收到连接'}).count(),2)
 assert(!(await restored.content()).includes(record.load()))
 await restored.close()
 await mac.click('#check')
 await check(mac,'中转已登记')
 assert.equal((await desktop('list',{})).devices.length,2)
 await mac.click('#undo')
 await check(mac,'已撤销本次未保存')
 assert.equal(record.load(),null)
 assert.deepEqual((await desktop('list',{})).devices.map(d=>d.id),[saved.id])
 mode='offline'
 await start()
 await check(mac,'结果未知')
 await mac.click('#check')
 await check(mac,'原申请仍在等待')
 await mac.click('#cancel')
 await check(mac,'已取消')
 const {id,revision}=saved
 assert.equal((await desktop('revoke',{id,revision})).status,'revoked')
 await verify('当前账号未登记')
 assert.deepEqual(errors,[])
 console.log('Pair UI passed: 375px phone, Mac, cancel, expiry, rollback, wrong code, binding, interruption, credential checks, unavailable relay and revocation')
}finally{await browser?.close();await app.close();rmSync(dir,{recursive:true,force:true})}
