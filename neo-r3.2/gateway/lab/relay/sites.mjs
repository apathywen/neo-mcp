// Local prototype only. Trusted provisioning assigns a separate origin and node key per site.
// Each site has a separate Routa Hub instance, including pending replies, OAuth state and cookies.
import http from 'node:http'
import {hub} from '../../connect/hub.mjs'
import {validate} from '../../connect/protocol.mjs'
import {createHash} from 'node:crypto'
const fingerprint=key=>createHash('sha256').update(key).digest('hex')
export function sites(clock){
 const table=new Map(),used=new Set(),retired=new Set()
 const server=http.createServer((request,response)=>{
  const deny=code=>{
   response.writeHead(code,{'Cache-Control':'no-store','Content-Type':'application/json'})
   response.end('{"ok":false,"status":"unavailable"}')
  }
  if(request.headersDistinct.host?.length!==1)return deny(400)
  const site=table.get(request.headers.host)
  if(!site)return deny(404)
  if(request.headers.origin!==undefined&&(request.headersDistinct.origin.length!==1||request.headers.origin!==site.origin))return deny(403)
  if(!request.url.startsWith('/')||request.url.startsWith('//'))return deny(400)
  if(site.inflight.size>=48)return deny(503)
  site.inflight.add(response)
  response.once('close',()=>site.inflight.delete(response))
  site.app.emit('request',request,response)
 })
 function config(input){
  const {origin,key}=validate(input)
  if(!/^https:\/\/[a-z][a-z0-9-]{0,40}\.neo\.invalid$/.test(origin)||used.has(fingerprint(key)))throw Error('invalid site')
  return {origin,key,host:new URL(origin).host}
 }
 function detach(site){
  if(table.get(site.host)!==site)return false
  table.delete(site.host)
  for(const response of site.inflight)response.destroy()
  site.inflight.clear()
  return true
 }
 function install(input,previous){
  const spec=config(input)
  if(retired.has(spec.host)||table.get(spec.host)!==previous||(!previous&&table.size>=16))throw Error('site unavailable')
  const site={host:spec.host,origin:spec.origin,app:hub(spec,clock),inflight:new Set()}
  if(previous)detach(previous)
  used.add(fingerprint(spec.key))
  table.set(spec.host,site)
  return {
   presence:()=>table.get(site.host)===site?site.app.nodePresence():'removed',
   rotate:key=>install({origin:site.origin,key},site),
   remove(){
    if(!detach(site))return false
    retired.add(spec.host)
    return true
   }
  }
 }
 return {
  start:()=>new Promise((resolve,reject)=>{
   server.once('error',reject)
   server.listen(0,'127.0.0.1',()=>resolve(server.address().port))
  }),
  add:input=>install(input),
  async close(){
   for(const site of table.values())detach(site)
   await new Promise(resolve=>server.close(resolve))
  }
 }
}
