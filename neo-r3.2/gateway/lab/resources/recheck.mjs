// Host-local continuity proof. A ticket never substitutes for a current document grant.
import {createHash,randomBytes} from 'node:crypto'
const digest=x=>createHash('sha256').update(x).digest('hex')
export function sourceStamp(identity,bytes){
 if(identity===undefined)return null
 if(!Array.isArray(identity)||identity.length!==4||
    !Array.from(identity).every(s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,96}$/.test(s)))throw Error('invalid stable identity')
 return digest(JSON.stringify([identity,digest(bytes)]))
}
export function rechecks(now){
 const tickets=new Map(),expired=new Map()
 function keep(map,id,row){
  map.set(id,row)
  if(map.size>256)map.delete(map.keys().next().value)
 }
 function prune(){
  const at=now()
  for(const [id,r] of expired)if(at>=r.forget)expired.delete(id)
  for(const [id,r] of tickets)if(at>=r.until){
   tickets.delete(id)
   if(at<r.until+60000)keep(expired,id,{owner:r.owner,forget:r.until+60000})
  }
 }
 function scoped(scope){
  const owner=digest(JSON.stringify(scope))
  function prepare(sources,citations,comparePrices){
   if(sources.some(s=>!s.stamp)||new Set(sources.map(s=>s.stamp)).size!==sources.length)return null
   const key=digest(JSON.stringify([scope,!!comparePrices,sources.map((s,i)=>{
    const c=citations[i]
    return [s.stamp,s.device,s.alias,s.format,c.page,c.paragraph,c.sheet,c.cell,c.quote]
   })]))
   return {
    matches(id){prune();return tickets.get(id)?.key===key},
    issue(){
     prune()
     const until=Math.min(now()+300000,...sources.map(s=>s.until))
     const id=randomBytes(32).toString('hex')
     keep(tickets,id,{key,until,owner,oldIds:citations.map(c=>digest(c.id??''))})
     return {id,expiresAtMs:until}
    }
   }
  }
  prepare.reason=(id,missing)=>{
   prune()
   if(expired.get(id)?.owner===owner)return 'expired'
   const t=tickets.get(id)
   if(t?.owner!==owner)return 'unknown'
   if(missing!==undefined)return t.oldIds.includes(digest(missing))?'old_id':'unknown'
   return 'source_changed'
  }
  return prepare
 }
 return {scoped,clear(){tickets.clear();expired.clear()}}
}
