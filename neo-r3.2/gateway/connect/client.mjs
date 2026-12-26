import {connectFetch} from './transport.mjs'
import {readFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {validate,operations} from './protocol.mjs'
export function connect(dir,dispatch,onBind,fetch=connectFetch){
 const path=join(dir,'connect.json')
 if(!existsSync(path))return {status:'off'}
 let config
 try{config=validate(JSON.parse(readFileSync(path,'utf8')))}
 catch{return {status:'invalid'}}
 const {origin,key}=config
 onBind?.(origin,key)
 const stop=new AbortController()
 const state={origin,status:'connecting',close:()=>stop.abort()}
 async function post(route,body){
  const r=await fetch(origin+'/node/'+route,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.any([stop.signal,AbortSignal.timeout(18000)])})
  if(!r.ok){await r.body?.cancel();throw Error(r.status===403?'key':r.status===409?'duplicate':'protocol')}
  return r.json()
 }
 let active=0
 async function handle({op,body,token,id}){
  let session,result
  try{result=await dispatch(op,body,token,origin,v=>{session=v})}
  catch{result={ok:false,status:'failed'}}
  try{await post('result',{id,result,session})}catch{/* Never retry an action after transport failure. */}
 }
 async function loop(){
  let retry=500
  while(!stop.signal.aborted){
   try{
    // Do not take a ninth job when the first eight results are still in transit.
    if(active>=8){await wait(50,null,{signal:stop.signal});continue}
    const job=await post('poll',{hello:state.status!=='online'})
    if(stop.signal.aborted)return
    state.issue=''
    state.status='online'
    retry=500
    if(job.id&&([...operations,'agentClient','agentIssue','agentRotate','agentGrant','agentDiscover','agentInvoke','agentPlan','agentReceipt','agentFlow','agentFeedback','agentResource','agentProject','agentProjectJob','agentDrop'].includes(job.op))&&active<8){
     active++
     handle(job).finally(()=>active--)
    }
   }catch(error){
    state.issue=['key','duplicate','protocol'].includes(error.message)?error.message:'network'
    state.status='offline'
    await wait(retry,null,{signal:stop.signal}).catch(()=>{})
    retry=Math.min(retry*2,15000)
   }
  }
 }
 loop()
 return state
}

import {writeFileSync,renameSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
export function controller(dir,dispatch,onPause,onBind,fetch=connectFetch){
 const path=join(dir,'connect.json')
 const paused=path+'.paused'
 let link=connect(dir,dispatch,onBind,fetch)
 let busy=false
 const status=()=>link.status==='off'&&existsSync(paused)?'paused':link.status
 const info=()=>({connect:status(),connectDomain:link.origin||'',connectIssue:link.issue||''})
 async function manage({action,config}){
  if(busy)return {ok:false,status:'busy'}
  busy=true
  try{
   if(action==='pause'&&existsSync(path)){
    if(existsSync(paused))return {ok:false,status:'conflict'}
    onPause()
    renameSync(path,paused)
    link.close?.()
    link={status:'off'}
   }else if(action==='resume'&&status()==='paused'&&!existsSync(path)){
    renameSync(paused,path)
    link=connect(dir,dispatch,onBind,fetch)
   }else if(action==='import'&&['off','paused'].includes(status())){
    let cfg
    try{
     cfg=validate(config)
     if(!cfg.origin.startsWith('https://'))throw Error()
    }catch{return {ok:false,status:'config'}}
    try{
     const r=await fetch(cfg.origin+'/node/poll',{method:'POST',headers:{Authorization:'Bearer '+cfg.key,'Content-Type':'application/json'},body:'{"hello":true}',redirect:'error',signal:AbortSignal.timeout(4500)})
     if(r.status===403)return {ok:false,status:'key'}
     if(!r.ok||(await r.json()).neoConnect!==1)return {ok:false,status:'protocol'}
    }catch{return {ok:false,status:'network'}}
    if(existsSync(path))return {ok:false,status:'conflict'}
    const tmp=path+'.'+randomUUID()
    writeFileSync(tmp,JSON.stringify(cfg),{mode:0o600,flag:'wx'})
    if(existsSync(paused)){renameSync(tmp,paused);renameSync(paused,path)}
    else renameSync(tmp,path)
    link=connect(dir,dispatch,onBind,fetch)
   }else return {ok:false,status:'conflict'}
   return {ok:true}
  }catch{return {ok:false,status:'storage'}}
  finally{busy=false}
 }
 return {info,manage,get origin(){return link.origin},get status(){return status()},close:()=>link.close?.()}
}
