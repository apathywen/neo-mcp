import {fileURLToPath} from 'node:url'
import {execFile} from 'node:child_process'
import {constants as flags} from 'node:fs'
import {mkdir,lstat,readdir,open,link,unlink,realpath} from 'node:fs/promises'
import {homedir} from "node:os"
import {join,extname,basename} from 'node:path'
import {promisify} from 'node:util'
import {apps} from './catalog.mjs'

const run=promisify(execFile)
export const capabilities=['files','volume','windows','clipboard','screen','wechat']
const methods={wechat:['find','check'],files:['preview','list','upload','download','rename','reveal'],volume:['status','set','mute','unmute'],windows:['show','hide','left','right','fill'],clipboard:['read','write'],screen:['screen']}
const error=status=>({ok:false,status})
const limit=1048576
const allowedName=n=>typeof n==='string'&&Buffer.byteLength(n)<=180&&/^[^./\\:\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069][^/\\:\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]*\.(txt|md|csv|json|pdf|jpg|jpeg|png|webp|heic|docx|xlsx|pptx)$/i.test(n)
export async function chooseReadingFolder(account,ai=false){
 if(!process.env.NEO_APP_EXEC)return error('native_missing')
 const {stdout}=await run(process.env.NEO_APP_EXEC,['phone-controls',ai==='project'?'chooseProject':ai==='remote'?'chooseRemoteResource':ai?'chooseAIResource':'chooseReadingFolder',account],{timeout:120000,maxBuffer:16384})
 return JSON.parse(stdout)
}
export async function describeFolder(path){
 const folder=await realpath(path)
 if(folder==='/'||folder===homedir()||folder.split('/').some(part=>part.startsWith('.')))throw Error()
 const info=await lstat(folder,{bigint:true})
 if(!info.isDirectory())throw Error()
 return {path:folder,label:basename(folder),identity:info.dev+'-'+info.ino}
}
async function verifyFolder(grant){
 const live=await describeFolder(grant.path)
 if(live.identity!==grant.identity||live.path!==grant.path)throw Error()
}
async function files(dir,id,{method,name,to,data,page=1},grant){
 if(!/^[a-f0-9-]{36}$/.test(id))return error('invalid_client')
 let folder=dir
 if(grant){
  if(!['list','preview'].includes(method))return error('scope_denied')
  await verifyFolder(grant)
  folder=grant.path
 }else for(const part of ['手机交换',id]){
  folder=join(folder,part)
  try{await mkdir(folder,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}
  if(!(await lstat(folder)).isDirectory())return error('unsafe_file')
 }
 if(method==='reveal'){
  await run('/usr/bin/open',['-a','Finder',folder],{timeout:5000})
  return {ok:true,status:'folder_requested'}
 }
 if(method==='list'||method==='upload'){
  const names=await readdir(folder)
  if(grant)await verifyFolder(grant)
  if(method==='list'){
   const items=[]
   for(const name of names.filter(allowedName).slice(0,grant?500:100)){
    const stat=await lstat(join(folder,name)).catch(()=>null)
    if(stat?.isFile()&&stat.nlink===1)items.push({name,size:stat.size,at:stat.mtimeMs})
   }
   if(grant)await verifyFolder(grant)
   return {ok:true,status:'listed',truncated:!!grant&&names.filter(allowedName).length>500,items:items.sort((a,b)=>b.at-a.at)}
  }
  if(names.filter(allowedName).length>=100)return error('folder_full')
 }
 if(!allowedName(name))return error('file_name')
 const path=join(folder,name)
 if(method==='upload'){
  if(typeof data!=='string'||data.length>1398104)return error('too_large')
  const bytes=Buffer.from(data,'base64')
  if(bytes.length>limit||bytes.toString('base64')!==data)return error('invalid_input')
  const file=await open(path,'wx',0o600)
  try{await file.writeFile(bytes);await file.sync()}finally{await file.close()}
  return {ok:true,status:'uploaded',size:bytes.length}
 }
 if(grant)await verifyFolder(grant)
 const stat=await lstat(path)
 if(!stat.isFile()||stat.nlink!==1)return error('unsafe_file')
 if(method==='rename'){
  if(!allowedName(to)||extname(name).toLowerCase()!==extname(to).toLowerCase())return error('file_name')
  await link(path,join(folder,to))
  await unlink(path)
  return {ok:true,status:'renamed'}
 }
 const file=await open(path,flags.O_RDONLY|flags.O_NOFOLLOW|flags.O_NONBLOCK)
 try{
  const info=await file.stat()
  if(grant)await verifyFolder(grant)
  if(!info.isFile()||info.nlink!==1||info.dev!==stat.dev||info.ino!==stat.ino||info.size>limit)return error('unsafe_file')
  const buffer=Buffer.alloc(info.size)
  let offset=0
  while(offset<info.size){
   const {bytesRead}=await file.read(buffer,offset,info.size-offset,offset)
   if(!bytesRead)return error('file_changed')
   offset+=bytesRead
  }
  if(method==='preview'){
   if(!Number.isSafeInteger(page)||page<1||page>10000)return error('invalid_input')
   const ext=extname(name).slice(1).toLowerCase()
   if(['docx','xlsx','pptx'].includes(ext)){
    return new Promise(resolve=>{
     const worker=fileURLToPath(new URL('./office-reader.mjs',import.meta.url))
     const child=execFile(process.execPath,['--max-old-space-size=96',worker,ext,String(page)],
      {timeout:8000,maxBuffer:150000,env:{}},(err,out)=>{
       try{if(!err)return resolve(JSON.parse(out))}catch{}
       resolve(error('preview_failed'))
      })
     child.stdin.on('error',()=>{})
     child.stdin.end(buffer)
    })
   }
   if(['md','csv','json','txt'].includes(ext)){
    let text
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(buffer)}catch{return error('preview_failed')}
    const chars=Array.from(text),pages=Math.max(1,Math.ceil(chars.length/6000))
    if(page>pages)return error('invalid_input')
    return {ok:true,status:'preview_ready',text:chars.slice((page-1)*6000,page*6000).join(''),page,pages}
   }
   if(!['pdf','png','jpg','jpeg','heic','webp'].includes(ext))return error('preview_failed')
   return native('preview',[ext,String(page)],buffer)
  }
  return {ok:true,status:'downloaded',data:buffer.toString('base64')}
 }finally{await file.close()}
}
async function native(method,path,text){
 if(!process.env.NEO_APP_EXEC)return error('native_missing')
 return new Promise(resolve=>{
  const child=execFile(process.env.NEO_APP_EXEC,['phone-controls',method,...(Array.isArray(path)?path:path?[path]:[])],{timeout:13000,maxBuffer:1600000},(e,stdout)=>{
   if(e)return resolve(error('native_failed'))
   try{resolve(JSON.parse(stdout))}catch{resolve(error('native_failed'))}
  })
  child.stdin.on('error',()=>{})
  child.stdin.end(text||'')
 })
}
async function volume({method,level}){
 if(method==='set'&&(!Number.isInteger(level)||level<0||level>100))return error('invalid_input')
 const cmd={set:'set volume output volume '+level,mute:'set volume with output muted',unmute:'set volume without output muted',status:''}[method]
 const script=[cmd,'set v to get volume settings','return ((output volume of v) as text) & "," & ((output muted of v) as text)'].filter(Boolean).join('\n')
 const {stdout}=await run('/usr/bin/osascript',['-e',script],{timeout:5000})
 const m=stdout.trim().match(/^(\d{1,3}),(true|false)$/)
 return m?{ok:true,status:'volume_state',level:Number(m[1]),muted:m[2]==='true'}:error('volume_failed')
}
export async function phoneControl({gateway,social,dir,id,body,valid}){
 const {tool,method,target,text}=body
 const grant=tool==='files'&&body.folderId!==undefined?gateway.account(id)?.readingFolder:null
 if(body.folderId!==undefined&&(!grant||grant.id!==body.folderId))return error('scope_denied')
 const allowed=()=> (!grant||gateway.account(id)?.readingFolder?.id===grant.id)&&valid()&&gateway.summary().enabled&&gateway.account(id)?.enabled&&gateway.account(id)?.phoneAllow?.includes(tool)
 if(!capabilities.includes(tool)||!methods[tool].includes(method)||!allowed())return error('scope_denied')
 let result
 try{
  if(tool==='wechat'){
   if(method==='check')return await social.check(id,body.contact,native,allowed)
   const q=body.query
   if(typeof q!=='string'||!q.trim()||q.length>80)return error('invalid_input')
   const snap=await native('wxSnapshot',null,'{}')
   if(!snap.ok)return snap
   const terms=q.normalize('NFKC').trim().toLowerCase().split(/\s+/)
   const items=snap.rows.map(x=>x.text).filter(t=>terms.every(k=>t.normalize('NFKC').toLowerCase().includes(k))).slice(-30)
   result={ok:true,status:'wx_found',items}
  }
  if(tool==='files')result=await files(dir,id,body,grant)
  if(tool==='windows'){
   const d=await gateway.handle('discover',{},id)
   if(!Object.hasOwn(apps,target)||!d.routes?.some(r=>r.action==='mac.launch'&&r.targets.some(t=>t.target===target&&t.status==='ready'))||!allowed())return error('scope_denied')
   result=await native(method,apps[target])
  }
  if(tool==='volume')result=await volume(body)
  if(tool==='screen')result=await native('screen')
  if(tool==='clipboard'){
   if(method==='write'&&(typeof text!=='string'||!text||Buffer.byteLength(text)>16384))return error('invalid_input')
   result=await native(method,null,method==='write'?text:null)
  }
 }catch(e){return error(e.code==='EEXIST'?'file_exists':e.code==='ENOENT'?'file_changed':tool==='volume'?'volume_failed':'control_failed')}
 return allowed()?result:error('revoked_during_execution')
}

