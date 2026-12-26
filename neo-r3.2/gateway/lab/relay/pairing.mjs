// Trusted in-process API. Mac and approver must already have sessions for the same account.
// Only the Mac receives the private claim ticket. Never put it in the displayed code.
import {randomBytes,randomInt,createHash} from 'node:crypto'
const digest=value=>createHash('sha256').update(value).digest('hex')
const deny=()=>{throw Error('pairing unavailable')}
export function pairing({account,bind,lookupBound,now=Date.now}){
 const records=new Map(),starts=new Map()
 const lifetime=120000
 function valid(session,owner){
  try{return account(session)===owner}catch{return false}
 }
 function lookup(session){
  const owner=account(session)
  const time=now()
  for(const [id,r] of records)if(time>=r.expiresAt||time<r.created||
    !valid(r.initiator,r.owner)||(r.approved&&!valid(r.approver,r.owner)))records.delete(id)
  return {owner,time}
 }
 function device(session,ticket){
  const {owner}=lookup(session)
  if(typeof ticket!=='string'||!/^[0-9a-f]{64}$/.test(ticket))deny()
  const id=digest(ticket),r=records.get(id)
  if(!r||r.owner!==owner||r.initiator!==session)deny()
  return {id,r}
 }
 return {
  begin(session){
   const {owner,time}=lookup(session)
   if(records.size>=64||[...records.values()].some(r=>r.owner===owner))deny()
   for(const [key,window] of starts)if(time>=window.until)starts.delete(key)
   const window=starts.get(owner)??{until:time+600000,count:0}
   if(window.count>=5||(!starts.has(owner)&&starts.size>=256))deny()
   window.count++
   starts.set(owner,window)
   const ticket=randomBytes(32).toString('hex')
   const code=String(randomInt(1000000)).padStart(6,'0')
   const expiresAt=time+lifetime
   records.set(digest(ticket),{owner,initiator:session,created:time,expiresAt,code,attempts:0,approved:false})
   return {ticket,code,expiresAt}
  },
  approve(session,code){
   const {owner}=lookup(session)
   for(const [id,r] of records){
    if(owner!==r.owner||r.approved||r.initiator===session)continue
    if(code!==r.code){
     if(++r.attempts>=5)records.delete(id)
     deny()
    }
    r.approver=session
    r.approved=true
    delete r.code
    return {status:'approved',expiresAt:r.expiresAt}
   }
   deny()
  },
  inspect(session,reference){
   const {owner}=lookup(session)
   if(typeof reference!=='string'||!/^[0-9a-f]{64}$/.test(reference))deny()
   const r=records.get(reference)
   if(r&&r.owner===owner&&r.initiator===session)return {status:'pending'}
   const bound=lookupBound(session,reference)
   return bound?{status:'registered',device:bound}:{status:'unconfirmed'}
  },
  check(session,ticket){
   const {owner}=lookup(session)
   if(typeof ticket!=='string'||!/^[0-9a-f]{64}$/.test(ticket))deny()
   const id=digest(ticket),r=records.get(id)
   if(r&&r.owner===owner&&r.initiator===session)return {status:'pending'}
   const bound=lookupBound(session,id)
   return bound?{status:'registered',device:bound}:{status:'unconfirmed'}
  },
  cancel(session,ticket){
   records.delete(device(session,ticket).id)
  },
  claim(session,ticket){
   const {id,r}=device(session,ticket)
   if(!r.approved)return {status:'waiting',expiresAt:r.expiresAt}
   records.delete(id)
   return {status:'bound',device:bind(session,id)}
  }
 }
}
