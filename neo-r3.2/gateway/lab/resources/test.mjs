import {registry} from './registry.mjs'
import assert from 'node:assert/strict'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {registerResources} from './federation.mjs'
import {describeFolder,macResource} from '../../phone-tools.mjs'
import {mkdir,mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {z} from 'zod'
const root=await mkdtemp(join(tmpdir(),'neo-pair-'))
const clients=[]
async function pair(init){
 const s=new McpServer({name:'test',version:'1'})
 init(s)
 const c=new Client({name:'test',version:'1'})
 const [a,b]=InMemoryTransport.createLinkedPair()
 await s.connect(a);await c.connect(b)
 clients.push(c)
 return c
}
try{
 let time=0
 const devices=[]
 for(const id of ['macA','macB']){
  const dir=join(root,id)
  await mkdir(dir)
  await writeFile(join(dir,'报价.txt'),id+' 样品')
  const folder={...await describeFolder(dir),id:randomUUID()}
  const d={id,allowed:()=>!d.revoked,calls:0}
  d.client=await pair(s=>{
   for(const op of ['search','read'])s.registerTool('neo_resource_'+op,{inputSchema:op==='search'?{query:z.string()}:{id:z.string()}},async args=>{
    d.calls++
    const v=d.offline?{ok:false,status:'offline'}:await macResource(folder,args,()=>true)
    if(d.wrong)v.name='other'
    if(d.revoke)d.revoked=true
    return {content:[{type:'text',text:JSON.stringify({...v,private:'PRIVATE'})}]}
   })
  })
  devices.push(d)
 }
 const [a,b]=devices
 const book=registry()
 const scope={account:'shop',agent:'muse',session:'one'}
 const row={...scope,device:'work'}
 const old=book.bind(row,a.client,()=>true)
 for(const mismatch of [{agent:'codex'},{session:'two'},{account:'another'}])
  assert.deepEqual(book.snapshot({...scope,...mismatch}),[])
 const scoped=()=>pair(s=>registerResources(s,book.snapshot(scope)))
 const before=await scoped()
 const open=()=>pair(s=>registerResources(s,devices,{now:()=>time,timeout:500}))
 const c=await open(),other=await open()
 const call=async (client,name,args)=>{
  const raw=(await client.callTool({name:'neo_resource_'+name,arguments:args})).content[0].text
  assert(!raw.includes('PRIVATE')&&!raw.includes(root))
  return JSON.parse(raw)
 }
 const search=()=>call(c,'search',{query:'报价'})
 const read=(id,client=c)=>call(client,'read',{id})
 const prior=(await call(before,'search',{query:'报价'})).items[0]
 const unbind=book.bind(row,b.client,()=>true)
 old()
 assert.equal((await read(prior.id,before)).status,'stale_resource')
 const after=await scoped()
 const next=(await call(after,'search',{query:'报价'})).items[0]
 assert.equal((await read(next.id,after)).text,'macB 样品')
 book.end(scope)
 book.bind(row,a.client,()=>true)
 unbind()
 assert(!(await read(next.id,after)).ok)
 assert.equal(book.snapshot(scope).length,1)
 book.bind(row,a.client,()=>{throw Error('offline')})
 assert.deepEqual(book.snapshot(scope),[])
 console.log('Registry passed: account, AI and session isolation, replacement, stale disconnect, logout, closed on error')
 const r=await search()
 assert.equal(r.partial,false)
 assert.equal(r.items.length,2)
 assert(r.items.every(x=>x.duplicateName))
 const get=id=>r.items.find(x=>x.device===id).id
 for(const d of devices)assert.equal((await read(get(d.id))).text,d.id+' 样品')
 assert.equal((await read(get(a.id),other)).status,'stale_resource')
 a.offline=true
 const half=await search()
 assert.equal(half.guidance.phase,'partial')
 assert.equal(half.devices[0].guidance.next,'check_connection')
 assert(half.partial&&half.items.length===1&&half.devices[0].status==='offline')
 const count=b.calls
 assert.equal((await read(get(a.id))).status,'offline')
 assert.equal(b.calls,count)
 b.offline=true
 assert.equal((await search()).ok,false)
 a.offline=b.offline=false
 a.wrong=true
 assert.equal((await read(get(a.id))).status,'stale_resource')
 a.wrong=false
 await writeFile(join(root,a.id,'报价.txt'),'changed')
 assert.equal((await read(get(a.id))).status,'stale_resource')
 b.revoke=true
 assert(!(await read(get(b.id))).ok)
 assert.equal((await search()).items.length,1)
 const fresh=(await search()).items[0]
 time+=300001
 assert.equal((await read(fresh.id)).status,'stale_resource')
 const stalled=await pair(s=>registerResources(s,[{id:'slow',allowed:()=>true,client:{callTool:()=>new Promise(()=>{})}}],{timeout:20}))
 assert.equal((await call(stalled,'search',{query:'报价'})).devices[0].status,'timeout')
 console.log('MCP pair passed: same names, isolated IDs, offline, no fallback, changed version, revoke in flight, expiry, timeout')
}finally{
 await Promise.all(clients.map(c=>c.close()))
 await rm(root,{recursive:true,force:true})
}
