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
import http from 'node:http'
import {once} from 'node:events'
import {setTimeout as wait} from 'node:timers/promises'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {connect} from '../../connect/client.mjs'

export async function withRelay(accounts,test){
 const work=await mkdtemp(join(tmpdir(),'neo-transfer-'))
 const relay=bindings({file:join(work,'db'),secret:randomBytes(32),authenticate:s=>accounts.includes(s)?s:null,create:true})
 const host=workspaceHost(work,{registeredFilesOnly:true})
 const cleanup=[]
 try{
  const port=await relay.start()
  const nodes=[]
  for(const account of accounts)nodes.push(await node(join(work,randomUUID()),account,port,relay,host,cleanup))
  await test(...nodes)
 }finally{
  host.close()
  for(const close of cleanup)await close()
  await relay.close()
  await rm(work,{recursive:true,force:true})
 }
}
async function node(root,account,port,relay,host,cleanup){
 await mkdir(root)
 const token=randomBytes(32).toString('hex'),clients=[]
 const state={mode:'',reads:0,cuts:0}
 let link,proxy
 async function disconnect(){
  for(const c of clients.splice(0))await c.close()
 }
 cleanup.push(async()=>{
  await disconnect()
  proxy?.close()
  link?.close()
 })
 const device=relay.bind(account)
 const {origin,key}=device
 const path=join(root,'north'),file=join(path,'A17.txt'),text=('SAMPLE '+account+' 南仓 🌱').repeat(500)
 await mkdir(path)
 await writeFile(file,'\ufeff'+text)
 const folder={...await describeFolder(path),id:randomUUID()}
 await writeFile(join(root,'connect.json'),JSON.stringify({origin,key}))
 const upstream=(route,headers,signal)=>http.request({host:'127.0.0.1',port,path:route,method:'POST',agent:false,signal,headers:{...headers,host:new URL(origin).host}})
 link=connect(root,async(op,args,auth)=>{
  if(auth!==token)return {ok:false,status:'login'}
  if(op==='agentDiscover')return {ok:true,routes:[],enabled:true,resources:{enabled:true,source:'mac',via:'connect',folderCount:1}}
  if(op!=='agentResource')return {ok:false,status:'disabled'}
  const r=await macResource(folder,args,()=>true)
  if(args.id){
   state.reads++
   if(state.mode==='changed'&&r.ok)r.text=r.text.replace('SAMPLE','ALTERD')
   if(state.mode==='short'&&r.ok)r.text=r.text.slice(0,10)
  }
  return r
 },null,async(url,{headers,signal,body})=>{
  const req=upstream(new URL(url).pathname,headers,signal)
  req.end(body)
  const [res]=await once(req,'response')
  const parts=[]
  for await(const b of res)parts.push(b)
  return new Response(Buffer.concat(parts),{status:res.statusCode})
 })
 for(let i=0;i<200&&relay.presence(account)[0].state!=='listening';i++)await wait(10)
 assert.equal(relay.presence(account)[0].state,'listening')
 // Route the SDK to the synthetic virtual host. Cut only the actual file reply.
 proxy=http.createServer(async(req,res)=>{
  try{
   if(req.method!=='POST'||req.url!=='/mcp'){res.writeHead(405).end();return}
   const up=upstream('/mcp',req.headers)
   req.pipe(up)
   const [reply]=await once(up,'response')
   const chunks=[]
   for await(const chunk of reply)chunks.push(chunk)
   const body=Buffer.concat(chunks)
   if(body.includes('SAMPLE'))await state.beforeDelivery?.()
   res.writeHead(reply.statusCode,{'content-type':reply.headers['content-type']||'application/json','content-length':body.length})
   if(state.mode==='cut'&&body.includes('SAMPLE')){
    state.cuts++
    res.write(body.subarray(0,Math.floor(body.length/2)),()=>res.destroy())
   }else res.end(body)
  }catch(err){console.error(err.code);res.destroy()}
 })
 proxy.listen(0,'127.0.0.1')
 await once(proxy,'listening')
 async function session(){
  const client=new Client({name:'reader',version:'1'})
  clients.push(client)
  await client.connect(new StreamableHTTPClientTransport(new URL('http://127.0.0.1:'+proxy.address().port+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+token}}}))
  const source=relay.fileSource(account,device,{client,agent:'demo',grant:'original',device:'north',until:Date.now()+600000,allowed:()=>true})
  const server=new McpServer({name:'lab',version:'1'})
  host.bind(server,{account,agent:'demo',session:randomUUID(),grant:'original'},()=>true).attach('files',[source])
  const ai=new Client({name:'demo',version:'1'})
  clients.push(ai)
  const [a,b]=InMemoryTransport.createLinkedPair()
  await server.connect(a);await ai.connect(b)
  return async(op,args)=>{
   const result=await ai.callTool({name:'neo_resource_'+op,arguments:args})
   const raw=result.content[0].text,r=JSON.parse(raw)
   if(!r.ok)assert(result.isError&&!raw.includes('SAMPLE')&&!r.text&&!r.resume)
   return r
  }
 }
 return {state,session,disconnect,file,text,revoke:()=>relay.revoke(account,device.id,device.revision)}
}
