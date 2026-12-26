import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs'
import {join} from 'node:path'

export const validId=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id)
const day=86400000
// Single Mac writer. Reserve before dispatch. Action payloads stay out of receipts. An explicitly permitted review note is stored separately on its row.
export function receipts(dir,clock=Date.now,draftEvidence){
 const path=join(dir,'task-receipts-v1.json')
 let rows=[],broken=false
 function save(next){
  writeFileSync(path+'.new',JSON.stringify(next),{mode:0o600,flush:true})
  renameSync(path+'.new',path)
  rows=next
 }
 const live=row=>row.started>clock()-day
 function prune(){
  const next=rows.filter(live)
  if(next.length!==rows.length)save(next)
 }
 try{
  if(existsSync(path)){
   const saved=JSON.parse(readFileSync(path,'utf8'))
   if(!Array.isArray(saved)||!saved.every(r=>validId(r.id)&&validId(r.owner)&&Number.isFinite(r.started)&&['pending','uncertain','done'].includes(r.phase)))throw Error()
   rows=saved.filter(live).map(r=>{
    if(r.phase!=='pending')return r
    const {draftId,...base}=r
    // A reservation alone proves nothing. Only the exact local commit can close it.
    if(validId(draftId)&&draftEvidence){
     const proof=draftEvidence(r.owner,draftId)
     if(proof&&Number.isFinite(proof.at)&&proof.at>=r.started&&proof.at<=clock()){
      return {...base,phase:'done',event:{id:r.id,action:'draft.create',target:proof.target,
       source:r.grant?'AI':'网页',status:'draft_saved',at:proof.at,ms:proof.at-r.started,recovered:true}}
     }
    }
    return {...base,phase:'uncertain'}
   })
   save(rows)
  }
 }catch{broken=true;rows=[]}
 const timer=setInterval(()=>{try{prune()}catch{}},600000)
 timer.unref()
 const find=(owner,id)=>rows.find(r=>r.owner===owner&&r.id===id&&live(r))
 function begin(owner,id,grant,draftId){
  if(!validId(owner)||!validId(id))return 'invalid_input'
  if(broken)return 'receipt_unavailable'
  if(find(owner,id))return 'already_processed'
  const next=rows.filter(live)
  if(next.filter(r=>r.owner===owner).length>=2000)return 'receipt_limit'
  try{save([{owner,id,grant,draftId,started:clock(),phase:'pending'},...next])}catch{return 'receipt_unavailable'}
 }
 function finish(owner,id,event){
  const row=find(owner,id)
  if(!row||row.phase!=='pending')return
  const next={owner,id,grant:row.grant,started:row.started,phase:'uncertain'}
  if(event){
   const {action,target,source,status,ms,at,launch}=event
   next.phase='done'
   next.event={id,action,target,source,status,ms,at}
   if(event.sharedPhone===true&&row.grant&&action==='phone.open'&&source==='AI'&&['manual_tap_required','preview_queued'].includes(status))next.sharedPhone=true
   if(launch)next.event.launch={state:launch.state,checkedAt:launch.checkedAt}
  }
  try{save(rows.map(r=>r===row?next:r))}catch{Object.assign(row,{phase:'uncertain'})}
 }
 function draftDelivery(owner,grant,id,status){
  const row=find(owner,id)
  if(!grant||row?.grant!==grant||row.phase!=='done'||row.event?.action!=='muse.draft'||row.event.status!=='draft_queued'||!['draft_received','draft_expired','draft_cancelled'].includes(status))return
  const updatedAt=clock()
  const event={...row.event,status,updatedAt,elapsedMs:updatedAt-row.started}
  try{save(rows.map(r=>r===row?{...r,event}:r))}catch{row.phase='uncertain'}
 }
 function delivery(owner,grant,id,state,reason){
  const row=find(owner,id)
  if(!grant||row?.grant!==grant||row.event?.action!=='phone.open'||row.event.source!=='AI'||row.phase!=='done')return
  const status=new Map([['loading','preview_loading'],['loaded','preview_loaded'],['load_failed','preview_failed'],['seen','phone_received'],['tapped','link_tapped'],['opened','user_reported_opened'],['failed','user_reported_failed'],['declined','user_declined'],['expired','phone_expired'],['cancelled','phone_cancelled']]).get(state)
  if(!status||!['manual_tap_required','phone_received','link_tapped','preview_queued','preview_loading'].includes(row.event.status))return
  const event={...row.event,status,updatedAt:clock()}
  event.elapsedMs=event.updatedAt-row.started
  if(status==='phone_cancelled'){
   event.cancelledFrom=row.event.status
   if(['left_foreground','stop_button','receiver_stopped','receiver_detached','grant_inactive','mac_withdrawn'].includes(reason))event.cancelReason=reason
  }
  try{save(rows.map(r=>r===row?{...r,event}:r))}catch{row.phase='uncertain'}
 }
 function lookup(owner,id,visible,grant){
  const row=find(owner,id)
  if(!row||grant!==undefined&&row.grant!==grant||row.event&&!visible(row.event))return
  return {id,phase:row.phase,started:row.started,event:row.event}
 }
 function recent(owner,visible){
  return rows.filter(r=>r.owner===owner&&live(r)&&r.event&&visible(r.event)).slice(0,10).map(r=>r.event)
 }
 const finished=r=>r.phase==='done'&&['preview_loaded','preview_failed','user_reported_opened','user_reported_failed','user_declined','phone_expired','phone_cancelled'].includes(r.event?.status)
 function feedback(owner,grant,id,mode,text){
  const r=find(owner,id)
  const deny=status=>({ok:false,status})
  if(!grant||r?.grant!==grant||!r.sharedPhone||!finished(r)||!review(owner,grant).some(t=>t.requestId===id))return deny('not_found')
  if(r.note)return deny('already_submitted')
  const next={...r}
  if(mode==='submit'){
   if(r.allowNote!==true)return deny('scope_denied')
   if(typeof text!=='string'||!text.trim()||text.length>300||/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(text))return deny('invalid_input')
   next.note=text.trim()
   next.allowNote=false
  }else if(mode==='allow'||mode==='cancel')next.allowNote=mode==='allow'
  else return deny('invalid_input')
  try{save(rows.map(x=>x===r?next:x))}catch{return deny('receipt_unavailable')}
  return {ok:true,status:next.note?'submitted':next.allowNote?'allowed':'closed'}
 }
 function review(owner,grant,activeId,local=false){
  if(!grant)return []
  return rows.filter(r=>r.sharedPhone===true&&r.owner===owner&&r.grant===grant&&live(r)&&r.event?.source==='AI'&&r.event.action==='phone.open'&&['ChatGPT','GitHub','Gmail','Muse'].includes(r.event.target)).slice(0,3).map(r=>{
   const {status,target,updatedAt}=r.event
   const unfinished=['manual_tap_required','phone_received','link_tapped','preview_queued','preview_loading'].includes(status)
   const uncertain=r.phase!=='done'||(unfinished&&activeId!==r.id)
   const feedback=r.note?'submitted':!finished(r)?'pending':r.allowNote?'allowed':'closed'
   return {feedback,...(status==="phone_cancelled"&&r.event.cancelReason?{cancelReason:r.event.cancelReason,cancelledFrom:r.event.cancelledFrom}:{}),...(local&&r.note?{note:r.note}:{}),requestId:r.id,target,status:uncertain?'unconfirmed':status,updatedAt:updatedAt||r.started}
  })
 }
 return {begin,finish,lookup,recent,delivery,draftDelivery,review,feedback,close:()=>clearInterval(timer)}
}
