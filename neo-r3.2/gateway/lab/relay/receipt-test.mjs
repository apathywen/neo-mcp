import {receipts} from '../../receipts.mjs'
import assert from 'node:assert/strict'
import http from 'node:http'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
const run=promisify(execFile)
const dir=mkdtempSync(join(tmpdir(),'neo-receipt-')),owner=randomUUID()
let ledger=receipts(dir),dispatches=0
const paths=[]
const server=http.createServer(async(req,res)=>{
 const chunks=[]
 for await(const b of req)chunks.push(b)
 const body=JSON.parse(Buffer.concat(chunks))
 paths.push(req.url)
 const send=o=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(o))}
 if(req.url==='/state'){
  assert.deepEqual(Object.keys(body).sort(),['receiptOnly','watch'])
  assert.equal(body.receiptOnly,true)
  assert.equal(ledger.begin(owner,body.watch),'already_processed')
  return send({ok:true,task:ledger.lookup(owner,body.watch,()=>true)})
 }
 assert(['/invoke','/control'].includes(req.url))
 const id=body.requestId
 assert.equal(ledger.begin(owner,id),undefined)
 dispatches++
 const draft=req.url==='/invoke'
 const result=draft?{source:'网页',action:body.input.action,target:body.input.target,status:'draft_saved'}:
  {source:'手机',action:'personal.'+body.tool,target:body.method,status:'uploaded'}
 ledger.finish(owner,id,{...result,at:Date.now(),ms:1})
 ledger.close()
 ledger=receipts(dir)
 if(draft)res.destroy()
 else send({ok:false,status:'uncertain'})
})
try{
 const exe=join(dir,'check')
 await run('swiftc',['-parse-as-library','iPhone/NeoPhone/Gateway.swift','iPhone/NeoPhone/Capabilities.swift','iPhone/Tests/ReceiptCheck.swift','-o',exe],{env:{...process.env,DEVELOPER_DIR:'/Applications/Xcode.app/Contents/Developer'}})
 await new Promise(done=>server.listen(0,'127.0.0.1',done))
 await run(exe,['http://127.0.0.1:'+server.address().port],{timeout:15000})
 assert.deepEqual(paths,['/invoke','/state','/control','/state'])
 assert.equal(dispatches,2)
 const stored=readFileSync(join(dir,'task-receipts-v1.json'),'utf8')
 for(const t of ['SAMPLE_ONLY','test.txt',Buffer.from('SAMPLE_ONLY').toString('base64')])assert(!stored.includes(t))
 console.log('Swift receipt recovery: lost connection, uncertain upload, reopened ledger, exact match, no replay or payload')
}finally{server.closeAllConnections();server.close();ledger.close();rmSync(dir,{recursive:true,force:true})}
