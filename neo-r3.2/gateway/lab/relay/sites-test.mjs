import {sites} from './sites.mjs'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import http from 'node:http'
const key=()=>randomBytes(32).toString('hex')
const service=sites(),port=await service.start()
const fixture=label=>({origin:'https://'+label+'.neo.invalid',key:key()})
const north=fixture('north'),south=fixture('south')
function send(site,path,body={},extra={},get=false){
 return new Promise((resolve,reject)=>{
  const req=http.request({host:'127.0.0.1',port,path,method:get?'GET':'POST',agent:false,
   headers:{Host:new URL(site.origin).host,Origin:site.origin,'X-Routa-Remote':'1','Content-Type':'application/json',...extra}},res=>{
   const parts=[]
   res.on('data',data=>parts.push(data))
   res.on('end',()=>{try{resolve({code:res.statusCode,data:JSON.parse(Buffer.concat(parts))})}catch(e){reject(e)}})
   res.on('error',reject)
  })
  req.setTimeout(4000,()=>req.destroy(Error('timeout')))
  req.on('error',reject)
  req.end(get?undefined:JSON.stringify(body))
 })
}
const poll=(s,body={})=>send(s,'/node/poll',body,{Authorization:'Bearer '+s.key})
const finish=(s,id,tag)=>send(s,'/node/result',{id,result:{ok:true,tag}},{Authorization:'Bearer '+s.key})
async function pending(s,tag){
 assert.equal((await poll(s,{hello:true})).code,200)
 const job=poll(s)
 const state=send(s,'/state',{tag})
 const {data}=await job
 assert.equal(data.op,'state')
 assert.equal(data.body.tag,tag)
 return {id:data.id,state}
}
try{
 const a=service.add(north),b=service.add(south)
 assert.throws(()=>service.add({...north,key:key()}))
 assert.throws(()=>service.add({...fixture('other'),key:south.key}))
 assert.throws(()=>service.add({origin:'https://live.example',key:key()}))
 assert.equal((await send(fixture('unknown'),'/healthz',{}, {},true)).code,404)
 assert.equal((await send(north,'/state',{}, {Origin:south.origin})).code,403)
 assert.equal((await poll({...south,key:north.key},{hello:true})).code,403)
 const [x,y]=await Promise.all([pending(north,'A'),pending(south,'B')])
 assert.notEqual(x.id,y.id)
 assert.equal((await finish(north,y.id,'wrong')).code,410)
 assert.equal((await finish(south,x.id,'wrong')).code,410)
 assert.equal((await finish(south,y.id,'B')).code,200)
 assert.equal((await finish(north,x.id,'A')).code,200)
 assert.equal((await x.state).data.tag,'A')
 assert.equal((await y.state).data.tag,'B')
 assert.equal((await finish(north,x.id,'again')).code,410)
 const old=await pending(north,'old')
 const dropped=assert.rejects(old.state)
 const newer={...north,key:key()}
 const rotated=a.rotate(newer.key)
 await dropped
 assert(!a.remove())
 assert.throws(()=>a.rotate(key()))
 assert.equal((await poll(north,{hello:true})).code,403)
 assert.equal((await finish(newer,old.id,'late')).code,410)
 assert.equal((await poll(newer,{hello:true})).code,200)
 assert(rotated.remove())
 assert.throws(()=>service.add({...north,key:key()}))
 assert.equal((await poll(newer,{hello:true})).code,404)
 const last=await pending(south,'still-online')
 assert.equal((await finish(south,last.id,'ok')).code,200)
 assert.equal((await last.state).data.tag,'ok')
 assert(b.remove())
 console.log('Relay sites passed: concurrent Mac polls, distinct keys, origin filtering, isolated replies, duplicate receipt, rotation and removal')
}finally{await service.close()}
