import {strict as assert} from 'node:assert'
import {mkdtemp,mkdir,writeFile,symlink,rename,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {projectGrant,projectStatus,beginProjectCheck} from './project-status.mjs'
import {createRelay} from './relay.mjs'
const root=await mkdtemp(join(tmpdir(),'neo-project-'))
const path=join(root,'sample'),dir=process.env.NEO_TEST_DIR=join(root,'state')
try{
 await mkdir(path);await mkdir(dir)
 await writeFile(join(path,'private.js'),'// sample-only')
 await symlink(root,join(path,'external'))
 await writeFile(join(path,'.env'),'no')
 const p=await projectGrant(path)
 const read=()=>projectStatus(dir,p,()=>true)
 const initial=await read()
 assert.equal(initial.git.status,'no_repository')
 assert.equal(initial.files,1)
 assert.equal(initial.lastCheck.status,'missing')
 assert.equal(initial.changesSinceGrant,'unchanged')
 assert.doesNotMatch(JSON.stringify(initial),/private.js|sample-only|external|neo-project-/)
 const finish=await beginProjectCheck(dir,p,'test')
 const run=await import('node:child_process')
 const check=run.spawnSync(process.execPath,['--check',join(path,'private.js')])
 assert.equal(check.status,0)
 await finish(check.status)
 assert.equal((await read()).lastCheck.status,'snapshot_match')
 await writeFile(join(path,'private.js'),'changed')
 assert.equal((await read()).lastCheck.status,'stale')
 assert.equal((await read()).changesSinceGrant,'changed')
 assert.equal((await projectStatus(dir,p,()=>false)).status,'revoked')
 const git=(...args)=>execFileSync('/usr/bin/git',args,{cwd:path,env:{HOME:root,PATH:'/usr/bin:/bin',GIT_CONFIG_NOSYSTEM:'1'}}).toString().trim()
 git('init','-q')
 git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','--allow-empty','-qm','test')
 const commit=git('rev-parse','HEAD')
 assert.equal((await read()).git.commit,commit)
 git('pack-refs','--all')
 assert.equal((await read()).git.commit,commit)
 const open=()=>createRelay(()=>({ai:{enabled:true},rights:{},labels:{}}),null,async(name,type)=>{
  assert.equal(type,'project')
  return {ok:true,path}
 })
 let gateway=open()
 const admin=async(op,b={})=>gateway.handle('manage',{op,revision:(await gateway.handle('manage',{op:'list'})).revision,...b})
 const c=await admin('create',{name:'fixture',allow:[]})
 const id=c.clients[0].id,credential=c.issued.mcpServers.neo.env.NEO_GATEWAY_KEY
 const status=()=>gateway.handle('project',{credential})
 assert.equal((await status()).status,'scope_denied')
 assert.ok((await admin('pickProject',{id})).ok)
 gateway=open()
 assert.equal((await status()).git.commit,commit)
 assert.equal((await gateway.handle('resource',{credential,query:'sample'})).status,'scope_denied')
 await rename(path,path+'-old');await mkdir(path)
 assert.equal((await status()).status,'project_unavailable')
 await admin('forgetProject',{id})
 assert.equal((await status()).status,'scope_denied')
 console.log('Project status: real Git, packed refs, no repository, stale check, no source or paths, separate grants, restart and revoke passed')
}finally{await rm(root,{recursive:true,force:true})}
