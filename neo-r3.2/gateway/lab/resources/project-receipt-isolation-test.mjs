import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {workspaceHost} from './workspace.mjs'
import {projectGrant,beginProjectCheck} from '../../project-status.mjs'

const root=await mkdtemp(join(tmpdir(),'neo-receipt-isolation-'))
const projectDir=join(root,'project'),stateDir=join(root,'state')
await mkdir(projectDir);await mkdir(stateDir)
await writeFile(join(projectDir,'catalog.mjs'),'export const sample = 1\n')
const project=await projectGrant(projectDir)
const host=workspaceHost(stateDir)
const clients=[]
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
async function connect(account){
 const server=new McpServer({name:'fixture',version:'1'})
 const control=host.bind(server,{account,agent:'muse',session:randomUUID(),grant:account},()=>true)
 control.summary(project)
 const client=new Client({name:account,version:'1'})
 const [a,b]=InMemoryTransport.createLinkedPair()
 await server.connect(a);await client.connect(b)
 clients.push(client)
 return {client,control}
}
async function call(client,name,args={}){
 const result=await client.callTool({name:`neo_${name}`,arguments:args})
 const text=result.content[0].text
 assert(!text.includes(root)&&!text.includes('catalog.mjs'))
 return JSON.parse(text)
}
try{
 const receiptId=randomUUID()
 const scoped={...project,id:digest(['account-a','muse','account-a',project.id,project.identity])}
 const finish=await beginProjectCheck(stateDir,scoped,'test',receiptId,'js_syntax')
 await finish(0)
 const a=await connect('account-a'),b=await connect('account-b')
 const progressA=await call(a.client,'project_progress')
 assert.equal(progressA.state,'recorded')
 assert.equal(progressA.receiptId,receiptId)
 assert.equal((await call(a.client,'project_receipt',{receiptId})).status,'verified')
 assert.equal((await call(b.client,'project_progress')).state,'no_record')
 assert.equal((await call(b.client,'project_receipt',{receiptId})).status,'not_found')
 const reconnected=await connect('account-a')
 assert.equal((await call(reconnected.client,'project_receipt',{receiptId})).status,'verified')
 console.log('Project receipt isolation passed: same project path, separate grants, same-account reconnect and owner-only verification')
}finally{
 host.close()
 await Promise.all(clients.map(client=>client.close()))
 await rm(root,{recursive:true,force:true})
}
