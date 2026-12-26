import {createHash,randomUUID} from 'node:crypto'
import {existsSync,readFileSync,writeFileSync,renameSync,unlinkSync,chmodSync,statSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {mkdirSync} from 'node:fs'

const version=1
const day=86400000
const digest=value=>createHash('sha256').update(value).digest('hex')
const text=(value,max=256)=>typeof value==='string'&&value.length>0&&value.length<=max
const list=(value,max=32)=>Array.isArray(value)&&value.length<=max&&value.every(item=>text(item,128))
const failure=status=>({ok:false,status})

// This registry stores only an opaque proof digest and application metadata.
// The proof itself belongs to the local application adapter and is never returned
// to an AI, the gateway, or a receipt.
export function appSessionStore(file,{now=Date.now,maxSessions=128}={}){
 let rows=[]
 let broken=false
 const path=file
 const safe=row=>({
  sessionId:row.sessionId,owner:row.owner,device:row.device,app:row.app,
  account:row.account,scopes:[...row.scopes],allowedAi:[...row.allowedAi],
  createdAt:row.createdAt,expiresAt:row.expiresAt,
  status:row.revokedAt?'revoked':row.expiresAt<=now()?'reauth_required':'ready',
  ...(row.revokedAt?{revokedAt:row.revokedAt}:{}),
 })
 const valid=row=>row&&text(row.sessionId,80)&&text(row.owner,128)&&text(row.device,128)&&
  text(row.app,128)&&text(row.account,256)&&list(row.scopes)&&list(row.allowedAi)&&
  /^[a-f0-9]{64}$/.test(row.proofHash)&&Number.isFinite(row.createdAt)&&
  Number.isFinite(row.expiresAt)&&(!row.revokedAt||Number.isFinite(row.revokedAt))
 function write(next){
  mkdirSync(dirname(path),{recursive:true})
  const tmp=join(dirname(path),`.${path.split('/').pop()}.${randomUUID()}`)
  try{
   writeFileSync(tmp,JSON.stringify({version,rows:next}),{flag:'wx',mode:0o600,flush:true})
   chmodSync(tmp,0o600)
   renameSync(tmp,path)
   rows=next
  }finally{try{unlinkSync(tmp)}catch{}}
 }
 function load(){
  if(!existsSync(path))return
  try{
   const db=JSON.parse(readFileSync(path,'utf8'))
   if(db.version!==version||!Array.isArray(db.rows)||!db.rows.every(valid))throw Error()
   rows=db.rows
   chmodSync(path,0o600)
  }catch{rows=[];broken=true}
 }
 function prune(){
  const next=rows.filter(row=>!row.revokedAt||row.revokedAt>now()-day)
  if(next.length!==rows.length)write(next)
 }
 load()
 function register({owner,device,app,account,scopes=['read'],allowedAi=[],sessionRef,expiresAt=now()+day}={}){
  if(broken)return failure('storage')
  if(!text(owner)||!text(device)||!text(app)||!text(account)||!list(scopes)||!list(allowedAi)||!text(sessionRef,4096)||sessionRef.length<16||!Number.isFinite(expiresAt)||expiresAt<=now())return failure('invalid_input')
  prune()
  if(rows.length>=maxSessions)return failure('capacity')
  // One current session per device/app/account. Re-authentication replaces its proof.
  const same=row=>row.owner===owner&&row.device===device&&row.app===app&&row.account===account&&!row.revokedAt
  const kept=rows.filter(row=>!same(row))
  const row={sessionId:randomUUID(),owner,device,app,account,scopes:[...new Set(scopes)],allowedAi:[...new Set(allowedAi)],proofHash:digest(sessionRef),createdAt:now(),expiresAt}
  write([...kept,row])
  return {ok:true,...safe(row)}
 }
 function inspect({owner,device,app,account}={}){
  if(broken)return failure('storage')
  if(!text(owner)||!text(device)||!text(app)||!text(account))return failure('invalid_input')
  prune()
  const row=rows.find(item=>item.owner===owner&&item.device===device&&item.app===app&&item.account===account&&!item.revokedAt)
  return row?{ok:true,...safe(row)}:failure('not_found')
 }
 function use({owner,ai,sessionId,action='read',scope='read',sessionRef}={}){
  if(broken)return failure('storage')
  if(!text(owner)||!text(ai)||!text(sessionId)||!text(action)||!text(scope,128))return failure('invalid_input')
  const row=rows.find(item=>item.sessionId===sessionId)
  // Do not reveal whether another account owns the opaque session ID.
  if(!row||row.owner!==owner)return failure('not_available')
  if(row.revokedAt||row.expiresAt<=now())return failure('reauth_required')
  if(!row.allowedAi.includes(ai)||!row.scopes.includes(scope))return failure('scope_denied')
  if(!text(sessionRef,4096)||digest(sessionRef)!==row.proofHash)return failure('reauth_required')
  return {ok:true,status:'ready',sessionId:row.sessionId,app:row.app,account:row.account,action,scope,expiresAt:row.expiresAt}
 }
 function revoke({owner,sessionId}={}){
  if(broken)return failure('storage')
  if(!text(owner)||!text(sessionId))return failure('invalid_input')
  const row=rows.find(item=>item.sessionId===sessionId&&item.owner===owner&&!item.revokedAt)
  if(!row)return failure('not_found')
  const revokedAt=now()
  write(rows.map(item=>item===row?{...item,revokedAt}:item))
  return {ok:true,status:'revoked',sessionId}
 }
 function revokeDevice({owner,device}={}){
  if(broken)return failure('storage')
  if(!text(owner)||!text(device))return failure('invalid_input')
  const revokedAt=now()
  const matches=rows.filter(row=>row.owner===owner&&row.device===device&&!row.revokedAt)
  if(!matches.length)return {ok:true,count:0}
  write(rows.map(row=>matches.includes(row)?{...row,revokedAt}:row))
  return {ok:true,count:matches.length}
 }
 function list(owner){
  if(broken)return failure('storage')
  if(!text(owner))return failure('invalid_input')
  prune()
  return {ok:true,sessions:rows.filter(row=>row.owner===owner).map(safe)}
 }
 function diagnostics(){
  return {ok:!broken,stored:rows.length,mode:existsSync(path)?(statSync(path).mode&0o777).toString(8):undefined}
 }
 return {register,inspect,use,revoke,revokeDevice,list,diagnostics}
}
