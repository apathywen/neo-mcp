import {defaultDrafts,extraDrafts} from '../catalog.mjs'
// Host-only API. A surface is bound by the authenticated host, never by a tool argument.
// Registration accepts data only. Adapters are installed by the host, not uploaded by clients.
export function registry(adapters){
 const entries=new Map()
 const receipts=new Map()
 const fail=status=>({ok:false,status})
 const requestKey=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value)
 const forget=id=>{for(const key of receipts.keys())if(key.startsWith(id+':'))receipts.delete(key)}
 const remember=(key,value)=>{
  if(!key)return
  if(receipts.size>=256)receipts.delete(receipts.keys().next().value)
  receipts.set(key,value)
 }
 function add({type,name}){
  const source=adapters.get(type)
  if(!source||typeof name!=='string'||!name.trim()||name.length>48||/[\x00-\x1f]/.test(name))return fail('invalid_input')
  if(entries.size>=100)return fail('limit')
  if([...entries.values()].some(x=>x.name===name.trim()))return fail('duplicate')
  const id=crypto.randomUUID()
  const adapter=source.create()
  entries.set(id,{id,type,name:name.trim(),adapter,permissions:new Map(),busy:false})
  return {ok:true,id}
 }
 function configure(id,principal,actions){
  const item=entries.get(id)
  if(!item||!principal||!Array.isArray(actions)||actions.some(key=>!item.adapter.actions.has(key)))return fail('invalid_input')
  if(actions.length)item.permissions.set(principal,new Set(actions))
  else item.permissions.delete(principal)
  forget(id)
  return {ok:true}
 }
 function remove(id){
  const item=entries.get(id)
  if(!item)return fail('not_found')
  entries.delete(id)
  item.permissions.clear()
  forget(id)
  item.adapter.dispose?.()
  return {ok:true}
 }
 function bind(principal){
  const discover=()=>[...entries.values()].flatMap(x=>{
   const allowed=x.permissions.get(principal)
   if(!allowed)return []
   const actions=[...allowed].map(key=>{
    const {label,input}=x.adapter.actions.get(key)
    return {key,label,input}
   })
   return [{id:x.id,name:x.name,type:x.type,online:x.adapter.online(),busy:x.busy,actions}]
  })
  async function invoke(id,key,value,requestId){
   if(requestId!==undefined&&!requestKey(requestId))return fail('invalid_input')
   const item=entries.get(id),grant=item?.permissions.get(principal)
   if(!grant?.has(key))return fail('scope_denied')
   const cacheKey=requestId===undefined?undefined:id+':'+requestId
   if(cacheKey&&receipts.has(cacheKey))return {...receipts.get(cacheKey),replayed:true}
   const spec=item.adapter.actions.get(key)
   if(!spec?.valid(value))return fail('invalid_input')
   if(!item.adapter.online())return fail('offline')
   if(item.busy)return fail('busy')
   item.busy=true
   const stillAllowed=()=>entries.get(id)===item&&item.permissions.get(principal)===grant
   try{
    const r=await item.adapter.run(key,value,stillAllowed)
    if(!stillAllowed())return fail('revoked_during_execution')
    const result=r&&typeof r.ok==='boolean'&&typeof r.status==='string'?r:fail('unconfirmed')
    const receipt={...result,...(requestId===undefined?{}:{requestId})}
    remember(cacheKey,receipt)
    return receipt
   }catch{return fail('unconfirmed')}
   finally{item.busy=false}
  }
  return {discover,invoke}
 }
 return {add,configure,remove,bind}
}

export const simulatedLamp={
 create(){
  let brightness=0
  return {
   online:()=>true,
   actions:new Map([
    ['read',{label:'查看亮度',input:'none',valid:v=>v===undefined}],
    ['level',{label:'调整亮度',input:'percent',valid:v=>Number.isInteger(v)&&v>=0&&v<=100}]
   ]),
   async run(key,value){
    if(key==='level')brightness=value
    return {ok:true,status:'simulated',brightness}
   }
  }
 }
}

// The host supplies an already scoped gateway invocation. Target is fixed at installation.
export function draftAdapter(target,invoke){
 if(![...defaultDrafts,...extraDrafts].includes(target))throw Error('Unsupported draft target')
 return {create:()=>({
  online:()=>true,
  actions:new Map([['create',{label:'写入本地草稿箱',input:'text',valid:v=>typeof v==='string'&&v.trim().length>0&&v.length<=1500}]]),
  run:(_,value)=>invoke({action:'draft.create',target,value})
 })}
}
