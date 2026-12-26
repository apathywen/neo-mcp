import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {mkdtempSync,readFileSync,rmSync,statSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import http from 'node:http'
import {spawnSync} from 'node:child_process'
import {bindings} from './bindings.mjs'

const dir=mkdtempSync(join(tmpdir(),'neo-m02-'))
const file=join(dir,'sites.db'),secret=randomBytes(32)
const a={},b={},sessions=new Map([[a,'account_A'],[b,'account_B']])
const config={file,secret,authenticate:session=>sessions.get(session)}
let service,port
function hello({origin,key}){
 return new Promise((resolve,reject)=>{
  const req=http.request({host:'127.0.0.1',port,path:'/node/poll',method:'POST',agent:false,
   headers:{Host:new URL(origin).host,Authorization:'Bearer '+key,'Content-Type':'application/json'}},res=>{
   res.resume()
   res.on('end',()=>resolve(res.statusCode))
  })
  req.on('error',reject)
  req.setTimeout(3000,()=>req.destroy(Error('timeout')))
  req.end('{"hello":true}')
 })
}
try{
 assert.throws(()=>bindings(config),/ENOENT/)
 service=bindings({...config,create:true})
 port=await service.start()
 assert.throws(()=>bindings(config),/locked/)
 assert.throws(()=>service.bind({owner:'account_A'}),/unauthorized/)
 const one=service.bind(a),two=service.bind(b),three=service.bind(a)
 assert.deepEqual(service.list(a).map(x=>x.id),[one.id,three.id])
 assert.equal(service.list(b).length,1)
 assert(!('key' in service.list(b)[0]))
 assert.throws(()=>service.revoke(b,one.id,1),/unavailable/)
 assert.throws(()=>service.rotate(b,one.id,1),/unavailable/)
 assert.equal(await hello(one),200)
 assert.equal(await hello({...one,key:two.key}),403)
 const replacement=service.rotate(a,one.id,1)
 assert.throws(()=>service.revoke(a,one.id,1),/unavailable/)
 assert.equal(await hello(one),403)
 assert.equal(await hello(replacement),200)
 assert.throws(()=>service.verify(a,one.id,1,one.key),/unavailable/)
 assert.equal(service.verify(a,one.id,2,one.key).status,'credential_rejected')
 assert.equal(service.verify(a,one.id,2,replacement.key).status,'credential_valid')
 service.revoke(a,three.id,1)
 assert.equal(await hello(three),404)
 await service.close()
 assert.throws(()=>service.bind(a),/closed/)
 assert.equal(statSync(file).mode&0o077,0)
 const bytes=readFileSync(file)
 for(const value of [secret,one.key,two.key,three.key,replacement.key])assert(!bytes.includes(value))
 assert.throws(()=>bindings({...config,create:true}),/EEXIST/)
 assert.throws(()=>bindings({...config,secret:randomBytes(32)}),/wrong service secret/)
 service=bindings(config)
 port=await service.start()
 assert.deepEqual(service.list(a),[{id:one.id,origin:one.origin,revision:2}])
 assert.equal(await hello(replacement),200)
 assert.equal(await hello(one),403)
 assert.equal(await hello(three),404)
 assert.equal(await hello(two),200)
 sessions.delete(a)
 assert.throws(()=>service.list(a),/unauthorized/)
 assert.throws(()=>service.revoke(a,one.id,2),/unauthorized/)
 const refreshed={}
 sessions.set(refreshed,'account_A')
 service.revoke(refreshed,one.id,2)
 assert.equal(await hello(replacement),404)
 assert.equal(await hello(two),200)
 await service.close()
 // End the child without closing the registry or running any shutdown handlers.
 const crash=spawnSync(process.execPath,['--input-type=module','-e',`
  import {bindings} from '${new URL('./bindings.mjs',import.meta.url).href}'
  import {readFileSync} from 'node:fs'
  const {file,secret,id}=JSON.parse(readFileSync(0,'utf8'))
  const registry=bindings({file,secret:Buffer.from(secret,'hex'),authenticate:()=>'account_B'})
  registry.revoke(null,id,1)
  process.kill(process.pid,'SIGKILL')
 `],{input:JSON.stringify({file,secret:secret.toString('hex'),id:two.id}),timeout:10000})
 assert.equal(crash.signal,'SIGKILL')
 service=bindings(config)
 port=await service.start()
 assert.deepEqual(service.list(b),[])
 assert.equal(await hello(two),404)
 assert.equal(await hello(replacement),404)
 console.log('Relay bindings passed: two accounts, three nodes, owner checks, stale sessions, key rotation, restart, revocation exclusive writer and abrupt process exit')
}finally{await service?.close();rmSync(dir,{recursive:true,force:true})}
