import assert from 'node:assert/strict'
import {mkdir,mkdtemp,rm,writeFile,unlink} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {projectGrant,projectStatus,beginProjectCheck} from '../../project-status.mjs'
import {projectSummary} from './summary.mjs'
const root=await mkdtemp(join(tmpdir(),'neo-summary-'))
const client=new Client({name:'sample',version:'1'})
try{
 const path=join(root,'project'),dir=join(root,'state')
 await mkdir(path);await mkdir(dir)
 const save=(file,value)=>writeFile(join(path,file),value)
 await save('secret.js','PRIVATE')
 await save('delete.txt','PRIVATE')
 const grant=await projectGrant(path)
 let enabled=true
 const server=new McpServer({name:'fixture',version:'1'})
 projectSummary(server,{dir,grant,valid:()=>enabled})
 const [a,b]=InMemoryTransport.createLinkedPair()
 await server.connect(a);await client.connect(b)
 async function inspect(){
  const raw=(await client.callTool({name:'neo_project_summary',arguments:{}})).content[0].text
  assert(!raw.includes(root)&&!/PRIVATE|secret.js|delete.txt/.test(raw))
  return JSON.parse(raw)
 }
 async function progress(){
  const raw=(await client.callTool({name:'neo_project_progress',arguments:{}})).content[0].text
  assert(!raw.includes(root)&&!/PRIVATE|secret.js|delete.txt|team|branch|commit/.test(raw))
  return JSON.parse(raw)
 }
 async function receipt(receiptId){
  const raw=(await client.callTool({name:'neo_project_receipt',arguments:{receiptId}})).content[0].text
  assert(!raw.includes(root)&&!/PRIVATE|secret.js|delete.txt|team|branch|commit/.test(raw))
  return JSON.parse(raw)
 }
 const initialProgress=await progress()
 assert.equal(initialProgress.repository,'no_repository')
 assert.equal(initialProgress.state,'no_record')
 const initial=await inspect()
 assert.equal(initial.git.status,'no_repository')
 assert.equal(initial.delta.status,'baseline')
 assert.equal(initial.evidence,'missing')
 await mkdir(join(path,'.git/refs/heads/team'),{recursive:true})
 await save('.git/HEAD','ref: refs/heads/team/sample')
 await save('.git/refs/heads/team/sample','a'.repeat(40))
 const finish=await beginProjectCheck(dir,grant,'test',undefined,'js_syntax')
 await finish(0)
 const recorded=await progress()
 assert.equal(recorded.state,'recorded')
 assert.equal(recorded.result,'passed')
 assert.equal(recorded.check,'js_syntax')
 assert.match(recorded.receiptId,/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/)
 const receiptId=recorded.receiptId
 const verifiedReceipt=await receipt(receiptId)
 assert.equal(verifiedReceipt.status,'verified')
 assert.equal(verifiedReceipt.receiptId,receiptId)
 assert.equal(verifiedReceipt.result,'passed')
 assert.equal((await receipt('22222222-2222-4222-8222-222222222222')).status,'not_found')
 const verified=await inspect()
 assert.equal(verified.git.branch,'team/sample')
 assert.equal(verified.evidence,'snapshot_match')
 assert.equal((await projectStatus(dir,grant,()=>true)).git.branch,undefined)
 await save('secret.js','PRIVATE2')
 await unlink(join(path,'delete.txt'))
 await save('added.txt','PRIVATE')
 const history=await progress()
 assert.equal(history.state,'historical')
 assert(!history.result)
 assert(!history.receiptId)
 assert.equal((await receipt(receiptId)).status,'stale_receipt')
 assert.equal((await receipt('33333333-3333-4333-8333-333333333333')).status,'not_found')
 const changed=await inspect()
 assert.equal(changed.evidence,'stale')
 assert.deepEqual(changed.delta,{status:'compared',since:initial.delta.at,added:1,removed:1,modified:1})
 await save('.git/HEAD','a'.repeat(40))
 assert.equal((await inspect()).git.status,'detached')
 await mkdir(join(path,'sub/'.repeat(14)),{recursive:true})
 assert.equal((await progress()).state,'incomplete')
 const partial=await inspect()
 assert.equal(partial.evidence,'incomplete')
 assert.deepEqual(partial.delta,{status:'incomplete'})
 enabled=false
 assert(!(await progress()).ok)
 assert(!(await inspect()).ok)
 assert.equal((await receipt(receiptId)).status,'scope_denied')
 enabled=true
 assert(!(await inspect()).ok)
 console.log('N08 passed: missing Git, branch, detached, filtered counts, stale checks, partial scan, no source, session revocation')
}finally{await client.close();await rm(root,{recursive:true,force:true})}
