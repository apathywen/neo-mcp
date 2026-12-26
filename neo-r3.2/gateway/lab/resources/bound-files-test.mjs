import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {randomUUID,randomBytes} from 'node:crypto'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {bindings} from '../relay/bindings.mjs'
import {workspaceHost} from './workspace.mjs'
import {describeFolder,macResource} from '../../phone-tools.mjs'

const root=await mkdtemp(join(tmpdir(),'neo-bound-')),clients=[]
const sessions=new Map([['mac','shop'],['other','outside'],['new','shop']])
const config={file:join(root,'sites.db'),secret:randomBytes(32),authenticate:s=>sessions.get(s)}
let relay=bindings({...config,create:true})
const host=workspaceHost(root,{registeredFilesOnly:true})
const who={account:'shop',agent:'demo',grant:'original'}
const reads=[],secrets=[]
let interrupt
async function source(device){
 const path=join(root,device)
 await mkdir(path)
 await writeFile(join(path,'A17.txt'),device+' SAMPLE')
 const folder={...await describeFolder(path),id:randomUUID()}
 const client={async callTool({name,arguments:args}){
  if(args.id)reads.push(device)
  const r=name==='neo_discover'?{ok:true,resources:{enabled:true,source:'mac',folderCount:1}}:
   await macResource(folder,args,()=>true)
  if(args.id&&interrupt){const fn=interrupt;interrupt=null;fn()}
  return {content:[{type:'text',text:JSON.stringify(r)}]}
 }}
 const d=relay.bind('mac')
 secrets.push(d.id,d.key,d.origin)
 const info={agent:who.agent,grant:who.grant,client,device,until:Date.now()+600000,allowed:()=>true}
 return {d,info,resolve:(node=d,session='mac')=>relay.fileSource(session,node,info)}
}
async function connect(records,scope={}){
 const s=new McpServer({name:'lab',version:'1'})
 host.bind(s,{...who,...scope,session:randomUUID()},()=>true).attach('files',records)
 const c=new Client({name:'lab',version:'1'})
 const [a,b]=InMemoryTransport.createLinkedPair()
 await s.connect(a);await c.connect(b);clients.push(c)
 return async(op,args)=>{
  const r=await c.callTool({name:'neo_resource_'+op,arguments:args})
  const raw=r.content[0].text
  assert(![root,...secrets].some(secret=>raw.includes(secret)))
  const data=JSON.parse(raw)
  if(!data.ok)assert(!raw.includes('SAMPLE')&&!data.text&&!data.resume)
  return data
 }
}
async function open(c,device){
 const r=await c('search',{query:'A17'})
 const item=r.items.find(i=>i.device===device)
 const v=await c('read',{id:item.id})
 assert.equal(v.text,device+' SAMPLE')
 return v.resume.token
}
try{
 const north=await source('north'),south=await source('south')
 assert.throws(()=>north.resolve(north.d,'other'))
 assert.throws(()=>north.resolve({...north.d,key:south.d.key}))
 assert.throws(()=>north.resolve({...north.d,origin:south.d.origin}))
 await assert.rejects(connect([north.info]))
 await assert.rejects(connect([north.resolve(),north.resolve()]))
 for(const scope of [{agent:'different'},{grant:'changed'},{account:'outside'}])
  await assert.rejects(connect([north.resolve()],scope))
 let c=await connect([north.resolve(),south.resolve()])
 const token=await open(c,'north')
 const second=await open(c,'south')
 await relay.close()
 assert(!(await c('resume',{token})).ok)
 relay=bindings(config)
 c=await connect([south.resolve(),north.resolve()])
 assert.equal((await c('resume',{token})).text,'north SAMPLE')
 const fresh=relay.rotate('mac',north.d.id,1)
 secrets.push(fresh.key)
 const n=reads.length
 assert(!(await c('resume',{token})).ok)
 assert.throws(()=>north.resolve())
 c=await connect([north.resolve(fresh),south.resolve()])
 assert(!(await c('resume',{token})).ok)
 assert.equal(reads.length,n)
 assert.equal((await c('resume',{token:second})).text,'south SAMPLE')
 const updated=await open(c,'north')
 interrupt=()=>relay.revoke('mac',fresh.id,fresh.revision)
 assert(!(await c('resume',{token:updated})).ok)
 assert.throws(()=>north.resolve(fresh))
 interrupt=()=>sessions.delete('mac')
 assert(!(await c('resume',{token:second})).ok)
 assert.throws(()=>south.resolve())
 c=await connect([south.resolve(south.d,'new')],{grant:'original'})
 assert.equal((await c('resume',{token:second})).text,'south SAMPLE')
 let rotated
 interrupt=()=>{rotated=relay.rotate('new',south.d.id,1)}
 assert(!(await c('resume',{token:second})).ok)
 c=await connect([south.resolve(rotated,'new')])
 assert(!(await c('resume',{token:second})).ok)
 const replacement=await open(c,'south')
 assert.equal((await c('resume',{token:replacement})).text,'south SAMPLE')
 console.log('M06b bound files passed: durable registry, wrong account/key, scope change, rotation, mid-read revoke, session loss, same-name isolation')
}finally{
 host.close()
 for(const c of clients)await c.close()
 await relay.close()
 await rm(root,{recursive:true,force:true})
}
