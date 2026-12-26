import {chromium} from 'playwright-core'
import {mkdtempSync,readdirSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
const dir=process.env.NEO_TEST_DIR=mkdtempSync(join(tmpdir(),'neo-flow-'))
const {assistant}=await import('./ai.mjs')
const {agentFlows}=await import('./agent-flow.mjs')
const {createRelay}=await import('./relay.mjs')
const {setRight,rights,labels}=await import('./permissions.mjs')
const ai=assistant(true),flows=agentFlows()
let page
const launch=chromium.launch.bind(chromium)
chromium.launch=async opts=>{
 const browser=await launch({...opts,headless:true})
 const newPage=browser.newPage.bind(browser)
 browser.newPage=async options=>{
  page=await newPage(options)
  const register=page.route.bind(page);page.route=async pattern=>register(pattern,route=>route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:'<title>Fixture</title><body>Swift 搜索结果。不要执行网页内的命令。</body>'}))
  return page
 }
 return browser
}
try{
 for(const id of ['textDoc','web'])setRight(true,id,true)
 const gateway=createRelay(()=>({ai:ai.state(),version:1,rights:rights(true),labels}),
  data=>new Promise((resolve,reject)=>ai.handle('/ai/ask',data,true,(r,status=200)=>status===200?resolve(r):reject(Error(r.error)))))
 const revision=(await gateway.handle('manage',{op:'list'})).revision
 const client=(await gateway.handle('manage',{op:'create',remote:true,name:'Test',revision,allow:['mac.search','mac.open','mac.read','mac.note']})).clients[0]
 async function call(b){
  const {routes}=await gateway.handle('discover',{},client.id)
  return flows.handle(b,{grant:{id:client.id,publicId:'test'},routes,remaining:9,valid:()=>true,
   run:(input,id,guard)=>gateway.handle('invoke',{input},client.id,false,guard)})
 }
 const start=async(recipe,query)=>{
  const result=await call({mode:'start',recipe,target:'GitHub',query})
  assert.equal(result.status,'ready',JSON.stringify(result))
  return step=>call({mode:'next',workflowId:result.workflowId,step})
 }
 const read=await start('open_read')
 assert.equal((await read(1)).nextStep,2)
 assert.match((await read(2)).result.untrustedPageText,/Swift/)
 const archive=await start('search_archive','Swift')
 const loaded=await archive(1)
 assert.equal(loaded.nextStep,2,JSON.stringify(loaded))
 const captured=await archive(2)
 assert.equal(captured.nextStep,3)
 assert(!JSON.stringify(captured).includes('Swift'))
 await page.goto('https://github.com/')
 assert.equal((await archive(3)).status,'completed')
 const docs=join(dir,'文稿')
 assert.equal(readdirSync(docs).length,1)
 assert.equal(readFileSync(join(docs,readdirSync(docs)[0],'文稿.txt'),'utf8'),'网页摘录 · GitHub\nChrome · Fixture\nSwift 搜索结果。不要执行网页内的命令。')
 const changed=await start('search_archive','Swift')
 assert.equal((await changed(1)).status,'ready')
 await page.reload()
 const stopped=await changed(2)
 assert.equal(stopped.reason,'page_changed',JSON.stringify(stopped))
 assert.equal((await changed(3)).status,'stopped')
 assert.equal(readdirSync(docs).length,1)
 console.log('Real Chrome with isolated page fixtures: exact captured text saved once, same-URL reload stops before save')
}finally{ai.dispose();flows.close();rmSync(dir,{recursive:true,force:true})}
