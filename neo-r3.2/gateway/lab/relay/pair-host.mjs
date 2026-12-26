// Local Mac bridge. Keep claim tickets and node credentials out of the web view.
// install must finish local storage before resolving. Never retry an uncertain claim.
export function macBridge(post,install,journal,readLocal){
 let ticket,partial,uncertain=false,busy=false
 return async op=>{
  if(op==='expire')op='cancel'
  if(busy)throw Error('busy')
  const hadTicket=!!ticket
  busy=true
  try{
   if(op==='verify'){
    // The view cannot choose an endpoint, pass credentials, or request a new binding.
    try{
     const listing=await post('list',{})
     if(listing.http!==200)return {status:listing.http===403?'login':'offline'}
     if(!readLocal)return {status:'not_configured'}
     let local
     try{local=await readLocal()}catch{return {status:'local_error'}}
     if(!local)return {status:'missing'}
     const {id,revision,origin,key}=local
     if(typeof id!=='string'||!Number.isSafeInteger(revision)||revision<1||
       typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key))return {status:'local_error'}
     const entry=listing.devices.find(d=>d.id===id)
     if(!entry)return {status:'not_listed'}
     if(entry.origin!==origin)return {status:'wrong_site'}
     if(entry.revision!==revision)return {status:'changed'}
     const result=await post('verify',{id,revision,key})
     if(result.http===403)return {status:'login'}
     if(result.http===409)return {status:'changed'}
     if(result.http!==200||!['credential_valid','credential_rejected'].includes(result.status))return {status:'offline'}
     return {status:result.status}
    }catch{return {status:'offline'}}
   }
   if(op==='list'){
    const result=await post('presence',{})
    if(result.http!==200)return {status:result.http===403?'login':'unknown'}
    return {status:'devices',devices:result.devices.map(({id,revision,state})=>({id,revision,state}))}
   }
   if(!ticket&&journal&&(op==='restore'||op==='begin')){
    let reference
    try{reference=journal.load()}catch{return {status:'unreadable'}}
    if(reference){
     const result=await post('inspect',{reference})
     if(result.http===403)return {status:'login'}
     if(result.http!==200)return {status:'unknown'}
     if(result.status==='registered')return {status:'recovered',id:result.device.id}
     if(result.status==='pending')return {status:'interrupted'}
     return {status:'unconfirmed'}
    }
   }
   if(op==='restore')return {status:ticket?'unknown':'empty',canCheck:!!ticket}
   if(op==='forget'&&!ticket&&journal){
    journal.clear()
    return {status:'forgotten'}
   }
   if(op==='begin'&&!ticket){
    const result=await post(op,{})
    if(result.http!==200)return {status:result.http===403?'login':'blocked'}
    ticket=result.ticket
    journal?.save(ticket)
    return {status:'waiting',code:result.code,expiresAt:result.expiresAt}
   }
   if(ticket&&uncertain){
    if(op==='cancel'){
     const cancelled=await post('cancel',{ticket})
     if(cancelled.status!=='cancelled')throw Error('unknown')
     ticket=null
     uncertain=false
     return {status:'cancelled'}
    }
    if(op==='undo'&&partial){
     const result=await post('revoke',partial)
     if(result.status!=='revoked')throw Error('unconfirmed')
     ticket=partial=null
     uncertain=false
     return {status:'undone'}
    }
    if(op!=='check')return {status:'unknown'}
    const result=await post('check',{ticket})
    if(result.http===403)return {status:'login'}
    if(result.http!==200)throw Error('unknown')
    if(result.status==='registered'){
     partial={id:result.device.id,revision:result.device.revision}
     return {status:'registered'}
    }
    if(result.status==='pending')return {status:'pending'}
    return {status:'unconfirmed'}
   }
   if(!ticket||!['claim','cancel'].includes(op))return {status:'expired'}
   const result=await post(op,{ticket})
   if(result.http===403){ticket=null;return {status:'login'}}
   if(result.http===409){ticket=null;return {status:'expired'}}
   if(result.http!==200)throw Error('unknown')
   if(result.status==='waiting')return {status:'waiting'}
   if(result.status==='cancelled'){ticket=null;return {status:'cancelled'}}
   if(result.status!=='bound')throw Error('unknown')
   const {id,revision}=result.device
   try{await install(result.device)}
   catch{
    try{
     const rollback=await post('revoke',{id,revision})
     if(rollback.status==='revoked'){ticket=null;return {status:'rolled_back'}}
    }catch{}
    throw Error('unknown')
   }
   ticket=null
   return {status:'bound'}
  }catch{
   uncertain=!!ticket
   return {status:'unknown',canCheck:uncertain}
  }finally{
   busy=false
   if(hadTicket&&!ticket&&['claim','cancel','undo'].includes(op))journal?.clear()
  }
 }
}

export function phoneBridge(post){
 return async (op,code)=>{
  if(op!=='approve'||typeof code!=='string'||!/^\d{6}$/.test(code))return {status:'invalid'}
  const result=await post('approve',{code})
  if(result.http===403)return {status:'login'}
  if(result.http===409)return {status:'invalid'}
  return {status:result.http===200&&result.status==='approved'?'approved':'unknown'}
 }
}
