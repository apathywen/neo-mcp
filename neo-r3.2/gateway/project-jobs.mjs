import {randomUUID,createHash} from 'node:crypto'
import {constants,existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs'
import {lstat,open,mkdir,writeFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {rmSync} from 'node:fs'
const exec=promisify(execFile)
import {spawn} from 'node:child_process'
import {describeFolder} from './phone-tools.mjs'
import {runSuite,suite,directSuite,suitesFor} from './project-suite.mjs'
import {beginProjectCheck} from './project-status.mjs'

const fail=status=>({ok:false,status})
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const digest=data=>createHash('sha256').update(data).digest('hex')
const validFile=file=>typeof file==='string'&&/^[^./\\:\x00-\x1f][^/\\:\x00-\x1f]{0,119}\.(mjs|cjs|js)$/.test(file)
const ttl=86400000
async function source(g,file){
 async function verify(){
  const live=await describeFolder(g.path)
  if(live.path!==g.path||live.identity!==g.identity)throw Error()
 }
 await verify()
 const f=await open(join(g.path,file),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
 try{
  const s=await f.stat()
  if(!s.isFile()||s.nlink!==1||s.size>262144)throw Error()
  const buf=Buffer.alloc(s.size)
  if(s.size&&(await f.read(buf)).bytesRead!==s.size)throw Error()
  await verify()
  const after=await f.stat()
  const current=await lstat(join(g.path,file))
  if(s.ctimeMs!==after.ctimeMs||after.nlink!==1||!current.isFile()||
     current.dev!==after.dev||current.ino!==after.ino||current.ctimeMs!==after.ctimeMs)throw Error()
  return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(buf)
 }finally{await f.close()}
}
function syntax(cwd,file,signal){
 return new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,['--check','./'+file],{cwd,env:{},stdio:'ignore',signal,timeout:8000})
  child.once('error',reject)
  child.once('close',code=>code===0||code===1?resolve(code):reject(Error()))
 })
}
async function diffCopy(cwd,file,original,signal){
 const before='before.txt'
 await writeFile(join(cwd,before),original,{flag:'wx',mode:0o600})
 try{
  await exec('/usr/bin/diff',['-a','-U','0','-L','original','-L','preview',before,'./'+file],{cwd,env:{LC_ALL:'C'},timeout:5000,signal,maxBuffer:512*1024})
 }catch(e){
  if(e.code===1&&e.stdout?.startsWith('--- original'))return e.stdout
  throw e
 }
 throw Error()
}
// Persist only bounded receipts, never commands, source, replacement text or diagnostics.
export function projectJobs(dir,{patchPolicy,clock=Date.now}={}){
 const path=join(dir,'project-jobs.json'),active=new Map()
 let rows
 try{
  rows=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):[]
  if(!Array.isArray(rows)||rows.some(r=>!r||!uuid.test(r.requestId)||!Number.isSafeInteger(r.at)))throw Error()
 }catch{
  const unavailable=()=>fail('storage')
  return Object.assign(unavailable,{review:unavailable,forget:()=>{}})
 }
 function save(){
  const tmp=path+'.'+randomUUID()
  writeFileSync(tmp,JSON.stringify(rows),{mode:0o600,flag:'wx',flush:true})
  renameSync(tmp,path)
 }
 const reviews=new Map()
 const workspace=row=>join(dir,'.neo-check-'+row.workspace)
 for(const row of rows)if(row.status==='running'){
  if(uuid.test(row.workspace))rmSync(workspace(row),{recursive:true,force:true})
  row.status='interrupted'
 }
 async function review(g,valid){
  if(!g?.preview||!valid())return fail('scope_denied')
  const item=reviews.get(g.id)
  if(!item||item.expiresAt<=clock())return fail('no_preview')
  if(item.multi&&(!g.checks||!suitesFor(g).includes(item.file)))return fail('scope_denied')
  try{
   const current=digest(await source(g,item.file))===item.base
   if(!valid()||reviews.get(g.id)!==item||item.expiresAt<=clock())return fail('revoked')
   return {ok:true,...item,current}
  }catch{return fail('project_unavailable')}
 }
 function forget(g){if(g)reviews.delete(g.id)}
 // Do not persist file names. On restart the caller may resupply the
 // original name, which must match the receipt before any filesystem access.
 const names=new WeakMap()
 const fileTag=(id,file)=>digest(JSON.stringify([id,file]))
 const show=({owner,fingerprint,workspace,baseDigest,candidateDigest,fileDigest,...receipt})=>({ok:true,...receipt})
 function history(g,row,valid,supplied){
  const regression=row.operation==='regression'
  const copy=row.multi||row.operation==='preview'||row.changedLine!==undefined
  if((row.multi&&!patchPolicy)||(copy&&!g.preview))return fail('scope_denied')
  if(row.status==='running')return show(row)
  const result=sourceVersion=>({...show(row),sourceVersion,checkedScope:copy?'isolated_copy':'original',
   appliesToCurrentFile:!copy&&sourceVersion==='matching'&&['passed','failed'].includes(row.status)})
  let file=names.get(row)
  if(regression){
   file=row.check===suite?'catalog.mjs':row.check===directSuite?'direct.mjs':null
   if(!file||!suitesFor(g).includes(file))return fail('scope_denied')
  }
  if(supplied!==undefined){
   if(!validFile(supplied))return fail('invalid_input')
   if((file&&file!==supplied)||(row.fileDigest&&fileTag(row.requestId,supplied)!==row.fileDigest))return fail('file_mismatch')
   if(row.fileDigest)file=supplied
  }
  if(!row.baseDigest||!file)return result('unknown')
  return source(g,file).then(text=>digest(text)===row.baseDigest?'matching':'changed',()=>'unavailable')
   .then(version=>{
    if(!valid())return fail('revoked')
    if(clock()>=row.at+ttl)return fail('expired')
    return result(version)
   })
 }
 async function run(g,input,row,valid,controller){
  const {file,line,replacement}=input
  const regression=row.operation==='regression'
  const preview=row.multi||row.operation==='preview'||(regression&&line!==undefined)
  const check=()=>{
   if(controller.signal.aborted||!valid())throw Error()
  }
  let cwd
  try{
   check()
   const finish=preview?null:await beginProjectCheck(dir,g,'test',row.requestId,row.check)
   check()
   const original=await source(g,file).catch(()=>null)
   if(original===null)return 'source_unavailable'
   let text=original
   if(row.multi){
    check()
    const candidate=patchPolicy.apply(g,file,input.patch,original)
    if(!candidate.ok)return candidate.status
    text=candidate.text
    row.changedLines=candidate.changedLines
   }else if(preview){
    const lines=text.split('\n')
    if(line>lines.length)return 'invalid_line'
    lines[line-1]=replacement+(lines[line-1].endsWith('\r')?'\r':'')
    text=lines.join('\n')
    if(text===original)return 'unchanged'
    row.changedLine=line
   }
   check()
   row.baseDigest=digest(original)
   const target=workspace(row)
   await mkdir(target,{mode:0o700})
   cwd=target
   await writeFile(join(cwd,file),text,{flag:'wx',mode:0o600})
   check()
   let code=await syntax(cwd,file,controller.signal)
   if(regression){
    check()
    if(code!==0)return 'syntax_failed'
    const baseline=await runSuite(original,controller.signal,row.check)
    check()
    if(!['passed','failed'].includes(baseline.status))return baseline.status
    const candidate=preview?await runSuite(text,controller.signal,row.check):null
    check()
    if(candidate&&!['passed','failed'].includes(candidate.status))return candidate.status
    if(preview)row.candidateDigest=digest(text)
    row.tests={baseline,candidate,scope:preview?'isolated_copy':'original'}
    code=(candidate||baseline).status==='passed'?0:1
   }
   const diff=preview?await diffCopy(cwd,file,original,controller.signal):null
   if(await source(g,file)!==original)return 'source_changed'
   check()
   // Close cancellation before publishing the final check to project status.
   controller.finalizing=true
   row.exitCode=code
   if(finish)await finish(code)
   if(preview){
    const item={...(row.multi?{multi:true}:{}),file,diff,tests:row.tests,base:digest(original),candidate:digest(text),requestId:row.requestId,exitCode:code,expiresAt:clock()+900000}
    controller.review=item
   }
   return code===0?'passed':'failed'
  }finally{if(cwd)await rm(cwd,{recursive:true,force:true})}
 }
 function job(g,input,valid){
  if(!g?.checks||!valid())return fail('scope_denied')
  const {requestId,operation,file,line,replacement}=input||{}
  if(typeof requestId!=='string'||!uuid.test(requestId))return fail('invalid_input')
  const multi=patchPolicy&&operation==='regression'&&input.patch!==undefined
  if(Object.keys(input).some(k=>!(multi&&k==='patch')&&!['requestId','operation','file','line','replacement'].includes(k)))return fail('invalid_input')
  const now=clock()
  let dirty=false
  for(let i=rows.length-1;i>=0;i--){
   const r=rows[i]
   if(r.at+ttl>now||r.status==='running')continue
   if(r.multi&&r.at+2*ttl>now){
    if(r.status==='expired')continue
    rows[i]={owner:r.owner,requestId:r.requestId,at:r.at,status:'expired',multi:true}
   }else rows.splice(i,1)
   dirty=true
  }
  if(dirty)try{save()}catch{return fail('storage')}
  const old=rows.find(x=>x.owner===g.id&&x.requestId===requestId)
  if(patchPolicy&&old&&!old.multi)return fail('not_found')
  if(old?.multi){
   if(!patchPolicy||!g.preview)return fail('scope_denied')
   if(old.status==='expired')return {...fail('expired'),requestId}
   if(!suitesFor(g).includes(old.check===suite?'catalog.mjs':'direct.mjs'))return fail('scope_denied')
  }
  if(operation==='status'||operation==='cancel'){
   if(!old)return fail('not_found')
   if(operation==='cancel'&&old.status==='running'){
    const ctrl=active.get(g.id)
    if(ctrl?.finalizing)return show(old)
    ctrl?.abort()
    return {...show(old),status:'cancelling'}
   }
   return history(g,old,valid,file)
  }
  if(!['syntax','preview','regression'].includes(operation)||!validFile(file))return fail('invalid_input')
  if(operation==='regression'&&!suitesFor(g).includes(file))return fail('scope_denied')
  if(multi){
   if(!g.preview)return fail('scope_denied')
   if(line!==undefined||replacement!==undefined)return fail('invalid_input')
   const checked=patchPolicy.validate(input.patch)
   if(!checked)return fail('invalid_input')
   input={...input,patch:checked}
  }else if(operation==='preview'||(operation==='regression'&&line!==undefined)){
   if(!g.preview)return fail('scope_denied')
   if(!Number.isInteger(line)||line<1||typeof replacement!=='string'||replacement.length>1000||/[\r\n\0\u2028\u2029]/.test(replacement))return fail('invalid_input')
  }else if(line!==undefined||replacement!==undefined)return fail('invalid_input')
  const fingerprint=digest(JSON.stringify(multi?[operation,file,input.patch]:[operation,file,line,replacement]))
  if(old)return old.fingerprint===fingerprint?history(g,old,valid,file):fail('request_conflict')
  if(multi&&!patchPolicy.accepts(g,file,input.patch))return fail('stale_version')
  if(active.has(g.id)||active.size>=3||rows.length>=1000)return fail('busy')
  const row={...(multi?{multi:true}:{}),workspace:randomUUID(),owner:g.id,requestId,operation,fingerprint,at:now,expiresAt:now+ttl,status:'running',check:operation==='regression'?(file==='catalog.mjs'?suite:directSuite):'js_syntax',originalModified:false}
  names.set(row,file)
  row.fileDigest=fileTag(requestId,file)
  rows.push(row)
  try{save()}catch{rows.pop();return fail('storage')}
  const ctrl=new AbortController()
  active.set(g.id,ctrl)
  run(g,input,row,valid,ctrl).catch(()=>'unavailable').then(status=>{
   let allowed=false
   try{allowed=valid()}catch{}
   row.status=ctrl.signal.aborted?'cancelled':!allowed?'revoked':status
   row.finishedAt=clock()
   active.delete(g.id)
   try{save()}catch{row.status='uncertain'}
   if(ctrl.review&&['passed','failed'].includes(row.status)){
    const item=ctrl.review
    if(reviews.size>=24)reviews.delete(reviews.keys().next().value)
    reviews.set(g.id,item)
    const key=g.id,requestId=item.requestId
    setTimeout(()=>{if(reviews.get(key)?.requestId===requestId)reviews.delete(key)},900000).unref()
   }
  })
  return show(row)
 }
 return Object.assign(job,{review,forget})
}
