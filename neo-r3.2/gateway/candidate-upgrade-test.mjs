// Exercise actual old and candidate gateway modules against disposable state only.
import assert from 'node:assert/strict'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {randomBytes,createHash} from 'node:crypto'
import {mkdtemp,mkdir,rm,rename,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
const [previous,candidate]=process.argv.slice(2)
assert(previous&&candidate&&resolve(previous)!==resolve(candidate))
const home=await mkdtemp(join(tmpdir(),'neo-upgrade-'))
const dir=join(home,'prefs'),path=join(home,'sample')
const random=()=>randomBytes(32).toString('hex')
const digest=t=>createHash('sha256').update(t).digest('hex')
const key=random(),trusted=random()
process.env.HOME=home
process.env.NEO_TEST_DIR=dir
const origin='https://fixture.invalid'
async function boot(bundle){
 const load=file=>import(pathToFileURL(join(bundle,'Contents/Resources',file)).href)
 const {createRelay}=await load('relay.mjs')
 const {grantStore}=await load('connect/grants.mjs')
 const gw=createRelay(()=>({ai:{enabled:true},rights:{},labels:{}}),null,async()=>({ok:true,path}))
 const grants=grantStore(dir,id=>gw.account(id))
 grants.bind(origin,key)
 const admin=async(op,b={})=>gw.handle('manage',{op,revision:(await gw.handle('manage',{op:'list'})).revision,...b})
 return {gw,grants,admin}
}
try{
 await mkdir(dir);await mkdir(path)
 await writeFile(join(path,'fixture.md'),'temporary')
 let app=await boot(previous)
 const allowed=['mac.launch','phone.open']
 const id=(await app.admin('create',{name:'demo',remote:true,allow:allowed})).clients[0].id
 const local=await app.admin('create',{name:'local',allow:[]})
 const localId=local.clients.at(-1).id
 const credential=local.issued.mcpServers.neo.env.NEO_GATEWAY_KEY
 const discover=()=>app.gw.handle('discover',{credential})
 function issue(persistent){
  const a=app.grants.grant(id,allowed,'https://agent.meta.ai/api/hatch/oauth/callback','fixture',persistent)
  const token=random()
  assert(app.grants.change('agentIssue',{access:digest(token),refresh:random(),clientId:'fixture',registration:'fixture'},a.key).ok)
  return token
 }
 const live=issue(true),expiring=issue(false),revoked=issue(false)
 const snapshot=token=>{
  const {publicId,allow,until,accessUntil,persistent}=app.grants.lookup(token)
  return {publicId,allow,until,accessUntil,persistent}
 }
 const before=[snapshot(live),snapshot(expiring)]
 assert(app.grants.signIn(id,trusted,true).ok)
 const check=()=>{
  assert.deepEqual([snapshot(live),snapshot(expiring)],before)
  assert.equal(app.grants.device(trusted).id,id)
 }
 app=await boot(candidate)
 check()
 assert.equal(app.grants.lookup(live).project,undefined)
 assert.equal(app.grants.lookup(live).resource,undefined)
 assert.equal((await discover()).projectStatus,undefined)
 assert.equal((await app.gw.handle('project',{credential})).status,'scope_denied')
 assert((await app.admin('pickProject',{id:localId})).ok)
 assert.equal((await discover()).projectCheck,undefined)
 assert.equal((await app.gw.handle('projectJob',{credential,input:{}})).status,'scope_denied')
 assert((await app.admin('forgetProject',{id:localId})).ok)
 assert(app.grants.revoke(snapshot(revoked).publicId))
 app=await boot(previous)
 check()
 assert.equal(app.grants.lookup(revoked),undefined)
 assert((await discover()).ok)
 assert((await app.admin('update',{id:localId,allow:[]})).ok)
 assert(app.grants.signOut(id).ok)
 app=await boot(candidate)
 assert(app.grants.isPaused(live))
 assert.equal(app.grants.device(trusted),undefined)
 assert.equal(app.grants.lookup(revoked),undefined)
 assert(app.grants.signIn(id,random(),true).ok)
 assert.deepEqual([snapshot(live),snapshot(expiring)],before)
 assert.equal((await discover()).projectStatus,undefined)
 assert.equal(app.grants.lookup(live).resource,undefined)
 assert.equal(app.grants.lookup(live).project,undefined)
 assert.equal(app.grants.lookup(revoked),undefined)
 assert(!(await readFile(join(dir,'agent-grants-v1.json'),'utf8')).includes(live))
 console.log('Old → candidate → old → candidate: scope, expiry, sign-out, independent revoke and default-deny checks passed')
}finally{await rm(home,{recursive:true,force:true})}
