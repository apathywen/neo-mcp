import {randomBytes,randomUUID,createHash} from 'node:crypto'
import {existsSync,readFileSync,writeFileSync,renameSync,unlinkSync} from 'node:fs'
import {join} from 'node:path'

const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)
const sha=value=>createHash('sha256').update(value).digest('hex')
const day=86400000,hour=3600000
const failure=status=>({ok:false,status})

// Sign-out changes trusted devices and AI access in the same atomic commit.
// Persist only session digests. Consent codes, receiver cards and heartbeats stay in memory.
const rememberedLifetime=365*day
const persistentEnd=8640000000000000
export function grantStore(dir,owner,now=Date.now){
 const path=join(dir,'agent-grants-v1.json')
 let rows=[],devices=[],binding='',broken=false
 const pending=new Map()
 function write(next,trusted=devices){
  const tmp=path+'.'+randomUUID()
  try{
   writeFileSync(tmp,JSON.stringify({version:2,binding,rows:next,devices:trusted}),{flag:'wx',mode:0o600,flush:true})
   renameSync(tmp,path)
   rows=next;devices=trusted
  }finally{try{unlinkSync(tmp)}catch{}}
 }
 function bind(origin,key){
  const next=sha(JSON.stringify([origin,key]))
  if(next===binding)return
  binding=next
  rows=[];devices=[];pending.clear();broken=false
  try{
   if(!existsSync(path))return
   const db=JSON.parse(readFileSync(path,'utf8'))
   if(![1,2].includes(db.version)||!Array.isArray(db.rows))throw Error()
   if(db.binding!==binding){write([]);return}
   if(!db.rows.every(a=>hex(a.access)&&hex(a.refresh)&&hex(a.publicId)&&Array.isArray(a.allow)&&Number.isFinite(a.until)&&Number.isFinite(a.accessUntil)&&a.accessUntil<=a.until&&typeof a.registration==='string'))throw Error()
   const saved=db.version===2?db.devices:[]
   if(!Array.isArray(saved)||!saved.every(d=>hex(d.hash)&&typeof d.id==='string'&&Number.isFinite(d.until)))throw Error()
   if(!db.rows.every(a=>(a.paused===undefined||typeof a.paused==='boolean')&&(a.persistent!==true||a.until===persistentEnd)))throw Error()
   devices=saved
   rows=db.rows
   prune()
  }catch{broken=true;rows=[];devices=[]}
 }
 function update(test){
  const keep=rows.filter(test)
  if(keep.length!==rows.length)write(keep)
 }
 function prune(){
  const live=a=>{
   const c=owner(a.id)
   return a.until>now()&&c?.enabled&&a.allow.every(action=>c.allow.includes(action))
  }
  for(const [key,a] of pending)if(!live(a)||a.deadline<=now())pending.delete(key)
  const trusted=devices.filter(d=>d.until>now()&&owner(d.id)?.enabled)
  if(trusted.length!==devices.length)write(rows.filter(live),trusted)
  else update(live)
 }
 function clear(){
  pending.clear()
  if(existsSync(path))unlinkSync(path)
  rows=[];devices=[];broken=false;binding=''
 }
 function signIn(id,hash,remember,previous){
  if(!binding||broken)return failure('storage')
  if(!owner(id)?.enabled||!hex(hash))return failure('login')
  prune()
  const keep=devices.filter(d=>d.hash!==previous)
  const until=now()+(remember?rememberedLifetime:day)
  if(remember){
   if(keep.filter(d=>d.id===id).length>=8)return failure('device_limit')
   keep.push({id,hash,until})
  }
  const resumed=rows.map(a=>a.id===id&&a.paused?{...a,paused:false}:a)
  if(remember||keep.length!==devices.length||resumed.some((a,i)=>a!==rows[i]))write(resumed,keep)
  return {ok:true,until}
 }
 function device(hash,renew=false){
  if(!binding||broken||!hex(hash))return
  const d=devices.find(x=>x.hash===hash&&x.until>now()&&owner(x.id)?.enabled)
  if(!d)return
  const receiver=d.receiver
  if(renew&&d.until-now()<rememberedLifetime-day){
   const until=now()+rememberedLifetime
   write(rows,devices.map(x=>x===d?{...x,until}:x))
   return {id:d.id,until,receiver,renew:true}
  }
  return {id:d.id,until:d.until,receiver}
 }
 // Receiver IDs are public labels, independent of sign-in credentials.
 function receivers(id){
  return devices.filter(d=>d.id===id&&d.until>now()&&d.receiver).map(d=>({...d.receiver,remembered:true}))
 }
 function registerReceiver(id,hash,receiver){
  const item=devices.find(d=>d.id===id&&d.hash===hash&&d.until>now())
  if(!item||item.receiver||!receiver?.key||!receiver.name)return false
  write(rows,devices.map(d=>d===item?{...d,receiver}:d))
  return true
 }
 function forgetReceiver(id,key){
  const item=devices.find(d=>d.id===id&&d.receiver?.key===key)
  if(!item||!key)return false
  write(rows,devices.map(d=>d===item?{...d,receiver:undefined}:d))
  return true
 }
 function signOut(id){
  if(!binding||broken)return failure('storage')
  write(rows.map(a=>a.id===id?{...a,paused:true}:a),devices.filter(d=>d.id!==id))
  for(const [k,a] of pending)if(a.id===id)pending.delete(k)
  return {ok:true}
 }
 function grant(id,allow,callback,clientId,persistent=false){
  prune()
  if(!binding||broken)return failure('storage')
  const c=owner(id)
  if(!c?.enabled||!allow.every(action=>c.allow.includes(action)))return failure('scope_denied')
  if(rows.length+pending.size>=50||typeof clientId!=='string'||clientId.length>128||!clientId)return failure('scope_denied')
  const key=randomBytes(32).toString('hex')
  pending.set(sha(key),{id,publicId:randomBytes(32).toString('hex'),allow:[...new Set(allow)],callback,clientId,deadline:now()+60000,persistent:persistent===true,until:persistent===true?persistentEnd:now()+day})
  return {ok:true,key}
 }
 function change(op,b,token){
  if(!binding||broken)return failure('storage')
  prune()
  if(op==='agentClient'){
   const a=rows.find(x=>x.clientId===b.clientId)
   return a?{ok:true,registration:a.registration}:failure('login')
  }
  if(!hex(token))return failure('login')
  const k=sha(token)
  if(op==='agentDrop'){
   update(a=>a.clientId!==b.clientId||(a.refresh!==k&&a.access!==k))
   return {ok:true}
  }
  const initial=op==='agentIssue'
  const a=initial?pending.get(k):rows.find(x=>x.refresh===k)
  if(!a||a.clientId!==b.clientId||(!initial&&op!=='agentRotate'))return failure('login')
  if(!hex(b.access)||!hex(b.refresh)||b.access===b.refresh)return failure('invalid_input')
  const registration=initial?b.registration:a.registration
  if(typeof registration!=='string'||!registration.length||registration.length>16384)return failure('invalid_input')
  const ttl=Math.floor(Math.min(hour,a.until-now())/1000)
  if(ttl<1)return failure('login')
  const {deadline,...base}=a
  const updated={...base,registration,access:b.access,refresh:b.refresh,accessUntil:Math.min(a.until,now()+ttl*1000)}
  write([...rows.filter(x=>x!==a),updated])
  if(initial)pending.delete(k)
  return {ok:true,ttl}
 }
 function remember(publicId){
  if(!binding||broken)return failure('storage')
  prune()
  const a=rows.find(r=>r.publicId===publicId)
  if(!a||a.paused||a.persistent)return failure('invalid_client')
  write(rows.map(r=>r===a?{...a,persistent:true,until:persistentEnd}:r))
  return {ok:true}
 }
 function isPaused(token){
  if(!hex(token)||broken)return false
  const k=sha(token)
  return rows.some(a=>a.paused&&a.access===k&&a.accessUntil>now())
 }
 function lookup(token){
  if(!hex(token)||broken)return
  prune()
  const k=sha(token)
  return rows.find(a=>!a.paused&&a.access===k&&a.accessUntil>now())
 }
 function revoke(publicId,id){
  const matches=a=>(!id||a.id===id)&&(!publicId||a.publicId===publicId)
  for(const [k,a] of pending)if(matches(a))pending.delete(k)
  const before=rows.length
  const keep=!publicId?devices.filter(d=>d.id!==id):devices
  if(keep.length!==devices.length)write(rows.filter(a=>!matches(a)),keep)
  else update(a=>!matches(a))
  return rows.length<before
 }
 // Only local administration can select a folder. Keep its path out of list() and OAuth replies.
 function resourceOwner(publicId){
  prune()
  return rows.find(a=>a.publicId===publicId)
 }
 function setResource(row,folder,project=false){
  if(!row||resourceOwner(row.publicId)!==row)return failure('conflict')
  if(folder&&row.paused)return failure('account_signed_out')
  write(rows.map(a=>a===row?{...row,[project?'project':'resource']:folder}:a))
  return {ok:true}
 }
 function list(id){
  prune()
  return rows.filter(a=>!id||a.id===id).map(({publicId,callback,allow,until,id,persistent,paused,resource,project})=>({publicId,callback,allow,until,id,persistent,paused,...(project?{projectRead:true,...(project.dispatch?{dispatchSuite:true}:{}),...(project.checks?{projectCheck:project.regression?'regression':project.preview?'preview':'syntax'}:{})}:{}),...(resource?{resourceRead:true}:{})}))
 }
 return {resourceOwner,setResource,receivers,registerReceiver,forgetReceiver,bind,remember,isPaused,signIn,signOut,device,grant,change,lookup,revoke,list,clear,issue:()=>broken?'storage':''}
}
