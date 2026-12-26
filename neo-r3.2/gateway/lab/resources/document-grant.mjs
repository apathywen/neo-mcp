import {randomBytes,createHash} from 'node:crypto'
const hash=data=>createHash('sha256').update(data).digest('hex')
const fail=status=>({status,ok:false})
export function documentGrant(limit,now,run){
 const grants=new Map()
 let closed=false
 function live(row){
  if(grants.get(row.id)!==row)return false
  try{if(now()<row.until&&row.valid()===true)return true}catch{}
  grants.delete(row.id)
  return false
 }
 function authorize({snapshot,load,valid,until,format}){
  for(const g of grants.values())live(g)
  if(closed||!Buffer.isBuffer(snapshot)||snapshot.length>limit||!Number.isFinite(until)||until<=now()||grants.size>=8||
     typeof valid!=='function'||typeof load!=='function')throw Error('invalid grant')
  const id=randomBytes(32).toString('hex')
  grants.set(id,{id,format,version:hash(snapshot),load,valid,until})
  return {id,revoke:()=>grants.delete(id)}
 }
 async function read({id,...location}){
  const row=grants.get(id)
  if(!row||!live(row))return fail('scope_denied')
  try{
   const loaded=await row.load(limit)
   if(!live(row))return fail('revoked')
   if(!Buffer.isBuffer(loaded))return fail('unavailable')
   if(loaded.length>limit)return fail('too_large')
   const data=Buffer.from(loaded)
   if(hash(data)!==row.version)return fail('stale_resource')
   const result=await run(row.format,location,data)
   if(!live(row))return fail('revoked')
   return {...result,id,...location}
  }catch{return fail('unavailable')}
 }
 return {read,authorize,close(){closed=true;grants.clear()}}
}
