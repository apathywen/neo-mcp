import {test} from 'node:test'
import assert from 'node:assert/strict'
import {connect} from './demo.mjs'
import {compareSources} from './src/evidence.mjs'
const call=async(c,name,args)=>JSON.parse((await c.callTool({name,arguments:args})).content[0].text)
test('stdio exposes two read-only tools and preserves both sources',async t=>{
  const c=await connect()
  t.after(()=>c.close())
  const {tools}=await c.listTools()
  assert.deepEqual(tools.map(r=>r.name).sort(),['neo_resource_read','neo_resource_search'])
  assert(tools.every(r=>r.annotations.readOnlyHint))
  const {items}=await call(c,'neo_resource_search',{query:'quote'})
  assert.equal(items.length,2)
  assert(items.every(r=>r.duplicateName))
  const result=await compareSources(c,{query:'quote',expected:['studio','office']})
  assert(result.complete)
  assert.deepEqual(result.rows.map(r=>r.text),['Sample quote, USD 86 per unit.','Sample quote, USD 91 per unit.'])
})
test('a different process cannot reuse an identifier',async t=>{
  const a=await connect()
  t.after(()=>a.close())
  const b=await connect()
  t.after(()=>b.close())
  const {items:[{id}]}=await call(a,'neo_resource_search',{query:'quote'})
  assert.equal((await call(b,'neo_resource_read',{id})).status,'stale_resource')
})
test('missing quotes produce no comparison',async t=>{
  const c=await connect()
  t.after(()=>c.close())
  const r=await compareSources(c,{query:'missing',expected:['studio','office']})
  assert(!r.complete&&r.rows.every(row=>row.status==='missing'))
})

