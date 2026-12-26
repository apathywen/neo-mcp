import {createHash,randomUUID} from 'node:crypto'
import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs'
import {join} from 'node:path'
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const fail=status=>({ok:false,status})
const clean=(s,n)=>typeof s==='string'&&s.length>0&&s.length<=n&&s.trim()===s&&!/[\x00-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(s)
const channels=['微信','抖音评论','抖音私信']
function match(rules,{channel,contact,incoming},live){
 if(!clean(incoming,500)||!clean(contact,48)||!channels.includes(channel))return
 const rule=rules.find(x=>x.channel===channel&&x.contact===contact&&x.trigger===incoming)
 if(rule&&(!live||rule.active))return rule
}
export function socialStore(dir){
 const file=join(dir,'social-v1.json')
 let db=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{revision:0,rules:[],plans:[],marks:{}}
 function commit(next){
  writeFileSync(file+'.new',JSON.stringify(next),{mode:0o600})
  renameSync(file+'.new',file);db=next
 }
 function manage(b,account){
  const {op,owner}=b
  if(typeof owner!=='string'||!account(owner)?.remote)return fail('invalid_owner')
  const view=()=>({ok:true,revision:db.revision,rules:db.rules.filter(x=>x.owner===owner),plans:db.plans.filter(x=>x.owner===owner)})
  if(op==='list')return view()
  if(op==='simulate'){
   const hit=match(view().rules,b,false)
   return {ok:true,reply:hit?.reply,role:hit?.role,active:hit?.active}
  }
  if(b.revision!==db.revision)return fail('conflict')
  const next=structuredClone(db)
  next.revision++
  if(op==='add'){
   const {channel,contact,role,trigger,reply}=b
   if(!channels.includes(channel)||!clean(contact,48)||!clean(role,24)||!clean(trigger,100)||!clean(reply,300)||['所有人','全部','*','群聊'].includes(contact))return fail('invalid')
   if(next.rules.length>=80||view().rules.some(x=>x.channel===channel&&x.contact===contact&&(x.trigger===trigger||x.role!==role)))return fail('duplicate')
   next.rules.push({owner,id:randomUUID(),channel,contact,role,trigger,reply,active:false})
  }else if(op==='toggle'){
   const rule=next.rules.find(x=>x.id===b.id&&x.owner===owner)
   if(!rule||rule.channel!=='微信'||typeof b.active!=='boolean'||(b.active&&!account(owner).phoneAllow?.includes('wechat')))return fail('permission')
   rule.active=b.active
   delete next.marks[rule.id]
  }else if(op==='delete'){
   for(const k of ['rules','plans'])next[k]=next[k].filter(x=>x.id!==b.id||x.owner!==owner)
   if(!next.rules.some(x=>x.id===b.id))delete next.marks[b.id]
  }else if(op==='plan'){
   const {title,video,when}=b
   if(!clean(title,300)||!clean(video,180)||!(/\.(mp4|mov|m4v)$/i.test(video))||!Number.isFinite(Date.parse(when))||next.plans.length>=80)return fail('invalid')
   next.plans.push({id:randomUUID(),owner,title,video,when:new Date(when).toISOString()})
  }else return fail('invalid')
  commit(next)
  return view()
 }
 async function check(owner,contact,native,allowed){
  if(!clean(contact,48))return fail('invalid_input')
  const rules=db.rules.filter(r=>r.channel==='微信'&&r.owner===owner&&r.contact===contact&&r.active)
  if(!rules.length)return fail('wx_no_rule')
  const revision=db.revision
  const snap=await native('wxSnapshot',null,JSON.stringify({contact}))
  if(!snap.ok)return snap
  if(!allowed()||db.revision!==revision)return fail('revoked_during_execution')
  if(snap.contact!==contact||!Array.isArray(snap.rows)||!snap.rows.length)return fail('wx_unverified')
  const rows=snap.rows
  const last=rows.at(-1)
  const key=hash([contact,last])
  const rule=match(rules,{channel:'微信',contact,incoming:last.text},true)
  const next=structuredClone(db)
  const old=rule&&db.marks[rule.id]
  for(const r of rules)next.marks[r.id]={...db.marks[r.id],key}
  let status='wx_miss'
  if(rules.every(r=>!db.marks[r.id]))status='wx_baseline'
  else if(rule){
   if(!old)status='wx_baseline'
   else if(last.sender!==contact||!last.incoming)status='wx_unverified'
   else if(old.key===key||old.sent===key)status='wx_duplicate'
   else if(!rows.slice(0,-1).some(row=>hash([contact,row])===old.key))status='wx_gap'
   else if(rules.some(r=>Date.now()-(db.marks[r.id]?.at||0)<60000))status='wx_cooldown'
   else{
    // Reserve before invoking the UI. Never retry after an uncertain receipt.
    next.marks[rule.id]={key,sent:key,at:Date.now()}
    commit(next)
    if(!allowed())return fail('revoked_during_execution')
    return native('wxReply',null,JSON.stringify({contact,rows,reply:rule.reply}))
   }
  }
  commit(next)
  return {ok:true,status}
 }
 return {manage,check}
}
