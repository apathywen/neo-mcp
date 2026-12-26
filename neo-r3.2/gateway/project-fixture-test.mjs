// Integration fixture only. Both versions and the test are pinned here.
// Never execute user projects, AI-supplied text or arbitrary tests.
import assert from 'node:assert/strict'
import {mkdir,mkdtemp,writeFile,readFile,rm,readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {randomUUID} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'
import {projectGrant} from './project-status.mjs'
import {projectJobs} from './project-jobs.mjs'
const root=await mkdtemp(join(tmpdir(),'neo-regression-'))
try{
 const dir=join(root,'private'),project=join(root,'project'),copy=join(root,'isolated')
 for(const folder of [dir,project,copy])await mkdir(folder)
 const file='sum.mjs',original='export function sum(a,b){\n  return a-b\n}\n',replacement='  return a+b'
 await writeFile(join(project,file),original)
 await writeFile(join(copy,file),original)
 await writeFile(join(copy,'sum.test.mjs'),"import assert from 'node:assert/strict'; import {sum} from './sum.mjs'; assert.equal(sum(5,3),8); assert.equal(sum(0,-4),-4)")
 const test=()=>spawnSync(process.execPath,['--test','sum.test.mjs'],{cwd:copy,env:{},timeout:5000,encoding:'utf8'})
 const before=test()
 assert.equal(before.status,1)
 assert.match(before.stdout,/ERR_ASSERTION/)
 const g={...await projectGrant(project),checks:true,preview:true},valid=()=>true
 const jobs=projectJobs(dir),requestId=randomUUID()
 const input={file,requestId,operation:'preview',line:2,replacement}
 assert.equal(jobs(g,input,valid).status,'running')
 let receipt
 for(let i=0;i<200;i++){
  receipt=await jobs(g,{operation:'status',requestId},valid)
  if(receipt.status!=='running')break
  await wait(20)
 }
 assert.equal(receipt.status,'passed')
 assert(!JSON.stringify(receipt).includes(replacement))
 assert.equal((await jobs.review({...g,id:randomUUID()},valid)).status,'no_preview')
 const diff=await jobs.review(g,valid)
 assert.equal(diff.current,true)
 assert.equal(diff.requestId,requestId)
 assert.match(diff.diff,/@@ -2 \+2 @@/)
 assert(!diff.diff.includes('export function'))
 const patched=spawnSync('/usr/bin/patch',['-s','-f',file],{input:diff.diff,env:{PATH:'/usr/bin:/bin'},cwd:copy,timeout:5000})
 assert.equal(patched.status,0)
 assert.equal(await readFile(join(copy,file),'utf8'),'export function sum(a,b){\n  return a+b\n}\n')
 assert.equal(test().status,0)
 assert.equal(await readFile(join(project,file),'utf8'),original)
 await writeFile(join(project,file),original+'\n')
 assert.equal((await jobs.review(g,valid)).current,false)
 jobs.forget(g)
 assert.equal((await jobs.review(g,valid)).status,'no_preview')
 const log=join(dir,'project-jobs.json')
 const [record]=JSON.parse(await readFile(log,'utf8'))
 const debris=join(dir,'.neo-check-'+record.workspace)
 await mkdir(debris)
 await writeFile(join(debris,'leftover'),'sample')
 await writeFile(log,JSON.stringify([{...record,status:'running'}]))
 projectJobs(dir)
 assert.deepEqual(await readdir(dir),['project-jobs.json'])
 console.log('Fixed node:test regression failed before, passed after isolated patch. Original unchanged, stale diff detected, interrupted workspace cleaned.')
}finally{await rm(root,{recursive:true,force:true})}
