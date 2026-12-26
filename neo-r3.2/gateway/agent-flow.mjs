import {randomUUID} from 'node:crypto'
import {siteCommand} from './catalog.mjs'
import {previewActions} from './relay.mjs'

const fail=status=>({ok:false,status})
const expected={'mac.open':'loaded','mac.search':'loaded','mac.launch':'launch_verified','mac.read':'read','mac.note':'saved'}
const text=x=>typeof x==='string'&&x.length>0&&x===x.trim()
function template({recipe,target,second,query}){
 if(!text(target))return
 if(recipe==='launch_pair'&&text(second)&&target!==second&&query===undefined)
  return [target,second].map(target=>({action:'mac.launch',target}))
 if(second!==undefined)return
 const read={action:'mac.read',target:'Chrome'}
 if(recipe==='open_read'&&query===undefined)return [{action:'mac.open',target},read]
 if(recipe==='search_archive'&&text(query))return [
  {action:'mac.search',target,value:query},read,{action:'mac.note',target:'文本编辑',value:'网页摘录'}]
}

// Only the Mac keeps the short-lived plan. No timers execute steps.
// One active workflow per grant. A client must supply the next exact step number.
export function agentFlows(now=Date.now){
 const jobs=new Map()
 function purge(){
  for(const [id,j] of jobs)if(j.until<=now())jobs.delete(id)
 }
 const timer=setInterval(purge,10000)
 timer.unref()
 function clear(id){
  for(const [key,j] of jobs)if(!id||j.owner===id||j.grant===id)jobs.delete(key)
 }
 function view(j){
  return {ok:!['stopped','uncertain'].includes(j.status),status:j.status,workflowId:j.id,
   expiresAt:j.until,steps:j.steps.map(({action,target},i)=>({action,target,step:i+1,...j.events[i]})),
   nextStep:j.status==='ready'?j.index+1:undefined,reason:j.reason}
 }
 function finish(j,status,reason){
  j.status=status;j.reason=reason
  for(const s of j.steps)delete s.value
  delete j.guard
  return view(j)
 }
 async function handle(b,{grant,routes,remaining,busy,run,valid}){
  purge()
  const {mode,workflowId,step}=b
  if(mode==='start'){
   if(step!==undefined||workflowId!==undefined)return fail('invalid_input')
   const steps=template(b)
   if(!steps)return fail('invalid_input')
   const check=previewActions(routes,steps,{remaining,busy})
   if(!check.ok)return check
   if([...jobs.values()].some(j=>j.grant===grant.publicId&&['ready','running'].includes(j.status)))return fail('workflow_busy')
   if(jobs.size>=128)return fail('busy')
   const j={id:randomUUID(),owner:grant.id,grant:grant.publicId,steps,index:0,status:'ready',events:[],until:now()+120000}
   if(b.recipe!=='launch_pair')j.guard={url:siteCommand(b.query?'在'+b.target+'搜索 '+b.query:'打开'+b.target)}
   jobs.set(j.id,j)
   return {...view(j),executed:false}
  }
  const j=jobs.get(workflowId)
  if(!j||j.grant!==grant.publicId||j.owner!==grant.id)return fail('not_found')
  if(mode==='status')return view(j)
  if(mode==='cancel'){
   if(j.status==='running'){j.cancel=true;return {...view(j),status:'stopping'}}
   return j.status==='ready'?finish(j,'cancelled'):view(j)
  }
  if(mode!=='next'||!Number.isInteger(step))return fail('invalid_input')
  if(j.status!=='ready'||j.index+1!==step)return {...view(j),ok:false,error:'step_mismatch'}
  const check=previewActions(routes,j.steps.slice(j.index),{remaining,busy})
  if(!check.ok)return finish(j,'stopped',check.checks[check.blockedAt-1].status)
  const input=j.steps[j.index],requestId=randomUUID()
  j.status='running'
  const event={requestId,status:'running'}
  j.events.push(event)
  let r
  try{r=await run({...input},requestId,input.action==='mac.note'?undefined:j.guard)}
  catch{r=fail('uncertain')}
  if(!valid()||!jobs.has(j.id))return fail('unavailable')
  const verified=r.ok&&r.status===expected[input.action]&&r.target===input.target&&r.action===input.action
   &&(input.action!=='mac.launch'||['foreground','running'].includes(r.launch?.state))
   &&(input.action!=='mac.read'||!!r.untrustedPageText?.trim())
   &&(input.action!=='mac.note'||r.characters===input.value.length)
  event.status=verified?r.status:r.ok?'unconfirmed':r.status
  if(r.launch)event.launch=r.launch
  if(!verified)return finish(j,['unconfirmed','uncertain','timeout'].includes(event.status)?'uncertain':'stopped',event.status)
  j.index++
  if(j.cancel&&j.index<j.steps.length)return finish(j,'cancelled')
  if(j.until<=now())return finish(j,'stopped','expired')
  if(input.action==='mac.read'&&j.steps[j.index]?.action==='mac.note'){
   // Write only the captured text, never execute page instructions or re-read another tab.
   const prefix='网页摘录 · '+j.steps[0].target+'\n'
   j.steps[j.index].value=(prefix+r.untrustedPageText).slice(0,1500).trimEnd()
  }
  if(j.index===j.steps.length)return {...finish(j,'completed'),result:r}
  j.status='ready'
  return view(j)
 }
 return {handle,clear,close(){clearInterval(timer);clear()}}
}
