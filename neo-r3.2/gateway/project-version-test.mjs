import assert from 'node:assert/strict'
import {mkdtemp,mkdir,writeFile,readFile,rm,rename,symlink} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {projectJobs} from './project-jobs.mjs'
import {projectGrant} from './project-status.mjs'
import {registerGateway} from './gateway.mjs'

const root=await mkdtemp(join(tmpdir(),'neo-version-'))
const dir=join(root,'state'),path=join(root,'project'),file='example.mjs'
const source=join(path,file),ledger=join(dir,'project-jobs.json')
const client=new Client({name:'fixture',version:'1'})
try{
 await mkdir(dir);await mkdir(path)
 const original='export const fixtureValue=1\n'
 await writeFile(source,original)
 await writeFile(join(path,'other.mjs'),original)
 const grant={...await projectGrant(path),checks:true,preview:true}
 let now=Date.now(),active=true
 const boot=()=>projectJobs(dir,{clock:()=>now})
 let jobs=boot()
 const server=new McpServer({name:'neo-lab',version:'1'})
 process.env.NEO_GATEWAY_KEY=randomUUID()
 registerGateway(server,{guarded:fn=>fn,reply:(r,isError)=>({isError,content:[{type:'text',text:JSON.stringify(r)}]}),
  request:(route,{input})=>{
   assert.equal(route,'gateway/projectJob')
   return jobs(grant,input,()=>active)
  }})
 const [a,b]=InMemoryTransport.createLinkedPair()
 await server.connect(a);await client.connect(b)
 async function invoke(input){
  const result=await client.callTool({name:'neo_project_job',arguments:input})
  const raw=result.content[0].text
  assert(!raw.includes(root))
  assert.doesNotMatch(raw,/example\.mjs|fixtureValue|Digest|fingerprint|workspace/)
  return JSON.parse(raw)
 }
 const status=(requestId,extra={})=>invoke({operation:'status',requestId,...extra})
 async function finish(operation,extra={}){
  const requestId=randomUUID()
  assert.equal((await invoke({operation,file,requestId,...extra})).status,'running')
  for(let i=0;i<200;i++){
   const r=await status(requestId)
   if(r.status!=='running')return r
   await wait(20)
  }
  throw Error('timeout')
 }
 const syntax=await finish('syntax'),id=syntax.requestId
 assert.equal(syntax.status,'passed')
 assert.equal(syntax.sourceVersion,'matching')
 assert.equal(syntax.appliesToCurrentFile,true)
 assert.equal(syntax.checkedScope,'original')
 const copy=await finish('preview',{line:1,replacement:'export const fixtureValue=3'})
 assert.equal(copy.status,'passed')
 assert.equal(copy.checkedScope,'isolated_copy')
 assert.equal(copy.sourceVersion,'matching')
 assert.equal(copy.appliesToCurrentFile,false)
 grant.preview=false
 assert.equal((await status(copy.requestId)).status,'scope_denied')
 grant.preview=true
 await writeFile(source,original.replace('1','2'))
 const stale=await status(id)
 assert.equal(stale.status,'passed')
 assert.equal(stale.sourceVersion,'changed')
 assert.equal(stale.appliesToCurrentFile,false)
 assert.equal((await status(copy.requestId)).sourceVersion,'changed')
 const stored=await readFile(ledger,'utf8')
 assert.doesNotMatch(stored,/example\.mjs|fixtureValue/)
 jobs=boot()
 assert.equal((await status(id)).sourceVersion,'unknown')
 assert.equal((await status(id,{file})).sourceVersion,'changed')
 assert.equal((await status(id,{file:'other.mjs'})).status,'file_mismatch')
 assert.equal((await status(id,{file:'../example.mjs'})).status,'invalid_input')
 await rename(source,source+'.old')
 assert.equal((await status(id,{file})).sourceVersion,'unavailable')
 await symlink(join(path,'other.mjs'),source)
 assert.equal((await status(id,{file})).sourceVersion,'unavailable')
 await rm(source)
 await writeFile(source,original)
 assert.equal((await status(id,{file})).appliesToCurrentFile,true)
 assert.equal((await status(copy.requestId,{file})).appliesToCurrentFile,false)
 assert.equal(await readFile(ledger,'utf8'),stored)
 const legacy=JSON.parse(stored)
 for(const row of legacy){delete row.fileDigest;delete row.baseDigest}
 await writeFile(ledger,JSON.stringify(legacy))
 jobs=boot()
 assert.equal((await status(id,{file})).sourceVersion,'unknown')
 assert.equal((await status(id,{file})).appliesToCurrentFile,false)
 await writeFile(ledger,stored)
 jobs=boot()
 const query={operation:'status',requestId:id,file}
 assert.equal(jobs({...grant,id:randomUUID()},query,()=>true).status,'not_found')
 const pending=jobs(grant,query,()=>active)
 active=false
 assert.equal((await pending).status,'revoked')
 active=true
 const expiring=jobs(grant,query,()=>true)
 now+=86400000
 assert.equal((await expiring).status,'expired')
 assert.equal((await status(id,{file})).status,'not_found')
 console.log('M08a passed: MCP syntax and preview, equal-size change, restart, file mismatch, symlink, grant, revoke, expiry, no replay')
}finally{
 await client.close()
 await rm(root,{recursive:true,force:true})
}
