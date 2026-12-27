import {enrollment} from './enrollment.mjs'
import {grantStore} from '../../connect/grants.mjs'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomBytes,createHash} from 'node:crypto'
import http from 'node:http'
import assert from 'node:assert/strict'
const dir=mkdtempSync(join(tmpdir(),'neo-enroll-'))
const origin='https://enroll.neo.invalid'
const random=()=>randomBytes(32).toString('hex')
const hash=s=>createHash('sha256').update(s).digest('hex')
const grants=grantStore(dir,id=>({enabled:['a','b'].includes(id),allow:[]}))
grants.bind(origin,random())
function login(owner,previous){
 const token=random()
 assert(grants.signIn(owner,hash(token),true,previous&&hash(previous)).ok)
 return token
}
const app=enrollment({grants,file:join(dir,'test.db'),secret:randomBytes(32),create:true})
try{
 const {port,nodePort}=await app.start()
 const request=(port,path,headers,body)=>new Promise((resolve,reject)=>{
  const req=http.request({host:'127.0.0.1',port,method:'POST',agent:false,path,headers},res=>{
   assert.equal(res.headers['cache-control'],'no-store')
   let data=''
   res.on('data',chunk=>data+=chunk)
   res.on('end',()=>resolve({http:res.statusCode,...JSON.parse(data)}))
  })
  req.on('error',reject)
  req.setTimeout(4000,()=>req.destroy(Error('timeout')))
  req.end(JSON.stringify(body))
 })
 const post=(token,op,data={},headers={})=>request(port,'/'+op,{
  Host:'enroll.neo.invalid',Origin:origin,'Content-Type':'application/json','X-Routa-Remote':'1',
  Cookie:'__Host-neoConnect='+token,...headers},data)
 const hello=d=>request(nodePort,'/node/poll',{Host:new URL(d.origin).host,
  Authorization:'Bearer '+d.key,'Content-Type':'application/json'},{hello:true})
 let mac=login('a'),phone=login('a')
 const other=login('b')
 assert.equal((await post(random(),'begin')).http,403)
 assert.equal((await post(mac,'begin',{},{Origin:'https://other.invalid'})).http,403)
 assert.equal((await post(mac,'bind')).http,404)
 assert.equal((await post(mac,'begin',{owner:'b'})).http,400)
 const a=await post(mac,'begin')
 assert.match(a.code,/^\d{6}$/)
 assert.equal((await post(mac,'approve',{code:a.code})).http,409)
 assert.equal((await post(other,'approve',{code:a.code})).http,409)
 assert.equal((await post(phone,'approve',{code:a.code})).status,'approved')
 assert.equal((await post(phone,'claim',{ticket:a.ticket})).http,409)
 phone=login('a',phone)
 assert.equal((await post(mac,'claim',{ticket:a.ticket})).http,409)
 const b=await post(mac,'begin')
 assert.equal((await post(phone,'approve',{code:b.code})).status,'approved')
 assert(grants.signOut('a').ok)
 assert.equal((await post(mac,'claim',{ticket:b.ticket})).http,403)
 mac=login('a');phone=login('a')
 assert.equal((await post(mac,'claim',{ticket:b.ticket})).http,409)
 const c=await post(mac,'begin')
 assert.equal((await post(phone,'approve',{code:c.code})).status,'approved')
 const results=await Promise.all([1,2].map(()=>post(mac,'claim',{ticket:c.ticket})))
 assert.deepEqual(results.map(v=>v.http).sort(),[200,409])
 const d=results.find(v=>v.device).device
 const proof={id:d.id,revision:d.revision,key:d.key}
 assert.deepEqual(await post(mac,'verify',proof),{http:200,status:'credential_valid'})
 assert.deepEqual(await post(mac,'verify',{...proof,key:random()}),{http:200,status:'credential_rejected'})
 assert.equal((await post(other,'verify',proof)).http,409)
 assert.equal((await post(mac,'verify',{...proof,revision:2})).http,409)
 assert.equal((await post(mac,'verify',{...proof,origin:d.origin})).http,400)
 const snapshot=async token=>(await post(token,'presence')).devices
 assert.deepEqual(await snapshot(other),[])
 assert.deepEqual(await snapshot(mac),[{id:d.id,revision:1,state:'registered'}])
 assert.equal((await hello(d)).http,200)
 assert.deepEqual(await snapshot(phone),[{id:d.id,revision:1,state:'recent'}])
 assert.deepEqual((await post(other,'list')).devices,[])
 const {id,revision,origin:site}=d
 assert.deepEqual((await post(phone,'list')).devices,[{id,revision,origin:site}])
 assert.equal((await post(other,'revoke',{id,revision})).http,409)
 assert.equal((await post(phone,'revoke',{id,revision})).status,'revoked')
 assert.equal((await post(mac,'verify',proof)).http,409)
 assert.equal((await hello(d)).http,404)
 console.log('M04b enrollment passed: two sessions, signout, replacement, concurrent claim, node hello, revocation')
}finally{await app.close();rmSync(dir,{recursive:true,force:true})}
