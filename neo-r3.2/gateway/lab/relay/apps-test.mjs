import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {apps,canonical,defaultDrafts,extraDrafts} from '../../catalog.mjs'
import {draftAdapter} from '../../connectors/registry.mjs'
import {spawnSync} from 'node:child_process'
const work=process.env.NEO_TEST_DIR=mkdtempSync(join(tmpdir(),'neo-apps-'))
try{
 const {createRelay}=await import('../../relay.mjs')
 const {labels,appName}=await import('../../permissions.mjs')
 const rights={wxChat:true}
 const g=createRelay(()=>({ai:{enabled:true},labels,rights}),()=>assert.fail('unexpected external call'))
 const admin=async(op,b={})=>g.handle('manage',{op,revision:(await g.handle('manage',{op:'list'})).revision,...b})
 const action='draft.create'
 const id=(await admin('create',{remote:true,name:'Test',allow:[action,'mac.launch','wechat.select']})).clients[0].id
 const routes=async web=>(await g.handle('discover',{},id,web)).routes
 const targets=async web=>(await routes(web)).find(r=>r.action===action).targets.map(t=>t.target)
 const save=entries=>admin('directory',{id,action,entries})
 const invoke=(input,web)=>g.handle('invoke',{input},id,web)
 const text='测试：仅存草稿，不发送'
 assert.deepEqual(await targets(false),defaultDrafts)
 const launches=(await routes(false)).find(r=>r.action==='mac.launch').targets
 for(const name of ['WhatsApp','企业微信','QQ','飞书','Slack','钉钉','Outlook','Excel','Teams','Discord']){
  assert(apps[name])
  const row=launches.find(t=>t.target===name)
  if(!labels[name])assert(!row)
  else {assert.equal(row.status,'permission_required');assert.equal(appName('打开'+name),name)}
 }
 assert.equal(canonical('企微'),'企业微信')
 for(const target of extraDrafts)assert.equal((await invoke({action,target,value:text},false)).status,'scope_denied')
 const entries=extraDrafts.map((target,i)=>({target,web:i%2===0,ai:i%2===1}))
 assert((await save(entries)).ok)
 for(const entry of entries){
  const adapter=draftAdapter(entry.target,input=>invoke(input,entry.web)).create()
  const result=await adapter.run('create',text)
  assert.equal(result.status,'draft_saved')
  assert.equal(result.sent,false)
  assert(!JSON.stringify(result).includes(text))
  assert.equal((await invoke({action,target:entry.target,value:text},!entry.web)).status,'scope_denied')
 }
 assert.equal((await admin('draftList',{id})).drafts.length,extraDrafts.length)
 assert((await save(null)).ok)
 assert.deepEqual(await targets(true),defaultDrafts)
 for(const file of ['gateway.html','remote.html']){
  for(const [,script] of readFileSync(file,'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(script)
 }
 const exe=join(work,'AppCommands')
 for(const [cmd,args] of [['swiftc',['-parse-as-library','iPhone/NeoPhone/Gateway.swift','iPhone/NeoPhone/Capabilities.swift','iPhone/Tests/AppCommands.swift','-o',exe]],[exe,[]]]){
  const r=spawnSync(cmd,args,{encoding:'utf8',env:{...process.env,DEVELOPER_DIR:'/Applications/Xcode.app/Contents/Developer'}})
  assert.equal(r.status,0,r.stderr)
  if(r.stdout)console.log(r.stdout.trim())
 }
 console.log('Extra Mac apps, opt-in draft targets and separate web/AI access passed')
}finally{rmSync(work,{recursive:true,force:true})}
