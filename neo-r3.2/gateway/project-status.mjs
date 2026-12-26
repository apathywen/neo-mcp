// Only inspect the selected root. Never execute repository tools, hooks or configuration.
import {lstat,open,opendir,readFile,rename,writeFile} from 'node:fs/promises'
import {constants} from 'node:fs'
import {join} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {describeFolder} from './phone-tools.mjs'

const skipped=new Set(['node_modules','build','dist','coverage','DerivedData','output','tmp'])
const versionPattern=/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/
async function metadata(path,max){
 const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
 try{
  const stat=await file.stat()
  if(!stat.isFile()||stat.nlink!==1||stat.size>max)throw Error()
  const buf=Buffer.alloc(stat.size)
  if((await file.read(buf)).bytesRead!==stat.size)throw Error()
  return buf.toString('utf8').trim()
 }finally{await file.close()}
}
async function revision(root,observer){
 const git=join(root,'.git')
 try{
  const stat=await lstat(git).catch(e=>{if(e.code!=='ENOENT')throw e})
  if(!stat)return {status:'no_repository'}
  if(!stat.isDirectory())return {status:'unsupported'}
  const head=await metadata(join(git,'HEAD'),1024)
  if(versionPattern.test(head))return {status:'detached',commit:head}
  const ref=head.match(/^ref: (refs\/heads\/[A-Za-z0-9_./-]+)$/)?.[1]
  if(!ref||ref.split('/').some(part=>!part||part.startsWith('.')))return {status:'unsupported'}
  observer?.branch(ref.slice('refs/heads/'.length))
  let dir=git,commit
  try{
   const parts=ref.split('/'),name=parts.pop()
   for(const part of parts){
    dir=join(dir,part)
    if(!(await lstat(dir)).isDirectory())throw Error()
   }
   commit=await metadata(join(dir,name),128)
  }catch(e){
   if(e.code!=='ENOENT')throw e
   const packed=await metadata(join(git,'packed-refs'),512*1024).catch(e=>{if(e.code!=='ENOENT')throw e;return ''})
   commit=packed.split('\n').find(line=>line.endsWith(' '+ref))?.split(' ')[0]
  }
  return versionPattern.test(commit)?{status:'available',commit}:{status:'unresolved'}
 }catch{return {status:'unavailable'}}
}
async function snapshot(grant,valid,observer){
 const verify=async()=>{
  const live=await describeFolder(grant.path)
  if(!valid()||live.identity!==grant.identity||live.path!==grant.path)throw Error()
 }
 await verify()
 const git=await revision(grant.path,observer)
 const entries=[]
 let seen=0,partial=false,latest=null
 async function visit(dir,depth){
  if(depth>12){partial=true;return}
  if(!(await lstat(dir)).isDirectory())throw Error()
  for await(const entry of await opendir(dir)){
   if(++seen>5000){partial=true;return}
   if(seen%64===0&&!valid())throw Error()
   if(entry.name.startsWith('.')||entry.isSymbolicLink())continue
   const path=join(dir,entry.name)
   if(entry.isDirectory()){
    if(!skipped.has(entry.name)&&!entry.name.endsWith('.app'))await visit(path,depth+1)
   }else if(entry.isFile()){
    const s=await lstat(path,{bigint:true})
    if(!s.isFile()||s.nlink!==1n)continue
    entries.push(JSON.stringify([path.slice(grant.path.length),String(s.ino),String(s.size),String(s.mtimeNs),String(s.ctimeNs)]))
    observer?.file(path.slice(grant.path.length),entries.at(-1))
    latest=Math.max(latest||0,Number(s.mtimeMs))
   }
  }
 }
 await visit(grant.path,0)
 await verify()
 const stamp=partial?null:createHash('sha256').update(JSON.stringify([git,entries.sort()])).digest('hex')
 return {stamp,git,files:entries.length,lastModifiedMs:latest,partial}
}
export async function projectGrant(path){
 const grant={...await describeFolder(path),id:randomUUID()}
 const {stamp}=await snapshot(grant,()=>true)
 return {...grant,baseline:stamp}
}
const recordPath=(dir,g)=>join(dir,'project-'+g.id+'.json')
// Local runner only. No HTTP/MCP operation accepts test results or a command.
export async function beginProjectCheck(dir,g,kind,id=randomUUID(),check){
 if(!['test','task'].includes(kind))throw Error('invalid kind')
 const {stamp}=await snapshot(g,()=>true)
 return async exitCode=>{
  if(!Number.isInteger(exitCode))throw Error('invalid exit')
  const path=recordPath(dir,g),tmp=path+'.'+id
  const result={kind,id,check,stamp,at:Date.now(),result:exitCode===0?'passed':'failed'}
  await writeFile(tmp,JSON.stringify(result),{flag:'wx',mode:0o600})
  await rename(tmp,path)
 }
}
async function evidence(dir,g,stamp){
 try{
  const r=JSON.parse(await readFile(recordPath(dir,g),'utf8'))
  if(!['task','test'].includes(r.kind)||!['passed','failed'].includes(r.result)||!Number.isSafeInteger(r.at)||!(/^[a-f0-9-]{36}$/.test(r.id)))throw Error()
  return {kind:r.kind,check:['js_syntax','neo_catalog_v1','neo_dispatch_v1'].includes(r.check)?r.check:undefined,id:r.id,at:r.at,result:r.result,status:!stamp||!r.stamp?'unverified':r.stamp===stamp?'snapshot_match':'stale'}
 }catch(e){return {status:e.code==='ENOENT'?'missing':'unavailable'}}
}
export async function projectStatus(dir,g,valid,observer){
 try{
  const {stamp,...state}=await snapshot(g,valid,observer)
  const lastCheck=await evidence(dir,g,stamp)
  if(!valid())return {ok:false,status:'revoked'}
  return {ok:true,status:'inspected',source:'mac',project:g.label,...state,lastCheck,
   changesSinceGrant:!stamp||!g.baseline?'unknown':stamp===g.baseline?'unchanged':'changed',
   basis:'filtered_metadata',untrusted:true}
 }catch{return {ok:false,status:valid()?'project_unavailable':'revoked'}}
}
