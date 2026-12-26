import {bindings} from './bindings.mjs'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import http from 'node:http'
import {setTimeout as wait} from 'node:timers/promises'
const dir=mkdtempSync(join(tmpdir(),'neo-presence-'))
let time=0,registry,port
const config={file:join(dir,'lab.db'),secret:randomBytes(32),clock:()=>time,
 authenticate:s=>['one','two'].includes(s)?s:null}
function poll(d,body={}){
 const req=http.request({host:'127.0.0.1',port,method:'POST',path:'/node/poll',agent:false,
  headers:{Host:new URL(d.origin).host,Authorization:'Bearer '+d.key,'Content-Type':'application/json'}})
 const result=new Promise(resolve=>{
  req.on('response',res=>{res.resume();res.on('end',()=>resolve(res.statusCode))})
  req.on('error',()=>resolve('closed'))
 })
 req.setTimeout(4000,()=>req.destroy())
 req.end(JSON.stringify(body))
 return {result,abort:()=>req.destroy()}
}
const status=(owner='one')=>registry.presence(owner)[0]?.state
async function expectState(expected){
 for(let i=0;i<100&&status()!==expected;i++)await wait(10)
 assert.equal(status(),expected)
}
try{
 registry=bindings({...config,create:true})
 port=await registry.start()
 const one=registry.bind('one'),two=registry.bind('two')
 assert.equal(status(),'registered')
 assert.throws(()=>registry.presence('unknown'))
 assert.equal((await poll({...one,key:two.key},{hello:true}).result),403)
 assert.equal(status(),'registered')
 assert.equal(registry.verify('one',one.id,1,one.key).status,'credential_valid')
 assert.equal(status(),'registered')
 assert.equal(await poll(one,{hello:true}).result,200)
 assert.equal(status(),'recent')
 assert.equal(status('two'),'registered')
 time=13999
 assert.equal(status(),'recent')
 time++
 assert.equal(status(),'stale')
 const incoming=poll(one)
 await expectState('listening')
 time+=3000
 assert.equal(await poll(one).result,409)
 incoming.abort()
 assert.equal(await incoming.result,'closed')
 await expectState('recent')
 time+=11000
 assert.equal(status(),'stale')
 const resumed=poll(one)
 await expectState('listening')
 const next=registry.rotate('one',one.id,1)
 assert.equal(await resumed.result,'closed')
 assert.equal(status(),'registered')
 assert.equal(await poll(one,{hello:true}).result,403)
 assert.equal(await poll(next,{hello:true}).result,200)
 assert.equal(status(),'recent')
 await registry.close()
 registry=bindings(config)
 port=await registry.start()
 assert.equal(status(),'registered')
 assert.equal(await poll(next,{hello:true}).result,200)
 registry.revoke('one',one.id,2)
 assert.deepEqual(registry.presence('one'),[])
 assert.equal(await poll(next,{hello:true}).result,404)
 assert.equal(status('two'),'registered')
 console.log('M05a passed: real local long poll, disconnect, simulated 14s cutoff, reconnect, rotation, restart, revocation and owner isolation')
}finally{await registry?.close();rmSync(dir,{recursive:true,force:true})}
