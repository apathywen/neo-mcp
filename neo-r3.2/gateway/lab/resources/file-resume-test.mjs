import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {workspaceHost} from './workspace.mjs'
import {describeFolder,macResource} from '../../phone-tools.mjs'

const root=await mkdtemp(join(tmpdir(),'neo-file-resume-')),clients=[]
let now=Date.now(),active=true,mode='normal'
const host=workspaceHost(root,{now:()=>now}),reads=[]
const sources=[]
async function connect(scope={},list=sources){
 const server=new McpServer({name:'lab',version:'1'})
 const binding=host.bind(server,{account:'shop',agent:'demo',grant:'one',session:randomUUID(),...scope},()=>true)
 binding.attach('files',list)
 const c=new Client({name:'test',version:'1'})
 const [a,b]=InMemoryTransport.createLinkedPair()
 await server.connect(a);await c.connect(b);clients.push(c)
 return async (op,args)=>{
  const reply=await c.callTool({name:'neo_resource_'+op,arguments:args})
  const raw=reply.content[0].text
  assert(!raw.includes(root))
  const data=JSON.parse(raw)
  if(!data.ok)assert(!data.text&&!data.resume&&!raw.includes('SAMPLE'))
  return data
 }
}
try{
 for(const device of ['north','south']){
  const path=join(root,device)
  await mkdir(path)
  for(const ext of ['txt','csv','md'])await writeFile(join(path,'A17.'+ext),device+' SAMPLE '+ext)
  const grant={...await describeFolder(path),id:randomUUID()}
  const client={async callTool({name,arguments:args}){
   let r
   if(name==='neo_discover')r={ok:true,resources:{enabled:true,source:'mac',folderCount:1}}
   else{
    if(args.id)reads.push(device)
    r=await macResource(grant,args,()=>true)
    if(args.id&&mode==='offline')r={ok:false,status:'offline'}
    if(args.id&&mode==='tamper')r.text=r.text.replace('SAMPLE','ALTERD')
    if(args.id&&mode==='short')r.text=r.text.slice(0,-1)
    if(args.id&&mode==='revoke')active=false
    if(args.id&&mode==='expiry')now+=300000
   }
   return {content:[{type:'text',text:JSON.stringify(r)}]}
  }}
  sources.push({device,bindingId:randomUUID(),client,allowed:()=>active,until:now+900000})
 }
 const first=await connect()
 const search=await first('search',{query:'A17'})
 assert.equal(search.items.length,6)
 assert(search.items.every(x=>x.duplicateName))
 const refs=[]
 for(const item of search.items.filter(i=>i.device==='north')){
  const read=await first('read',{id:item.id})
  assert(read.resume&&read.text.startsWith('north'))
  refs.push({name:item.name,id:item.id,text:read.text,token:read.resume.token})
 }
 reads.length=0
 const {token}=refs[0]
 for(const change of [{agent:'other'},{account:'other'},{grant:'other'}]){
  const c=await connect(change)
  assert.equal((await c('resume',{token})).status,'resume_unavailable')
 }
 const absent=await connect({},[sources[1]])
 assert.equal((await absent('resume',{token})).status,'resume_unavailable')
 const replacement=await connect({},[{...sources[0],bindingId:randomUUID()},sources[1]])
 assert(!(await replacement('resume',{token})).ok)
 assert.deepEqual(reads,[])
 const reconnected=await connect({},[...sources].reverse())
 for(const ref of refs){
  assert(!(await reconnected('read',{id:ref.id})).ok)
  const r=await reconnected('resume',{token:ref.token})
  assert(r.ok&&r.resumed&&r.untrusted)
  assert.equal(r.text,ref.text)
  assert.equal(r.device,'north')
  assert.notEqual(r.id,ref.id)
 }
 assert.deepEqual(reads,['north','north','north'])
 mode='offline'
 assert.equal((await reconnected('resume',{token})).guidance.next,'check_connection')
 mode='tamper'
 for(const ref of refs)assert.equal((await reconnected('resume',{token:ref.token})).status,'stale_resource')
 mode='short'
 for(const ref of refs)assert.equal((await reconnected('resume',{token:ref.token})).status,'transfer_incomplete')
 mode='normal'
 await writeFile(join(root,'north',refs[0].name),'SAMPLE changed')
 assert.equal((await reconnected('resume',{token})).guidance.next,'search_again')
 mode='revoke'
 assert(!(await reconnected('resume',{token:refs[1].token})).ok)
 active=true
 mode='expiry'
 const last=await connect()
 assert(!(await last('resume',{token:refs[2].token})).ok)
 const count=reads.length
 assert(!(await last('resume',{token:refs[2].token})).ok)
 assert.equal(reads.length,count)
 assert(!reads.includes('south'))
 console.log('M06a resume passed: 2 sources, TXT/CSV/MD, reconnect, same names, scope and binding changes, altered bytes, revocation and expiry')
}finally{
 host.close()
 for(const c of clients)await c.close()
 await rm(root,{recursive:true,force:true})
}
