import assert from 'node:assert/strict'
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {tmpdir} from 'node:os'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {describeFolder,macResource} from '../../phone-tools.mjs'
import {projectGrant} from '../../project-status.mjs'
import {resourceHost} from './host.mjs'
import {contentSession} from './content.mjs'
import {projectSummary} from './summary.mjs'
import {orderHost} from './order-host.mjs'
const root=await mkdtemp(join(tmpdir(),'neo-combined-'))
const client=new Client({name:'fixture',version:'1'})
const server=new McpServer({name:'fixture',version:'1'})
const call=async(name,args={})=>{
 const result=await client.callTool({name,arguments:args})
 const raw=result.content[0].text
 assert(!raw.includes(root)&&!raw.includes('PRIVATE'))
 return JSON.parse(raw)
}
try{
 const host=resourceHost({account:'fixture',agent:'sample',session:randomUUID()})
 host.register(server)
 const body=contentSession()
 body.register(server)
 const folders=[]
 for(const device of ['north','south']){
  const path=join(root,device)
  await mkdir(path)
  await writeFile(join(path,'A17.txt'),device+' 样品')
  const f={...await describeFolder(path),id:randomUUID()}
  folders.push(f)
  host.begin(device)({async callTool({name,arguments:args}){
   const r=name==='neo_discover'?{ok:true,resources:{source:'mac',enabled:true,folderCount:1}}:await macResource(f,args,()=>true)
   return {content:[{type:'text',text:JSON.stringify(r)}]}
  }},()=>true,Date.now()+60000)
 }
 const path=join(root,'demo')
 await mkdir(path)
 await writeFile(join(path,'demo.mjs'),'// PRIVATE')
 const project=projectSummary(server,{dir:root,grant:await projectGrant(path),valid:()=>true})
 const config=JSON.parse(await readFile(new URL('./order-apps.json',import.meta.url)))
 const orders=orderHost(config),session=orders.bind(server)
 const [a,b]=InMemoryTransport.createLinkedPair()
 await server.connect(a);await client.connect(b)
 const lookup=()=>call('neo_resource_search',{query:'A17'})
 const search=()=>call('neo_content_search',{query:'样品'})
 const found=await lookup()
 assert.equal(found.items.length,2)
 assert(found.items.every(row=>row.duplicateName))
 assert(!(await search()).ok)
 const revoke=body.authorize(folders[0],()=>true,Date.now()+60000)
 const hits=await search()
 assert.equal(hits.items.length,1)
 assert.equal(hits.items[0].folder,'north')
 assert(!(await call('neo_resource_read',{id:hits.items[0].id})).ok)
 assert(!(await call('neo_content_verify',{id:found.items[0].id})).ok)
 assert.equal((await call('neo_project_summary')).files,1)
 assert.equal((await call('neo_order_apps')).apps.length,0)
 session.set(config[0].name,config[0].permission)
 const logout=orders.login(config[0].name,{subject:'PRIVATE',until:Date.now()+60000,valid:()=>true,lookup:({orderId})=>({orderId,state:'pending',notes:'PRIVATE'})})
 const appId=(await call('neo_order_apps')).apps[0].id
 const order=()=>call('neo_order_status',{appId,orderId:'A-17'})
 assert.equal((await order()).state,'pending')
 revoke()
 assert(!(await search()).ok)
 assert((await order()).ok)
 logout()
 assert.equal((await order()).status,'login_required')
 assert.equal((await lookup()).items.length,2)
 session.close();host.close();project.close();body.close()
 for(const r of await Promise.all([lookup(),order(),search(),call('neo_project_summary')]))assert.equal(r.ok,false)
 console.log('N13 passed: one MCP session, two device fixtures, separate content and project grants, app logout, token separation and full teardown')
}finally{await client.close();await rm(root,{recursive:true,force:true})}
