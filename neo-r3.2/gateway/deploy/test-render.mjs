import http from 'node:http'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
const listen=http.Server.prototype.listen
let srv
http.Server.prototype.listen=function(port,host,cb){
 assert.equal(host,'0.0.0.0')
 srv=this
 return listen.call(this,0,'127.0.0.1',cb)
}
process.env.NEO_CONNECT_KEY=randomBytes(32).toString('hex')
await import('./Neo-Connect-ettune/start.mjs')
await new Promise(resolve=>setTimeout(resolve,100))
const call=(path,host='connect.ettune.io',method='GET',auth='')=>new Promise((resolve,reject)=>{
 const r=http.request({host:'127.0.0.1',port:srv.address().port,path,method,headers:{host,authorization:auth}},res=>{res.resume();resolve(res.statusCode)})
 r.on('error',reject)
 r.end(method==='POST'?'{"hello":true}':'')
})
try{
 assert.equal(await call('/healthz','test.onrender.com'),200)
 assert.equal(await call('/','test.onrender.com'),403)
 assert.equal(await call('/'),200)
 assert.equal(await call('/gateway'),403)
 assert.equal(await call('/node/poll',undefined,'POST'),403)
 assert.equal(await call('/node/poll',undefined,'POST','Bearer '+process.env.NEO_CONNECT_KEY),200)
 console.log('6 checks passed')
}finally{srv.close()}
