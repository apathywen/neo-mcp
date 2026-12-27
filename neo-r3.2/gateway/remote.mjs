import {projectMode,suitesFor} from './project-suite.mjs'
import {projectGrant} from './project-status.mjs'
import {draftInbox} from './draft-inbox.mjs'
import {phoneLink,phoneTasks} from './phone-link.mjs'
import {agentFlows} from './agent-flow.mjs'
import {previewActions} from './relay.mjs'
import {grantStore} from './connect/grants.mjs'
import {receipts,validId} from './receipts.mjs'
import {randomUUID} from 'node:crypto'
import {socialStore} from './social.mjs'
import {resourceFolders,changeFolders,phoneControl,capabilities,chooseReadingFolder,describeFolder} from './phone-tools.mjs'
import {controller} from './connect/client.mjs'
import http from 'node:http'
import {apps} from './catalog.mjs'
import {execFile} from 'node:child_process'
async function runningApps(routes){
 const allowed=routes?.find(r=>r.action==='mac.launch')?.targets.filter(t=>t.status==='ready'&&Object.hasOwn(apps,t.target))||[]
 if(!allowed.length)return
 try{
  const {stdout}=await promisify(execFile)(process.env.NEO_APP_EXEC||new URL('./Routa.app/Contents/MacOS/Routa',import.meta.url).pathname.split('/').map(decodeURIComponent).join('/'),['app-status',...allowed.map(t=>apps[t.target])],{timeout:3000})
  const rows=JSON.parse(stdout)
  return allowed.map(t=>({target:t.target,state:rows[apps[t.target]]||'closed'}))
 }catch{return null}
}
import {randomBytes,createHash,timingSafeEqual,scrypt} from 'node:crypto'
import {promisify} from 'node:util'
import {existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs'
import {join} from 'node:path'
import {homedir} from 'node:os'
import QR from 'qrcode'
const rand=()=>randomBytes(32).toString('hex')
const digest=t=>createHash('sha256').update(t).digest('hex')
const derive=(pass,salt)=>promisify(scrypt)(pass,salt,32,{N:131072,r:8,p:1,maxmem:192*1024*1024})
const month=()=>new Date().toISOString().slice(0,7)
const deny=status=>({ok:false,status})
export function remoteService(gateway,{nodeTransport,dir=process.env.NEO_TEST_DIR||join(homedir(),'Library/Application Support/Routa'),port=process.env.NEO_TEST_DIR?0:18749}={}){
 const social=socialStore(dir)
 const path=join(dir,'remote-users.json')
 const users=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):[]
 const save=()=>{
  writeFileSync(path+'.new',JSON.stringify(users),{mode:0o600})
  renameSync(path+'.new',path)
 }
 let local='http://127.0.0.1:'+port
 const tickets=new Map()
 const invites=new Map(),sessions=new Map(),running=new Set()
 let hits=[],hashing=0,ready=false
 const origin=()=>{
  if(link.status==='online')return link.origin
  try{
   const domain=readFileSync(join(dir,'tailnet-host'),'utf8').trim()
   if(/^[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$/i.test(domain))return 'https://'+domain+':8443'
  }catch{}
  return local
 }
 function settings(){
  try{
   const s=JSON.parse(readFileSync(join(dir,'stripe-test.json'),'utf8'))
   if(/^sk_test_[a-zA-Z0-9]+$/.test(s.key)&&/^price_[a-zA-Z0-9]+$/.test(s.price))return s
  }catch{}
 }
 function usage(user){
  const pro=user?.paidUntil>Date.now()&&['active','trialing'].includes(user?.subscriptionStatus)
  return {month:month(),used:user?.month===month()?user.used:0,limit:pro?1000:30,plan:pro?'Pro':'Free',renewal:pro&&!user.canceling,until:pro?user.paidUntil:null}
 }
 const account=id=>users.find(x=>x.id===id)
 const client=id=>gateway.account(id)
 const grants=grantStore(dir,id=>account(id)&&client(id))
 const flows=agentFlows(),ledger=receipts(dir,Date.now,gateway.draftEvidence),pendingOps=new Map()
 const mobileTargets=['ChatGPT','Muse']
 function receiver(id){
  for(const s of sessions.values())if(s.id===id&&s.until>Date.now()&&s.listening>Date.now())return s
 }
 async function discover(id,forAgent=false){
  const d=await gateway.handle('discover',{},id,!forAgent)
  if(!d.ok)return d
  d.remoteReceiver=!!receiver(id)
  if(forAgent&&d.remoteReceiver&&d.enabled){
   for(const r of d.routes)if(['phone.open','muse.draft'].includes(r.action)){
    for(const target of (r.action==='muse.draft'?['Muse']:mobileTargets)){
     const item=r.targets.find(t=>t.target===target)
     if(item)item.status='ready'
     else r.targets.push({target,status:'ready'})
    }
   }
  }
  return d
 }
 function recordEvent(id,action,target,source,status,launch,extra){
  ledger.finish(id,extra.id,{action,target,source,status,at:Date.now(),launch,...extra})
 }
 const listAgents=grants.list
 const museCallback='https://agent.meta.ai/api/hatch/oauth/callback'
 let pickingResource=false
 async function manageResource({publicId,op,folderId,projectId,mode}){
  const row=grants.resourceOwner(publicId)
  if(!row||row.callback!==museCallback)return deny('invalid_client')
  if(op==='remoteProjectReview'){
   if(!row.project||row.project.id!==projectId)return deny('scope_denied')
   return gateway.reviewProject(row.project,()=>!row.paused&&grants.resourceOwner(publicId)===row)
  }
  if(op==='remoteProjectMode'){
   const changed=projectMode(row.project,mode)
   if(!changed||row.project.id!==projectId)return deny('conflict')
   gateway.forgetPreview(row.project)
   return grants.setResource(row,changed,true)
  }
  const change=add=>{
   const changed=changeFolders(row.resource,add,folderId)
   return changed.ok?grants.setResource(row,changed.value):changed
  }
  const project=op==='pickRemoteProject'
  if(op==='forgetRemoteProject'){gateway.forgetPreview(row.project);return grants.setResource(row,undefined,true)}
  if(op==='forgetRemoteResource')return change()
  if((!project&&op!=='pickRemoteResource')||row.paused||!gateway.summary().enabled)return deny('scope_denied')
  if(pickingResource)return deny('busy')
  pickingResource=true
  try{
   const picked=await chooseReadingFolder(client(row.id).name+' · Muse · '+publicId.slice(0,8),project?'project':'remote')
   if(!picked.ok)return deny(picked.status)
   const folder=project?await projectGrant(picked.path):{...await describeFolder(picked.path),id:randomUUID()}
   if(!gateway.summary().enabled)return deny('gateway_paused')
   return project?grants.setResource(row,folder,true):change(folder)
  }catch{return deny('folder_failed')}
  finally{pickingResource=false}
 }
 function revokeAgent(publicId,id){
  if(typeof publicId!=='string'||!publicId)return deny('invalid_client')
  if(!grants.revoke(publicId,id))return deny('invalid_client')
  flows.clear(publicId)
  return {ok:true}
 }
 async function agent(op,b,token){
  const a=grants.lookup(token)
  if(!a)return deny(grants.isPaused(token)?'account_signed_out':'login')
  if(op==='agentProjectJob'){
   if(!a.project?.checks||a.callback!==museCallback)return deny('scope_denied')
   return gateway.projectJob(a.project,b,()=>grants.lookup(token)===a)
  }
  if(op==='agentProject'){
   if(!a.project||a.callback!==museCallback)return deny('scope_denied')
   const valid=()=>grants.lookup(token)===a
   const result=await gateway.remoteProject(a,valid)
   return valid()?result:deny('revoked')
  }
  if(op==='agentResource'){
   if(!a.resource||a.callback!==museCallback)return deny('scope_denied')
   const valid=()=>grants.lookup(token)===a
   const result=await gateway.remoteResource(a,{query:b.query,id:b.id},valid)
   return valid()?result:deny('revoked')
  }
  if(op==='agentFeedback'){
   if(!reviewFor(a))return deny('scope_denied')
   return ledger.feedback(a.id,a.publicId,b.requestId,'submit',b.text)
  }
  if(['agentDiscover','agentPlan','agentReceipt','agentFlow'].includes(op)){
   const d=await discover(a.id,true)
   if(!d.ok)return d
   const routes=d.routes.filter(r=>!a.allow.length||a.allow.includes(r.action)).map(r=>({...r,enabledForClient:a.allow.includes(r.action)}))
   if(grants.lookup(token)!==a)return deny('login')
   const handoff=a.allow.includes('phone.open')&&mobile.route(a.id,a.publicId)
   if(handoff&&d.enabled){
    d.remoteReceiver=handoff.online
    d.mobileReceiver={online:handoff.online,mode:handoff.autoGitHub?'github-preview-v1':'manual',targets:handoff.targets}
    const row=routes.find(r=>r.action==='phone.open')
    if(row)for(const target of handoff.targets){
     const status=handoff.ready?'ready':handoff.online?'busy':'offline'
     const item=row.targets.find(t=>t.target===target)
     const delivery=handoff.autoGitHub?'native_preview':'manual_tap'
     if(item)Object.assign(item,{status,delivery})
     else row.targets.push({target,status,delivery})
    }
   }
   const inboxStatus=inbox.status(a.id)
   if(inboxStatus&&d.enabled&&isMuseDraft(a)){
    const item=routes.find(r=>r.action==='muse.draft')?.targets.find(t=>t.target==='Muse')
    if(item){
     Object.assign(item,{status:inboxStatus,delivery:'native_draft'})
     d.draftReceiver={delivery:'native_draft',target:'Muse',maxLength:1500,description:'发送纯文字到 iPhone Routa，供本人复制或分享，不自动发给联系人。'}
     if(inbox.canExport(a.id)){
      d.draftReceiver.exports=['pdf','png','txt']
      if(client(a.id)?.phoneAllow?.includes('files'))d.draftReceiver.attachmentHint='仅当用户提供确切文件名时，可单独一行写「附件：报价.pdf」。手机本人点按后从本账号 Mac 手机交换目录取原件，最大 1 MB。AI 不可读取文件或查询是否存在。draft_received 仅确认文字送达。'
     }
    }
   }
   if(op==='agentReceipt'){
    if(!a.allow.length||!validId(b.requestId))return deny('invalid_input')
    const task=ledger.lookup(a.id,b.requestId,e=>e.source==='AI'&&routes.some(r=>r.enabledForClient&&r.action===e.action&&(r.targets.some(t=>t.target===e.target&&t.status!=='permission_required')||e.action==='phone.open'&&e.target==='ChatGPT')),a.publicId)
    return task?{ok:true,status:task.phase,task}:deny('not_found')
   }
   if(op==='agentFlow'){
    if(!a.allow.length)return deny('scope_denied')
    const u=account(a.id),{limit,used}=usage(u)
    return flows.handle(b,{grant:a,routes,remaining:limit-used,busy:running.has(a.id),
     valid:()=>grants.lookup(token)===a,
     run:(input,id,guard)=>invoke(u,{input},a,id,guard)})
   }
   if(op==='agentPlan'){
    const {limit,used}=usage(account(a.id))
    const card=receiver(a.id)?.card
    if(card?.until>Date.now()&&listAgents(a.id).some(x=>x.publicId===card.agent)){
     for(const r of routes)if(['phone.open','muse.draft'].includes(r.action))
      for(const t of r.targets)if(mobileTargets.includes(t.target))t.status='busy'
    }
    return previewActions(routes,b.steps,{remaining:limit-used,busy:running.has(a.id),remote:true})
   }
   const phoneReview=d.enabled?reviewFor(a):undefined
   if(a.project&&a.callback===museCallback){
    d.projectStatus=d.enabled
    d.projectSuites=d.enabled?suitesFor(a.project):[]
    if(d.enabled&&a.project.checks)d.projectCheck=a.project.regression?'regression':a.project.preview?'preview':'syntax'
   }
   if(a.resource&&a.callback===museCallback)d.resources={source:'mac',folderCount:resourceFolders(a.resource).length,enabled:d.enabled,types:['txt','md','csv'],maxBytes:32768,recursive:false,via:'connect'}
   return {...d,routes,agentProtocol:2,workflows:true,phoneReview}
  }
  if(op!=='agentInvoke'||!a.allow.includes(b.input?.action))return deny('scope_denied')
  const result=await invoke(account(a.id),b,a,b.requestId)
  // Wait outside the per-account execution lock. No new dispatch on timeout.
  if(result.status==='draft_queued'){
   for(let i=0;i<25;i++){
    await new Promise(resolve=>setTimeout(resolve,100))
    if(grants.lookup(token)!==a)return deny('revoked_during_execution')
    const event=ledger.lookup(a.id,result.requestId,e=>e.action==='muse.draft',a.publicId)?.event
    if(event&&event.status!=='draft_queued'){
     return {...result,status:event.status,elapsedMs:event.elapsedMs,next:event.status==='draft_received'?'手机已收到草稿，未确认复制或发送。':'未确认送达，不要重发。'}
    }
   }
  }
  if(grants.lookup(token)!==a)return deny('revoked_during_execution')
  return result
 }
 const link=controller(dir,async(op,body,token,base,cookie)=>{
  if(['agentClient','agentIssue','agentRotate','agentDrop'].includes(op))return grants.change(op,body,token)
  if(['agentDiscover','agentInvoke','agentPlan','agentReceipt','agentFlow','agentFeedback','agentResource','agentProject','agentProjectJob'].includes(op))return agent(op,body,token)
  const result=await api(op,body,digest(token||''),base,cookie,'connect')
  if(op==='state'&&result.ok){
   result.billing=false
   if(result.renewDevice){cookie(token);delete result.renewDevice;result.remembered=true}
  }
  return result
 },()=>{
  flows.clear();grants.clear()
  tickets.clear()
  for(const [id,row] of sessions)if(row.channel==='connect')sessions.delete(id)
  for(const [id,row] of invites)if(row.channel==='connect')invites.delete(id)
 },grants.bind,nodeTransport)
 const isMuse=a=>!a.paused&&a.callback==='https://agent.meta.ai/api/hatch/oauth/callback'&&a.allow.includes('phone.open')
 function allowFeedback(b){
  const a=listAgents().find(x=>x.publicId===b.publicId)
  if(!a||!reviewFor(a)||typeof b.allow!=='boolean')return deny('scope_denied')
  return ledger.feedback(a.id,a.publicId,b.requestId,b.allow?'allow':'cancel')
 }
 function reviewFor(a,local=false){
  if(!isMuse(a)||!gateway.summary().enabled||!client(a.id)?.enabled||!client(a.id).allow.includes('phone.open'))return
  const state=mobile.status(a.id)
  return {receiving:!!(state?.muse&&state.online),tasks:ledger.review(a.id,a.publicId,state?.task?.id,local)}
 }
 const isMuseDraft=a=>!a.paused&&a.callback==='https://agent.meta.ai/api/hatch/oauth/callback'&&a.allow.includes('muse.draft')
 const inbox=draftInbox(sessions,id=>gateway.summary().enabled&&client(id)?.enabled&&client(id).allow.includes('muse.draft'),
  (id,grant)=>listAgents(id).some(a=>a.publicId===grant&&isMuseDraft(a)),ledger.draftDelivery)
 const mobile=phoneTasks(sessions,id=>gateway.summary().enabled&&client(id)?.enabled&&client(id).allow.includes('phone.open'),Date.now,
  (id,grant)=>listAgents(id).some(a=>a.publicId===grant&&isMuse(a)),
  ledger.delivery)
 const probes=phoneLink(sessions,id=>gateway.summary().enabled&&client(id)?.enabled)
 function receivers(id){
  const result=grants.receivers(id)
  for(const r of sessions.values())if(r.id===id&&r.until>Date.now()&&!r.remembered&&r.receiver)result.push({...r.receiver,remembered:false})
  return result
 }
 function forgetReceiver(id,key){
  if(!validId(key))return deny('invalid_input')
  let removed=grants.forgetReceiver(id,key)
  for(const r of sessions.values())if(r.id===id&&r.receiver?.key===key){
   mobile.detach(r);delete r.receiver;removed=true
  }
  return removed?{ok:true}:deny('not_found')
 }
 const info=()=>({ready,grantIssue:grants.issue(),agents:listAgents().map(a=>({...a,...(a.projectRead?{project:grants.resourceOwner(a.publicId)?.project}:{}),...(a.resourceRead?{resourceFolders:resourceFolders(grants.resourceOwner(a.publicId)?.resource).map(({id,label,path})=>({id,label,path}))}:{}),phoneReview:reviewFor(a,true)})),...link.info(),origin:origin(),network:origin()!==local,billing:!!settings(),users:users.filter(u=>client(u.id)).map(u=>({id:u.id,probe:probes.status(u.id),mobile:mobile.status(u.id),receivers:receivers(u.id),...usage(u)}))})
 async function loginQR(id){
  if(!ready||link.status!=='online'||!client(id)?.enabled||!account(id)||!gateway.summary().enabled)return deny('invalid_client')
  const code=rand(),url=link.origin+'/#login-'+code
  tickets.set(id,{hash:digest(code),until:Date.now()+90000})
  return {ok:true,qr:await QR.toDataURL(url,{width:320,margin:2})}
 }
 function invalidate(id){
  flows.clear(id);grants.revoke(null,id)
  for(const [key,v] of sessions)if(v.id===id)sessions.delete(key)
  tickets.delete(id);invites.delete(id)
 }
 async function invite(id){
  if(!ready||!client(id)||account(id))return deny('invalid_client')
  const base=origin()
  const code=rand(),url=base+'/#'+code
  invites.set(id,{channel:base===link.origin?'connect':'direct',hash:digest(code),until:Date.now()+600000})
  return {ok:true,url,connect:base===link.origin,qr:base===local||base.startsWith('http://127.0.0.1:')?null:await QR.toDataURL(url,{width:320,margin:2})}
 }
 async function stripe(s,route,params,key){
  const r=await fetch('https://api.stripe.com/v1/'+route,{method:params?'POST':'GET',headers:{Authorization:'Bearer '+s.key,...(key?{'Idempotency-Key':key}:{})},body:params?new URLSearchParams(params):undefined,redirect:'error',signal:AbortSignal.timeout(10000)})
  if(!r.ok)throw Error('stripe')
  const value=await r.json()
  if(value.livemode!==false)throw Error('mode')
  return value
 }
 async function bill(user,op,base){
  const s=settings()
  if(!s)return deny('billing_off')
  if(running.has(user.id))return deny('busy')
  running.add(user.id)
  try{
   if(op==='checkout'){
    if(usage(user).plan==='Pro')return deny('already_active')
    if(user.checkout){
     const prev=await stripe(s,'checkout/sessions/'+user.checkout)
     if(prev.status==='open')return {ok:true,url:prev.url}
     if(prev.status==='complete')return deny('sync_required')
    }
    const params={mode:'subscription','line_items[0][price]':s.price,'line_items[0][quantity]':'1',client_reference_id:user.id,success_url:base+'/?sync=1',cancel_url:base+'/'}
    const result=await stripe(s,'checkout/sessions',params,'neo-'+user.id+'-'+(user.checkout||user.sub||'new'))
    if(!/^https:\/\/checkout\.stripe\.com\//.test(result.url))return deny('billing_error')
    user.checkout=result.id;save()
    return {ok:true,url:result.url}
   }
   let sub=user.sub
   if(user.checkout){
    const session=await stripe(s,'checkout/sessions/'+user.checkout)
    if(session.client_reference_id!==user.id||session.status!=='complete'||!session.subscription)return deny('pending')
    sub=session.subscription
   }
   if(!sub)return deny('no_subscription')
   const val=await stripe(s,'subscriptions/'+sub,op==='cancel'?{cancel_at_period_end:'true'}:undefined)
   const item=val.items?.data?.find(i=>i.price?.id===s.price)
   if(!item||val.id!==sub)return deny('billing_error')
   Object.assign(user,{sub,checkout:null,subscriptionStatus:val.status,paidUntil:(item.current_period_end||val.current_period_end||0)*1000,canceling:!!val.cancel_at_period_end})
   save()
   return {ok:true,usage:usage(user)}
  }catch{return deny('billing_error')}finally{running.delete(user.id)}
 }
 async function api(op,b,session,base,cookie,channel='direct'){
  const active=()=>channel!=='connect'||link.origin===base&&link.status==='online'
  function signedIn(u){
   if(!active()||!client(u.id)?.enabled)return deny('login')
   const token=rand()
   const remembered=channel==='connect'&&b.remember===true
   const hash=digest(token)
   const login=channel==='connect'?grants.signIn(u.id,hash,remembered,session):{ok:true,until:Date.now()+86400000}
   if(!login.ok)return login
   tickets.delete(u.id)
   for(const [k,v] of sessions)if(k===session||v.until<Date.now()||v.id===u.id&&!v.remembered)sessions.delete(k)
   sessions.set(hash,{channel,id:u.id,until:login.until,remembered})
   cookie(token);return {ok:true,remembered}
  }
  if(op==='login'&&typeof b.ticket==='string'){
   if(channel!=='connect'||!active()||!gateway.summary().enabled||!/^[a-f0-9]{64}$/.test(b.ticket))return deny('expired_qr')
   const hash=digest(b.ticket)
   for(const [id,t] of tickets){
    if(t.until<=Date.now()){tickets.delete(id);continue}
    if(t.hash===hash&&client(id)?.enabled&&account(id)){
     tickets.delete(id)
     return signedIn(account(id))
    }
   }
   return deny('expired_qr')
  }
  if(op==='register'||op==='login'){
   hits=hits.filter(t=>Date.now()-t<60000)
   if(hits.length>=12||hashing>=2)return deny('rate_limit')
   hits.push(Date.now())
   if(typeof b.user!=='string'||!/^[\p{L}\p{N}_.-]{2,32}$/u.test(b.user)||typeof b.password!=='string'||b.password.length<12||b.password.length>128)return deny('format')
   const name=b.user.toLowerCase()
   let u=users.find(x=>x.name===name&&client(x.id))
   hashing++
   try{
    if(op==='register'){
     const found=typeof b.invite==='string'&&[...invites].find(([id,v])=>client(id)?.enabled&&v.channel===channel&&v.hash===digest(b.invite)&&v.until>Date.now()&&!account(id))
     if(!found||u)return deny('invalid_registration')
     const [id,ticket]=found,salt=rand()
     const hash=(await derive(b.password,salt)).toString('hex')
     if(!client(id)?.enabled||invites.get(id)!==ticket||ticket.until<Date.now()||users.some(x=>x.name===name&&client(x.id)))return deny('invalid_registration')
     invites.delete(id)
     u={id,name,salt,hash,used:0,month:month()};users.push(u);save()
    }else{
     const actual=await derive(b.password,u?.salt||rand())
     if(!u||!timingSafeEqual(actual,Buffer.from(u.hash,'hex'))||!client(u.id)?.enabled)return deny('login_failed')
    }
   }finally{hashing--}
   return signedIn(u)
  }
  let record=sessions.get(session)
  const trusted=channel==='connect'&&grants.device(session,op==='state')
  if(record?.remembered&&!trusted){sessions.delete(session);record=undefined}
  if(trusted){
   if(!record){record={channel,id:trusted.id,remembered:true};sessions.set(session,record)}
   record.until=trusted.until
   record.receiver=trusted.receiver
  }
  if(!record||record.channel!==channel||record.until<=Date.now()||!client(record.id)?.enabled)return deny('login')
  const u=account(record.id)
  if(op==='logout'){
   if(channel==='connect'){
    const out=grants.signOut(u.id)
    if(!out.ok)return out
    flows.clear(u.id)
    for(const [k,v] of sessions)if(v.id===u.id)sessions.delete(k)
    tickets.delete(u.id)
   }else sessions.delete(session)
   cookie('');return {ok:true}
  }
  if(op==='control'){
   const {tool,method,requestId:id}=b
   if(!capabilities.includes(tool)||typeof method!=='string'||typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))return deny('invalid_input')
   if(ledger.lookup(u.id,id,()=>true))return deny('already_processed')
   if(running.has(u.id))return deny('busy')
   const started=Date.now()
   const valid=()=>sessions.get(session)===record&&record.until>Date.now()&&active()
   const issue=ledger.begin(u.id,id)
   if(issue)return deny(issue)
   running.add(u.id)
   pendingOps.set(u.id,{id,started})
   try{
    const result=await phoneControl({gateway,social,dir,id:u.id,body:b,valid})
    if(!valid())return deny('login')
    if(result.status!=='scope_denied')recordEvent(u.id,'personal.'+tool,method,'手机',result.status,undefined,{id,ms:Date.now()-started})
    return {...result,requestId:id}
   }finally{ledger.finish(u.id,id);running.delete(u.id);pendingOps.delete(u.id)}
  }
  if(op==='agentGrant'&&channel==='connect'&&active()){
   const c=client(u.id)
   if(!gateway.summary().enabled||!Array.isArray(b.allow)||!b.allow.every(x=>c.allow.includes(x))||typeof b.callback!=='string'||b.callback.length>300)return deny('scope_denied')
   return grants.grant(u.id,b.allow,b.callback,b.clientId,b.persistent===true)
  }
  if(op==='disconnect')return revokeAgent(b.publicId,u.id)
  if(op==='state'){
   if(b.receiptOnly===true&&(!validId(b.watch)||Object.keys(b).some(k=>k!=='watch'&&k!=='receiptOnly')))return deny('invalid_input')
   const enabled=gateway.summary().enabled
   // The native phone client has an explicit one-time "grant all" button.
   // It is limited to the authenticated remote client and requires an
   // explicit confirmation flag. It never changes another account or a
   // local MCP client.
   if(b.grantAll===true){
    if(channel!=='connect'||b.confirm!==true)return deny('invalid_request')
    const view=await gateway.handle('manage',{op:'list'})
    const owner=view?.clients?.find(x=>x.id===u.id&&x.remote&&x.enabled)
    const allow=view?.actions?.map(x=>x.key).filter(x=>typeof x==='string')
    if(!view?.ok||!owner||!Array.isArray(allow))return deny('scope_denied')
    const updated=await gateway.handle('manage',{op:'update',id:u.id,revision:view.revision,allow,phoneAllow:[...capabilities]})
    if(!updated?.ok)return updated
   }
   const allowed=client(u.id).allow
   if(b.draftInbox&&channel==='connect'){
    if(b.draftInbox.action==='start'&&receiver(u.id))return deny('busy')
    return inbox.poll(record,b.draftInbox)
   }
   if(b.listen===true&&inbox.status(u.id))return deny('busy')
   if(b.listen===false||!enabled){delete record.listening;delete record.card}
   if(b.listen===true&&enabled&&allowed.some(k=>['phone.open','muse.draft'].includes(k))){
    const current=receiver(u.id)
    if(current&&current!==record)return deny('busy')
    record.listening=Date.now()+20000
   }
   const card=record.card
   if(card&&(card.until<=Date.now()||!allowed.includes(card.action)||card.id===b.dismiss||!listAgents(u.id).some(a=>a.publicId===card.agent)))delete record.card
   const discovery=await discover(u.id)
   const appStates=b.inspect===true&&discovery.ok?await runningApps(discovery.routes):undefined
   if(!client(u.id)?.enabled||!sessions.has(session))return deny('login')
   const phoneAllow=enabled?client(u.id).phoneAllow||[]:[]
   const folder=phoneAllow.includes('files')&&client(u.id).readingFolder
   const readingFolder=folder?{id:folder.id,label:folder.label}:undefined
   const visible=e=>phoneAllow.some(t=>e.action==='personal.'+t)||discovery.routes?.some(r=>r.action===e.action&&r.targets.some(t=>t.target===e.target))||(e.action==='mac.browser'&&allowed.includes('mac.open')&&allowed.includes('mac.read'))
   if(b.receiptOnly===true){
    return {ok:true,renewDevice:trusted?.renew,task:enabled?ledger.lookup(u.id,b.watch,visible):undefined}
   }
   const canRegister=channel==='connect'&&gateway.summary().enabled&&client(u.id).allow.includes('phone.open')
   if(b.registerReceiver!==undefined){
    mobile.status(u.id)
    if(!canRegister||record.receiver||b.mobile||record.mobile&&record.mobile.tab!==b.receiverTab)return deny('receiver_conflict')
    const name=typeof b.registerReceiver==='string'?b.registerReceiver.trim():''
    if(!/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,23}$/u.test(name))return deny('receiver_name')
    if(receivers(u.id).some(d=>d.name.toLowerCase()===name.toLowerCase()))return deny('receiver_duplicate')
    const item={key:randomUUID(),name}
    if(record.remembered&&!grants.registerReceiver(u.id,session,item))return deny('receiver_conflict')
    record.receiver=item
    if(record.mobile){
     record.mobile.receiverKey=item.key
     record.mobile.offer=randomUUID()
     b.mobile={action:'pulse',tab:b.receiverTab}
    }
   }
   if(b.mobile?.action==='includeMuse'&&!listAgents(u.id).some(isMuse))return deny('scope_denied')
   return {ok:true,receiverInfo:canRegister?{remembered:!!record.remembered,device:record.receiver}:undefined,mobile:mobile.receive(record,b.mobile),probe:probes.receive(record,b.probe),renewDevice:trusted?.renew,phoneAllow,readingFolder,appStates,pending:enabled&&pendingOps.get(u.id)?.id===b.watch?pendingOps.get(u.id):undefined,user:u.name,agents:listAgents(u.id),launches:gateway.recentLaunches?.(u.id)||[],billing:!!settings(),usage:usage(u),discovery,
    task:enabled&&validId(b.watch)?ledger.lookup(u.id,b.watch,visible):undefined,activity:enabled?ledger.recent(u.id,visible):[],card:record.listening>Date.now()?record.card:undefined}
  }
  if(['checkout','sync','cancel'].includes(op))return bill(u,op,base)
  if(op!=='invoke')return deny('unknown')
  return invoke(u,b,null,b.requestId)
 }
 async function invoke(u,b,agent,requestId,guard){
  if(requestId!==undefined&&!validId(requestId))return deny('invalid_input')
  const id=requestId??randomUUID()
  if(ledger.lookup(u.id,id,()=>true))return deny('already_processed')
  const started=Date.now()
  if(running.has(u.id))return deny('busy')
  const quota=usage(u)
  if(quota.used>=quota.limit)return deny('quota')
  const draftId=b.input?.action==='draft.create'?randomUUID():undefined
  const issue=ledger.begin(u.id,id,agent?.publicId,draftId)
  if(issue)return deny(issue)
  running.add(u.id)
  pendingOps.set(u.id,{id,started})
  try{
   const {action,target,value}=b.input||{}
   const phone=agent&&receiver(u.id)
   let result
   const handoff=agent&&action==='phone.open'&&mobile.route(u.id,agent.publicId)
   if(agent&&action==='muse.draft'&&inbox.status(u.id)){
    if(!isMuseDraft(agent)||target!=='Muse')return deny('scope_denied')
    result=inbox.send(u.id,agent.publicId,id,value)
   }else if(handoff&&handoff.targets.includes(target)){
    const offer=mobile.status(u.id)?.offer
    if(value!==undefined)return deny('invalid_input')
    const d=await discover(u.id,true)
    if(!d.ok||!d.enabled||!d.routes.some(r=>r.action==='phone.open'))return deny('scope_denied')
    if(!offer)return deny('busy')
    const sent=mobile.send(u.id,offer,target,{grant:agent.publicId,requestId:id})
    if(!sent.ok)return sent
    result=handoff.autoGitHub?{ok:true,action,target,status:'preview_queued',next:'等待 Routa 前台自动预览。查 neo_receipt，preview_loaded 仅表示手机报告网页加载完成。'}:{ok:true,action,target,status:'manual_tap_required',next:'手机已排队。用原 requestId 查询 neo_receipt，点按不代表实际打开。'}
   }else if(phone&&(action==='phone.open'&&mobileTargets.includes(target)||action==='muse.draft'&&target==='Muse')){
    const d=await discover(u.id,true)
    if(!d.ok||!d.enabled||!d.routes.some(r=>r.action===action&&r.targets.some(t=>t.target===target&&t.status==='ready'))||!listAgents(u.id).some(a=>a.publicId===agent.publicId))return deny('scope_denied')
    if(action==='phone.open'?value!==undefined:typeof value!=='string'||!value.trim()||value.length>1500)return deny('invalid_input')
    if(phone.card?.until>Date.now()&&listAgents(u.id).some(a=>a.publicId===phone.card.agent))return deny('busy')
    phone.card={id:rand(),agent:agent.publicId,action,target,draft:value,until:Date.now()+120000}
    result={ok:true,action,target,status:'manual_tap_required',next:'已送至 Routa 远程接收队列，需本人点按，未确认打开或发送。'}
   }else result=await gateway.handle('invoke',{input:b.input},u.id,!agent,guard,draftId)
   if(result.action&&result.target)recordEvent(u.id,result.action,result.target,agent?'AI':'网页',result.status,result.launch,{id,ms:Date.now()-started,characters:result.characters,sharedPhone:!!handoff&&handoff.targets.includes(target)})
   if(result.ok){u.used=quota.used+1;u.month=quota.month;save()}
   if(!client(u.id)?.enabled)return deny('login')
   return {...result,requestId:id}
  }finally{ledger.finish(u.id,id);running.delete(u.id);pendingOps.delete(u.id)}
 }
 const server=http.createServer(async(req,res)=>{
  const base=origin(),remote=base!==local&&req.headers.host===new URL(base).host
  const expected=remote?base:local
  const reply=(data,status=200,html=false)=>{
   res.writeHead(status,{'Content-Type':html?'text/html; charset=utf-8':'application/json','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; img-src 'self' data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"})
   res.end(html?data:JSON.stringify(data))
  }
  try{
   if(req.headers.host!==new URL(expected).host)return reply(deny('host'),403)
   if(req.method==='GET'&&['/','/?sync=1'].includes(req.url))return reply(readFileSync(new URL('./remote.html',import.meta.url),'utf8'),200,true)
   if(req.method!=='POST'||req.headers.origin!==expected||req.headers['x-neo-remote']!=='1'||!/^\/[a-z]+$/.test(req.url))return reply(deny('denied'),403)
   let raw='';req.setEncoding('utf8')
   for await(const chunk of req){raw+=chunk;if(raw.length>(req.url==='/control'?1500000:8000))return reply(deny('size'),413)}
   const name=remote?'__Host-neoRemote':'neoLocalAccount'
   const token=(req.headers.cookie||'').split('; ').find(v=>v.startsWith(name+'='))?.split('=')[1]||''
   const cookie=v=>res.setHeader('Set-Cookie',name+'='+v+'; HttpOnly; SameSite=Lax; Path=/; Max-Age='+(v?'86400':'0')+(remote?'; Secure':''))
   return reply(await api(req.url.slice(1),JSON.parse(raw),digest(token),expected,cookie))
  }catch{return reply(deny('failed'),400)}
 })
 server.on('close',()=>{flows.close();ledger.close();link.close?.()})
 server.on('error',()=>{ready=false;console.warn('Routa remote listener unavailable')})
 server.listen(port,'127.0.0.1',()=>{local='http://127.0.0.1:'+server.address().port;ready=true})
 return {manageResource,mobile,forgetReceiver,allowFeedback,sendProbe:probes.send,clearProbes:probes.clear,showExchange:id=>phoneControl({gateway,dir,id,body:{tool:'files',method:'reveal'},valid:()=>true}),rememberAgent:grants.remember,social:b=>social.manage(b,client),info,invite,loginQR,revokeAgent,invalidate,clearTickets:()=>tickets.clear(),server,configure:link.manage}
}
