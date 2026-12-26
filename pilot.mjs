// One-shot local smoke test. No AI account, personal folders or cloud service.
import {mkdtemp,realpath,mkdir,writeFile,unlink,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {connect} from './demo.mjs'
import {compareSources} from './src/evidence.mjs'
const root=await realpath(await mkdtemp(join(tmpdir(),'neo-pilot-')))
let client
try{
 const args=[]
 for(const [alias,price,days] of [['north',86,7],['south',91,4]]){
  const folder=join(root,alias)
  await mkdir(folder,{mode:0o700})
  await writeFile(join(folder,'.neo-share'),'')
  await writeFile(join(folder,'quote.txt'),'A17 | CNY '+price+' | '+days+' days')
  args.push('--folder',alias,folder)
 }
 client=await connect(args)
 const result=await compareSources(client,{query:'quote',expected:['north','south']})
 assert(result.complete)
 const [north,south]=result.rows
 assert.equal(north.text,'A17 | CNY 86 | 7 days')
 assert.equal(south.text,'A17 | CNY 91 | 4 days')
 console.log('Two temporary folders on one computer · fictional quotes')
 for(const row of result.rows)console.log(row.device,row.name,row.text)
 await unlink(join(root,'north','.neo-share'))
 const read=async row=>JSON.parse((await client.callTool({name:'neo_resource_read',arguments:{id:row.id}})).content[0].text)
 const denied=await read(north)
 assert.equal(denied.ok,false)
 assert(['scope_denied','revoked','stale_resource'].includes(denied.status)&&!('text' in denied))
 assert.equal((await read(south)).text,south.text)
 console.log('PASS · north access revoked, south still readable')
}finally{
 try{await client?.close()}finally{await rm(root,{recursive:true,force:true})}
}
