import {receipts} from './receipts.mjs'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
const dir=mkdtempSync(join(tmpdir(),'neo-ledger-'))
let now=100000000,store
const open=()=>{store?.close();store=receipts(dir,()=>now)}
const owner=randomUUID(),other=randomUUID(),id=randomUUID()
const visible=()=>true
try{
 open()
 assert.equal(store.begin(owner,id),undefined)
 assert.equal(store.lookup(owner,id,visible).phase,'pending')
 assert.equal(store.begin(owner,id),'already_processed')
 store.finish(owner,id,{action:'personal.files',target:'list',at:now,ms:10,status:'listed',source:'手机',text:'SENSITIVE',items:['SENSITIVE'],launch:{state:'running',details:'SENSITIVE'}})
 assert.equal(store.lookup(owner,id,()=>false),undefined)
 assert.equal(store.lookup(other,id,visible),undefined)
 for(let i=0;i<15;i++){
  const job=randomUUID()
  store.begin(owner,job)
  store.finish(owner,job,{action:'personal.files',target:'list',status:'listed'})
 }
 assert.equal(store.recent(owner,visible).length,10)
 const ai=randomUUID()
 assert.equal(store.begin(owner,ai,'grantA'),undefined)
 assert.equal(store.lookup(owner,ai,visible,'grantB'),undefined)
 assert.equal(store.lookup(owner,id,visible,'grantA'),undefined)
 store.finish(owner,ai,{action:'mac.launch',target:'计算器',source:'AI',status:'launch_verified'})
 open()
 assert.equal(store.lookup(owner,ai,visible,'grantA').event.status,'launch_verified')
 assert.equal(store.lookup(owner,ai,visible,'grantB'),undefined)
 assert.equal(store.lookup(owner,ai,()=>false,'grantA'),undefined)
 assert.equal(store.lookup(owner,ai,visible).grant,undefined)
 const preview=randomUUID()
 store.begin(owner,preview,'grantA')
 store.finish(owner,preview,{action:'phone.open',source:'AI',target:'GitHub',status:'preview_queued',sharedPhone:true})
 store.delivery(owner,'grantA',preview,'loading')
 store.delivery(owner,'grantA',preview,'cancelled','left_foreground')
 store.delivery(owner,'grantA',preview,'loaded')
 open()
 const cancelled=store.review(owner,'grantA')[0]
 assert.equal(cancelled.status,'phone_cancelled')
 assert.equal(cancelled.cancelReason,'left_foreground')
 assert.equal(cancelled.cancelledFrom,'preview_loading')
 assert.equal(store.review(owner,'grantB').length,0)
 const crash=randomUUID()
 store.begin(owner,crash)
 open()
 assert.equal(store.begin(owner,id),'already_processed')
 assert.equal(store.lookup(owner,id,visible).event.status,'listed')
 assert.equal(store.lookup(owner,crash,visible).phase,'uncertain')
 assert.equal(store.begin(owner,crash),'already_processed')
 const file=join(dir,'task-receipts-v1.json')
 assert(!readFileSync(file,'utf8').includes('SENSITIVE'))
 now+=86400001
 assert.equal(store.lookup(owner,id,visible),undefined)
 assert.equal(store.begin(owner,id),undefined)
 writeFileSync(file,'bad')
 open()
 assert.equal(store.begin(owner,id),'receipt_unavailable')
 console.log('Receipt replay, recovery, interrupted jobs, retention, privacy and owner isolation passed')
}finally{store?.close();rmSync(dir,{recursive:true,force:true})}
