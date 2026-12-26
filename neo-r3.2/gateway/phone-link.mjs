import {randomUUID} from 'node:crypto'

// Only a live signed-in web session can opt in. A test carries no arbitrary payload.
export function phoneLink(sessions,enabled,now=Date.now){
 const active=r=>r.until>now()&&r.probe&&r.probe.until>now()&&enabled(r.id)
 function start(record,origin){
  const at=now()
  record.probe={id:randomUUID(),origin,at,until:Math.min(record.until,at+120000),status:'queued'}
 }
 function find(id){
  for(const r of sessions.values())if(r.id===id&&active(r))return r
 }
 function status(id){
  const r=find(id)
  if(!r)return
  const {id:key,origin,at,status,seenAt,doneAt}=r.probe
  return {code:key.slice(0,6),origin,at,status,seenAt,doneAt,online:r.pulse>now()-16000}
 }
 function send(id,key){
  const r=find(id)
  if(!r||!status(id).online||r.probe.status!=='confirmed'||r.probe.id.slice(0,6)!==key)return {ok:false,status:'not_ready'}
  start(r,'mac')
  return {ok:true}
 }
 function receive(r,req){
  if(!enabled(r.id)||r.until<=now()){delete r.probe;return}
  if(r.probe&&!active(r))delete r.probe
  if(req?.action==='start'){
   const old=find(r.id)
   if(old&&old!==r)return {status:'busy'}
   if(!old)start(r,'phone')
  }
  if(!r.probe)return
  const p=r.probe
  if(req?.action==='pulse'||req?.action==='start')r.pulse=now()
  if(req?.id===p.id){
   if(req.action==='stop'){delete r.probe;return}
   if(req.action==='seen'&&p.status==='queued'){p.status='seen';p.seenAt=now()}
   if(req.action==='confirm'&&p.status==='seen'){p.status='confirmed';p.doneAt=now()}
  }
  return {...p}
 }
 return {receive,status,send,clear(){for(const r of sessions.values())delete r.probe}}
}

// Independent of AI delivery. One foreground browser tab opts in per account.
// Only the host may enqueue an allowlisted destination. An offer is single-use.
export function phoneTasks(sessions,allowed,now=Date.now,validAgent=()=>false,report=()=>{}){
 function change(d,status,reason){
  d.task.status=status
  if(d.grant)report(d.owner,d.grant,d.task.id,status,...(reason?[reason]:[]))
 }
 const targets=['ChatGPT','GitHub','Gmail','Muse']
 const pending=t=>t&&['queued','seen','tapped','loading'].includes(t.status)
 function current(r){
  const d=r?.mobile
  if(!d)return
  if(!allowed(r.id)||r.until<=now()||d.until<=now()){
   if(pending(d.task))change(d,'expired')
   delete r.mobile;return
  }
  if(pending(d.task)&&d.grant&&!validAgent(r.id,d.grant))change(d,'cancelled','grant_inactive')
  if(pending(d.task)&&d.task.until<=now())change(d,'expired')
  return d
 }
 function find(id){
  for(const r of sessions.values())if(r.id===id&&current(r))return r
 }
 function status(id){
  const d=current(find(id))
  if(!d)return
  const online=d.beat>now()-18000
  return {online,autoGitHub:d.autoGitHub,receiverKey:d.receiverKey,muse:d.muse,task:d.task&&{...d.task},offer:online&&!pending(d.task)?d.offer:undefined}
 }
 function route(id,grant){
  const s=status(id)
  if(!s?.muse||!validAgent(id,grant))return
  return {autoGitHub:s.autoGitHub,targets:s.autoGitHub?['GitHub']:targets,ready:!!s.offer,online:s.online}
 }
 function send(id,offer,target,agent){
  if(!targets.includes(target))return {ok:false,status:'invalid_target'}
  const d=current(find(id))
  if(!d||typeof offer!=='string'||status(id)?.offer!==offer)return {ok:false,status:'not_ready'}
  if(d.autoGitHub&&target!=='GitHub')return {ok:false,status:'invalid_target'}
  if(agent&&(!d.muse||!validAgent(id,agent.grant)))return {ok:false,status:'scope_denied'}
  d.grant=agent?.grant
  d.offer=randomUUID()
  const at=now()
  d.task={id:agent?.requestId||randomUUID(),source:agent?'Muse':'Mac',target,status:'queued',at,until:Math.min(d.until,at+120000)}
  return {ok:true}
 }
 function cancel(id,key){
  const d=current(find(id))
  if(!pending(d?.task)||d.task.id!==key)return {ok:false,status:'not_ready'}
  change(d,'cancelled','mac_withdrawn')
  return {ok:true}
 }
 function receive(r,b){
  if(!allowed(r.id)||r.until<=now()){delete r.mobile;return}
  if(!b||typeof b.tab!=='string'||!/^[a-f0-9-]{36}$/.test(b.tab))return
  let d=current(r)
  if(b.action==='start'){
   const owner=find(r.id)
   if(owner&&(owner!==r||d?.tab!==b.tab)){
    const old=current(owner)
    if(old.beat>now()-18000||pending(old.task))return {busy:true}
    delete owner.mobile;d=null
   }
   if(!d&&b.receiverKey!==r.receiver?.key)return
   if(!d)d=r.mobile={owner:r.id,autoGitHub:b.mode==='github-preview-v1',receiverKey:r.receiver?.key,muse:b.muse===true,tab:b.tab,offer:randomUUID(),until:Math.min(r.until,now()+600000)}
  }
  if(!d||b.tab!==d.tab)return
  if(b.action==='includeMuse'&&b.receiverKey===d.receiverKey)d.muse=true
  if(b.action==='stop'){if(pending(d.task))change(d,'cancelled',d.autoGitHub&&['left_foreground','stop_button'].includes(b.reason)?b.reason:'receiver_stopped');delete r.mobile;return}
  d.beat=now()
  const t=d.task
  if(d.autoGitHub&&pending(t)&&t.id===b.id){
   if(t.status==='queued'&&b.action==='load')change(d,'loading')
   if(t.status==='loading'&&['loaded','load_failed'].includes(b.action))change(d,b.action)
  }else if(!d.autoGitHub&&pending(t)&&t.id===b.id){
   if(b.action==='seen'&&t.status==='queued'){change(d,'seen');t.seenAt=now()}
   if(b.action==='tap'&&t.status==='seen'){change(d,'tapped');t.tappedAt=now()}
   if(b.action==='decline'&&t.status!=='tapped')change(d,'declined')
   if(['opened','failed'].includes(b.action)&&t.status==='tapped'){change(d,b.action);t.reportedAt=now()}
  }
  return {until:d.until,autoGitHub:d.autoGitHub,muse:d.muse,task:t&&{...t}}
 }
 function detach(r){
  if(pending(r.mobile?.task))change(r.mobile,'cancelled','receiver_detached')
  delete r.mobile
 }
 function clear(id){for(const r of sessions.values())if(!id||r.id===id)detach(r)}
 return {receive,send,status,cancel,clear,detach,route}
}