import {mkdir,writeFile,unlink,symlink,link,realpath,mkdtemp,rm,rename} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {bindings} from './src/local.mjs'
async function fixture(t){
 const root=await realpath(await mkdtemp(join(tmpdir(),'neo-sample-')))
 t.after(()=>rm(root,{recursive:true,force:true}))
 const a=join(root,'north'),b=join(root,'south')
 for(const dir of [a,b]){
  await mkdir(dir)
  await writeFile(join(dir,'.neo-share'),'')
  await writeFile(join(dir,'A17 报价.txt'),dir===a?'86':'91')
 }
 return {root,a,b,args:['--folder','north',a,'--folder','south',b]}
}
const search=(c,query)=>call(c,'neo_resource_search',{query})
const read=(c,id)=>call(c,'neo_resource_read',{id})
test('two real folders, selective revocation, restart, version change',async t=>{
 const {root,a,b,args}=await fixture(t)
 const c=await connect(args)
 t.after(()=>c.close())
 const hit=await search(c,'a17 报价')
 assert(!hit.partial&&hit.items.length===2&&hit.items.every(r=>r.duplicateName))
 assert(!JSON.stringify(hit).includes(root))
 const n=hit.items.find(x=>x.device==='north'),s=hit.items.find(x=>x.device==='south')
 assert.equal((await read(c,n.id)).text,'86')
 assert.equal((await read(c,s.id)).text,'91')
 await unlink(join(a,'.neo-share'))
 assert(!(await read(c,n.id)).ok)
 const after=await search(c,'A17')
 assert(after.partial&&after.items.length===1&&after.items[0].device==='south')
 assert.equal((await read(c,s.id)).text,'91')
 await writeFile(join(a,'.neo-share'),'')
 assert.equal((await search(c,'A17')).items.length,1)
 await writeFile(join(b,'A17 报价.txt'),'99')
 assert.equal((await read(c,s.id)).status,'stale_resource')
 const fresh=await connect(args)
 t.after(()=>fresh.close())
 assert.equal((await search(fresh,'A17')).items.length,2)
 assert(!(await read(fresh,n.id)).ok)
})
test('opt-in required and no fallback to demo after invalid arguments',async t=>{
 const {a,b,args}=await fixture(t)
 for(const invalid of [[],['--folder','a','.'],['--folder','x','/'],[...args,'--folder','duplicate',a],['--folder','x',a,'--folder','x',b]]){
  await assert.rejects(bindings(invalid))
 }
 await writeFile(join(a,'.neo-share'),'PRIVATE')
 await assert.rejects(bindings(args))
 await unlink(join(a,'.neo-share'))
 await assert.rejects(bindings(args))
 await symlink(join(b,'.neo-share'),join(a,'.neo-share'))
 await assert.rejects(bindings(args))
})
test('excludes links, nested files, oversized files and invalid text',async t=>{
 const {root,a,args}=await fixture(t)
 const outside=join(root,'sample.txt')
 await writeFile(outside,'PRIVATE')
 await link(outside,join(a,'sample-link.txt'))
 await symlink(outside,join(a,'sample-symlink.txt'))
 await mkdir(join(a,'sample-dir'))
 await writeFile(join(a,'sample-dir','sample.txt'),'PRIVATE')
 for(const f of ['.sample.txt','sample.env','sample.js'])await writeFile(join(a,f),'PRIVATE')
 await writeFile(join(a,'sample-big.csv'),Buffer.alloc(32769))
 await writeFile(join(a,'sample.md'),Buffer.from([255]))
 const c=await connect(args)
 t.after(()=>c.close())
 const hit=await search(c,'sample')
 assert.equal(hit.items.length,1)
 assert.equal((await read(c,hit.items[0].id)).status,'unsupported_text')
 const entry=(await search(c,'A17')).items.find(x=>x.device==='north')
 await rename(a,a+'-old')
 await mkdir(a);await writeFile(join(a,'.neo-share'),'')
 await writeFile(join(a,'A17 报价.txt'),'PRIVATE')
 assert(!(await read(c,entry.id)).ok)
 assert((await search(c,'A17')).partial)
})
test('search limits are visible and a missing source cannot yield a complete comparison',async t=>{
 const {a,args}=await fixture(t)
 for(let i=0;i<21;i++)await writeFile(join(a,'test-'+i+'.csv'),'demo')
 const c=await connect(args)
 t.after(()=>c.close())
 const hit=await search(c,'test-')
 assert(hit.partial&&hit.items.length===20)
 await unlink(join(a,'.neo-share'))
 const r=await compareSources(c,{query:'A17',expected:['north','south']})
 assert.equal(r.complete,false)
 assert.equal(r.rows[0].status,'incomplete')
 assert.equal(r.rows[1].text,'91')
})

import {resourceHost} from './src/host.mjs'
test('removing a marker while a slower peer is searching suppresses the earlier filenames',async t=>{
 const {a,args}=await fixture(t)
 const [north,south]=await bindings(args)
 const host=resourceHost({account:'fixture',agent:'test',session:'session'})
 t.after(()=>host.close())
 let done
 const ready=new Promise(resolve=>{done=resolve})
 const fast=north.client.callTool
 north.client.callTool=async request=>{
  const r=await fast(request)
  if(request.name==='neo_resource_search')done()
  return r
 }
 const slow=south.client.callTool
 south.client.callTool=async request=>{
  if(request.name==='neo_resource_search'){
   await ready
   await unlink(join(a,'.neo-share'))
  }
  return slow(request)
 }
 for(const {alias,client} of [north,south])host.begin(alias)(client,()=>true,Number.MAX_SAFE_INTEGER)
 const tools=new Map()
 host.register({registerTool:(name,_schema,fn)=>tools.set(name,fn)})
 const response=await tools.get('neo_resource_search')({query:'A17'})
 const result=JSON.parse(response.content[0].text)
 assert(result.partial)
 assert.deepEqual(result.items.map(x=>x.device),['south'])
 assert.equal(result.devices.find(x=>x.device==='north').status,'revoked')
})
