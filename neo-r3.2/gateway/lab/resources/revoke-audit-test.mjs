import {audit} from './revoke-audit.mjs'
import {macResource,describeFolder,changeFolders} from '../../phone-tools.mjs'
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
const root=await mkdtemp(join(tmpdir(),'neo-revoke-'))
try{
 let scope=[]
 for(const label of ['北仓','南仓']){
  const dir=join(root,label)
  await mkdir(dir)
  await writeFile(join(dir,'A17 报价.txt'),label==='北仓'?'PRIVATE 北仓 86':'PRIVATE 南仓 91')
  scope=changeFolders(scope,{...await describeFolder(dir),id:randomUUID()}).value
 }
 const search=()=>macResource(scope,{query:'A17'},()=>true)
 const read=id=>macResource(scope,{id},()=>true)
 const before=await search()
 const initial=await Promise.all(before.items.map(x=>read(x.id)))
 const [north,south]=scope
 const a=initial.find(x=>x.folderId===north.id),b=initial.find(x=>x.folderId===south.id)
 scope=changeFolders(scope,null,north.id).value
 const attempts=await Promise.all([a,b].map(async({id})=>({id,result:await read(id)})))
 const trace={before,removed:north.id,retained:south.id,current:scope.map(x=>x.id),after:await search(),initial,attempts}
 assert(audit(trace).passed)
 const reject=(fn,field)=>{
  const copy=structuredClone(trace)
  fn(copy)
  const r=audit(copy)
  assert(!r.passed&&!r[field])
  assert(!JSON.stringify(r).includes('PRIVATE'))
 }
 reject(t=>t.initial.pop(),'baseline')
 reject(t=>t.current.push(north.id),'scopeChanged')
 reject(t=>t.after.partial=true,'remainingSearch')
 reject(t=>t.after.items[0].id=a.id,'remainingSearch')
 reject(t=>t.attempts[0].result=a,'removedIdDenied')
 reject(t=>t.attempts[0].result.text='PRIVATE','removedIdDenied')
 reject(t=>t.attempts[0].result={ok:false,status:'offline'},'removedIdDenied')
 reject(t=>t.attempts[1].result.text='PRIVATE 南仓 99','retainedIdReadable')
 reject(t=>t.attempts[1].result={ok:false,status:'scope_denied'},'retainedIdReadable')
 reject(t=>t.attempts.push(t.attempts[0]),'removedIdDenied')
 for(const [input,status] of [[JSON.stringify(trace),0],['{}',1],['PRIVATE',2]]){
  const r=spawnSync(process.execPath,[fileURLToPath(new URL('revoke-audit.mjs',import.meta.url))],{input,encoding:'utf8'})
  assert.equal(r.status,status)
  for(const value of [root,'PRIVATE',a.id,b.id,north.id,south.id])assert(!(r.stdout+r.stderr).includes(value))
 }
 scope=changeFolders(scope,{...north,id:randomUUID()}).value
 assert.equal((await read(a.id)).status,'stale_resource')
 assert.equal((await read(b.id)).text,b.text)
 const newNorth=(await search()).items.find(x=>x.folder==='北仓')
 assert.notEqual(newNorth.id,a.id)
 assert.equal((await read(newNorth.id)).text,a.text)
 console.log('Selective revoke passed: 2 same names, 10 negative controls, redacted CLI, regrant never restores the old ID')
}finally{await rm(root,{recursive:true,force:true})}
