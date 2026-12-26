const fail=status=>({ok:false,status})
const text=(value,max=256)=>typeof value==='string'&&value.length>0&&value.length<=max
const operationScope={read_status:'read',create_draft:'write'}

// Trusted device host only. The binding keeps the opaque proof locally and
// passes no proof, password or token through configuredAdapters or MCP.
export function sessionBoundHost({sessions,owner,ai,bindings,handlers}={}){
 if(!sessions||typeof sessions.inspect!=='function'||typeof sessions.use!=='function'||!text(owner)||!text(ai)||!bindings||typeof bindings.get!=='function'||!handlers||typeof handlers!=='object')throw Error('Invalid session host')
 const binding=type=>{
  const item=bindings.get(type)
  return item&&text(item.device)&&text(item.app)&&text(item.account)&&text(item.sessionId)&&text(item.sessionRef,4096)?item:undefined
 }
 function ready(type){
  const item=binding(type)
  if(!item)return false
  const current=sessions.inspect({owner,device:item.device,app:item.app,account:item.account})
  return current.ok===true&&current.status==='ready'&&current.sessionId===item.sessionId
 }
 async function invoke({type,operation,value}={}){
  const item=binding(type)
  if(!item)return fail('invalid_target')
  const scope=operationScope[operation]
  if(!scope)return fail('scope_denied')
  const proof=sessions.use({owner,ai,sessionId:item.sessionId,action:operation,scope,sessionRef:item.sessionRef})
  if(!proof.ok)return proof
  const handler=handlers[operation]
  if(typeof handler!=='function')return fail('unavailable')
  try{
   const result=await handler({type,app:item.app,account:item.account,operation,value})
   return result&&typeof result.ok==='boolean'&&typeof result.status==='string'?result:fail('unconfirmed')
  }catch{return fail('unconfirmed')}
 }
 return {online:ready,invoke}
}
