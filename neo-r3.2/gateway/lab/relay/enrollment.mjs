// Loopback-only experiment. No real host or automatic login. Only remembered sessions
// from the injected grant store are eligible. Never expose the registry's direct bind API.
import http from 'node:http'
import {createHash} from 'node:crypto'
import {bindings} from './bindings.mjs'

const origin='https://enroll.neo.invalid'
const shape=new Map([['begin',[]],['list',[]],['presence',[]],['verify',['id','revision','key']],['approve',['code']],['cancel',['ticket']],
 ['inspect',['reference']],['check',['ticket']],['claim',['ticket']],['revoke',['id','revision']]])
export function enrollment({grants,file,secret,create=false}){
 const authenticate=hash=>grants.device(hash)?.id
 const registry=bindings({file,secret,create,authenticate})
 const server=http.createServer(async(req,res)=>{
  const send=(code,body)=>{
   res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
   res.end(JSON.stringify(body))
  }
  const reject=code=>send(code,{ok:false,status:'unavailable'})
  if(req.method!=='POST'||req.headers.host!=='enroll.neo.invalid'||req.headers.origin!==origin||
    req.headers['content-type']!=='application/json'||req.headers['x-neo-remote']!=='1'||
    ['host','origin','cookie','content-type','x-neo-remote'].some(k=>req.headersDistinct[k]?.length!==1))return reject(403)
  const tokens=req.headers.cookie.split(/;\s*/).filter(v=>v.startsWith('__Host-neoConnect='))
  if(tokens.length!==1||!/^__Host-neoConnect=[a-f0-9]{64}$/.test(tokens[0]))return reject(403)
  const session=createHash('sha256').update(tokens[0].split('=')[1]).digest('hex')
  if(!authenticate(session))return reject(403)
  const op=req.url.slice(1),keys=shape.get(op)
  if(!req.url.startsWith('/')||!keys)return reject(404)
  let input
  try{
   const parts=[]
   let size=0
   for await(const chunk of req){
    size+=chunk.length
    if(size>512)return reject(413)
    parts.push(chunk)
   }
   input=JSON.parse(Buffer.concat(parts).toString('utf8'))
   if(!input||Array.isArray(input)||typeof input!=='object'||Object.keys(input).length!==keys.length||
      !keys.every(k=>Object.hasOwn(input,k)))return reject(400)
  }catch{return reject(400)}
  // Recheck both sessions inside the registry after awaiting the request body.
  try{
   switch(op){
    case 'begin':return send(200,registry.pair.begin(session))
    case 'approve':return send(200,registry.pair.approve(session,input.code))
    case 'inspect':return send(200,registry.pair.inspect(session,input.reference))
    case 'check':return send(200,registry.pair.check(session,input.ticket))
    case 'claim':return send(200,registry.pair.claim(session,input.ticket))
    case 'cancel':registry.pair.cancel(session,input.ticket);return send(200,{status:'cancelled'})
    case 'verify':return send(200,registry.verify(session,input.id,input.revision,input.key))
    case 'presence':return send(200,{devices:registry.presence(session)})
    case 'list':return send(200,{devices:registry.list(session)})
    case 'revoke':registry.revoke(session,input.id,input.revision);return send(200,{status:'revoked'})
   }
  }catch{return reject(409)}
 })
 server.requestTimeout=5000
 server.maxConnections=32
 return {
  async start(){
   const nodePort=await registry.start()
   const port=await new Promise((resolve,reject)=>{
    server.once('error',reject)
    server.listen(0,'127.0.0.1',()=>resolve(server.address().port))
   })
   return {port,nodePort}
  },
  async close(){
   await new Promise(resolve=>{server.close(resolve);server.closeAllConnections()})
   await registry.close()
  }
 }
}
