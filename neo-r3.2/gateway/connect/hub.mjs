import {mcpRouter} from './mcp.mjs'
import {setTimeout as wait} from 'node:timers/promises'
import http from 'node:http'
import {readFileSync} from 'node:fs'
import {randomUUID,timingSafeEqual} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {operations,validate} from './protocol.mjs'

async function read(req,limit){
 const parts=[]
 let size=0
 for await(const chunk of req){
  size+=chunk.length
  if(size>limit)throw Error()
  parts.push(chunk)
 }
 return JSON.parse(Buffer.concat(parts))
}
export function hub(config,clock=()=>performance.now()){
 const {origin,key}=validate(config)
 const {host,protocol}=new URL(origin)
 const secure=protocol==='https:'
 const cookie=secure?'__Host-neoConnect':'neoConnectTest'
 const html=readFileSync(new URL('../remote.html',import.meta.url))
 const pending=new Map()
 let poll=null,seenAt=null
 function recent(){
  if(seenAt===null)return false
  const age=clock()-seenAt
  return age>=0&&age<14000
 }
 const session=req=>{
  const t=(req.headers.cookie||'').split('; ').find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1)
  return /^[a-f0-9]{64}$/.test(t)?t:''
 }
 async function forward(op,body,token,res){
  if(!poll&&recent()){
   for(let i=0;i<30&&!poll&&!res?.destroyed;i++)await wait(25)
  }
  if(!poll||pending.size>=8||res?.destroyed)return {result:{ok:false,status:recent()?'busy':'mac_offline'}}
  return new Promise(resolve=>{
   const id=randomUUID()
   const cancel=()=>finish({result:{ok:false,status:'uncertain'}})
   const timer=setTimeout(cancel,30000)
   const finish=data=>{
    clearTimeout(timer)
    pending.delete(id)
    res?.off('close',cancel)
    resolve(data)
   }
   res?.once('close',cancel)
   pending.set(id,finish)
   poll({id,op,body,token})
  })
 }
 const mcp=mcpRouter(origin,forward,session,key)
 const server=http.createServer(async(req,res)=>{
  const send=(code,data)=>{
   res.writeHead(code,{'Content-Type':data===html?'text/html; charset=utf-8':'application/json','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; img-src 'self' data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"})
   res.end(data===html?data:JSON.stringify(data))
  }
  const fail=(code,status='denied')=>send(code,{ok:false,status})
  try{
   if(req.method==='GET'&&req.url==='/healthz')return send(200,{ok:true,version:'0.30.0'})
   if(req.headers.host!==host)return fail(403)
   if(req.method==='GET'&&req.url==='/')return send(200,html)
   if(['/oauth/register','/mcp','/authorize','/token','/revoke','/oauth/decision'].includes(req.url.split('?')[0])||req.url.startsWith('/.well-known/')){
    if(Number(req.headers['content-length'])>65536)return fail(413)
    if(req.url==='/oauth/register')req.url='/register'
    return mcp(req,res,()=>fail(404))
   }
   if(req.method!=='POST')return fail(403)
   if(['/node/poll','/node/result'].includes(req.url)){
    const auth=Buffer.from(req.headers.authorization||'')
    if(auth.length!==71||!timingSafeEqual(auth,Buffer.from('Bearer '+key)))return fail(403)
    const data=await read(req,1500000)
    if(req.url==='/node/result'){
     const finish=pending.get(data.id)
     if(!finish)return fail(410)
     finish(data)
     return send(200,{ok:true})
    }
    if(data.hello){seenAt=clock();return send(200,{neoConnect:1})}
    if(poll)return fail(409)
    seenAt=clock()
    const clear=()=>{clearTimeout(timer);if(poll===deliver)poll=null}
    const deliver=job=>{clear();send(200,job)}
    const timer=setTimeout(()=>deliver({}),12000)
    res.on('close',clear)
    poll=deliver
    return
   }
   const op=req.url.slice(1)
   if(!operations.includes(op)||req.headers.origin!==origin||req.headers['x-neo-remote']!=='1')return fail(403)
   if(op==='control'&&!session(req))return fail(403,'login')
   const body=await read(req,op==='control'?1500000:8000)
   const {result,session:value}=await forward(op,body,session(req),res)
   if(op==='state'&&result.ok)result.connectVersion='0.30.0'
   if(res.destroyed)return
   if(value===''||typeof value==='string'&&/^[a-f0-9]{64}$/.test(value))
    res.setHeader('Set-Cookie',cookie+'='+value+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+(value?(result.remembered===true?'31536000':'86400'):'0')+(secure?'; Secure':''))
   send(result.status==='mac_offline'?503:result.status==='uncertain'?504:200,result)
  }catch{if(!res.headersSent)fail(400)}
 })
 // Host-only snapshot. Never forward a job or renew the node's heartbeat here.
 server.nodePresence=()=>{
  if(seenAt===null)return 'registered'
  if(!recent())return 'stale'
  return poll?'listening':'recent'
 }
 server.maxConnections=128
 server.requestTimeout=15000
 return server
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const config=JSON.parse(readFileSync(process.argv[2],'utf8'))
 hub(config).listen(Number(process.env.PORT||18750),'127.0.0.1',()=>console.log('Routa Connect 已启动'))
}