// Shared by local MCP and individually authorized remote grants. A resource ID binds the grant, file identity and version.
// Re-resolve on read instead of accepting paths or retaining an index of private filenames.
import {createHash} from 'node:crypto'
import {opendir} from 'node:fs/promises'
// A single legacy grant and a singleton list have identical access.
export const resourceFolders=value=>Array.isArray(value)?value:value?[value]:[]
export function changeFolders(current,add,removeId){
 const folders=resourceFolders(current)
 if(add){
  if(folders.some(f=>f.identity===add.identity||f.path===add.path))return error('duplicate_folder')
  if(folders.length>=8)return error('folder_limit')
  return {ok:true,value:[...folders,add]}
 }
 if(removeId===undefined)return {ok:true,value:undefined}
 const keep=folders.filter(f=>f.id!==removeId)
 if(keep.length===folders.length)return error('conflict')
 return {ok:true,value:keep.length?keep:undefined}
}
export async function macResource(value,input,valid){
 const folders=resourceFolders(value)
 if(!folders.length)return error('scope_denied')
 const items=[],unavailable=[]
 let partial=false,scanned=0
 for(const folder of folders){
  if(!valid())return error('revoked')
  const source={folder:folder.label,folderId:folder.id}
  const result=await scanFolder(folder,input,valid)
  if(!valid())return error('revoked')
  if(result.status==='resource_unavailable'){unavailable.push(source);continue}
  if(result.status==='scan_incomplete'){partial=true;continue}
  if(result.status==='stale_resource')continue
  if(!result.ok)return result
  if(result.status==='read')return {...result,...source}
  scanned++
  partial ||= result.partial
  for(const item of result.items)items.push({...item,...source})
 }
 if(unavailable.length===folders.length)return error('resource_unavailable')
 if(input.query===undefined)return error(partial||unavailable.length?'scan_incomplete':'stale_resource')
 items.sort((a,b)=>b.modifiedMs-a.modifiedMs||a.id.localeCompare(b.id))
 const names=new Set(),duplicates=new Set()
 for(const item of items){
  const key=item.name.normalize('NFKC').toLowerCase()
  if(names.has(key))duplicates.add(key)
  names.add(key)
 }
 return {ok:true,status:'searched',source:'mac',scanned,unavailable,partial:partial||!!unavailable.length||items.length>20,
  items:items.slice(0,20).map(x=>({...x,duplicateName:duplicates.has(x.name.normalize('NFKC').toLowerCase())})),untrusted:true}
}
async function scanFolder(grant,{query,id},valid){
 const search=query!==undefined
 if(search?(id!==undefined||typeof query!=='string'||!query.trim()||query.length>120):!(/^[a-f0-9]{64}$/.test(id)&&typeof id==='string'))return error('invalid_input')
 const terms=search?query.normalize('NFKC').trim().toLowerCase().split(/\s+/):[]
 const items=[]
 let count=0,partial=false
 try{
  await verifyFolder(grant)
  const version=(name,s)=>createHash('sha256').update(JSON.stringify([grant.id,name,s.dev,s.ino,s.size,s.ctimeNs,s.mtimeNs],(_,v)=>typeof v==='bigint'?String(v):v)).digest('hex')
  for await(const entry of await opendir(grant.path)){
   if(!valid())return error('revoked')
   if(++count>1000){partial=true;break}
   const name=entry.name
   if(!entry.isFile()||!allowedName(name)||!/[.](txt|md|csv)$/i.test(name))continue
   const normalized=name.normalize('NFKC').toLowerCase()
   if(!terms.every(t=>normalized.includes(t)))continue
   const path=join(grant.path,name)
   const stat=await lstat(path,{bigint:true}).catch(()=>null)
   if(!stat){partial=true;continue}
   if(!stat.isFile()||stat.nlink!==1n||stat.size>32768n)continue
   const key=version(name,stat)
   if(search){
    items.push({id:key,name,bytes:Number(stat.size),modifiedMs:Number(stat.mtimeMs)})
    continue
   }
   if(key!==id)continue
   const file=await open(path,flags.O_RDONLY|flags.O_NOFOLLOW|flags.O_NONBLOCK)
   try{
    const same=async()=>{
     const s=await file.stat({bigint:true})
     return s.isFile()&&s.nlink===1n&&version(name,s)===id
    }
    if(!await same()||!valid())return error('stale_resource')
    const buffer=Buffer.alloc(Number(stat.size))
    if(buffer.length&&(await file.read(buffer,0,buffer.length,0)).bytesRead!==buffer.length)return error('stale_resource')
    await verifyFolder(grant)
    if(!await same()||version(name,await lstat(path,{bigint:true}))!==id)return error('stale_resource')
    let text
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(buffer)}catch{return error('unsupported_text')}
    if(text.includes('\0'))return error('unsupported_text')
    return valid()?{ok:true,status:'read',source:'mac',id,name,modifiedMs:Number(stat.mtimeMs),text,...(buffer.subarray(0,3).equals(Buffer.from([0xef,0xbb,0xbf]))?{bom:true}:{}),untrusted:true}:error('revoked')
   }finally{await file.close()}
  }
  await verifyFolder(grant)
  if(!valid())return error('revoked')
  if(!search)return error(partial?'scan_incomplete':'stale_resource')
  items.sort((a,b)=>b.modifiedMs-a.modifiedMs)
  return {ok:true,status:'searched',source:'mac',items:items.slice(0,20),partial:partial||items.length>20,untrusted:true}
 }catch{return error('resource_unavailable')}
}
