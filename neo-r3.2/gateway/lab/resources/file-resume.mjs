// In-memory references for the same authenticated AI and unchanged node binding.
// No text, paths, user input, or credentials are retained as recovery metadata.
import {randomBytes,createHash} from 'node:crypto'
const digest=text=>createHash('sha256').update(text).digest('hex')
export function fileContinuity(now){
 const rows=new Map()
 function prune(){
  const time=now()
  for(const [token,row] of rows)if(time<row.start||time>=row.until)rows.delete(token)
 }
 // Bound the shared cache without letting a single account evict everyone
 // else's receipts. Group across grants and agents. Break ties by age.
 function trim(){
  if(rows.size<=512)return
  const owners=new Map()
  for(const [token,{owner}] of rows){
   if(!owners.has(owner))owners.set(owner,{oldest:token,count:0})
   owners.get(owner).count++
  }
  let largest
  for(const group of owners.values()){
   if(!largest||group.count>largest.count)largest=group
  }
  rows.delete(largest.oldest)
 }
 function scoped(identity,sources){
  const owner=digest(identity[0])
  const scope=digest(JSON.stringify(identity))
  const devices=new Map(sources.filter(s=>s.bindingId).map(s=>[s.device,s]))
  if(!devices.size)return
  return {
   issue(device,file,text){
    prune()
    const src=devices.get(device)
    if(!src?.active())return
    const start=now(),until=Math.min(src.until,start+300000)
    if(start>=until)return
    const token=randomBytes(32).toString('hex')
    rows.set(token,{owner,scope,device,binding:src.bindingId,file:{...file},stamp:digest(text),start,until})
    trim()
    return {token,expiresAtMs:until}
   },
   find(token){
    prune()
    const row=rows.get(token)
    if(!row||scope!==row.scope)return
    const src=devices.get(row.device)
    if(src?.bindingId!==row.binding||!src.active())return
    return row
   },
   matches(token,row,text){
    return this.find(token)===row&&digest(text)===row.stamp
   }
  }
 }
 return {scoped,clear:()=>rows.clear()}
}
