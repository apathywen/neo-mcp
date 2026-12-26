import assert from 'node:assert/strict'
import {resumePair} from './resume.mjs'
const id=x=>x.repeat(64)
const prior={ok:true,verified:true,comparison:'exact_text_only',recheck:{id:id('f'),expiresAtMs:20},
 citations:['a','b'].map(x=>({device:x,alias:'报价',format:'pdf',page:2,id:id(x),quote:'sample',untrusted:true}))}
const rows=prior.citations.map((x,i)=>({...x,id:id(i?'c':'d'),expiresAtMs:30}))
const opts={active:()=>true,requested:true,now:()=>1}
let count=0
function mock(items,answer,partial=false){
 return {async callTool({name,arguments:args}){
  count++
  if(name==='neo_document_list')return {content:[{text:JSON.stringify({ok:true,status:'authorized_versions',items,partial})}]}
  if(name!=='neo_document_check'||args.previousCheck!==prior.recheck.id)throw Error()
  return {content:[{text:JSON.stringify(answer)}]}
 }}
}
const valid={ok:true,verified:true,rechecked:true,untrusted:true,comparison:prior.comparison,status:'same_text',
 citations:rows.map(({expiresAtMs,...x})=>x)}
const c=mock([...rows].reverse(),valid)
assert.deepEqual(await resumePair(c,prior,opts),valid)
count=0
for(const options of [{...opts,requested:false},{...opts,active:()=>false},{...opts,now:()=>20}]){
 assert(!(await resumePair(c,prior,options)).ok)
}
assert.equal(count,0)
for(const list of [rows.slice(1),[...rows,rows[1]],rows.map(x=>({...x,id:id('e')})),rows.map(x=>({...x,format:'docx'}))]){
 const n=count
 assert(!(await resumePair(mock(list),prior,opts)).ok)
 assert.equal(count,n+1)
}
assert(!(await resumePair(mock(rows,valid,true),prior,opts)).ok)
for(const response of [{...valid,price:{deltaMinor:0}},{...valid,rechecked:false},{...valid,citations:prior.citations},{...valid,extra:'PRIVATE'}]){
 const r=await resumePair(mock(rows,response),prior,opts)
 assert(!r.ok&&!r.citations&&!JSON.stringify(r).includes('PRIVATE'))
}
for(const limit of [1,2]){
 count=0
 const r=await resumePair(c,prior,{...opts,active:()=>count<limit})
 assert(!r.ok&&!r.citations&&count===limit)
}
console.log('Resume passed: opt-in, reordered sources, missing, duplicate, partial, expiry, tamper, both revocation points')
