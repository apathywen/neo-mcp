// Host only. Inputs must be derived from validated sessions and grants, never tool arguments.
import {z} from 'zod'
const field=z.string().min(1).max(128).refine(v=>v===v.trim())
const scope=z.object({account:field,agent:field,session:field}).strict()
const grant=scope.extend({device:z.string().regex(/^[a-zA-Z0-9_-]{1,48}$/)}).strict()
const key=({account,agent,session})=>JSON.stringify([account,agent,session])
export function registry(){
 const groups=new Map()
 function bind(input,client,valid){
  const row=grant.parse(input),k=key(row)
  if(typeof client?.callTool!=='function'||typeof valid!=='function')throw Error('missing authorization')
  const group=groups.get(k)??new Map()
  if(!group.has(row.device)&&group.size>=8)throw Error('device limit')
  const entry={client,valid}
  groups.set(k,group)
  group.set(row.device,entry)
  return ()=>{
   if(groups.get(k)!==group||group.get(row.device)!==entry)return
   group.delete(row.device)
   if(!group.size)groups.delete(k)
  }
 }
 function snapshot(input){
  const k=key(scope.parse(input)),group=groups.get(k)
  return [...(group??[])].map(([id,entry])=>{
   let closed=false
   const allowed=()=>{
    if(closed)return false
    try{
     if(groups.get(k)===group&&group.get(id)===entry&&entry.valid()===true)return true
    }catch{}
    closed=true
    return false
   }
   return {id,client:entry.client,allowed}
  }).filter(d=>d.allowed())
 }
 return {bind,snapshot,end:input=>groups.delete(key(scope.parse(input)))}
}
