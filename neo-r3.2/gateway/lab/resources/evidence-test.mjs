import assert from 'node:assert/strict'
import {compareSources} from './evidence.mjs'

const response=value=>({content:[{type:'text',text:JSON.stringify(value)}],isError:false})
const file=(device,id='a'.repeat(64))=>({device,id,name:'A17.txt',folderId:device+'-folder',folder:'quotes',modifiedMs:1700000000000,bytes:4})
const read=(device,id='a'.repeat(64),text='test')=>({ok:true,status:'read',device,id,name:'A17.txt',folderId:device+'-folder',folder:'quotes',modifiedMs:1700000000000,bytes:Buffer.byteLength(text),text})
const clientFor=handlers=>({async callTool({name,arguments:args}){
 const value=await handlers[name]?.(args)
 return value??response({ok:false,status:'unavailable'})
}})

const unavailable=await compareSources(clientFor({
 neo_resource_search:()=>({isError:true,content:[{type:'text',text:'gateway unavailable'}]})
}),{query:'A17',expected:['north','south']})
assert.equal(unavailable.searchStatus,'unavailable')
assert.equal(unavailable.complete,false)
assert.deepEqual(unavailable.rows.map(row=>row.status),['incomplete','incomplete'])
assert.match(unavailable.guidance,/不能判定最低价/)

const malformed=await compareSources(clientFor({
 neo_resource_search:()=>response({ok:true,status:'searched',partial:false,devices:[],items:null})
}),{query:'A17',expected:['north','south']})
assert.equal(malformed.searchStatus,'searched')
assert.equal(malformed.complete,false)
assert.deepEqual(malformed.rows.map(row=>row.status),['incomplete','incomplete'])

const falseSuccess=await compareSources(clientFor({
 neo_resource_search:()=>response({ok:true,status:'unavailable',partial:false,devices:[
  {device:'north',status:'searched',partial:false},
  {device:'south',status:'searched',partial:false}
 ],items:[file('north'),file('south','b'.repeat(64))]}),
 neo_resource_read:({id})=>response(read(id==='a'.repeat(64)?'north':'south',id))
}),{query:'A17',expected:['north','south']})
assert.equal(falseSuccess.searchStatus,'unavailable')
assert.equal(falseSuccess.complete,false)
assert.deepEqual(falseSuccess.rows.map(row=>row.status),['incomplete','incomplete'])

const partial=await compareSources(clientFor({
 neo_resource_search:()=>response({ok:true,status:'searched',partial:true,devices:[
  {device:'north',status:'searched',partial:false},
  {device:'south',status:'offline',partial:true}
 ],items:[file('north')]}),
 neo_resource_read:({id})=>response(read('north',id))
}),{query:'A17',expected:['north','south']})
assert.equal(partial.searchStatus,'searched')
assert.equal(partial.complete,false)
assert.deepEqual(partial.rows.map(row=>row.status),['read','incomplete'])
assert(partial.rows[0].untrusted)

const readFailure=await compareSources(clientFor({
 neo_resource_search:()=>response({ok:true,status:'searched',partial:false,devices:[
  {device:'north',status:'searched',partial:false},
  {device:'south',status:'searched',partial:false}
 ],items:[file('north'),file('south','b'.repeat(64))]}),
 neo_resource_read:({id})=>id==='a'.repeat(64)
  ?{isError:true,content:[{type:'text',text:JSON.stringify({ok:false,status:'revoked'})}]}
  :response(read('south',id,'south'))
}),{query:'A17',expected:['north','south']})
assert.equal(readFailure.complete,false)
assert.deepEqual(readFailure.rows.map(row=>row.status),['unverified','read'])
assert(!('text' in readFailure.rows[0]))

const revokedDuringRead=await compareSources(clientFor({
 neo_resource_search:()=>response({ok:true,status:'searched',partial:false,devices:[
  {device:'north',status:'searched',partial:false},
  {device:'south',status:'searched',partial:false}
 ],items:[file('north'),file('south','b'.repeat(64))]}),
 neo_resource_read:({id})=>id==='a'.repeat(64)
  ?response({ok:false,status:'revoked'})
  :response(read('south',id,'south'))
}),{query:'A17',expected:['north','south']})
assert.equal(revokedDuringRead.complete,false)
assert.equal(revokedDuringRead.rows[0].status,'unverified')
assert.equal(revokedDuringRead.rows[1].status,'read')

const complete=await compareSources(clientFor({
 neo_resource_search:()=>response({ok:true,status:'searched',partial:false,devices:[
  {device:'north',status:'searched',partial:false},
  {device:'south',status:'searched',partial:false}
 ],items:[file('north'),file('south','b'.repeat(64))]}),
 neo_resource_read:({id})=>response({...read(id==='a'.repeat(64)?'north':'south',id),resume:{token:'c'.repeat(64),expiresAtMs:1700000300000}})
}),{query:'A17',expected:['north','south']})
assert.equal(complete.searchStatus,'searched')
assert.equal(complete.complete,true)
assert.deepEqual(complete.rows.map(row=>row.status),['read','read'])
assert(complete.rows.every(row=>row.resume?.token==='c'.repeat(64)))

const badResume=await compareSources(clientFor({
 neo_resource_search:()=>response({ok:true,status:'searched',partial:false,devices:[{device:'north',status:'searched',partial:false},{device:'south',status:'searched',partial:false}],items:[file('north'),file('south','b'.repeat(64))]}),
 neo_resource_read:({id})=>response({...read(id==='a'.repeat(64)?'north':'south',id),resume:{token:'not-a-token',expiresAtMs:'later'}})
}),{query:'A17',expected:['north','south']})
assert(badResume.complete)
assert(badResume.rows.every(row=>!row.resume))

let searchRound=0
const readIds=[]
const freshIds=['d'.repeat(64),'e'.repeat(64)]
const deviceById=new Map()
const refreshed=clientFor({
 neo_resource_search:()=>{
  const id=freshIds[searchRound++]
  const southId=id.replace(/^./,'f')
  deviceById.set(id,'north');deviceById.set(southId,'south')
  return response({ok:true,status:'searched',partial:false,devices:[{device:'north',status:'searched',partial:false},{device:'south',status:'searched',partial:false}],items:[file('north',id),file('south',southId)]})
 },
 neo_resource_read:({id})=>{readIds.push(id);return response(read(deviceById.get(id),id,'fresh'))}
})
const first=await compareSources(refreshed,{query:'A17',expected:['north','south']})
const second=await compareSources(refreshed,{query:'A17',expected:['north','south']})
assert(first.complete&&second.complete)
assert(readIds.includes(freshIds[0])&&readIds.includes(freshIds[1]))
assert.equal(readIds.filter(id=>id===freshIds[0]).length,1)

console.log('Evidence comparison passed: unavailable and malformed searches stay incomplete, partial sources never become complete, verified sources remain citeable')
