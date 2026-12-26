import {mkdtemp,rm,writeFile,lstat} from 'node:fs/promises'
import {join} from 'node:path'
import {describeFolder,macResource} from './phone-tools.mjs'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
const root=await mkdtemp('output/fresh-')
try{
 const folder={...await describeFolder(root),id:randomUUID()}
 const file=join(root,'A17 样品报价.txt')
 const stamp=async()=>{const s=await lstat(file,{bigint:true});return [s.ino,s.size,s.ctimeNs,s.mtimeNs].map(String)}
 let changed=0
 for(let i=0;i<200;i++){
  const text='虚构报价 '+i
  await writeFile(file,text)
  const before=await stamp()
  const search=()=>macResource(folder,{query:'A17'},()=>true)
  const {items:[item]}=await search()
  const read=id=>macResource(folder,{id},()=>true)
  let result=await read(item.id)
  if(!result.ok){
   const after=await stamp()
   const next=(await search()).items[0]
   console.log(i,result.status,before,after,item.id===next.id)
   assert.equal(result.status,'stale_resource')
   assert.notEqual(item.id,next.id)
   result=await read(next.id)
   changed++
  }
  assert.equal(result.text,text)
 }
 console.log('200 fresh reads checked, changed versions:',changed)
}finally{await rm(root,{recursive:true,force:true})}
