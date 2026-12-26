import assert from 'node:assert/strict'
import {mkdtemp,mkdir,readFile,writeFile,rm,readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {randomUUID} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {projectGrant} from '../../project-status.mjs'
import {projectJobs} from '../../project-jobs.mjs'
import {patchRunner} from './patch.mjs'
const root=await mkdtemp(join(tmpdir(),'neo-patch-'))
const dir=join(root,'state'),path=join(root,'fixture'),file='catalog.mjs'
const state=join(dir,'project-jobs.json')
const clients=[]
let now=Date.now(),enabled=true
async function connect(runner,g){
 const s=new McpServer({name:'test',version:'1'})
 runner.register(s,g,()=>enabled)
 const c=new Client({name:'fixture',version:'1'})
 const [a,b]=InMemoryTransport.createLinkedPair()
 await s.connect(a);await c.connect(b)
 clients.push(c)
 const call=async(name,args)=>{
  const r=await c.callTool({name:'neo_patch_'+name,arguments:args})
  const raw=r.content[0].text
  if(r.isError&&!raw.startsWith('{'))return {ok:false,status:'schema'}
  assert.doesNotMatch(raw,/PRIVATE|Digest|replacement|candidateDigest|fingerprint|--- original|neo-patch-/)
  return JSON.parse(raw)
 }
 const status=({requestId},operation='status')=>call('receipt',{operation,requestId})
 const poll=async input=>{
  for(let i=0;i<300;i++){
   const r=await status(input)
   if(r.status!=='running')return r
   await wait(20)
  }
  throw Error('task timeout')
 }
 return {status,poll,progress:({requestId})=>call('progress',{requestId}),start:input=>call('check',input),close:()=>c.close()}
}
try{
 await mkdir(dir);await mkdir(path)
 const lines=(await readFile(new URL('../../catalog.mjs',import.meta.url),'utf8')).trimEnd().split('\n')
 const first=lines.findIndex(x=>x.startsWith('const normalize='))
 const last=lines.findIndex(x=>x.startsWith('export const canonical='))
 assert(first>0&&last>first)
 const edits=[first,last].map(i=>({line:i+1,replacement:lines[i]+' // PRIVATE'}))
 lines[first]='const normalize=s=>s'
 lines[last]='export const canonical=name=>undefined'
 const source=lines.join('\r\n')+'\r\n'
 const original=join(path,file)
 await writeFile(original,source)
 const g={...await projectGrant(path),checks:true,preview:true,regression:true}
 const fresh=()=>patchRunner(dir,{clock:()=>now})
 let runner=fresh()
 const version=runner.pin(g,file,source)
 const make=(fields={})=>({requestId:randomUUID(),version,file,edits,...fields})
 let c=await connect(runner,g)
 const one=make()
 assert.equal(projectJobs(dir)(g,{operation:'regression',file,requestId:one.requestId,patch:{edits,version}},()=>true).status,'invalid_input')
 for(const fields of [{file:'../catalog.mjs'},{version:randomUUID()},{file:'direct.mjs'},{edits:[edits[1],edits[0]]},{edits:[edits[0],edits[0]]},{edits:[{line:1,replacement:'a\nb'}]},{edits:Array(13).fill(edits[0])},{edits:Array.from({length:10},(_,i)=>({line:i+1,replacement:'A'.repeat(490)}))}]){
  assert.equal((await c.start(make(fields))).ok,false)
 }
 const outside=make({edits:[{line:lines.length+1,replacement:'x'}]})
 await c.start(outside)
 assert.equal((await c.poll(outside)).status,'invalid_line')
 assert.equal((await c.start(one)).status,'running')
 await c.close()
 c=await connect(runner,g)
 const result=await c.poll(one)
 assert.equal(result.status,'passed')
 assert.equal(result.guidance.phase,'completed')
 const progress=await c.progress(one)
 assert.equal(progress.state,'finished')
 assert.equal(progress.copy.passed,12)
 assert.equal(progress.difference.check,'neo_catalog_v1')
 assert.deepEqual(progress.difference.fixed.map(x=>x.index),result.tests.baseline.failures)
 assert(!progress.difference.introduced.length&&!progress.difference.persistent.length)
 assert.equal(progress.original.passed,result.tests.baseline.passed)
 assert.deepEqual(progress.original.failedCases,result.tests.baseline.failures)
 assert.equal(result.tests.candidate.passed,12)
 assert(result.tests.baseline.passed<12)
 assert.equal(result.sourceVersion,'matching')
 assert.deepEqual(result.changedLines,edits.map(x=>x.line))
 assert.equal((await c.start(one)).finishedAt,result.finishedAt)
 assert.equal((await c.start({...one,edits:[edits[0]]})).status,'request_conflict')
 const diff=await runner.review(g,()=>enabled)
 assert(diff.current&&diff.diff.includes('PRIVATE')&&diff.requestId===one.requestId)
 assert.equal((await runner.review({...g,regression:false},()=>true)).status,'scope_denied')
 assert.equal(await readFile(original,'utf8'),source)
 const other=await connect(runner,{...g,id:randomUUID()})
 assert.equal((await other.progress(one)).state,'not_found')
 assert.equal((await other.status(one)).status,'not_found')
 assert.equal((await other.start(make())).status,'stale_version')
 const bad=make({edits:[{line:last+1,replacement:'export const canonical=;'}]})
 await c.start(bad)
 assert.equal((await c.poll(bad)).status,'syntax_failed')
 assert.equal((await c.progress(bad)).state,'syntax_failed')
 await writeFile(original,source+'\r\n')
 const stale=make()
 await c.start(stale)
 assert.equal((await c.poll(stale)).status,'stale_version')
 assert.equal((await c.progress(one)).state,'historical')
 assert(!(await c.progress(one)).difference)
 assert.equal((await c.status(one)).sourceVersion,'changed')
 assert.equal((await c.status(one)).guidance.phase,'historical')
 assert(!(await runner.review(g,()=>true)).current)
 await writeFile(original,source)
 console.log('N09 passed: original pinned, two CRLF edits, fixed regression, Mac-only diff, source intact, bounds, syntax, stale and cross-grant rejection')
 const stop=make()
 await c.start(stop)
 await c.status(stop,'cancel')
 assert.equal((await c.poll(stop)).status,'cancelled')
 enabled=false
 assert.equal((await c.status(one)).status,'scope_denied')
 enabled=true
 assert.equal((await readdir(dir)).filter(f=>f.startsWith('.neo-check-')).length,0)
 const raw=await readFile(state,'utf8')
 assert.doesNotMatch(raw,/PRIVATE|canonical|replacement|catalog\.mjs/)
 const rows=JSON.parse(raw)
 assert.equal(rows.filter(r=>r.requestId===one.requestId).length,1)
 // Reproduce the durable state immediately preceding a crash, with no worker alive.
 const orphan=make()
 rows.push({...rows[0],workspace:randomUUID(),requestId:orphan.requestId,status:'running'})
 await writeFile(state,JSON.stringify(rows))
 await c.close()
 runner=fresh()
 c=await connect(runner,g)
 assert.equal((await c.status(orphan)).status,'interrupted')
 assert.equal((await c.status(orphan)).guidance.autoRetry,false)
 assert.equal((await c.status(stop)).status,'cancelled')
 assert.equal((await c.start(one)).finishedAt,result.finishedAt)
 assert.equal((await runner.review(g,()=>true)).status,'no_preview')
 now+=900001
 assert.equal((await c.start(make())).status,'stale_version')
 now+=86400000
 assert.equal((await c.status(one)).status,'expired')
 assert.equal((await c.start(one)).status,'expired')
 assert(!JSON.parse(await readFile(state,'utf8')).some(r=>r.tests||r.fingerprint))
 now+=86400000
 assert.equal((await c.status(one)).status,'not_found')
 assert.equal(await readFile(original,'utf8'),source)
 const revokedVersion=runner.pin(g,file,source)
 const withdrawn=make({version:revokedVersion})
 assert.equal((await c.start(withdrawn)).status,'running')
 runner.forget(g)
 assert.equal((await c.status(withdrawn)).status,'scope_denied')
 for(let i=0;i<200;i++){
  const stored=JSON.parse(await readFile(state,'utf8')).find(r=>r.requestId===withdrawn.requestId)
  if(stored.status!=='running'){assert.equal(stored.status,'revoked');break}
  await wait(10)
 }
 assert.equal(JSON.parse(await readFile(state,'utf8')).find(r=>r.requestId===withdrawn.requestId).status,'revoked')
 assert.equal((await runner.review(g,()=>true)).status,'scope_denied')
 console.log('N10 passed: reconnect by ID, deduplication, restart, simulated interruption, cancel, revocation, metadata-only expiry and purge')
}finally{
 await Promise.all(clients.map(c=>c.close()))
 await rm(root,{recursive:true,force:true})
}
