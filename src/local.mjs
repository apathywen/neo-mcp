// Local stdio only. Folder arguments come from the operator, never from MCP.
import {constants as flags,lstatSync,realpathSync} from 'node:fs'
import {lstat,open,opendir,realpath} from 'node:fs/promises'
import {isAbsolute,join,dirname,resolve} from 'node:path'
import {homedir} from 'node:os'
import {randomUUID,randomBytes,createHmac} from 'node:crypto'
const reply=data=>({content:[{type:'text',text:JSON.stringify(data)}],isError:!data.ok})
const fail=status=>reply({ok:false,status})
const stat=path=>lstat(path,{bigint:true})
const ver=s=>[s.dev,s.ino,s.birthtimeNs,s.mtimeNs,s.ctimeNs,s.size].join(':')
const folderVersion=s=>[s.dev,s.ino,s.birthtimeNs].join(':')
const eligible=s=>s.isFile()&&s.nlink===1n&&s.size<=32768n
const allowed=name=>name.length<=180&&/^[^.\/\\:\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069][^\/\\:\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]*\.(txt|md|csv)$/iu.test(name)
const fold=s=>s.normalize('NFKC').toLowerCase()
export async function localFolder(path,alias){
 if(!['darwin','linux'].includes(process.platform)||!isAbsolute(path)||resolve(path)!==path||
    dirname(path)===path||!(/^[a-zA-Z0-9_-]{1,48}$/.test(alias)))throw Error('invalid folder')
 const root=await realpath(path)
 if(root===await realpath(homedir())||root!==path||!(await stat(root)).isDirectory())throw Error('invalid folder')
 const marker=join(root,'.neo-share')
 async function identity(){
  const dir=await stat(root),mark=await stat(marker)
  if(!dir.isDirectory()||!eligible(mark)||mark.size!==0n||await realpath(root)!==root)throw Error('disabled')
  return folderVersion(dir)+'/'+ver(mark)
 }
 const initial=await identity(),folderId=randomUUID(),secret=randomBytes(32)
 let live=true
 const tokens=new Map()
 async function active(){
  try{if(initial!==await identity())live=false}catch{live=false}
  return live
 }
 const version=(name,s)=>createHmac('sha256',secret).update(JSON.stringify([name,ver(s)])).digest('hex')
 async function search(query){
  const terms=fold(query).trim().split(/\s+/)
  const items=[]
  let partial=false,count=0
  for await(const entry of await opendir(root)){
   if(++count>500){partial=true;break}
   if(!allowed(entry.name)||!terms.every(term=>fold(entry.name).includes(term)))continue
   const s=await stat(join(root,entry.name)).catch(()=>null)
   if(!s){partial=true;continue}
   if(!eligible(s))continue
   if(items.length===20){partial=true;break}
   const file={name:entry.name,id:version(entry.name,s),folder:alias,folderId,modifiedMs:Number(s.mtimeMs),bytes:Number(s.size)}
   tokens.set(file.id,file)
   if(tokens.size>512)tokens.delete(tokens.keys().next().value)
   items.push(file)
  }
  return reply({ok:true,status:'searched',items,partial})
 }
 async function read(id){
  const file=tokens.get(id)
  if(!file)return fail('stale_resource')
  const path=join(root,file.name)
  const same=s=>eligible(s)&&version(file.name,s)===id
  if(!same(await stat(path)))return fail('stale_resource')
  const handle=await open(path,flags.O_RDONLY|flags.O_NOFOLLOW|flags.O_NONBLOCK)
  try{
   if(!same(await handle.stat({bigint:true})))return fail('stale_resource')
   const bytes=Buffer.alloc(file.bytes)
   if(bytes.length&&(await handle.read(bytes,0,bytes.length,0)).bytesRead!==bytes.length)return fail('stale_resource')
   if(!same(await handle.stat({bigint:true}))||!same(await stat(path)))return fail('stale_resource')
   let text
   try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{return fail('unsupported_text')}
   if(text.includes('\0'))return fail('unsupported_text')
   return reply({...file,text,ok:true,status:'read'})
  }finally{await handle.close()}
 }
 // A slower peer may still be working after this one finished. Recheck at delivery.
 function stillShared(){
  if(!live)return false
  try{
   const dir=lstatSync(root,{bigint:true}),mark=lstatSync(marker,{bigint:true})
   live=dir.isDirectory()&&eligible(mark)&&mark.size===0n&&realpathSync(root)===root&&
    folderVersion(dir)+'/'+ver(mark)===initial
  }catch{live=false}
  return live
 }
 return {root,stillShared,async callTool({name,arguments:args}){
  if(!await active())return fail('revoked')
  if(name==='neo_discover')return reply({ok:true,resources:{enabled:true,source:'mac',folderCount:1}})
  try{
   const value=name==='neo_resource_search'?await search(args.query):name==='neo_resource_read'?await read(args.id):fail('scope_denied')
   return await active()?value:fail('revoked')
  }catch{return fail(name==='neo_resource_read'?'stale_resource':'resource_unavailable')}
 }}
}
export async function bindings(args){
 const rows=[],roots=new Set()
 if(!args.length||args.length%3!==0||args.length>24)throw Error('invalid arguments')
 for(let i=0;i<args.length;i+=3){
  const [flag,alias,path]=args.slice(i,i+3)
  if(flag!=='--folder'||rows.some(r=>r.alias===alias))throw Error('invalid arguments')
  const client=await localFolder(path,alias)
  const key=folderVersion(await stat(client.root))
  if(roots.has(key))throw Error('duplicate folder')
  roots.add(key)
  rows.push({alias,client})
 }
 return rows
}
