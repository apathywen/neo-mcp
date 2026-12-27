import {hub} from '../connect/hub.mjs'
import {readFileSync} from 'node:fs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'
const cfg=JSON.parse(readFileSync(process.env.NEO_TEST_DIR+'/connect.json'))
const root='http://127.0.0.1:28742'
assert.equal(cfg.origin,'http://127.0.0.1:28750')
const hubServer=hub(cfg)
hubServer.listen(28750,'127.0.0.1')
const post=async(path,b)=>await (await fetch(root+'/'+path,{method:'POST',headers:{Origin:root,'X-Routa':'1'},body:JSON.stringify(b)})).json()
const manage=b=>post('gateway/manage',b)
try{
 const s=await post('state',{})
 assert((await post('permission',{session:s.version,id:'计算器',paired:false,enable:true})).ok)
 let view
 for(let i=0;i<80;i++){
  view=await manage({op:'list'})
  if(view.remote?.connect==='online')break
  await wait(150)
 }
 assert.equal(view.remote.connect,'online')
 const created=await manage({op:'create',revision:view.revision,name:'Swift',remote:true,phoneAllow:['files'],allow:['mac.launch','phone.open']})
 const invite=await manage({op:'invite',id:created.clients.at(-1).id})
 const registration=await fetch(cfg.origin+'/register',{method:'POST',headers:{Origin:cfg.origin,'X-Routa-Remote':'1'},body:JSON.stringify({invite:invite.url.split('#')[1],user:'testmac',password:'neo-local-test-password'})})
 assert((await registration.json()).ok)
 if(process.env.NEO_SIM_PREVIEW==='1'){
  const {runPreview}=await import('../iPhone/Tests/preview.mjs')
  await runPreview(manage,created.clients.at(-1).id)
 }else{
 const {stdout}=await promisify(execFile)(process.env.NEO_SWIFT_SMOKE,[],{timeout:45000})
 console.log(stdout)
 }
}finally{hubServer.close();hubServer.closeAllConnections()}
