import {registry} from './registry.mjs'
import {registerResources} from './federation.mjs'

// Construct once per authenticated host session. No device selection from model input.
export function resourceHost(identity,{now=Date.now,timeout=5000}={}){
 const scope=Object.freeze({...identity}),book=registry(),tickets=new Map(),bindings=new Map()
 book.snapshot(scope)
 let closed=false
 function begin(device){
  if(closed||typeof device!=='string'||!/^[a-zA-Z0-9_-]{1,48}$/.test(device))throw Error('invalid device')
  if(tickets.size>=8&&!tickets.has(device))throw Error('device limit')
  const ticket={}
  tickets.set(device,ticket)
  return (client,valid,expiresAt)=>{
   if(closed||tickets.get(device)!==ticket||ticket.used)throw Error('stale connection')
   if(typeof client?.callTool!=='function'||typeof valid!=='function'||!Number.isFinite(expiresAt)||expiresAt<=now())throw Error('invalid grant')
   ticket.used=true
   let active=true
   function allowed(){
    if(active){
     try{active=!closed&&bindings.get(device)===ticket&&now()<expiresAt&&valid()===true}catch{active=false}
    }
    return active
   }
   const denied={isError:true,content:[{type:'text',text:'{"ok":false,"status":"scope_denied"}'}]}
   const checked={stillShared:()=>!client.stillShared||client.stillShared()===true,async callTool(tool,schema,options){
    const live=()=>allowed()&&!options?.signal?.aborted
    if(!live()||!['neo_resource_search','neo_resource_read'].includes(tool.name))return denied
    // Never send a keyword as part of the probe.
    const probe=await client.callTool({name:'neo_discover',arguments:{}},undefined,options)
    if(!live()||probe.isError)return denied
    const state=JSON.parse(probe.content[0].text)
    if(state.ok!==true||state.resources?.enabled!==true||state.resources.source!=='mac'||!(state.resources.folderCount>0))return denied
    const result=await client.callTool(tool,schema,options)
    return live()?result:denied
   }}
   const remove=book.bind({...scope,device},checked,allowed)
   bindings.set(device,ticket)
   return ()=>{
    active=false
    remove()
    if(bindings.get(device)===ticket)bindings.delete(device)
    if(tickets.get(device)===ticket)tickets.delete(device)
   }
  }
 }
 return {begin,register:server=>registerResources(server,()=>book.snapshot(scope),{now,timeout}),
  close(){closed=true;tickets.clear();bindings.clear();book.end(scope)}}
}
