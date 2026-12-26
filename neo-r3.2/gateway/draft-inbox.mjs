// Plain text only. A short foreground lease belongs to one signed-in device and tab.
import {validId} from './receipts.mjs'
export function draftInbox(sessions,allowed,validGrant,report,now=Date.now){
 const deny=status=>({ok:false,status})
 function drop(r,status){
  const card=r.inbox?.card
  if(!card)return
  if(!card.received)report(r.id,card.grant,card.id,status)
  clearTimeout(card.timer)
  delete r.inbox.card
 }
 function current(r){
  const d=r.inbox
  if(!d)return
  if(r.until<=now()||d.until<=now()||!allowed(r.id)){
   drop(r,'draft_expired');delete r.inbox;return
  }
  if(d.card&&(d.card.until<=now()||!validGrant(r.id,d.card.grant)))drop(r,'draft_expired')
  return d
 }
 function find(id){
  for(const r of sessions.values())if(r.id===id&&current(r))return r
 }
 function status(id){
  const d=find(id)?.inbox
  if(d)return d.card?'busy':'ready'
 }
 function poll(r,{tab,action,id,exportVersion}){
  if(!validId(tab)||!allowed(r.id))return deny('scope_denied')
  const owner=find(r.id)
  if(action==='start'&&!owner)r.inbox={tab,exportFiles:exportVersion==='v1',until:now()+10000,end:now()+600000}
  const d=r.inbox
  if(!d||tab!==d.tab)return deny(owner?'busy':'expired')
  if(action==='stop'){drop(r,'draft_cancelled');delete r.inbox;return {ok:true}}
  if(!['start','pulse','received','dismiss'].includes(action))return deny('invalid_input')
  d.until=Math.min(now()+10000,d.end,r.until)
  const c=d.card
  if(c&&c.id===id){
   if(action==='received'&&!c.received){
    report(r.id,c.grant,c.id,'draft_received')
    c.received=true
   }
   if(action==='dismiss')drop(r,'draft_cancelled')
  }
  return {ok:true,status:'draft_listening',card:d.card?{id:c.id,action:'muse.draft',target:'Muse',draft:c.text,until:c.until}:undefined}
 }
 function send(owner,grant,id,text){
  const r=find(owner)
  if(!r||r.inbox.card)return deny('busy')
  if(!validGrant(owner,grant))return deny('scope_denied')
  if(typeof text!=='string'||!text.trim()||text.length>1500)return deny('invalid_input')
  const card={id,grant,text,until:Math.min(r.until,r.inbox.end,now()+120000)}
  r.inbox.card=card
  card.timer=setTimeout(()=>{if(r.inbox?.card===card)drop(r,'draft_expired')},card.until-now())
  card.timer.unref()
  return {ok:true,action:'muse.draft',target:'Muse',status:'draft_queued',next:'用原 requestId 查询 neo_receipt。draft_received 只表示手机收到文字，不代表已复制或发送。不要重发。'}
 }
 return {poll,status,send,canExport:id=>find(id)?.inbox?.exportFiles===true}
}
