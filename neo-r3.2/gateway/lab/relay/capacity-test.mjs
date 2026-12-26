import {connect} from '../../connect/client.mjs'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {randomBytes} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'
const dir=mkdtempSync(join(tmpdir(),'neo-capacity-'))
const gate=Promise.withResolvers(),jobs=[],returns=[]
let taken=0,link
const config={origin:'https://capacity.neo.invalid',key:randomBytes(32).toString('hex')}
writeFileSync(join(dir,'connect.json'),JSON.stringify(config),{mode:0o600})
async function until(check){
 for(let i=0;i<100;i++){if(check())return;await wait(10)}
 throw Error('capacity timeout')
}
try{
 link=connect(dir,async(_,body)=>{jobs.push(body.i);return {ok:true}},null,async(url,options)=>{
  const data=JSON.parse(options.body)
  if(url.endsWith('/result')){
   returns.push(data.id)
   await gate.promise
   return Response.json({ok:true})
  }
  if(data.hello)return Response.json({neoConnect:1})
  if(taken>=12){
   await wait(10000,null,{signal:options.signal})
   return Response.json({})
  }
  const i=++taken
  return Response.json({id:String(i),op:'state',body:{i}})
 })
 await until(()=>returns.length===8)
 await wait(125)
 assert.equal(taken,8)
 gate.resolve()
 await until(()=>returns.length===12)
 assert.deepEqual(jobs,Array.from({length:12},(_,i)=>i+1))
 assert.deepEqual(returns,jobs.map(String))
 console.log('M05c capacity passed: 8 blocked results, no early ninth poll, 12 unique dispatches and replies')
}finally{link?.close();gate.resolve();rmSync(dir,{recursive:true,force:true})}
