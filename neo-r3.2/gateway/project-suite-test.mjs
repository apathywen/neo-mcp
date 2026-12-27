import assert from 'node:assert/strict'
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import {projectGrant,projectStatus} from './project-status.mjs'
import {projectJobs} from './project-jobs.mjs'
import {runSuite,suite} from './project-suite.mjs'
const root=await mkdtemp(join(tmpdir(),'neo-suite-'))
try{
 const dir=join(root,'state'),path=join(root,'app'),file='catalog.mjs'
 await mkdir(dir);await mkdir(path)
 const original=await readFile(new URL('./catalog.mjs',import.meta.url),'utf8')
 const line=original.split('\n').findIndex(s=>s.startsWith('export const canonical='))+1
 const correct=original.split('\n')[line-1]
 const broken="export const canonical=name=>undefined"
 const changed=original.replace(correct,broken)
 await writeFile(join(path,file),original)
 const g={...await projectGrant(path),checks:true,preview:true}
 const valid=()=>true,run=projectJobs(dir)
 const request=(args={})=>({file,requestId:randomUUID(),operation:'regression',...args})
 const poll=async input=>{
  for(let i=0;i<300;i++){
   const row=await run(g,{requestId:input.requestId,operation:'status'},valid)
   if(row.status!=='running')return row
   await wait(20)
  }
  throw Error('timeout')
 }
 const execute=async input=>{
  assert.equal(run(g,input,valid).status,'running')
  return poll(input)
 }
 assert.equal(run(g,request(),valid).status,'scope_denied')
 g.regression=true
 assert.equal(run(g,request({file:'other.js'}),valid).status,'scope_denied')
 const dispatchFile='direct.mjs'
 const content=await readFile(new URL('./direct.mjs',import.meta.url),'utf8')
 await writeFile(join(path,dispatchFile),content)
 const dispatchTask=request({file:dispatchFile,line:content.split('\n').findIndex(x=>x.includes("status:'launch_requested'"))+1,replacement:" if(kind==='launch')return reply({status:'launch_verified'})"})
 assert.equal(run(g,dispatchTask,valid).status,'scope_denied')
 g.dispatch=true
 const dispatchResult=await execute(dispatchTask)
 assert.equal(dispatchResult.status,'failed')
 assert.equal(dispatchResult.tests.baseline.passed,12)
 assert.deepEqual(dispatchResult.tests.candidate.failures,[7,12])
 assert.equal(dispatchResult.sourceVersion,'matching')
 assert(!JSON.stringify(dispatchResult).includes('Digest'))
 const restored=projectJobs(dir)
 const replay=async()=>restored(g,{operation:'status',requestId:dispatchTask.requestId},valid)
 assert.equal((await replay()).sourceVersion,'matching')
 await writeFile(join(path,dispatchFile),content+'\n')
 assert.equal((await replay()).sourceVersion,'changed')
 assert.equal((await restored(g,dispatchTask,valid)).sourceVersion,'changed')
 await rm(join(path,dispatchFile))
 assert.equal((await replay()).sourceVersion,'unavailable')
 g.dispatch=false
 assert.equal((await replay()).status,'scope_denied')
 console.log('Direct dispatch 12/12, false-success regression detected, restart version checks and revoke passed')
 const baseline=await execute(request())
 assert.equal(baseline.tests.baseline.passed,12)
 assert.equal(baseline.tests.candidate,null)
 assert.equal((await projectStatus(dir,g,valid)).lastCheck.check,suite)
 const bad=await execute(request({line,replacement:broken}))
 assert.equal(bad.status,'failed')
 assert.equal(bad.tests.baseline.passed,12)
 assert.equal(bad.tests.candidate.passed,2)
 assert.equal(await readFile(join(path,file),'utf8'),original)
 await writeFile(join(path,file),changed)
 const good=await execute(request({line,replacement:correct}))
 assert.equal(good.status,'passed')
 assert.equal(good.tests.baseline.passed,2)
 assert.equal(good.tests.candidate.passed,12)
 const review=await run.review(g,valid)
 assert.equal(review.requestId,good.requestId)
 assert.notEqual(review.base,review.candidate)
 assert.equal(review.current,true)
 assert.equal((await projectStatus(dir,g,valid)).lastCheck.status,'stale')
 assert.equal(await readFile(join(path,file),'utf8'),changed)
 assert.equal((await runSuite('import fs from "node:fs";export const canonical=()=>fs')).status,'evaluation_error')
 assert.equal((await runSuite('export const canonical=()=>process.env')).status,'evaluation_error')
 assert.equal((await runSuite('export const other=1')).status,'missing_export')
 assert.equal((await runSuite('while(true){}')).status,'timeout')
 const abort=new AbortController()
 const result=runSuite('while(true){}',abort.signal)
 abort.abort()
 assert.equal((await result).status,'cancelled')
 await rm(join(path,file))
 assert.equal((await execute(request())).status,'source_unavailable')
 console.log('Routa catalog QuickJS suite: real module 12/12, broken 2/12, repair 12/12, access, isolation, timeout, cancellation and missing module passed')
}finally{await rm(root,{recursive:true,force:true})}
